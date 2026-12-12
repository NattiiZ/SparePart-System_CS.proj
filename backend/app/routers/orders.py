"""ข้อมูลคำสั่งซื้อปัจจุบันของระบบ (อ่านจาก DB) + export เป็นไฟล์ Excel

หน้าเว็บทุกหน้าใช้ข้อมูลจากที่นี่ รูปแบบเหมือน /files/{id}/preview เดิม
"""
import json
import logging
import threading
from collections import OrderedDict
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.database.connection import get_db
from app.services.order_export import ExportUnavailable, export_latest
from app.services.order_sync import tables_ready
from app.services.order_view import SheetNotFound, data_version, read_db_sheet, sheets_info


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
    # อ่านเวอร์ชันก่อนอ่านข้อมูลเสมอ: ถ้ามีคนแก้ระหว่างนี้ ข้อมูลที่ได้จะใหม่กว่าเวอร์ชัน (ไม่เก่า)
    # และคำขอถัดไปจะเห็นเวอร์ชันใหม่ จึงคำนวณใหม่เอง ไม่มีทางได้ข้อมูลเก่าค้าง
    version = data_version(db)
    key = (version, sheet or "", offset, limit)
    body = _cache_get(key)
    if body is None:
        # คนเปิดชีตเดียวกันพร้อมกันหลายคน ให้คำนวณคนเดียว ที่เหลือรอใช้ผลเดียวกัน
        with _key_lock(key):
            body = _cache_get(key)
            if body is None:
                try:
                    data = read_db_sheet(db, sheet, offset, limit)
                except SheetNotFound as error:
                    raise HTTPException(404, str(error))
                body = json.dumps(jsonable_encoder(data), ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
                _cache_put(key, body)
    return Response(content=body, media_type="application/json")


# ---------- cache ผลของ /orders/sheet ต่อเวอร์ชันข้อมูล (ในหน่วยความจำของ server) ----------
# ข้อมูลเปลี่ยน = เวอร์ชันเปลี่ยน = กุญแจใหม่ ของเก่าไม่ถูกใช้อีกและหลุดออกเอง (เก็บไม่เกิน _CACHE_MAX ชุด)
# เก็บเป็น JSON ที่แปลงแล้ว ไม่ต้องแปลงซ้ำทุกคำขอ / ทุกคนเห็นชุดเดียวกัน (ข้อมูลไม่ได้แยกตามผู้ใช้)
_CACHE_MAX = 8
_cache: "OrderedDict[tuple, bytes]" = OrderedDict()
_cache_lock = threading.Lock()
_key_locks: dict = {}


def _cache_get(key):
    with _cache_lock:
        body = _cache.get(key)
        if body is not None:
            _cache.move_to_end(key)
        return body


def _cache_put(key, body: bytes):
    with _cache_lock:
        _cache[key] = body
        _cache.move_to_end(key)
        while len(_cache) > _CACHE_MAX:
            _cache.popitem(last=False)


def _key_lock(key) -> threading.Lock:
    with _cache_lock:
        lock = _key_locks.get(key)
        if lock is None:
            # ล็อกของเวอร์ชันเก่าไม่ใช้แล้ว ล้างทิ้งกันโตไม่หยุด
            if len(_key_locks) > _CACHE_MAX * 4:
                _key_locks.clear()
            lock = _key_locks[key] = threading.Lock()
        return lock


# ไฟล์ Excel ข้อมูลล่าสุด (ไฟล์ต้นฉบับล่าสุด + ค่าปัจจุบันของระบบ)
@router.get("/export")
def export_orders(db: Session = Depends(get_db)):
    return export_response(db)
