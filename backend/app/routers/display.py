import logging
import re
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.core.config import DISPLAY_API_KEY
from app.database.connection import get_db
from app.models.uploaded_file import UploadedFile
from app.services.excel_service import ExcelError, read_sheet
from app.services.file_service import open_stored_file


# หน้าจอแสดงผล (/monitor) สำหรับเปิดค้างบนจอ ไม่ต้อง login ใช้กุญแจ DISPLAY_API_KEY แทน
# อ่านอย่างเดียว และส่งเฉพาะคอลัมน์ที่ใช้นับงาน (สัปดาห์ สถานะ จำนวน วันที่) ไม่มีชื่อลูกค้า / รหัสพาร์ท
router = APIRouter(prefix="/display", tags=["Display"], include_in_schema=False)

logger = logging.getLogger(__name__)

NO_STORE = {"Cache-Control": "no-store, private", "CDN-Cache-Control": "no-store"}

# ต้องตรงกับ regex ใน frontend/src/services/orders.js (parseOrdersFromPreview)
ALLOWED_HEADERS = [
    re.compile(r"^week$"),
    re.compile(r"status[\s_]*sen[dt]|status[\s_]*pack|^pack(ed|ing)?$"),
    re.compile(r"^pending$|^q'?ty$|^order$|^job\s*qty$"),
    re.compile(r"target\s*delivery|req\.?\s*delivery|cf\.?\s*delivery|delivery\s*date"),
    re.compile(r"start\s*date"),
    re.compile(r"create\s*date|submit\s*date"),
    re.compile(r"^fin(i)?shed$"),  # ใช้คำนวณ Status Packed
]

MAX_ROWS = 20000


def check_key(x_display_key: str | None = Header(default=None)):
    # ไม่ได้ตั้งกุญแจ = ปิดหน้าจอแสดงผล ตอบเหมือนไม่มี endpoint นี้
    if not DISPLAY_API_KEY:
        raise HTTPException(404, "Not found", headers=NO_STORE)

    if not x_display_key or not secrets.compare_digest(x_display_key, DISPLAY_API_KEY):
        raise HTTPException(401, "กุญแจหน้าจอแสดงผลไม่ถูกต้อง", headers=NO_STORE)


def _clean(value):
    return re.sub(r"\r?\n", " ", str(value or "")).strip().lower()


@router.get("/files", dependencies=[Depends(check_key)])
def list_files(db: Session = Depends(get_db)):
    files = db.query(UploadedFile).order_by(UploadedFile.uploaded_at.desc()).all()

    return [
        {
            "id": f.id,
            "original_filename": f.original_filename,
            "uploaded_at": f.uploaded_at,
            "week_no": f.week_no,
        }
        for f in files
    ]


@router.get("/files/{file_id}/sheet", dependencies=[Depends(check_key)])
def read_display_sheet(file_id: int, sheet: str | None = None, db: Session = Depends(get_db)):
    file = db.query(UploadedFile).filter(UploadedFile.id == file_id).first()

    if not file:
        raise HTTPException(404, "File not found", headers=NO_STORE)

    try:
        with open_stored_file(file.stored_filename) as path:
            data = read_sheet(path, sheet, 0, MAX_ROWS)

    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found", headers=NO_STORE)

    except ExcelError as error:
        raise HTTPException(error.status_code, str(error), headers=NO_STORE)

    except Exception:
        logger.exception("Unable to read file %s for display", file_id)
        raise HTTPException(400, "Unable to read Excel file", headers=NO_STORE)

    # เก็บไว้เฉพาะคอลัมน์ที่อนุญาต คอลัมน์อื่นเป็นค่าว่างทุกแถว (รวมหัวตาราง)
    # ตำแหน่งคอลัมน์เท่าเดิม หน้าเว็บจึงอ่านด้วยโค้ดเดียวกับหน้าคำสั่งซื้อได้
    rows = data["rows"]
    header_index = (data["header_row"] or 1) - 1
    header = rows[header_index] if header_index < len(rows) else []
    keep = {i for i, h in enumerate(header) if any(p.search(_clean(h)) for p in ALLOWED_HEADERS)}
    filtered = [[v if c in keep else None for c, v in enumerate(row)] for row in rows]

    return {
        "sheets": data["sheets"],
        "active_sheet": data["active_sheet"],
        "header_row": data["header_row"],
        "rows": filtered,
    }
