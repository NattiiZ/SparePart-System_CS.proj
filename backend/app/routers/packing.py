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
from app.models.uploaded_file import UploadedFile
from app.models.user import User
from app.services.excel_service import ExcelError, set_finished_quantities
from app.services.file_service import open_stored_file
from app.services.packing_export import build_packing_list_xlsx, safe_packing_filename


_table_ready = False


def require_table(db: Session = Depends(get_db)):
    """ตารางนี้ต้องให้ผู้ดูแลสร้างด้วย sql/3_add_packing_lists.sql (user ของระบบสร้างตารางเองไม่ได้)"""
    global _table_ready
    if not _table_ready:
        if not inspect(db.get_bind()).has_table(PackingList.__tablename__):
            raise HTTPException(
                503,
                "ยังไม่มีตาราง packing_lists ในฐานข้อมูล ให้ผู้ดูแลรันไฟล์ sql/3_add_packing_lists.sql ก่อน"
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


def _summary(rec: PackingList) -> dict:
    boxes = rec.boxes or []
    return {
        "key": rec.group_key,
        "status": rec.status,
        "boxCount": sum(1 for b in boxes if b.get("items")),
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
        raise HTTPException(404, "ยังไม่มีการบันทึกของใบสั่งซื้อนี้")
    return _detail(rec)


# บันทึกร่าง (ยังไม่ยืนยัน) แก้ไขได้เรื่อยๆ
@router.put("/record")
def save_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = _get(db, body.key)

    if rec and rec.status == "confirmed":
        raise HTTPException(409, "ใบนี้ยืนยันแล้ว แก้ไขไม่ได้ ถ้าต้องแก้ให้กด \"ยกเลิกการยืนยัน\" ก่อน")

    if not rec:
        rec = PackingList(group_key=body.key, status="draft", boxes=[])
        db.add(rec)

    _fill(rec, body, user)
    db.commit()
    db.refresh(rec)
    return _detail(rec)


# ยืนยัน: ล็อกใบ + ตั้งค่า Finshed ในไฟล์ Excel เป็นจำนวนที่แพ็คแล้ว (Status Packed จะเป็น Finish / Preparing ตามสูตรในไฟล์)
@router.post("/confirm")
def confirm_packing(body: PackingBody, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = _get(db, body.key)

    if rec and rec.status == "confirmed":
        raise HTTPException(409, "ใบนี้ยืนยันแล้ว")

    if not any(b.items for b in body.boxes):
        raise HTTPException(400, "ยังไม่มีสินค้าในกล่อง ยืนยันไม่ได้")

    bad = [
        i for b in body.boxes for i in b.items
        if i.qty <= 0
    ]
    if bad:
        raise HTTPException(400, "มีรายการที่จำนวนเป็น 0 ในกล่อง กรุณาตรวจสอบ")

    updates = [
        {"row": ln.row, "so": ln.so, "part": ln.haierPartNo, "value": ln.packed}
        for ln in body.lines
        if ln.row
    ]

    applied = []
    if updates:
        if not body.file_id or not body.sheet:
            raise HTTPException(400, "ไม่ทราบไฟล์/ชีตที่จะอัปเดตสถานะ")

        file = db.query(UploadedFile).filter(UploadedFile.id == body.file_id).first()
        if not file:
            raise HTTPException(404, "ไม่พบไฟล์ Excel ของใบสั่งซื้อนี้")

        try:
            with open_stored_file(file.stored_filename, write=True) as path:
                applied = set_finished_quantities(path, body.sheet, updates)
                file.file_size = path.stat().st_size
        except FileNotFoundError:
            raise HTTPException(404, "Stored file not found")
        except ExcelError as error:
            raise HTTPException(error.status_code, str(error))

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
        raise HTTPException(500, "บันทึกการยืนยันไม่สำเร็จ")

    db.refresh(rec)
    return _detail(rec)


# ยกเลิกการยืนยัน: คืนค่า Finshed ในไฟล์ Excel เป็นค่าเดิมก่อนยืนยัน แล้วกลับเป็นร่างให้แก้ไขได้
@router.post("/reopen")
def reopen_packing(body: KeyBody, db: Session = Depends(get_db)):
    rec = _get(db, body.key)
    if not rec:
        raise HTTPException(404, "ไม่พบใบนี้")
    if rec.status != "confirmed":
        raise HTTPException(409, "ใบนี้ยังไม่ได้ยืนยัน")

    applied = rec.applied or []
    if applied and rec.file_id and rec.sheet:
        file = db.query(UploadedFile).filter(UploadedFile.id == rec.file_id).first()
        if file:
            lines = {ln.get("row"): ln for ln in (rec.lines or [])}
            restore = [
                {"row": a["row"], "so": lines.get(a["row"], {}).get("so"), "part": lines.get(a["row"], {}).get("haierPartNo"), "value": a["before"]}
                for a in applied
            ]
            try:
                with open_stored_file(file.stored_filename, write=True) as path:
                    set_finished_quantities(path, rec.sheet, restore)
                    file.file_size = path.stat().st_size
            except FileNotFoundError:
                raise HTTPException(404, "Stored file not found")
            except ExcelError as error:
                raise HTTPException(error.status_code, str(error))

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
        raise HTTPException(404, "ยังไม่มีการบันทึกของใบสั่งซื้อนี้")
    return _xlsx(rec)
