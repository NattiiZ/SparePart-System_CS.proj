# API หน้า Files: อัปโหลด / ดู / ลบ / ดาวน์โหลดไฟล์ Excel และ template

import logging
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.auth import require_roles
from app.core.config import FILE_ROLES, TEMPLATE_FILE, XLSX_MEDIA_TYPE
from app.database.connection import get_db
from app.models.order_import import Import, Order
from app.models.packing_list import PackingListItem
from app.schemas.uploaded_file import UploadedFileResponse
from app.services.files.excel import ExcelError, read_sheet
from app.services.files.storage import open_stored_file, remove_stored_file
from app.routers.orders import export_response


router = APIRouter(
    prefix="/files",
    tags=["Files"],
    # ทุก endpoint ในไฟล์นี้ต้อง login
    dependencies=[Depends(require_roles(*FILE_ROLES))]
)


logger = logging.getLogger(__name__)


def _file_out(imp: Import) -> UploadedFileResponse:
    week = imp.cutoff_week.isocalendar()
    return UploadedFileResponse.model_validate(imp).model_copy(update={"week_year": week.year, "week_no": week.week})


# 2. GET ALL FILES (เฉพาะไฟล์ที่นำเข้าสำเร็จแล้ว ไฟล์ที่รอยืนยันยังไม่ขึ้นรายการ)
@router.get("/", response_model=list[UploadedFileResponse])
def get_files(db: Session = Depends(get_db)):
    files = db.query(Import).filter(Import.status == "committed").order_by(Import.uploaded_at.desc()).all()
    return [_file_out(f) for f in files]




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


# 3. GET FILE DETAIL
@router.get("/{file_id}", response_model=UploadedFileResponse)
def get_file_detail(
    file_id: int,
    db: Session = Depends(get_db)
):
    return _file_out(get_file_or_404(db, file_id))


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

    latest = db.query(Import.id).filter(Import.status == "committed").order_by(Import.id.desc()).limit(1).scalar()
    if version == "working" and file.id == latest:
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
    file = db.query(Import).filter(Import.id == file_id, Import.status == "committed").first()

    if not file:
        raise HTTPException(404, "File not found")

    return file


# 7. DELETE FILE
@router.delete("/{file_id}")
def delete_file(
    file_id: int,
    db: Session = Depends(get_db)
):
    file = get_file_or_404(db, file_id)

    try:
        # ลบรายการที่ไฟล์นี้นำเข้ามาครั้งแรกด้วย (ประวัติลบตาม) ใช้ในใบ Packing List แล้วลบไม่ได้
        order_ids = [i for (i,) in db.query(Order.id).filter(Order.created_import_id == file.id)]
        if order_ids and db.query(PackingListItem.id).filter(PackingListItem.order_id.in_(order_ids)).first():
            raise HTTPException(409, "Items from this file are used in packing lists. Remove them from the packing lists first")
        if order_ids:
            db.query(Order).filter(Order.id.in_(order_ids)).delete(synchronize_session=False)

        stored = file.stored_filename
        db.delete(file)
        db.commit()
        # ลบไฟล์ใน storage หลังฐานข้อมูลสำเร็จเท่านั้น (ถ้าลบก่อนแล้ว DB ล้มเหลว ไฟล์จะหายทั้งที่ยังมีแถวอ้างถึง)
        try:
            remove_stored_file(stored)
        except Exception:
            logger.warning("Unable to remove stored file %s", stored)

        return {
            "message": "File deleted successfully",
            "file_id": file_id
        }

    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        logger.exception("Unable to delete file %s", file_id)
        raise HTTPException(500, "Unable to delete file")
