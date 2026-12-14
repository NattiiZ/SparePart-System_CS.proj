"""บันทึก / ยืนยัน Packing List ของแต่ละใบสั่งซื้อ (เก็บในฐานข้อมูล ใช้ร่วมกันทุกเครื่อง)"""
import logging
from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import inspect
from sqlalchemy.orm import Session, undefer

from app.core.auth import get_current_user
from app.core.config import XLSX_MEDIA_TYPE
from app.database.connection import get_db
from app.models.packing_list import PackingList
from app.models.user import User
from app.services.orders.sync import apply_packed
from app.services.packing.list_export import build_packing_list_xlsx, safe_packing_filename
from app.services.packing.price_export import build_price_table_xlsx, safe_price_filename


_table_ready = False
_members_ready: bool | None = None


def _has_members(db: Session) -> bool:
    """มีคอลัมน์ members แล้วหรือยัง (sql/2_create_tables.sql)"""
    global _members_ready
    if not _members_ready:
        cols = {c["name"] for c in inspect(db.get_bind()).get_columns(PackingList.__tablename__)}
        _members_ready = "members" in cols
    return _members_ready


_price_ready = False


def _has_price(db: Session) -> bool:
    """มีคอลัมน์ price แล้วหรือยัง (sql/2_create_tables.sql)"""
    global _price_ready
    if not _price_ready:
        cols = {c["name"] for c in inspect(db.get_bind()).get_columns(PackingList.__tablename__)}
        _price_ready = "price" in cols
    return _price_ready


def require_table(db: Session = Depends(get_db)):
    """ตารางนี้ต้องให้ผู้ดูแลสร้างด้วย sql/2_create_tables.sql (user ของระบบสร้างตารางเองไม่ได้)"""
    global _table_ready
    if not _table_ready:
        if not inspect(db.get_bind()).has_table(PackingList.__tablename__):
            raise HTTPException(
                503,
                "The packing_lists table does not exist. Ask an administrator to update the database structure (see sql/2_create_tables.sql)"
            )
        _table_ready = True


router = APIRouter(
    prefix="/packing",
    tags=["Packing"],
    dependencies=[Depends(get_current_user), Depends(require_table)]
)

logger = logging.getLogger(__name__)



class PackingItem(BaseModel):
    itemKey: str | None = None
    itemPlan: str | int | float | None = None
    poNo: str | None = None
    partNo: str | None = None
    customerPartNo: str | None = None
    haierPartNo: str | None = None
    description: str | None = None
    qty: int | float = 0


class PackingBox(BaseModel):
    id: str | None = None
    boxNo: int = 1
    items: list[PackingItem] = Field(default_factory=list)
    width: str | int | float | None = None
    length: str | int | float | None = None
    height: str | int | float | None = None
    netWeight: str | int | float | None = None
    grossWeight: str | int | float | None = None
    cartonCount: int = 1


class PackingLine(BaseModel):
    """1 แถวของใบสั่งซื้อในไฟล์ Excel (รวมที่ยังไม่ได้แพ็ค)"""
    itemKey: str | None = None
    row: int | None = None            # เลขแถวใน Excel (ใช้ตอนยืนยันเพื่ออัปเดต Finshed)
    item: str | int | float | None = None
    customer: str | None = None
    so: str | None = None
    poNo: str | None = None
    customerPartNo: str | None = None
    haierPartNo: str | None = None
    description: str | None = None
    week: str | None = None
    reqDate: str | None = None
    loading: str | None = None
    pending: int | float = 0          # จำนวนที่สั่ง (Pending ในไฟล์)
    packed: int | float = 0           # แพ็คลงกล่องแล้วกี่ชิ้น


class PackingBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)
    file_id: int | None = None
    sheet: str | None = None
    customer: str = "-"
    po_no: str = "-"
    so: str = "-"
    week: str = "-"
    # ใบรวมหลาย SO: คีย์ใบย่อย (สัปดาห์ + PO + SO + ลูกค้า) ที่อยู่ในใบนี้ / ใบปกติไม่ส่ง
    members: list[str] | None = None
    boxes: list[PackingBox] = Field(default_factory=list)
    lines: list[PackingLine] = Field(default_factory=list)


class KeyBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)


class PriceBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)
    prices: dict[str, float] = Field(default_factory=dict)


class PriceExportRow(BaseModel):
    item: str | int | float | None = None
    name: str | None = None
    salesDoc: str | None = None
    poNo: str | None = None
    customerPartNo: str | None = None
    materialCode: str | None = None
    materialDesc: str | None = None
    pending: int | float = 0
    finished: int | float = 0
    priceUsd: str | int | float | None = None


class PriceExportBody(BaseModel):
    poNo: str | None = None
    week: str | None = None
    rows: list[PriceExportRow] = Field(default_factory=list)


def _editor(user: User) -> tuple[str, str]:
    return user.id, user.full_name


def _qty_sum(lines, field: str) -> float:
    total = 0.0
    for ln in lines or []:
        try:
            total += float(ln.get(field) or 0)
        except (TypeError, ValueError):
            pass
    return int(total) if total.is_integer() else total


def _parts(lines) -> list[dict]:
    """จำนวนแยกตาม SO + สัปดาห์ (ใบรวมหลาย SO ใช้แสดงความคืบหน้าของแต่ละ SO)"""
    groups: dict[tuple[str, str], list] = {}
    for ln in lines or []:
        groups.setdefault((str(ln.get("so") or ""), str(ln.get("week") or "")), []).append(ln)
    return [
        {"so": so, "week": week, "packed": _qty_sum(part, "packed"), "pending": _qty_sum(part, "pending")}
        for (so, week), part in groups.items()
    ]


def _summary(rec: PackingList, with_members: bool = False) -> dict:
    boxes = rec.boxes or []
    return {
        "key": rec.group_key,
        "members": (rec.members or None) if with_members else None,
        "parts": _parts(rec.lines) if with_members and rec.members else None,
        "status": rec.status,
        "boxCount": sum(1 for b in boxes if b.get("items")),
        # ความคืบหน้าของใบนี้ (ชิ้นที่ลงกล่องแล้ว / ชิ้นที่สั่ง) ใช้แสดงในหน้ารายการ
        "packedQty": _qty_sum(rec.lines, "packed"),
        "totalQty": _qty_sum(rec.lines, "pending"),
        "savedAt": rec.saved_at.isoformat() if rec.saved_at else None,
        "updatedBy": {"id": rec.updated_by_id or "", "name": rec.updated_by_name or ""},
        "confirmedAt": rec.confirmed_at.isoformat() if rec.confirmed_at else None,
        "confirmedBy": {"id": rec.confirmed_by_id or "", "name": rec.confirmed_by_name or ""},
    }


def _detail(rec: PackingList, with_members: bool = False) -> dict:
    return {
        **_summary(rec, with_members),
        "fileId": rec.file_id,
        "sheet": rec.sheet,
        "customer": rec.customer,
        "poNo": rec.po_no,
        "so": rec.so,
        "week": rec.week,
        "boxes": rec.boxes or [],
        "lines": rec.lines or [],
    }


def _query(db: Session):
    q = db.query(PackingList)
    return q.options(undefer(PackingList.members)) if _has_members(db) else q


def _get(db: Session, key: str) -> PackingList | None:
    return _query(db).filter(PackingList.group_key == key).first()


def _out(db: Session, rec: PackingList) -> dict:
    return _detail(rec, _has_members(db))


def _check_members(db: Session, body: PackingBody) -> None:
    """ใบย่อย 1 ใบอยู่ได้แค่ใบเดียว: ใบรวมห้ามเอาใบย่อยที่มีใบของตัวเอง/อยู่ในใบรวมอื่นแล้ว และใบปกติห้ามแพ็คซ้ำกับใบรวม"""
    members = [k for k in (body.members or []) if k]
    if members and not _has_members(db):
        raise HTTPException(
            503,
            "Combined packing is not set up yet. Ask an administrator to update the database structure (see sql/2_create_tables.sql)"
        )
    if not _has_members(db):
        return
    if body.members is not None and len(set(members)) < 2:
        raise HTTPException(400, "Select at least 2 SOs to pack together")
    others = [r for r in _query(db).filter(PackingList.members.isnot(None)).all() if r.group_key != body.key]
    taken = {k: r for r in others for k in (r.members or [])}
    if not members:
        if body.key in taken:
            raise HTTPException(409, "This SO is already in a combined packing list. Open it from the combined list instead")
        return
    for k in members:
        if k in taken or _get(db, k):
            raise HTTPException(409, "One of the selected SOs already has its own packing list. Refresh the page and select again")


def _fill(rec: PackingList, body: PackingBody, user: User) -> None:
    uid, name = _editor(user)
    rec.file_id = body.file_id
    rec.sheet = body.sheet
    rec.customer = body.customer
    rec.po_no = body.po_no
    # ใบรวม: SO หลายใบต่อกัน ตัดให้พอดีความยาวคอลัมน์
    rec.so = (body.so or "-")[:100]
    rec.week = (body.week or "-")[:20]
    if body.members:
        rec.members = sorted(set(body.members))
    rec.boxes = [b.model_dump() for b in body.boxes]
    rec.lines = [ln.model_dump() for ln in body.lines]
    rec.updated_by_id = uid
    rec.updated_by_name = name
    rec.saved_at = datetime.now(timezone.utc)


def _check_quantities(body: PackingBody, *, require_items: bool, require_complete: bool = False) -> None:
    """จำนวนในกล่องต้องเป็นจำนวนเต็มบวก และรวมทุกกล่องแล้วต้องไม่เกินจำนวนที่สั่ง (Pending) ของแต่ละรายการ"""
    ordered = {ln.itemKey: ln.pending for ln in body.lines if ln.itemKey}
    packed: dict[str, float] = {}
    has_item = False
    for box in body.boxes:
        for it in box.items:
            has_item = True
            if it.qty <= 0 or int(it.qty) != it.qty:
                raise HTTPException(400, f"Box {box.boxNo}: quantity of {it.partNo or it.itemKey} must be a whole number above 0")
            if it.itemKey not in ordered:
                raise HTTPException(400, f"Box {box.boxNo}: {it.partNo or it.itemKey} is not in this purchase order")
            # จำนวนใน 1 กล่อง = รวมทุกกล่องที่แพ็คเหมือนกัน ต้องแบ่งเท่ากันได้
            if it.qty % max(box.cartonCount, 1):
                raise HTTPException(
                    400,
                    f"Box {box.boxNo}: {it.qty:g} pcs of {it.partNo or it.itemKey} cannot split evenly into {box.cartonCount} cartons"
                )
            packed[it.itemKey] = packed.get(it.itemKey, 0) + it.qty

    if require_items and not has_item:
        raise HTTPException(400, "No items in the boxes. Cannot confirm")

    if require_complete:
        # ข้อมูลกล่องต้องครบและถูกต้อง: ขนาด > 0, Net > 0, Gross > 0, Gross >= Net
        def num(v):
            try:
                return float(v)
            except (TypeError, ValueError):
                return 0.0
        for box in body.boxes:
            if not box.items:
                continue
            if min(num(box.width), num(box.length), num(box.height), num(box.netWeight), num(box.grossWeight)) <= 0:
                raise HTTPException(400, f"Box {box.boxNo}: fill in size (W × L × H) and net / gross weight")
            if num(box.grossWeight) < num(box.netWeight):
                raise HTTPException(400, f"Box {box.boxNo}: gross weight must not be less than net weight")

        short = [k for k, need in ordered.items() if need > 0 and packed.get(k, 0) < need]
        if short:
            raise HTTPException(400, f"{len(short)} item(s) are not fully packed yet. Pack every item before issuing the packing list")

    for key, qty in packed.items():
        if qty > ordered[key]:
            raise HTTPException(
                400,
                f"{key}: packed {qty:g} pcs but only {ordered[key]:g} pcs were ordered. Reduce the quantity in the boxes"
            )


def _xlsx(rec: PackingList, prices: dict | None = None) -> Response:
    content = build_packing_list_xlsx({
        "prices": prices,
        "customer": rec.customer,
        "po_no": rec.po_no,
        "so": rec.so,
        "week": rec.week,
        "saved_at": (rec.confirmed_at or rec.saved_at).isoformat() if (rec.confirmed_at or rec.saved_at) else None,
        "updated_by_name": rec.updated_by_name,
        "updated_by_id": rec.updated_by_id,
        "checked_by_name": rec.confirmed_by_name or rec.updated_by_name,
        "boxes": rec.boxes or [],
        "lines": rec.lines or [],
    })
    filename = safe_packing_filename(rec.po_no, rec.week)
    return Response(
        content=content,
        media_type=XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"}
    )


# รายการสถานะของทุกใบสั่งซื้อที่เคยบันทึก (ใช้แสดงในตารางหน้า Packing)
@router.get("/")
def list_packing(db: Session = Depends(get_db)):
    with_members = _has_members(db)
    return [_summary(r, with_members) for r in _query(db).all()]


@router.get("/record")
def get_packing(key: str = Query(min_length=1), db: Session = Depends(get_db)):
    rec = _get(db, key)
    if not rec:
        raise HTTPException(404, "No saved record for this purchase order")
    return _out(db, rec)


# บันทึกร่าง (ยังไม่ยืนยัน) แก้ไขได้เรื่อยๆ
@router.put("/record")
def save_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = _get(db, body.key)

    if rec and rec.status == "confirmed":
        raise HTTPException(409, "This list is already confirmed and cannot be edited. Click \"Unconfirm\" first to edit it")

    _check_quantities(body, require_items=False)
    _check_members(db, body)

    # ไม่มีของในกล่องเลย = ล้างใบทิ้ง กลับเป็น "ยังไม่ได้ทำ"
    if not any(box.items for box in body.boxes):
        if rec:
            db.delete(rec)
            db.commit()
        return {"key": body.key, "status": "none", "boxCount": 0, "packedQty": 0, "totalQty": 0,
                "savedAt": None, "updatedBy": None, "confirmedAt": None, "confirmedBy": None,
                "boxes": [], "lines": []}

    if not rec:
        rec = PackingList(group_key=body.key, status="draft", boxes=[])
        db.add(rec)

    _fill(rec, body, user)
    db.commit()
    db.refresh(rec)
    return _out(db, rec)


# ยืนยัน: ล็อกใบ + ตั้งค่า Finshed ใน DB เป็นจำนวนที่แพ็คแล้ว
@router.post("/confirm")
def confirm_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = _get(db, body.key)

    if rec and rec.status == "confirmed":
        raise HTTPException(409, "This list is already confirmed")

    # ออกใบได้เฉพาะเมื่อแพ็คครบทุกรายการ (ไม่ครบ = บันทึกร่าง/ดูตัวอย่างได้อย่างเดียว)
    _check_quantities(body, require_items=True, require_complete=True)
    _check_members(db, body)

    # รายการที่แพ็คลงกล่อง (หน้าเว็บส่ง row มาเฉพาะรายการที่แพ็ค) ตั้งเป็น Finshed ใน DB
    # หาด้วยเลข Item ไม่ใช้เลขแถว
    updates = [
        {"row": ln.row, "item": ln.item, "so": ln.so, "part": ln.haierPartNo, "value": ln.packed}
        for ln in body.lines
        if ln.row and ln.item not in (None, "")
    ]

    applied = []
    if updates:
        if not body.sheet:
            raise HTTPException(400, "Unknown worksheet to update the status")
        try:
            applied = apply_packed(db, body.sheet, updates, *_editor(user), strict=True)
        except ValueError as error:
            db.rollback()
            raise HTTPException(409, str(error))
        except RuntimeError as error:
            db.rollback()
            raise HTTPException(503, str(error))
        # ค่าก่อนยืนยันไว้คืนตอนยกเลิก
        for entry in applied:
            entry["db_before"] = entry["before"]

    if not rec:
        rec = PackingList(group_key=body.key, boxes=[])
        db.add(rec)

    _fill(rec, body, user)
    uid, name = _editor(user)
    rec.status = "confirmed"
    rec.applied = applied
    rec.confirmed_at = rec.saved_at
    rec.confirmed_by_id = uid
    rec.confirmed_by_name = name

    try:
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Unable to confirm packing list")
        raise HTTPException(500, "Failed to save the confirmation")

    db.refresh(rec)
    return _out(db, rec)


# ยกเลิกการยืนยัน: คืนค่า Finshed ใน DB เป็นค่าเดิมก่อนยืนยัน แล้วกลับเป็นร่างให้แก้ไขได้
@router.post("/reopen")
def reopen_packing(body: KeyBody, db: Session = Depends(get_db)):
    rec = _get(db, body.key)
    if not rec:
        raise HTTPException(404, "Packing list not found")
    if rec.status != "confirmed":
        raise HTTPException(409, "This list has not been confirmed")
    if _has_price(db) and (rec.price or {}).get("status") == "confirmed":
        raise HTTPException(409, "The price of this list is confirmed. Reopen the price first")

    # คืนค่า Finshed ใน DB เป็นค่าก่อนยืนยัน (ใบเก่าที่ไม่ได้เก็บค่า DB เดิมไว้ ข้ามไป)
    lines = {ln.get("row"): ln for ln in (rec.lines or [])}
    restore = []
    for a in rec.applied or []:
        if "db_before" not in a:
            continue
        line = lines.get(a.get("row"), {})
        restore.append({
            "row": a.get("row"),
            "item": a.get("item", line.get("item")),
            "so": a.get("so", line.get("so")),
            "part": a.get("part", line.get("haierPartNo")),
            "value": a["db_before"],
        })
    if restore and rec.sheet:
        try:
            apply_packed(db, rec.sheet, restore)
        except ValueError as error:
            db.rollback()
            raise HTTPException(409, str(error))
        except RuntimeError as error:
            db.rollback()
            raise HTTPException(503, str(error))

    rec.status = "draft"
    rec.applied = None
    rec.confirmed_at = None
    rec.confirmed_by_id = None
    rec.confirmed_by_name = None
    db.commit()
    db.refresh(rec)
    return _out(db, rec)


# ดาวน์โหลดไฟล์ Packing List (.xlsx) จากข้อมูลที่บันทึกไว้
@router.get("/export")
def export_packing(key: str = Query(min_length=1), db: Session = Depends(get_db)):
    rec = _get(db, key)
    if not rec:
        raise HTTPException(404, "No saved record for this purchase order")
    return _xlsx(rec)


# ดาวน์โหลดตารางราคาหน้าส้ม (.xlsx) จากข้อมูลแถว + ราคาที่ส่งมาจากหน้าเว็บ
@router.post("/price-export")
def export_price_table(body: PriceExportBody, user: User = Depends(get_current_user)):
    if user.role not in ("superadmin", "admin", "sales"):
        raise HTTPException(403, "Only Sales and Admin can export price tables")
    content = build_price_table_xlsx({
        "poNo": body.poNo,
        "week": body.week,
        "rows": [r.model_dump() for r in body.rows],
    })
    filename = safe_price_filename(body.poNo, body.week)
    return Response(
        content=content,
        media_type=XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


# ---------- ราคา (ผูกกับใบ Packing List ที่ยืนยันแล้ว) ----------
def require_price(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> User:
    if user.role not in ("superadmin", "admin", "sales"):
        raise HTTPException(403, "Only Sales and Admin can work with prices")
    if not _has_price(db):
        raise HTTPException(
            503,
            "Pricing is not set up yet. Ask an administrator to update the database structure (see sql/2_create_tables.sql)"
        )
    return user


def _price_record(db: Session, key: str) -> PackingList:
    rec = _get(db, key)
    if not rec or rec.status != "confirmed":
        raise HTTPException(409, "Confirm the packing list first, then set the price")
    return rec


def _price_out(rec: PackingList) -> dict:
    return {"lines": rec.lines or [], "price": rec.price or None}


def _stamp(user: User) -> dict:
    uid, name = _editor(user)
    return {"id": uid, "name": name}


def _draft_price(rec: PackingList, body: PriceBody, user: User) -> dict:
    if (rec.price or {}).get("status") == "confirmed":
        raise HTTPException(409, "This price is already confirmed. Reopen it first")
    keys = {ln.get("itemKey") for ln in rec.lines or []}
    if any(not 0 <= v < 1e12 for v in body.prices.values()):
        raise HTTPException(400, "Price must be 0 or more")
    return {
        "prices": {k: v for k, v in body.prices.items() if k in keys},
        "status": "draft",
        "savedAt": datetime.now(timezone.utc).isoformat(),
        "savedBy": _stamp(user),
    }


@router.get("/price")
def get_price(key: str = Query(min_length=1), db: Session = Depends(get_db), user: User = Depends(require_price)):
    return _price_out(_price_record(db, key))


@router.put("/price")
def save_price(body: PriceBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, body.key)
    rec.price = _draft_price(rec, body, user)
    db.commit()
    return _price_out(rec)


@router.post("/price/confirm")
def confirm_price(body: PriceBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, body.key)
    price = _draft_price(rec, body, user)
    missing = [
        ln for ln in rec.lines or []
        if float(ln.get("packed") or 0) > 0 and ln.get("itemKey") not in price["prices"]
    ]
    if missing:
        raise HTTPException(400, f"{len(missing)} item(s) have no price yet")
    rec.price = {**price, "status": "confirmed", "confirmedAt": price["savedAt"], "confirmedBy": price["savedBy"]}
    db.commit()
    return _price_out(rec)


@router.post("/price/reopen")
def reopen_price(body: KeyBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, body.key)
    price = rec.price or {}
    if price.get("status") != "confirmed":
        raise HTTPException(409, "This price has not been confirmed")
    rec.price = {k: price[k] for k in ("prices", "savedAt", "savedBy")} | {"status": "draft"}
    db.commit()
    return _price_out(rec)


# ไฟล์ Packing List เดียวกัน (ชีต confirm + PACKING) โดยชีต confirm มีราคาที่ยืนยันแล้ว
@router.get("/price/export")
def export_price(key: str = Query(min_length=1), db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, key)
    price = rec.price or {}
    if price.get("status") != "confirmed":
        raise HTTPException(409, "Confirm the price before exporting")
    return _xlsx(rec, price["prices"])
