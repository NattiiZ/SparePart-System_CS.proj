"""Export ไฟล์ Excel ที่มีข้อมูลล่าสุดของระบบ

ไฟล์ที่ได้ = สำเนาของไฟล์ต้นฉบับที่นำเข้าล่าสุด (รูปแบบ สูตร คอลัมน์ครบ) + ค่าปัจจุบันจาก DB
ไฟล์ต้นฉบับไม่ถูกแก้เลย

สร้างไฟล์ตอนมีคนกด export เท่านั้น แล้วเก็บไฟล์ที่สร้างไว้ พร้อมเลขเวอร์ชันของข้อมูล
- ข้อมูลยังไม่เปลี่ยน: คนต่อไปได้ไฟล์เดิมทันที ไม่ต้องสร้างใหม่
- ข้อมูลเปลี่ยน: สร้างใหม่ครั้งเดียว (ล็อกไว้ไม่ให้สร้างซ้อนกัน) แล้วลบไฟล์เวอร์ชันเก่า
"""
import os
import shutil
import tempfile
import threading
from pathlib import Path

from sqlalchemy.orm import Session

from app.models.order_import import ImportBatch, OrderItem
from app.models.uploaded_file import UploadedFile
from app.services.files.excel import set_cells
from app.services.files.storage import open_stored_file
from app.services.orders.reader import base_key, is_formula_cell, read_orders
from app.services.orders.view import data_version


CACHE_DIR = Path(tempfile.gettempdir()) / "sp-system-exports"

_build_lock = threading.Lock()


class ExportUnavailable(Exception):
    def __init__(self, message, status_code=404):
        super().__init__(message)
        self.status_code = status_code


def latest_source(db: Session):
    """(batch, file) ของการนำเข้าล่าสุดที่บันทึกแล้ว (ใช้ไฟล์ของรอบนี้เป็นแม่แบบ)"""
    batch = (
        db.query(ImportBatch)
        .filter(ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .first()
    )
    if batch is None:
        return None, None
    file = db.get(UploadedFile, batch.file_id) if batch.file_id else None
    return batch, file


def _system_value(item, key, cells):
    name = base_key(key)
    if name in ("finshed", "finished"):
        number = float(item["finished_qty"] or 0)
        return int(number) if number.is_integer() else number
    if name == "status sent" and item["status_sent"] is not None:
        return item["status_sent"]
    return cells.get(key)


def _snapshot(db: Session, batch: ImportBatch):
    """ดึงข้อมูลที่ต้องใช้ออกจาก DB ให้หมดก่อน (ไม่ค้างธุรกรรมระหว่างแก้ไฟล์ซึ่งช้า)"""
    sheets = {}
    for sheet in (batch.summary or {}).get("sheets", []):
        items = {
            item_no: {"cells": cells or {}, "finished_qty": finished, "status_sent": sent}
            for item_no, cells, finished, sent in db.query(
                OrderItem.item_no, OrderItem.cells, OrderItem.finished_qty, OrderItem.status_sent
            ).filter(OrderItem.source == sheet["source"], OrderItem.plan_year == sheet["plan_year"])
        }
        columns = {c["key"]: c["position"] for c in sheet.get("columns", [])}
        sheets[sheet["sheet"]] = (columns, items)
    return sheets


def _changes(path: Path, sheets: dict):
    """ช่องในไฟล์ที่ค่าไม่ตรงกับระบบ [(ชีต, แถว, คอลัมน์, ค่า)] (ไม่แตะช่องสูตร)"""
    changes = []
    for sheet in read_orders(path).sheets:
        columns, items = sheets.get(sheet.sheet, ({}, {}))
        for row in sheet.rows:
            item = items.get(row.item_no)
            if item is None:
                continue
            for key, position in columns.items():
                have = row.cells.get(key)
                want = _system_value(item, key, item["cells"])
                if is_formula_cell(have) or is_formula_cell(want):
                    continue
                if want != have:
                    changes.append((sheet.sheet, row.row_no, position, want))
    return changes


def _cache_path(file_id: int, version: str) -> Path:
    return CACHE_DIR / f"{file_id}-{version}.xlsx"


def export_latest(db: Session) -> tuple[bytes, str]:
    """คืน (เนื้อไฟล์, ชื่อไฟล์) ของไฟล์ข้อมูลล่าสุด"""
    batch, file = latest_source(db)
    if batch is None:
        raise ExportUnavailable("No imported data to export yet")
    if file is None:
        raise ExportUnavailable("The original file of the latest import was deleted, so it cannot be exported", 409)

    batch_id, file_id = batch.id, file.id
    stored, filename = file.stored_filename, file.original_filename
    version = data_version(db)
    # ปิดธุรกรรมก่อนรอคิว/สร้างไฟล์ (ช้า) กัน idle-in-transaction timeout
    db.rollback()

    target = _cache_path(file_id, version)
    if target.is_file():
        return target.read_bytes(), filename

    with _build_lock:
        if target.is_file():
            return target.read_bytes(), filename

        sheets = _snapshot(db, db.get(ImportBatch, batch_id))
        db.rollback()

        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        work = CACHE_DIR / f".building-{os.getpid()}-{threading.get_ident()}.xlsx"
        try:
            with open_stored_file(stored) as source:
                shutil.copyfile(source, work)
            set_cells(work, _changes(work, sheets))
            os.replace(work, target)
        finally:
            work.unlink(missing_ok=True)

        # เก็บไว้แค่เวอร์ชันล่าสุด
        for old in CACHE_DIR.glob("*.xlsx"):
            if old != target and not old.name.startswith(".building-"):
                old.unlink(missing_ok=True)

        return target.read_bytes(), filename
