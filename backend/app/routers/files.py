
import logging
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, UploadFile, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import TEMPLATE_FILE
from app.database.connection import get_db
from app.models.uploaded_file import UploadedFile
from app.models.user import User
from app.services.order_import import ImportProblem
from app.schemas.uploaded_file import UploadedFileResponse
from app.services.excel_service import (ExcelError, read_sheet, set_row_status)
from app.services.file_service import (save_excel_file, open_stored_file, remove_stored_file)
from app.services.order_sync import import_on_upload, overlay_preview, tables_ready
from app.services.packing_export import build_packing_list_xlsx, safe_packing_filename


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


XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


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
#   version=working  = ไฟล์ที่ผ่านการแก้ไขในระบบแล้ว
#   version=original = ไฟล์ตามที่อัปโหลดมา ไม่ผ่านการแก้ไข
# TODO: ตอนนี้ยังเก็บไฟล์ไว้ชุดเดียว (แก้ทับไฟล์เดิม) ทั้งสองแบบจึงได้ไฟล์เดียวกัน
#       ภายหลังต้องแยกเก็บไฟล์ต้นฉบับกับไฟล์ที่ copy ไปทำงาน แล้วเลือก path ตาม version
@router.get("/{file_id}/download")
def download_file(
    file_id: int,
    version: Literal["working", "original"] = "working",
    db: Session = Depends(get_db)
):
    file = get_file_or_404(db, file_id)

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

    # ไฟล์ที่นำเข้าล่าสุด: แสดง Finshed / Status Sent ตามค่าปัจจุบันของระบบ
    data = overlay_preview(db, file.id, data)

    return {
        "file_id": file.id,
        "filename": file.original_filename,
        **data
    }


class SheetRef(BaseModel):
    sheet: str


class StatusUpdate(SheetRef):
    row: int = Field(ge=1)  # เลขแถวแบบ Excel (เริ่มที่ 1)
    status: str = Field(max_length=100)


def get_file_or_404(db, file_id):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    return file


def edit_file(db, file_id, action):
    file = get_file_or_404(db, file_id)

    try:
        with open_stored_file(file.stored_filename, write=True) as path:
            action(path)
            file.file_size = path.stat().st_size

        db.commit()

    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found")

    except ExcelError as error:
        raise HTTPException(error.status_code, str(error))

    except Exception:
        db.rollback()
        logger.exception("Unable to update file %s", file_id)
        raise HTTPException(500, "Unable to update file")


# 6. UPDATE ROW STATUS
@router.patch("/{file_id}/status")
def update_row_status(
    file_id: int,
    body: StatusUpdate,
    db: Session = Depends(get_db)
):
    edit_file(
        db,
        file_id,
        lambda path: set_row_status(path, body.sheet, body.row, body.status)
    )

    return {"row": body.row, "status": body.status}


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
