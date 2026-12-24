"""Packing List: บันทึกร่าง / ยืนยัน / ยกเลิกการยืนยัน / ราคา / ไฟล์ Excel

ตาราง (ดู models/packing_list.py)
  packing_lists       หัวใบ + สถานะ + ราคา (สถานะ/ผู้บันทึก)
  packing_list_items  รายการ order ในใบ (FK orders, 1 รายการอยู่ได้ใบเดียว) + ราคาต่อชิ้น
  packing_boxes       กล่อง (ขนาด น้ำหนัก จำนวน carton)
  packing_box_items   จำนวนของแต่ละรายการในแต่ละกล่อง

หน้าเว็บส่ง itemKey = id ของ orders  ข้อมูล SO / Part / จำนวนที่สั่ง อ่านจาก DB เสมอ (ไม่เชื่อค่าที่ส่งมา)

Finshed ของรายการไม่ถูกเขียนที่นี่: คำนวณจากกล่องของใบที่ยืนยันแล้ว (view order_progress)
ยืนยัน / ยกเลิกการยืนยัน จึงแค่เปลี่ยนสถานะใบ ค่าเปลี่ยนตามเองและคืนค่าเดิมเองเสมอ
"""
import logging
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user, require_roles
from app.core.config import PACK_ROLES, XLSX_MEDIA_TYPE
from app.database.connection import get_db
from app.models.order_import import Order
from app.models.packing_list import PackingBox, PackingBoxItem, PackingList, PackingListItem
from app.models.user import User
from app.services.packing.lines import LineBuilder, header_of, sub_key
from app.services.packing.list_export import build_packing_list_xlsx, safe_packing_filename


logger = logging.getLogger(__name__)

# ค่าสูงสุดของชนิดคอลัมน์ใน DB (integer / smallint) เกินนี้ DB จะ error
MAX_INT = 2_147_483_647
MAX_SMALLINT = 32_767

router = APIRouter(
    prefix="/packing",
    tags=["Packing"],
    dependencies=[Depends(get_current_user)]
)


# ---------- รูปแบบข้อมูลที่รับ (ฟิลด์อื่นที่หน้าเว็บส่งมาถูกละไว้) ----------
class BoxItemIn(BaseModel):
    itemKey: str
    qty: int | float = 0


class BoxIn(BaseModel):
    boxNo: int = 1
    items: list[BoxItemIn] = Field(default_factory=list)
    width: str | int | float | None = None
    length: str | int | float | None = None
    height: str | int | float | None = None
    netWeight: str | int | float | None = None
    grossWeight: str | int | float | None = None
    cartonCount: int = 1


class LineIn(BaseModel):
    itemKey: str


class PackingBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)
    # รายการทั้งหมดของใบ (รวมที่ยังไม่ลงกล่อง)
    lines: list[LineIn] = Field(default_factory=list)
    boxes: list[BoxIn] = Field(default_factory=list)
    # ใบรวมหลาย SO ส่งมา (คีย์ใบย่อย) ใช้แค่บอกว่าเป็นใบรวม  สมาชิกจริงคำนวณจากรายการในใบ
    members: list[str] | None = None


class KeyBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)


class PriceBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)
    prices: dict[str, float] = Field(default_factory=dict)


class ShipmentBody(BaseModel):
    key: str = Field(min_length=1, max_length=500)
    invoiceNo: str = Field(min_length=1, max_length=100)
    shipDate: date
    shipMethod: str = Field(min_length=1, max_length=50)


# ---------- ตัวช่วย ----------
def _now():
    return datetime.now(timezone.utc)


def _iso(value):
    return value.isoformat() if value else None


def _num(value):
    number = float(value or 0)
    return int(number) if number.is_integer() else number


def _person(uid, user):
    return {"id": uid or "", "name": user.full_name if user else ""}


def _item_id(key: str) -> int:
    try:
        value = int(str(key).strip())
    except ValueError:
        raise HTTPException(400, f"Unknown item {key}. Refresh the page and try again")
    if not 0 < value <= MAX_INT:
        raise HTTPException(400, f"Unknown item {key}. Refresh the page and try again")
    return value


def _measure(value, label, box_no):
    """ขนาด/น้ำหนักจากช่องกรอก: ว่าง = NULL / ตัวเลข >= 0"""
    if value is None or str(value).strip() == "":
        return None
    try:
        number = Decimal(str(value).strip())
    except InvalidOperation:
        raise HTTPException(400, f"Box {box_no}: {label} must be a number")
    if not number.is_finite() or number < 0 or number >= Decimal("1e8"):
        raise HTTPException(400, f"Box {box_no}: {label} must be 0 or more")
    return number


def _load(db: Session, key: str) -> PackingList | None:
    return (
        db.query(PackingList)
        .options(
            selectinload(PackingList.items).joinedload(PackingListItem.order),
            selectinload(PackingList.boxes).selectinload(PackingBox.contents),
        )
        .filter(PackingList.group_key == key)
        .first()
    )


def _packed(rec: PackingList) -> dict[int, int]:
    """จำนวนที่ลงกล่องแล้ว ต่อ packing_list_items.id"""
    packed: dict[int, int] = {}
    for box in rec.boxes:
        for content in box.contents:
            packed[content.list_item_id] = packed.get(content.list_item_id, 0) + content.qty
    return packed


def _view(rec: PackingList, builder: LineBuilder) -> dict:
    """ข้อมูลทั้งใบในรูปแบบที่หน้าเว็บใช้ (lines / boxes เหมือนเดิม)"""
    packed = _packed(rec)
    lines, by_list_item = [], {}
    for li in rec.items:
        line = builder.line(li.order)
        line["packed"] = min(packed.get(li.id, 0), li.order.order_qty or 0)
        lines.append(line)
        by_list_item[li.id] = line

    boxes = []
    for box in rec.boxes:
        items = []
        for content in box.contents:
            ln = by_list_item[content.list_item_id]
            items.append({
                "itemKey": ln["itemKey"], "itemPlan": ln["itemPlan"], "poNo": ln["poNo"], "partNo": ln["partNo"],
                "customerPartNo": ln["customerPartNo"], "haierPartNo": ln["haierPartNo"],
                "description": ln["description"], "qty": _num(content.qty),
            })
        boxes.append({
            "id": f"box-{box.box_no}", "boxNo": box.box_no, "items": items, "cartonCount": box.cartons,
            "width": _measure_out(box.width), "length": _measure_out(box.length), "height": _measure_out(box.height),
            "netWeight": _measure_out(box.net_weight), "grossWeight": _measure_out(box.gross_weight),
        })
    return {"lines": lines, "boxes": boxes}


def _measure_out(value):
    return "" if value is None else str(_num(value))


def _is_combo(rec_key: str) -> bool:
    return rec_key.startswith("combo__")


def _summary(rec: PackingList, view: dict) -> dict:
    lines = view["lines"]
    combo = _is_combo(rec.group_key)
    parts = {}
    if combo:
        for ln in lines:
            part = parts.setdefault((ln["poNo"], ln["so"], ln["week"]), {"poNo": ln["poNo"], "so": ln["so"], "week": ln["week"], "packed": 0, "pending": 0})
            part["packed"] += ln["packed"]
            part["pending"] += ln["pending"]
    return {
        "key": rec.group_key,
        "members": sorted({sub_key(ln) for ln in lines}) if combo else None,
        "parts": list(parts.values()) if combo else None,
        "status": rec.status,
        "priceStatus": rec.price_status,
        "boxCount": sum(1 for b in view["boxes"] if b["items"]),
        "packedQty": sum(ln["packed"] for ln in lines),
        "totalQty": sum(ln["pending"] for ln in lines),
        "savedAt": _iso(rec.saved_at),
        "updatedBy": _person(rec.saved_by, rec.saver),
        "confirmedAt": _iso(rec.confirmed_at),
        "confirmedBy": _person(rec.confirmed_by, rec.confirmer),
        # ใคร/เมื่อไหร่ ของราคา (หน้าต่าง Status detail)
        "priceAt": _iso(rec.price_confirmed_at or rec.price_saved_at),
        "priceBy": _person(rec.price_confirmed_by, rec.price_confirmer) if rec.price_confirmed_at else _person(rec.price_saved_by, rec.price_saver),
        "invoiceNo": rec.invoice_no,
        "shipDate": rec.ship_date.isoformat() if rec.ship_date else None,
        "shipMethod": rec.ship_method,
    }


def _detail(rec: PackingList, builder: LineBuilder) -> dict:
    view = _view(rec, builder)
    return {**_summary(rec, view), **header_of(view["lines"]), **view}


def _out(db: Session, key: str) -> dict:
    db.expire_all()
    return _detail(_load(db, key), LineBuilder(db))


# ---------- ตรวจข้อมูลที่ส่งมา ----------
def _resolve(db: Session, body: PackingBody):
    """คืน ({order_id: Order}, {order_id: จำนวนที่ลงกล่อง}) หลังตรวจทุกอย่าง"""
    ids = [_item_id(ln.itemKey) for ln in body.lines]
    if len(set(ids)) != len(ids):
        raise HTTPException(400, "The same item appears twice in this packing list")
    items = {i.id: i for i in db.query(Order).filter(Order.id.in_(ids))} if ids else {}
    if len(items) != len(ids):
        raise HTTPException(409, "Some items no longer exist. Refresh the page and try again")

    packed: dict[int, int] = {}
    box_nos = set()
    for box in body.boxes:
        if box.boxNo in box_nos or not 1 <= box.boxNo <= MAX_SMALLINT:
            raise HTTPException(400, f"Box number {box.boxNo} is invalid or used twice")
        box_nos.add(box.boxNo)
        if box.cartonCount < 1:
            raise HTTPException(400, f"Box {box.boxNo}: carton count must be at least 1")
        if box.cartonCount > MAX_SMALLINT:
            raise HTTPException(400, f"Box {box.boxNo}: carton count is too large")
        seen = set()
        for it in box.items:
            item_id = _item_id(it.itemKey)
            item = items.get(item_id)
            if item is None:
                raise HTTPException(400, f"Box {box.boxNo}: an item is not in this packing list")
            name = item.material_code or f"item {item.item_no}"
            if item_id in seen:
                raise HTTPException(400, f"Box {box.boxNo}: {name} appears twice")
            seen.add(item_id)
            if it.qty <= 0 or int(it.qty) != it.qty:
                raise HTTPException(400, f"Box {box.boxNo}: quantity of {name} must be a whole number above 0")
            if it.qty % box.cartonCount:
                raise HTTPException(400, f"Box {box.boxNo}: {it.qty:g} pcs of {name} cannot split evenly into {box.cartonCount} cartons")
            packed[item_id] = packed.get(item_id, 0) + int(it.qty)

    for item_id, qty in packed.items():
        item = items[item_id]
        ordered = item.order_qty or 0
        if qty > ordered:
            raise HTTPException(
                400,
                f"{item.material_code}: packed {_num(qty)} pcs but only {_num(ordered)} pcs were ordered. Reduce the quantity in the boxes",
            )
    return items, packed


def _check_complete(body: PackingBody, items: dict, packed: dict) -> None:
    if not packed:
        raise HTTPException(400, "No items in the boxes. Cannot confirm")
    for box in body.boxes:
        if not box.items:
            continue
        values = [_measure(getattr(box, f), f, box.boxNo) for f in ("width", "length", "height", "netWeight", "grossWeight")]
        if any(v is None or v <= 0 for v in values):
            raise HTTPException(400, f"Box {box.boxNo}: fill in size (W × L × H) and net / gross weight")
        if values[4] < values[3]:
            raise HTTPException(400, f"Box {box.boxNo}: gross weight must not be less than net weight")
    short = [i for i, item in items.items() if (item.order_qty or 0) > 0 and packed.get(i, 0) < item.order_qty]
    if short:
        raise HTTPException(400, f"{len(short)} item(s) are not fully packed yet. Pack every item before issuing the packing list")


def _check_combo(body: PackingBody, items: dict, builder: LineBuilder) -> None:
    if body.members is None and not _is_combo(body.key):
        return
    lines = [builder.line(item) for item in items.values()]
    if len({sub_key(ln) for ln in lines}) < 2:
        raise HTTPException(400, "Select at least 2 SOs to pack together")


# ---------- เขียนลงฐานข้อมูล ----------
def _write(db: Session, rec: PackingList, body: PackingBody, items: dict, user: User) -> None:
    """แทนที่รายการ/กล่องของใบด้วยข้อมูลที่ส่งมา (ราคาและค่าก่อนยืนยันของรายการเดิมคงไว้)"""
    with db.no_autoflush:  # เขียนทีเดียวตอน _flush (ข้อผิดพลาดของ DB จะได้แปลเป็นข้อความที่อ่านเข้าใจ)
        existing = {li.order_id: li for li in rec.items}
        for order_id, li in existing.items():
            if order_id not in items:
                rec.items.remove(li)
        for order_id in items:
            if order_id not in existing:
                rec.items.append(PackingListItem(order_id=order_id))
        rec.boxes.clear()
    _flush(db, "save the packing list")  # ลบกล่องเดิม/รายการที่เอาออก + ได้ id ของรายการใหม่

    list_item = {li.order_id: li for li in rec.items}
    order = {_item_id(ln.itemKey): position for position, ln in enumerate(body.lines)}
    for li in rec.items:
        li.position = order[li.order_id]
    for box in sorted(body.boxes, key=lambda b: b.boxNo):
        record = PackingBox(
            box_no=box.boxNo, cartons=box.cartonCount,
            width=_measure(box.width, "width", box.boxNo), length=_measure(box.length, "length", box.boxNo),
            height=_measure(box.height, "height", box.boxNo),
            net_weight=_measure(box.netWeight, "net weight", box.boxNo),
            gross_weight=_measure(box.grossWeight, "gross weight", box.boxNo),
        )
        for position, it in enumerate(box.items):
            li = list_item[_item_id(it.itemKey)]
            record.contents.append(PackingBoxItem(
                list_item_id=li.id, packing_list_id=rec.id, qty=int(it.qty), position=position,
            ))
        rec.boxes.append(record)

    rec.saved_by = user.user_id
    rec.saved_at = rec.updated_at = _now()


def _conflict(db: Session, error: IntegrityError, what: str) -> HTTPException:
    db.rollback()
    if "uq_packing_list_items_order" in str(error.orig):
        return HTTPException(409, "Some items are already in another packing list. Refresh the page and select again")
    if "packing_lists_group_key" in str(error.orig):
        return HTTPException(409, "This packing list was just created by someone else. Refresh the page")
    logger.exception("Unable to %s", what)
    return HTTPException(409, f"Unable to {what}: the data changed. Refresh the page and try again")


def _flush(db: Session, what: str) -> None:
    try:
        db.flush()
    except IntegrityError as error:
        raise _conflict(db, error, what)


def _commit(db: Session, what: str) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        raise _conflict(db, error, what)


def _xlsx(rec: PackingList, view: dict, with_prices: bool = False, mode: str = "normal") -> Response:
    prices = None
    if with_prices:
        prices = {str(li.order_id): float(li.unit_price) for li in rec.items if li.unit_price is not None}
    header = header_of(view["lines"])
    content = build_packing_list_xlsx({
        "mode": mode,
        "prices": prices,
        "customer": header["customer"],
        "po_no": header["poNo"],
        "week": header["week"],
        "saved_at": _iso(rec.confirmed_at or rec.saved_at),
        "updated_by_name": rec.saver.full_name if rec.saver else None,
        "updated_by_id": rec.saved_by,
        "checked_by_name": (rec.confirmer or rec.saver).full_name if (rec.confirmer or rec.saver) else None,
        "boxes": view["boxes"],
        "lines": view["lines"],
    })
    # ใบรวมหลาย PO: ชื่อไฟล์ใช้ PO แรก + จำนวนที่เหลือ (ใส่ครบจะยาวจนโดนตัด)
    pos = sorted({str(ln["poNo"]).strip() for ln in view["lines"]})
    po_label = f"{pos[0]} +{len(pos) - 1}PO" if len(pos) > 1 else header["poNo"]
    filename = safe_packing_filename(po_label, header["week"], "ByBox" if mode == "per_box" else None)
    return Response(
        content=content,
        media_type=XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


# ---------- Packing List ----------
# สถานะของทุกใบ (ใช้แสดงในตารางหน้า Packing)
@router.get("/")
def list_packing(db: Session = Depends(get_db)):
    builder = LineBuilder(db)
    records = (
        db.query(PackingList)
        .options(
            selectinload(PackingList.items).joinedload(PackingListItem.order),
            selectinload(PackingList.boxes).selectinload(PackingBox.contents),
        )
        .order_by(PackingList.id)
        .all()
    )
    return [_summary(rec, _view(rec, builder)) for rec in records]


@router.get("/record")
def get_packing(key: str = Query(min_length=1), db: Session = Depends(get_db)):
    rec = _load(db, key)
    if not rec:
        raise HTTPException(404, "No saved record for this purchase order")
    return _detail(rec, LineBuilder(db))


# บันทึกร่าง (ยังไม่ยืนยัน) แก้ไขได้เรื่อยๆ
@router.put("/record")
def save_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(require_roles(*PACK_ROLES))):
    rec = _load(db, body.key)
    if rec and rec.status == "confirmed":
        raise HTTPException(409, "This list is already confirmed and cannot be edited. Click \"Unconfirm\" first to edit it")

    items, packed = _resolve(db, body)

    # ไม่มีของในกล่องเลย = ล้างใบทิ้ง กลับเป็น "ยังไม่ได้ทำ" (รายการกลับไปให้ใบอื่นใช้ได้)
    if not packed:
        if rec:
            # ลบด้วยคำสั่งเดียว รายการ/กล่องในใบลบตาม (ON DELETE CASCADE)
            db.query(PackingList).filter(PackingList.id == rec.id).delete(synchronize_session=False)
            db.commit()
        return {"key": body.key, "status": "none", "boxCount": 0, "packedQty": 0, "totalQty": 0,
                "savedAt": None, "updatedBy": None, "confirmedAt": None, "confirmedBy": None,
                "boxes": [], "lines": []}

    _check_combo(body, items, LineBuilder(db))
    if not rec:
        rec = PackingList(group_key=body.key, status="draft")
        db.add(rec)
    _write(db, rec, body, items, user)
    _commit(db, "save the packing list")
    return _out(db, body.key)


# ยืนยัน: ล็อกใบ  Finshed ของแต่ละรายการ = จำนวนในกล่อง (คำนวณจากใบที่ยืนยัน)
@router.post("/confirm")
def confirm_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(require_roles(*PACK_ROLES))):
    rec = _load(db, body.key)
    if rec and rec.status == "confirmed":
        raise HTTPException(409, "This list is already confirmed")

    items, packed = _resolve(db, body)
    _check_complete(body, items, packed)
    _check_combo(body, items, LineBuilder(db))

    if not rec:
        rec = PackingList(group_key=body.key)
        db.add(rec)
    _write(db, rec, body, items, user)

    rec.status = "confirmed"
    rec.confirmed_at = rec.saved_at
    rec.confirmed_by = user.user_id
    _commit(db, "confirm the packing list")
    return _out(db, body.key)


# ยกเลิกการยืนยัน: กลับเป็นร่างให้แก้ไขได้ (Finshed กลับเป็นค่าเดิมเองเพราะคำนวณจากใบที่ยืนยันเท่านั้น)
@router.post("/reopen")
def reopen_packing(body: KeyBody, db: Session = Depends(get_db), user: User = Depends(require_roles(*PACK_ROLES))):
    rec = _load(db, body.key)
    if not rec:
        raise HTTPException(404, "Packing list not found")
    if rec.status != "confirmed":
        raise HTTPException(409, "This list has not been confirmed")
    if rec.price_status == "confirmed":
        raise HTTPException(409, "The price of this list is confirmed. Reopen the price first")

    rec.status = "draft"
    rec.confirmed_at = None
    rec.confirmed_by = None
    rec.updated_at = _now()
    _commit(db, "reopen the packing list")
    return _out(db, body.key)


# ดาวน์โหลดไฟล์ Packing List (.xlsx) จากข้อมูลที่บันทึกไว้ (mode="normal" = ตารางรวม, mode="per_box" = แยกตารางแต่ละกล่อง)
@router.get("/export")
def export_packing(
    key: str = Query(min_length=1),
    mode: str = Query(default="normal"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if mode not in ("normal", "per_box"):
        raise HTTPException(400, "Invalid export mode")
    rec = _load(db, key)
    if not rec:
        raise HTTPException(404, "No saved record for this purchase order")
    # จุดดาวน์โหลดเดียว: ยืนยันราคาแล้ว = มีราคาในไฟล์ (เฉพาะคนที่มีสิทธิ์เห็นราคา)
    with_prices = rec.price_status == "confirmed" and _can_price(user)
    return _xlsx(rec, _view(rec, LineBuilder(db)), with_prices=with_prices, mode=mode)


# ---------- ราคา (ทำได้หลังยืนยันใบแพ็คแล้ว) ----------
def _can_price(user: User) -> bool:
    return user.role in ("superadmin", "admin", "sales")


def require_price(user: User = Depends(get_current_user)) -> User:
    if not _can_price(user):
        raise HTTPException(403, "Only Sales and Admin can work with prices")
    return user


def _price_record(db: Session, key: str) -> PackingList:
    rec = _load(db, key)
    if not rec or rec.status != "confirmed":
        raise HTTPException(409, "Confirm the packing list first, then set the price")
    return rec


def _price_out(db: Session, key: str) -> dict:
    db.expire_all()
    rec = _load(db, key)
    view = _view(rec, LineBuilder(db))
    price = None
    if rec.price_status:
        price = {
            "prices": {str(li.order_id): float(li.unit_price) for li in rec.items if li.unit_price is not None},
            "status": rec.price_status,
            "savedAt": _iso(rec.price_saved_at),
            "savedBy": _person(rec.price_saved_by, rec.price_saver),
            "confirmedAt": _iso(rec.price_confirmed_at),
            "confirmedBy": _person(rec.price_confirmed_by, rec.price_confirmer),
            # ส่งแล้ว = ราคาล็อกถาวร (ออก Invoice ไปแล้ว)
            "shipped": rec.ship_date is not None,
        }
    return {"lines": view["lines"], "boxes": view["boxes"], "price": price}


def _apply_prices(rec: PackingList, body: PriceBody, user: User) -> None:
    if rec.price_status == "confirmed":
        raise HTTPException(409, "This price is already confirmed. Reopen it first")
    if any(not 0 <= v < 1e10 for v in body.prices.values()):
        raise HTTPException(400, "Price must be 0 or more")
    for li in rec.items:
        value = body.prices.get(str(li.order_id))
        li.unit_price = None if value is None else Decimal(str(value)).quantize(Decimal("0.0001"))
    rec.price_status = "draft"
    rec.price_saved_at = rec.updated_at = _now()
    rec.price_saved_by = user.user_id


@router.get("/price")
def get_price(key: str = Query(min_length=1), db: Session = Depends(get_db), user: User = Depends(require_price)):
    _price_record(db, key)
    return _price_out(db, key)


@router.put("/price")
def save_price(body: PriceBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, body.key)
    _apply_prices(rec, body, user)
    _commit(db, "save the price")
    return _price_out(db, body.key)


@router.post("/price/confirm")
def confirm_price(body: PriceBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, body.key)
    _apply_prices(rec, body, user)
    packed = _packed(rec)
    missing = [li for li in rec.items if packed.get(li.id) and li.unit_price is None]
    if missing:
        db.rollback()
        raise HTTPException(400, f"{len(missing)} item(s) have no price yet")
    rec.price_status = "confirmed"
    rec.price_confirmed_at = rec.price_saved_at
    rec.price_confirmed_by = user.user_id
    _commit(db, "confirm the price")
    return _price_out(db, body.key)


@router.post("/price/reopen")
def reopen_price(body: KeyBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _price_record(db, body.key)
    if rec.price_status != "confirmed":
        raise HTTPException(409, "This price has not been confirmed")
    if rec.ship_date is not None:
        raise HTTPException(409, "This packing list has already been shipped. The price can no longer be changed")
    rec.price_status = "draft"
    rec.price_confirmed_at = None
    rec.price_confirmed_by = None
    rec.updated_at = _now()
    _commit(db, "reopen the price")
    return _price_out(db, body.key)


# ---------- ข้อมูลการจัดส่ง (Sales/Admin กรอกหลังยืนยันราคาแล้ว) ----------
@router.put("/shipment")
def save_shipment(body: ShipmentBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _load(db, body.key)
    if not rec or rec.price_status != "confirmed":
        raise HTTPException(409, "Confirm the price first, then enter the shipment details")
    invoice_no, ship_method = body.invoiceNo.strip(), body.shipMethod.strip()
    if not invoice_no or not ship_method:
        raise HTTPException(400, "Enter the invoice number and the shipping method")
    rec.invoice_no = invoice_no
    rec.ship_date = body.shipDate
    rec.ship_method = ship_method
    rec.ship_saved_at = rec.updated_at = _now()
    rec.ship_saved_by = user.user_id
    _commit(db, "save the shipment details")
    return _out(db, body.key)


# ยกเลิกการส่ง: ล้างข้อมูลการจัดส่ง ใบกลับไปแท็บ Not Shipped / Priced และ Reopen ราคาได้อีก
@router.post("/shipment/cancel")
def cancel_shipment(body: KeyBody, db: Session = Depends(get_db), user: User = Depends(require_price)):
    rec = _load(db, body.key)
    if not rec or rec.ship_date is None:
        raise HTTPException(409, "This packing list has not been shipped")
    rec.invoice_no = rec.ship_date = rec.ship_method = None
    rec.ship_saved_at = None
    rec.ship_saved_by = None
    rec.updated_at = _now()
    _commit(db, "cancel the shipment")
    return _out(db, body.key)
