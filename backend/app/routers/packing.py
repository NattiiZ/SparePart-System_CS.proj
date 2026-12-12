"""บันทึก / ยืนยัน Packing List ของแต่ละใบสั่งซื้อ (เก็บในฐานข้อมูล ใช้ร่วมกันทุกเครื่อง)"""
import logging
from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.database.connection import get_db
from app.models.packing_list import PackingList
from app.models.user import User
from app.services.order_sync import apply_packed
from app.services.packing_export import build_packing_list_xlsx, safe_packing_filename


_table_ready = False


def require_table(db: Session = Depends(get_db)):
    """ตารางนี้ต้องให้ผู้ดูแลสร้างด้วย sql/3_add_packing_lists.sql (user ของระบบสร้างตารางเองไม่ได้)"""
    global _table_ready
    if not _table_ready:
        if not inspect(db.get_bind()).has_table(PackingList.__tablename__):
            raise HTTPException(
                503,
                "The packing_lists table does not exist. Ask an administrator to run sql/3_add_packing_lists.sql first"
            )
        _table_ready = True


router = APIRouter(
    prefix="/packing",
    tags=["Packing"],
    dependencies=[Depends(get_current_user), Depends(require_table)]
)

logger = logging.getLogger(__name__)

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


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
    boxes: list[PackingBox] = Field(default_factory=list)
    lines: list[PackingLine] = Field(default_factory=list)


class KeyBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)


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


def _summary(rec: PackingList) -> dict:
    boxes = rec.boxes or []
    return {
        "key": rec.group_key,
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


def _detail(rec: PackingList) -> dict:
    return {
        **_summary(rec),
        "fileId": rec.file_id,
        "sheet": rec.sheet,
        "customer": rec.customer,
        "poNo": rec.po_no,
        "so": rec.so,
        "week": rec.week,
        "boxes": rec.boxes or [],
        "lines": rec.lines or [],
    }


def _get(db: Session, key: str) -> PackingList | None:
    return db.query(PackingList).filter(PackingList.group_key == key).first()


def _fill(rec: PackingList, body: PackingBody, user: User) -> None:
    uid, name = _editor(user)
    rec.file_id = body.file_id
    rec.sheet = body.sheet
    rec.customer = body.customer
    rec.po_no = body.po_no
    rec.so = body.so
    rec.week = body.week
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


def _xlsx(rec: PackingList) -> Response:
    content = build_packing_list_xlsx({
        "customer": rec.customer,
        "po_no": rec.po_no,
        "so": rec.so,
        "week": rec.week,
        "saved_at": (rec.confirmed_at or rec.saved_at).isoformat() if (rec.confirmed_at or rec.saved_at) else None,
        "updated_by_name": rec.updated_by_name,
        "updated_by_id": rec.updated_by_id,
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
    return [_summary(r) for r in db.query(PackingList).all()]


@router.get("/record")
def get_packing(key: str = Query(min_length=1), db: Session = Depends(get_db)):
    rec = _get(db, key)
    if not rec:
        raise HTTPException(404, "No saved record for this purchase order")
    return _detail(rec)


# บันทึกร่าง (ยังไม่ยืนยัน) แก้ไขได้เรื่อยๆ
@router.put("/record")
def save_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = _get(db, body.key)

    if rec and rec.status == "confirmed":
        raise HTTPException(409, "This list is already confirmed and cannot be edited. Click \"Unconfirm\" first to edit it")

    _check_quantities(body, require_items=False)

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
    return _detail(rec)


# ยืนยัน: ล็อกใบ + ตั้งค่า Finshed ใน DB เป็นจำนวนที่แพ็คแล้ว
@router.post("/confirm")
def confirm_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = _get(db, body.key)

    if rec and rec.status == "confirmed":
        raise HTTPException(409, "This list is already confirmed")

    # ออกใบได้เฉพาะเมื่อแพ็คครบทุกรายการ (ไม่ครบ = บันทึกร่าง/ดูตัวอย่างได้อย่างเดียว)
    _check_quantities(body, require_items=True, require_complete=True)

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
    return _detail(rec)


# ยกเลิกการยืนยัน: คืนค่า Finshed ใน DB เป็นค่าเดิมก่อนยืนยัน แล้วกลับเป็นร่างให้แก้ไขได้
@router.post("/reopen")
def reopen_packing(body: KeyBody, db: Session = Depends(get_db)):
    rec = _get(db, body.key)
    if not rec:
        raise HTTPException(404, "Packing list not found")
    if rec.status != "confirmed":
        raise HTTPException(409, "This list has not been confirmed")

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
    return _detail(rec)


# ดาวน์โหลดไฟล์ Packing List (.xlsx) จากข้อมูลที่บันทึกไว้
@router.get("/export")
def export_packing(key: str = Query(min_length=1), db: Session = Depends(get_db)):
    rec = _get(db, key)
    if not rec:
        raise HTTPException(404, "No saved record for this purchase order")
    return _xlsx(rec)
