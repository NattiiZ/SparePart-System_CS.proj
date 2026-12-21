"""นำเข้าไฟล์ order ลงฐานข้อมูล (preview -> เลือก -> commit / cancel)  สิทธิ์ตาม FILE_ROLES"""
import logging
import threading
from datetime import date

from fastapi import APIRouter, Depends, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, require_roles
from app.core.config import FILE_ROLES
from app.database.connection import get_db
from app.models.order_import import Import, ImportRow, Order, week_start
from app.models.user import User
from app.services.orders import importer as service
from app.services.files.storage import open_stored_file, remove_stored_file, save_excel_file
from app.services.orders.importer import ImportProblem
from app.services.orders.reader import ReaderError, read_orders


logger = logging.getLogger(__name__)

# อ่านไฟล์ Excel ทีละไฟล์ (กิน RAM/CPU มาก) คนที่รอไม่ได้ถือ connection ของ DB ไว้
_read_lock = threading.Lock()

router = APIRouter(
    prefix="/imports",
    tags=["Order import"],
    dependencies=[Depends(require_roles(*FILE_ROLES))]
)


def _batch_detail(imp: Import) -> dict:
    return {
        "id": imp.id,
        "file_id": imp.id,
        "filename": imp.original_filename,
        "plan_year": imp.plan_year,
        "lot_year": imp.lot_year,
        "lot_week": imp.lot_week,
        "state": imp.status,
        "blocked": imp.blocked,
        "summary": imp.summary or {},
        "uploaded_by": {"id": imp.uploaded_by, "name": imp.uploader.full_name if imp.uploader else None},
        "created_at": imp.uploaded_at.isoformat() if imp.uploaded_at else None,
        "committed_at": imp.committed_at.isoformat() if imp.committed_at else None,
    }


def _get_batch(db: Session, batch_id: int) -> Import:
    batch = db.get(Import, batch_id)
    if not batch:
        raise HTTPException(404, "Import batch not found")
    return batch


def _fail(error: Exception):
    if isinstance(error, ImportProblem):
        return HTTPException(error.status_code, str(error))
    if isinstance(error, ReaderError):
        return HTTPException(400, {"message": "The file cannot be imported", "errors": error.messages})
    return None


# 1. อัปไฟล์ + พักผลเปรียบเทียบ (ยังไม่แตะข้อมูลจริง)
# ต้องเป็น def ธรรมดา (FastAPI รันใน thread) ถ้าเป็น async งานอ่านไฟล์/DB จะทำให้ทั้งระบบค้าง
@router.post("/preview")
def preview_import(
    file: UploadFile,
    lot_year: int | None = Form(default=None),
    lot_week: int | None = Form(default=None),
    plan_year: int | None = Form(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    today = date.today().isocalendar()
    plan_year = plan_year or date.today().year
    if not 2000 <= plan_year <= 2100:
        raise HTTPException(400, "Plan year must be between 2000 and 2100")
    year = lot_year or today.year
    week = lot_week or today.week

    try:
        cutoff = week_start(year, week)
    except ValueError:
        raise HTTPException(400, f"Cut-off week {year}-W{week:02d} does not exist")

    file_data = None

    try:
        file_data = save_excel_file(file)

        uploader_id = user.user_id
        db.rollback()  # ปิดธุรกรรมที่ค้างจากขั้นตอนยืนยันตัวตน ก่อนอ่านไฟล์ที่ช้า (กัน idle-in-transaction timeout)

        with _read_lock, open_stored_file(file_data["stored_filename"]) as path:
            digest = service.file_sha256(path)
            parsed = read_orders(path, plan_year)
            duplicate = service.find_committed_by_hash(db, digest)
            if duplicate:
                raise ImportProblem(
                    f"This file has already been uploaded and saved (week {duplicate.lot_year}-W{duplicate.lot_week:02d}, "
                    f"{duplicate.committed_at.astimezone():%d/%m/%Y %H:%M})",
                    409,
                )

            # หน้า Files แสดงเฉพาะไฟล์ที่ committed แล้ว ไฟล์ที่รอยืนยัน/ยกเลิกจึงไม่ขึ้นที่นั่น
            batch = Import(
                **file_data, sha256=digest, plan_year=plan_year, cutoff_week=cutoff,
                status="pending", uploaded_by=uploader_id,
            )
            db.add(batch)
            db.flush()

            service.stage(db, batch, path, parsed)

        db.commit()
        db.refresh(batch)
        return _batch_detail(batch)

    except ValueError as error:
        db.rollback()
        if file_data:
            remove_stored_file(file_data["stored_filename"])
        raise HTTPException(400, str(error))

    except (ImportProblem, ReaderError) as error:
        db.rollback()
        if file_data:
            remove_stored_file(file_data["stored_filename"])
        raise _fail(error)

    except Exception:
        db.rollback()
        if file_data:
            remove_stored_file(file_data["stored_filename"])
        logger.exception("Unable to preview import")
        raise HTTPException(500, "Unable to preview import")


# 2. ดูข้อมูลที่เก็บไว้ เหมือน Excel (ต้องอยู่ก่อน /{batch_id})
@router.get("/sheet")
def view_sheet(
    source: str = Query(pattern="^(DOOR|SP)$"),
    year: int = Query(ge=2000, le=2100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=5000),
    hidden: bool = True,
    db: Session = Depends(get_db),
):
    return service.sheet_view(db, source, year, offset, limit, include_hidden=hidden)


# 3. รายการรอบที่เคยอัป
@router.get("/")
def list_batches(state: str | None = None, db: Session = Depends(get_db)):
    query = db.query(Import).order_by(Import.id.desc())
    if state:
        query = query.filter(Import.status == state)
    return [_batch_detail(b) for b in query.limit(200).all()]


# 4. สรุปของรอบหนึ่ง
@router.get("/{batch_id}")
def get_batch(batch_id: int, db: Session = Depends(get_db)):
    return _batch_detail(_get_batch(db, batch_id))


# 5. รายการที่พักไว้ แยกตามผล (new / same / changed / conflict / error / missing)
@router.get("/{batch_id}/rows")
def get_rows(
    batch_id: int,
    result: str | None = None,
    source: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=2000),
    db: Session = Depends(get_db),
):
    year = _get_batch(db, batch_id).plan_year

    query = db.query(ImportRow).filter(ImportRow.import_id == batch_id)
    if result:
        query = query.filter(ImportRow.result == result)
    if source:
        query = query.filter(ImportRow.source == source)

    total = query.count()
    rows = query.order_by(ImportRow.source, ImportRow.item_no, ImportRow.id).offset(offset).limit(limit).all()

    items = {}
    for source in {r.source for r in rows if r.result in ("conflict", "missing")}:
        wanted = [r.item_no for r in rows if r.source == source and r.result in ("conflict", "missing")]
        for item in db.query(Order).filter(Order.source == source, Order.plan_year == year, Order.item_no.in_(wanted)):
            items[(source, item.item_no)] = item
    finished = service.finished_of(db, [item.id for item in items.values()])

    def system(row):
        item = items.get((row.source, row.item_no))
        if item is None:
            return None
        return {"sales_doc": item.sales_doc, "material_code": item.material_code,
                "finished_qty": finished.get(item.id, 0)}

    def label(row):
        data = row.data or {}
        return {
            name: service.display_cell(data.get(key))
            for name, key in (
                ("sales_doc", "Sales Document"), ("material_code", "Material Code"),
                ("material_desc", "Material Description"), ("week", "WEEK"),
            )
        }

    return {
        "total": total,
        "rows": [
            {
                "id": r.id,
                "source": r.source,
                "plan_year": year,
                "item_no": r.item_no,
                "row_no": r.row_no,
                "result": r.result,
                "decision": r.decision,
                "diff": (
                    {k: [service.display_cell(v[0]), service.display_cell(v[1]), v[2]] for k, v in r.diff.items()}
                    if r.result in ("changed", "conflict") and r.diff else r.diff
                ),
                "system": system(r),
                "messages": r.messages or [],
                "label": label(r),
            }
            for r in rows
        ],
    }


class RowDecision(BaseModel):
    id: int
    decision: str


class DecisionBody(BaseModel):
    all_changed: str | None = None
    rows: list[RowDecision] = Field(default_factory=list)


# 6. เลือกว่าช่องที่ทับค่าเดิมจะใช้ค่าใหม่ (apply) หรือคงเดิม (keep)
@router.put("/{batch_id}/decisions")
def put_decisions(batch_id: int, body: DecisionBody, db: Session = Depends(get_db)):
    batch = _get_batch(db, batch_id)

    try:
        touched = service.set_decisions(
            db, batch, body.all_changed, [r.model_dump() for r in body.rows]
        )
    except ImportProblem as error:
        raise _fail(error)

    return {"updated": touched}


# 7. เทียบใหม่กับข้อมูลล่าสุดในระบบ (ใช้เมื่อ commit แล้วแจ้งว่าข้อมูลเปลี่ยนระหว่างรอ)
@router.post("/{batch_id}/refresh")
def refresh_batch(batch_id: int, db: Session = Depends(get_db)):
    batch = _get_batch(db, batch_id)

    if batch.status != "pending":
        raise HTTPException(409, "This import has already been saved or cancelled")

    try:
        batch_id, stored, plan_year = batch.id, batch.stored_filename, batch.plan_year
        db.rollback()  # ปิดธุรกรรมที่ค้าง ก่อนอ่านไฟล์ที่ช้า (กัน idle-in-transaction timeout)
        with open_stored_file(stored) as path:
            parsed = read_orders(path, plan_year)
            batch = _get_batch(db, batch_id)
            service.stage(db, batch, path, parsed)
        db.commit()
    except FileNotFoundError:
        db.rollback()
        raise HTTPException(404, "Stored file not found")
    except (ImportProblem, ReaderError) as error:
        db.rollback()
        raise _fail(error)
    except Exception:
        db.rollback()
        logger.exception("Unable to refresh import %s", batch_id)
        raise HTTPException(500, "Unable to refresh import")

    db.refresh(batch)
    return _batch_detail(batch)


class RowChoice(BaseModel):
    id: int
    action: str
    values: dict[str, str | None] | None = None


class CommitBody(BaseModel):
    bulk: dict[str, str] = Field(default_factory=dict)
    rows: list[RowChoice] = Field(default_factory=list)


# 8. บันทึกจริง (ธุรกรรมเดียว + อ่านกลับตรวจ)
@router.post("/{batch_id}/commit")
def commit_batch(
    batch_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    body: CommitBody | None = None,
):
    user_id = user.user_id
    choices = None if body is None else {
        "bulk": body.bulk,
        "rows": {r.id: {"action": r.action, "values": r.values} for r in body.rows},
    }

    try:
        applied = service.commit(db, batch_id, user_id, choices)
    except HTTPException:
        raise
    except ImportProblem as error:
        raise _fail(error)
    except Exception:
        logger.exception("Unable to commit import %s", batch_id)
        raise HTTPException(500, "Unable to commit import")

    return {"applied": applied, "batch": _batch_detail(_get_batch(db, batch_id))}


# 9. ยกเลิก (ข้อมูลจริงไม่เปลี่ยน)
@router.post("/{batch_id}/cancel")
def cancel_batch(batch_id: int, db: Session = Depends(get_db)):
    batch = _get_batch(db, batch_id)

    try:
        stored = service.cancel(db, batch)
    except ImportProblem as error:
        raise _fail(error)

    # ยกเลิก = ลบรอบและแถวไฟล์แล้ว ไม่มีอะไรใช้ไฟล์นี้อีก ลบไฟล์ใน storage ทิ้ง
    if stored:
        try:
            remove_stored_file(stored)
        except Exception:
            logger.warning("Unable to remove stored file of cancelled import %s", batch_id)

    return {"id": batch_id, "state": "cancelled"}
