# API ของหน้าจอแสดงผล (/monitor) เปิดด้วยกุญแจ ไม่ต้อง login
import logging
import re
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.core.config import DISPLAY_API_KEY, DISPLAY_MAX_ROWS as MAX_ROWS, NO_STORE
from app.database.connection import get_db
from app.services.order_sync import tables_ready
from app.services.order_view import SheetNotFound, read_db_sheet, sheets_info


# หน้าจอแสดงผล (/monitor) สำหรับเปิดค้างบนจอ ไม่ต้อง login ใช้กุญแจ DISPLAY_API_KEY แทน
# อ่านอย่างเดียว และส่งเฉพาะคอลัมน์ที่ใช้นับงาน (สัปดาห์ สถานะ จำนวน วันที่) ไม่มีชื่อลูกค้า / รหัสพาร์ท
router = APIRouter(prefix="/display", tags=["Display"], include_in_schema=False)

logger = logging.getLogger(__name__)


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



def check_key(x_display_key: str | None = Header(default=None)):
    # ไม่ได้ตั้งกุญแจ = ปิดหน้าจอแสดงผล ตอบเหมือนไม่มี endpoint นี้
    if not DISPLAY_API_KEY:
        raise HTTPException(404, "Not found", headers=NO_STORE)

    if not x_display_key or not secrets.compare_digest(x_display_key, DISPLAY_API_KEY):
        raise HTTPException(401, "Invalid display key", headers=NO_STORE)


def _clean(value):
    return re.sub(r"\r?\n", " ", str(value or "")).strip().lower()


def _only_allowed(data: dict) -> dict:
    """เก็บไว้เฉพาะคอลัมน์ที่อนุญาต คอลัมน์อื่นเป็นค่าว่างทุกแถว (รวมหัวตาราง)
    ตำแหน่งคอลัมน์เท่าเดิม หน้าเว็บจึงอ่านด้วยโค้ดเดียวกับหน้าคำสั่งซื้อได้
    """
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


def _ready(db: Session):
    if not tables_ready(db):
        raise HTTPException(503, "Order data is not available", headers=NO_STORE)


# ข้อมูลปัจจุบันของระบบ (DB) รูปแบบเดียวกับ /orders/sheets และ /orders/sheet แต่เฉพาะคอลัมน์ที่อนุญาต
@router.get("/orders/sheets", dependencies=[Depends(check_key)])
def list_sheets(db: Session = Depends(get_db)):
    _ready(db)
    return sheets_info(db)


@router.get("/orders/sheet", dependencies=[Depends(check_key)])
def read_display_sheet(sheet: str | None = None, db: Session = Depends(get_db)):
    _ready(db)
    try:
        data = read_db_sheet(db, sheet, 0, MAX_ROWS)
    except SheetNotFound as error:
        raise HTTPException(404, str(error), headers=NO_STORE)

    return _only_allowed(data)
