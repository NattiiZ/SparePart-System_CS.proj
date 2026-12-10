"""ข้อมูลคำสั่งซื้อปัจจุบันของระบบ (อ่านจาก DB) + export เป็นไฟล์ Excel

หน้าเว็บทุกหน้าใช้ข้อมูลจากที่นี่ รูปแบบเหมือน /files/{id}/preview เดิม
"""
import logging
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.database.connection import get_db
from app.services.order_export import ExportUnavailable, export_latest
from app.services.order_sync import tables_ready
from app.services.order_view import SheetNotFound, read_db_sheet, sheets_info


logger = logging.getLogger(__name__)

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def require_tables(db: Session = Depends(get_db)):
    if not tables_ready(db):
        raise HTTPException(
            503,
            "Order tables are missing or outdated. Ask an administrator to run sql/4_reset_order_import_tables.sql first"
        )


router = APIRouter(
    prefix="/orders",
    tags=["Orders"],
    dependencies=[Depends(get_current_user), Depends(require_tables)]
)


def xlsx_response(content: bytes, filename: str):
    return Response(
        content=content,
        media_type=XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


def export_response(db: Session):
    try:
        content, filename = export_latest(db)
    except ExportUnavailable as error:
        raise HTTPException(error.status_code, str(error))
    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found")
    except Exception:
        logger.exception("Unable to export orders")
        raise HTTPException(500, "Unable to export the file")
    return xlsx_response(content, filename)


# รายชื่อชีตที่มีข้อมูล (ว่าง = ยังไม่มีข้อมูลในระบบ)
@router.get("/sheets")
def list_sheets(db: Session = Depends(get_db)):
    return sheets_info(db)


@router.get("/sheet")
def read_sheet(
    sheet: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=20000),
    db: Session = Depends(get_db),
):
    try:
        return read_db_sheet(db, sheet, offset, limit)
    except SheetNotFound as error:
        raise HTTPException(404, str(error))


# ไฟล์ Excel ข้อมูลล่าสุด (ไฟล์ต้นฉบับล่าสุด + ค่าปัจจุบันของระบบ)
@router.get("/export")
def export_orders(db: Session = Depends(get_db)):
    return export_response(db)
