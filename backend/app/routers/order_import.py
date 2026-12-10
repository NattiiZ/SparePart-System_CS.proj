"""นำเข้าไฟล์ติดตามออเดอร์ เก็บทุกคอลัมน์ลงฐานข้อมูล (preview -> เลือก -> commit / cancel)

สิทธิ์ใช้เท่ากับ /files/upload คือต้อง login เท่านั้น (ยังไม่แยกตามตำแหน่ง)
"""
import logging
from datetime import date

from fastapi import APIRouter, Depends, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import inspect
from sqlalchemy.orm import Session, object_session

from app.core.auth import get_current_user
from app.database.connection import get_db
from app.models.order_import import ImportBatch, ImportRow, ItemHistory, OrderItem, SheetColumn
from app.models.uploaded_file import UploadedFile
from app.models.user import User
from app.services import order_import as service
from app.services.excel_service import set_cells
from app.services.file_service import open_stored_file, remove_stored_file, save_excel_file
from app.services.order_import import ImportProblem
from app.services.order_reader import ReaderError, read_orders
from app.services.order_sync import tables_ready


logger = logging.getLogger(__name__)

REQUIRED_TABLES = (
    ImportBatch.__tablename__, SheetColumn.__tablename__, OrderItem.__tablename__,
    ImportRow.__tablename__, ItemHistory.__tablename__,
)

_tables_ready = False


def require_tables(db: Session = Depends(get_db)):
    """ตารางชุดนี้ต้องให้ผู้ดูแลสร้างด้วย sql/4_add_order_import.sql (user ของระบบสร้างตารางเองไม่ได้)"""
    if not tables_ready(db):
        raise HTTPException(
            503,
            "Order import tables are missing or outdated. Ask an administrator to run sql/4_reset_order_import_tables.sql first"
        )


router = APIRouter(
    prefix="/imports",
    tags=["Order import"],
    dependencies=[Depends(get_current_user), Depends(require_tables)]
)


def _batch_detail(batch: ImportBatch) -> dict:
    summary = dict(batch.summary or {})
    # รายชื่อคอลัมน์ยาวและไม่จำเป็นในหน้าสรุป ดูได้จาก /imports/sheet
    summary["sheets"] = [
        {k: v for k, v in sheet.items() if k != "columns"} | {"column_count": len(sheet.get("columns", []))}
        for sheet in summary.get("sheets", [])
    ]
    return {
        "id": batch.id,
        "file_id": batch.file_id,
        "filename": batch.original_filename,
        "lot_year": batch.lot_year,
        "lot_week": batch.lot_week,
        "state": batch.state,
        "blocked": batch.blocked,
        "summary": summary,
        "uploaded_by": {"id": batch.uploaded_by_id, "name": batch.uploaded_by_name},
        "created_at": batch.created_at.isoformat() if batch.created_at else None,
        "committed_at": batch.committed_at.isoformat() if batch.committed_at else None,
    }


def _get_batch(db: Session, batch_id: int) -> ImportBatch:
    batch = db.get(ImportBatch, batch_id)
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
@router.post("/preview")
async def preview_import(
    file: UploadFile,
    lot_year: int | None = Form(default=None),
    lot_week: int | None = Form(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    today = date.today().isocalendar()
    year = lot_year or today.year
    week = lot_week or today.week

    if not 1 <= week <= 53:
        raise HTTPException(400, "Cut-off week must be between 1 and 53")

    file_data = None

    try:
        file_data = await save_excel_file(file)

        uploader_id, uploader_name = user.user_id, user.full_name
        db.rollback()  # ปิดธุรกรรมที่ค้างจากขั้นตอนยืนยันตัวตน ก่อนอ่านไฟล์ที่ช้า (กัน idle-in-transaction timeout)

        with open_stored_file(file_data["stored_filename"]) as path:
            digest = service.file_sha256(path)
            parsed = read_orders(path)
            duplicate = service.find_committed_by_hash(db, digest)
            if duplicate:
                raise ImportProblem(
                    f"This file has already been uploaded and saved (week {duplicate.lot_year}-W{duplicate.lot_week:02d}, "
                    f"{duplicate.committed_at.astimezone():%d/%m/%Y %H:%M})",
                    409,
                )

            # ยังไม่สร้างแถวใน uploaded_files: หน้าเว็บใช้ไฟล์ล่าสุดในรายการนั้นเป็นข้อมูลปัจจุบัน
            # ไฟล์ที่ยังไม่ยืนยันหรือถูกยกเลิกจึงต้องไม่ไปปรากฏที่นั่น (สร้างตอนบันทึกจริง)
            batch = ImportBatch(
                stored_filename=file_data["stored_filename"],
                original_filename=file_data["original_filename"],
                file_size=file_data["file_size"],
                content_type=file_data["content_type"],
                lot_year=year, lot_week=week, state="pending",
                file_hash=digest, uploaded_by_id=uploader_id, uploaded_by_name=uploader_name,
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
    query = db.query(ImportBatch).order_by(ImportBatch.id.desc())
    if state:
        query = query.filter(ImportBatch.state == state)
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
    _get_batch(db, batch_id)

    query = db.query(ImportRow).filter(ImportRow.batch_id == batch_id)
    if result:
        query = query.filter(ImportRow.result == result)
    if source:
        query = query.filter(ImportRow.source == source)

    total = query.count()
    rows = query.order_by(ImportRow.source, ImportRow.item_no, ImportRow.id).offset(offset).limit(limit).all()

    items = {}
    for source, year in {(r.source, r.plan_year) for r in rows if r.result in ("conflict", "missing")}:
        wanted = [r.item_no for r in rows if (r.source, r.plan_year) == (source, year)]
        for item in db.query(OrderItem).filter(
            OrderItem.source == source, OrderItem.plan_year == year, OrderItem.item_no.in_(wanted)
        ):
            items[(source, year, item.item_no)] = item

    def system(row):
        item = items.get((row.source, row.plan_year, row.item_no))
        if item is None:
            return None
        return {"sales_doc": item.sales_doc, "material_code": item.material_code,
                "finished_qty": float(item.finished_qty or 0)}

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
                "plan_year": r.plan_year,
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

    if batch.state != "pending":
        raise HTTPException(409, "This import batch has already been saved or cancelled")
    if not batch.stored_filename:
        raise HTTPException(404, "File for this import batch not found")

    try:
        batch_id = batch.id
        db.rollback()  # ปิดธุรกรรมที่ค้าง ก่อนอ่านไฟล์ที่ช้า (กัน idle-in-transaction timeout)
        with open_stored_file(batch.stored_filename) as path:
            parsed = read_orders(path)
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


def _write_back(path):
    def write(batch, patches):
        sheets = {
            (s["source"], s["plan_year"]): (s["sheet"], {c["key"]: c["position"] for c in s["columns"]})
            for s in batch.summary["sheets"]
        }
        changes = []
        for source, year, row_no, key, value in patches:
            sheet, columns = sheets[(source, year)]
            if key in columns:
                changes.append((sheet, row_no, columns[key], value))
        set_cells(path, changes)
        batch.file_size = path.stat().st_size
        db_file = batch.file_id
        if db_file:
            object_session(batch).get(UploadedFile, db_file).file_size = batch.file_size

    return write


# 8. บันทึกจริง (ธุรกรรมเดียว + อ่านกลับตรวจ)
@router.post("/{batch_id}/commit")
def commit_batch(
    batch_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    body: CommitBody | None = None,
):
    user_id, user_name = user.user_id, user.full_name
    choices = None if body is None else {
        "bulk": body.bulk,
        "rows": {r.id: {"action": r.action, "values": r.values} for r in body.rows},
    }

    try:
        if choices is None:
            applied = service.commit(db, batch_id, user_id, user_name)
        else:
            stored = _get_batch(db, batch_id).stored_filename
            if not stored:
                raise ImportProblem("This upload was already saved or cancelled", 409)
            db.rollback()  # ดาวน์โหลดไฟล์ (อาจช้า) ต้องอยู่นอกธุรกรรม
            with open_stored_file(stored, write=True) as path:
                applied = service.commit(db, batch_id, user_id, user_name, choices, _write_back(path))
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

    # ยกเลิก = ไม่ได้ขึ้นรายการไฟล์ และไม่มีรอบไหนใช้ต่อ ลบไฟล์ใน storage ทิ้ง
    if stored:
        try:
            remove_stored_file(stored)
        except Exception:
            logger.warning("Unable to remove stored file of cancelled import %s", batch_id)

    return {"id": batch_id, "state": "cancelled"}
