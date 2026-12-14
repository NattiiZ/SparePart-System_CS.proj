# API หน้า Files: อัปโหลด / ดู / ลบ / ดาวน์โหลดไฟล์ Excel และ template

import logging
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, UploadFile, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import TEMPLATE_FILE, XLSX_MEDIA_TYPE
from app.database.connection import get_db
from app.models.order_import import ImportBatch, ImportRow, ItemHistory, OrderItem, SheetColumn
from app.models.uploaded_file import UploadedFile
from app.models.user import User
from app.services.orders.importer import ImportProblem
from app.schemas.uploaded_file import UploadedFileResponse
from app.services.files.excel import ExcelError, read_sheet
from app.services.files.storage import (save_excel_file, open_stored_file, remove_stored_file)
from app.services.orders.sync import import_on_upload, latest_import_file_id, tables_ready
from app.services.packing.list_export import build_packing_list_xlsx, safe_packing_filename
from app.routers.orders import export_response


router = APIRouter(
    prefix="/files",
    tags=["Files"],
    # ทุก endpoint ในไฟล์นี้ต้อง login
    dependencies=[Depends(get_current_user)]
)


logger = logging.getLogger(__name__)


# 1. UPLOAD FILE
@router.post("/upload", response_model=UploadedFileResponse)
async def upload_file(
    file: UploadFile,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    file_data = None

    try:
        file_data = await save_excel_file(file)

        if tables_ready(db):
            # อ่านทุกคอลัมน์เข้า DB แล้วบันทึกเลย (สร้างแถว uploaded_files ตอนบันทึกสำเร็จ)
            with open_stored_file(file_data["stored_filename"]) as path:
                new_file = import_on_upload(db, file_data, path, user)
            return new_file

        new_file = UploadedFile(**file_data)

        db.add(new_file)
        db.commit()
        db.refresh(new_file)

        return new_file

    except ValueError as error:
        db.rollback()
        if file_data:
            remove_stored_file(file_data["stored_filename"])
        raise HTTPException(400, str(error))

    except ImportProblem as error:
        db.rollback()
        if file_data:
            remove_stored_file(file_data["stored_filename"])
        raise HTTPException(error.status_code, str(error))

    except Exception:
        db.rollback()

        # บันทึก DB ไม่สำเร็จ ลบไฟล์ที่เพิ่งเก็บเพื่อไม่ให้ค้าง
        if file_data:
            remove_stored_file(file_data["stored_filename"])

        logger.exception("Unable to upload file")
        raise HTTPException(500, "Unable to upload file")


# 2. GET ALL FILES
@router.get("/", response_model=list[UploadedFileResponse])
def get_files(db: Session = Depends(get_db)):
    return (
        db.query(UploadedFile)
        .order_by(UploadedFile.uploaded_at.desc())
        .all()
    )




def xlsx_response(content: bytes, filename: str):
    return Response(
        content=content,
        media_type=XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"
        }
    )


# DOWNLOAD TEMPLATE (ต้องอยู่ก่อน /{file_id} ไม่งั้น "template" จะถูกจับเป็น file_id)
@router.get("/template")
def download_template():
    if not TEMPLATE_FILE.is_file():
        raise HTTPException(404, "No template file in the system yet")

    return xlsx_response(TEMPLATE_FILE.read_bytes(), TEMPLATE_FILE.name)


class PackingExportItem(BaseModel):
    itemKey: str | None = None
    itemPlan: str | int | None = None
    poNo: str | None = None
    partNo: str | None = None
    customerPartNo: str | None = None
    haierPartNo: str | None = None
    description: str | None = None
    qty: int | float = 0


class PackingExportBox(BaseModel):
    boxNo: int = 1
    items: list[PackingExportItem] = Field(default_factory=list)
    width: str | int | float | None = None
    length: str | int | float | None = None
    height: str | int | float | None = None
    netWeight: str | int | float | None = None
    grossWeight: str | int | float | None = None
    cartonCount: int = 1


class PackingExportRequest(BaseModel):
    customer: str = "-"
    po_no: str = "-"
    so: str = "-"
    week: str = "-"
    saved_at: str | None = None
    updated_by_name: str | None = None
    updated_by_id: str | None = None
    boxes: list[PackingExportBox] = Field(default_factory=list)
    lines: list[dict] = Field(default_factory=list)


# EXPORT PACKING LIST เป็นไฟล์ Excel (.xlsx)
@router.post("/export-packing-list")
def export_packing_list(body: PackingExportRequest):
    content = build_packing_list_xlsx(body.model_dump())
    filename = safe_packing_filename(body.po_no, body.week)
    return xlsx_response(content, filename)


# 3. GET FILE DETAIL
@router.get("/{file_id}", response_model=UploadedFileResponse)
def get_file_detail(
    file_id: int,
    db: Session = Depends(get_db)
):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    return file


# 4. DOWNLOAD FILE
#   version=original = ไฟล์ตามที่อัปโหลดมา (ไม่เคยถูกแก้)
#   version=working  = ไฟล์ที่นำเข้าล่าสุด: ต้นฉบับ + ค่าปัจจุบันของระบบ (export)
#                      ไฟล์เก่ากว่านั้นไม่ใช่ข้อมูลปัจจุบันแล้ว จึงได้ไฟล์ต้นฉบับ
@router.get("/{file_id}/download")
def download_file(
    file_id: int,
    version: Literal["working", "original"] = "working",
    db: Session = Depends(get_db)
):
    file = get_file_or_404(db, file_id)

    if version == "working" and tables_ready(db) and file.id == latest_import_file_id(db):
        return export_response(db)

    try:
        with open_stored_file(file.stored_filename) as path:
            content = path.read_bytes()
    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found")

    return xlsx_response(content, file.original_filename)


# 5. PREVIEW EXCEL DATA
@router.get("/{file_id}/preview")
def preview_file(
    file_id: int,
    sheet: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=20000),
    db: Session = Depends(get_db)
):
    file = get_file_or_404(db, file_id)

    try:
        with open_stored_file(file.stored_filename) as path:
            data = read_sheet(path, sheet, offset, limit)

    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found")

    except ExcelError as error:
        raise HTTPException(error.status_code, str(error))

    except Exception:
        logger.exception("Unable to read file %s", file_id)
        raise HTTPException(400, "Unable to read Excel file")

    # แสดงไฟล์ต้นฉบับตามจริง แก้ในตารางนี้ไม่ได้ (ข้อมูลที่ใช้งานอยู่ใน DB)
    data.update(status_col=None, status_options=[], status_locked_rows=[])

    return {
        "file_id": file.id,
        "filename": file.original_filename,
        **data
    }


def get_file_or_404(db, file_id):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    return file


# 7. DELETE FILE
@router.delete("/{file_id}")
def delete_file(
    file_id: int,
    db: Session = Depends(get_db)
):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    try:
        # ลบข้อมูลที่นำเข้าจากไฟล์นี้ด้วย: รายการที่ไฟล์นี้นำเข้ามาครั้งแรก (ประวัติลบตาม),
        # รอบนำเข้าของไฟล์ (import_rows ลบตาม) และหัวตารางของชีตที่ไม่เหลือรายการแล้ว
        if tables_ready(db):
            batch_ids = [b for (b,) in db.query(ImportBatch.id).filter(ImportBatch.file_id == file.id)]
            if batch_ids:
                items = db.query(OrderItem.id).filter(OrderItem.first_batch_id.in_(batch_ids))
                item_ids = [i for (i,) in items]
                if item_ids:
                    db.query(ItemHistory).filter(ItemHistory.item_id.in_(item_ids)).delete(synchronize_session=False)
                    db.query(OrderItem).filter(OrderItem.id.in_(item_ids)).delete(synchronize_session=False)
                db.query(ImportRow).filter(ImportRow.batch_id.in_(batch_ids)).delete(synchronize_session=False)
                db.query(ImportBatch).filter(ImportBatch.id.in_(batch_ids)).delete(synchronize_session=False)
                for source, year in db.query(SheetColumn.source, SheetColumn.plan_year).distinct().all():
                    if not db.query(OrderItem.id).filter(OrderItem.source == source, OrderItem.plan_year == year).first():
                        db.query(SheetColumn).filter(SheetColumn.source == source, SheetColumn.plan_year == year).delete(synchronize_session=False)

        remove_stored_file(file.stored_filename)
        db.delete(file)
        db.commit()

        return {
            "message": "File deleted successfully",
            "file_id": file_id
        }

    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to delete file")
