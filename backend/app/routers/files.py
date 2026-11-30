
import hashlib
import logging

from fastapi import APIRouter, Depends, HTTPException, UploadFile, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import AUTH_ENABLED, UPLOAD_DIR
from app.database.connection import get_db
from app.models.uploaded_file import UploadedFile
from app.schemas.uploaded_file import UploadedFileResponse
from app.services.excel_service import (ExcelError, add_status_column, read_sheet, set_row_status)
from app.services.file_service import (save_excel_file, get_stored_file, remove_stored_file)


router = APIRouter(
    prefix="/files",
    tags=["Files"],
    # ทุก endpoint ในไฟล์นี้ต้อง login (เมื่อเปิด AUTH_ENABLED)
    dependencies=[Depends(get_current_user)] if AUTH_ENABLED else []
)


logger = logging.getLogger(__name__)


# 1. UPLOAD FILE
@router.post("/upload", response_model=UploadedFileResponse)
async def upload_file(
    file: UploadFile,
    db: Session = Depends(get_db)
):
    file_data = None

    try:
        file_data = await save_excel_file(file)

        content = (UPLOAD_DIR / file_data["stored_filename"]).read_bytes()
        new_file = UploadedFile(
            **file_data,
            file_data=content,
            file_sha256=hashlib.sha256(content).hexdigest()
        )

        db.add(new_file)
        db.commit()
        db.refresh(new_file)

        return new_file

    except ValueError as error:
        db.rollback()
        raise HTTPException(400, str(error))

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
@router.get("/{file_id}/download")
def download_file(
    file_id: int,
    db: Session = Depends(get_db)
):
    file, path = get_file_and_path(db, file_id)

    return FileResponse(
        path=path,
        filename=file.original_filename,
        media_type=(
            "application/vnd.openxmlformats-officedocument."
            "spreadsheetml.sheet"
        )
    )


# 5. PREVIEW EXCEL DATA
@router.get("/{file_id}/preview")
def preview_file(
    file_id: int,
    sheet: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=20000),
    db: Session = Depends(get_db)
):
    file, path = get_file_and_path(db, file_id)

    try:
        data = read_sheet(path, sheet, offset, limit)

    except ExcelError as error:
        raise HTTPException(error.status_code, str(error))

    except Exception:
        logger.exception("Unable to read file %s", file_id)
        raise HTTPException(400, "Unable to read Excel file")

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


def get_file_and_path(db, file_id):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    return file, sync_local_copy(db, file)


def _sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sync_local_copy(db, file):
    """ให้ไฟล์ใน uploads/ ของเครื่องนี้ตรงกับที่เก็บใน DB

    - DB มีไฟล์: ถ้าเครื่องนี้ไม่มี หรือไม่ตรง (อีกเครื่องแก้ไป) เขียนทับจาก DB
    - DB ยังไม่มี (ไฟล์เก่าก่อนมีระบบนี้): ถ้าเครื่องนี้มีไฟล์ ส่งขึ้น DB
    """
    path = UPLOAD_DIR / file.stored_filename

    if file.file_sha256:
        if not path.is_file() or _sha256(path) != file.file_sha256:
            tmp = path.with_suffix(".part")
            tmp.write_bytes(file.file_data)
            tmp.replace(path)
        return path

    try:
        path = get_stored_file(file.stored_filename)
    except FileNotFoundError:
        raise HTTPException(
            404,
            "ไม่พบไฟล์ Excel: ไฟล์นี้อัปโหลดจากเครื่องอื่นก่อนมีการเก็บไฟล์ใน DB "
            "ให้เปิดไฟล์นี้จากเครื่องที่อัปโหลดหนึ่งครั้ง หรืออัปโหลดใหม่"
        )

    save_to_db(db, file, path)
    return path


def save_to_db(db, file, path):
    content = path.read_bytes()
    file.file_data = content
    file.file_sha256 = hashlib.sha256(content).hexdigest()
    file.file_size = len(content)
    db.commit()


def edit_file(db, file_id, action):
    file, path = get_file_and_path(db, file_id)

    try:
        action(path)

        save_to_db(db, file, path)

    except ExcelError as error:
        raise HTTPException(error.status_code, str(error))

    except Exception:
        db.rollback()
        logger.exception("Unable to update file %s", file_id)
        raise HTTPException(500, "Unable to update file")


# 6. ADD STATUS COLUMN (ถ้า sheet ยังไม่มี)
@router.post("/{file_id}/status-column")
def create_status_column(
    file_id: int,
    body: SheetRef,
    db: Session = Depends(get_db)
):
    edit_file(db, file_id, lambda path: add_status_column(path, body.sheet))

    return {"message": "Status column added"}


# 7. UPDATE ROW STATUS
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


# 8. DELETE FILE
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
