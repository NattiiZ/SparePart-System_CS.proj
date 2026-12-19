"""Export ไฟล์ Excel ข้อมูลล่าสุดของระบบ (รูปแบบไฟล์ order มาตรฐาน: คอลัมน์ตาม columns.py)

ทุกชีตที่มีข้อมูล (DOOR FOAM / Planning SP แต่ละปี) หัวตารางแถว HEADER_ROW คอลัมน์ระบบเติมค่าจากระบบ
นำไฟล์ที่ export ไปแก้แล้วอัปกลับได้ (คอลัมน์ระบบถูกข้ามตอนนำเข้า)

สร้างไฟล์ตอนมีคนกด export แล้วเก็บไว้ตามเลขเวอร์ชันของข้อมูล ข้อมูลยังไม่เปลี่ยน = ได้ไฟล์เดิมทันที
"""
import io
import os
import tempfile
import threading
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session

from app.models.order_import import Order
from app.services.orders.columns import columns_for, sheet_name
from app.services.orders.reader import from_cells, order_cells
from app.services.orders.view import LOCAL_TZ, data_version, sheet_list, system_values


CACHE_DIR = Path(tempfile.gettempdir()) / "sp-system-exports"
HEADER_ROW = 4
FILE_FILL = PatternFill("solid", fgColor="DDEBF7")
SYSTEM_FILL = PatternFill("solid", fgColor="E2EFDA")

_build_lock = threading.Lock()


class ExportUnavailable(Exception):
    def __init__(self, message, status_code=404):
        super().__init__(message)
        self.status_code = status_code


def _build(db: Session) -> bytes:
    wb = Workbook()
    wb.remove(wb.active)
    exported_at = datetime.now(LOCAL_TZ).strftime("%d/%m/%Y %H:%M")

    for source, plan_year in sheet_list(db):
        columns = columns_for(source)
        ws = wb.create_sheet(sheet_name(source, plan_year))
        ws.cell(1, 1, f"{sheet_name(source, plan_year)} (exported from the system {exported_at})").font = Font(bold=True)
        ws.cell(2, 1, "Blue header = order data (edit and upload again) / Green header = system values (ignored on upload)")

        for index, col in enumerate(columns, 1):
            cell = ws.cell(HEADER_ROW, index, col.header)
            cell.font = Font(bold=True)
            cell.fill = FILE_FILL if col.owner == "file" else SYSTEM_FILL
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            ws.column_dimensions[get_column_letter(index)].width = col.width

        orders = (
            db.query(Order)
            .filter(Order.source == source, Order.plan_year == plan_year, Order.missing.is_(False))
            .order_by(Order.item_no)
            .all()
        )
        extra = system_values(db, orders)
        for row_index, order in enumerate(orders, HEADER_ROW + 1):
            fields = from_cells(order_cells(order))
            for index, col in enumerate(columns, 1):
                value = fields.get(col.field) if col.owner == "file" else extra[order.id][col.header]
                if col.kind == "week" and value:
                    value = f"W{value:02d}"
                cell = ws.cell(row_index, index, value)
                if hasattr(value, "year"):
                    cell.number_format = "dd/mm/yyyy"
        ws.freeze_panes = ws.cell(HEADER_ROW + 1, 3)
        ws.auto_filter.ref = f"A{HEADER_ROW}:{get_column_letter(len(columns))}{max(HEADER_ROW, HEADER_ROW + len(orders))}"

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def _read_cached(target):
    # worker อื่นอาจลบไฟล์ไปแล้วระหว่างตรวจกับอ่าน
    try:
        return target.read_bytes()
    except FileNotFoundError:
        return None


def export_latest(db: Session) -> tuple[bytes, str]:
    """คืน (เนื้อไฟล์, ชื่อไฟล์) ของข้อมูลล่าสุด"""
    sheets = sheet_list(db)
    if not sheets:
        raise ExportUnavailable("No imported data to export yet")
    version = data_version(db)
    years = sorted({y for _, y in sheets})
    filename = f"Spare Part Tracking {'-'.join(str(y) for y in years)}.xlsx"
    target = CACHE_DIR / f"orders-{version}.xlsx"
    cached = _read_cached(target)
    if cached is not None:
        return cached, filename

    with _build_lock:
        cached = _read_cached(target)
        if cached is not None:
            return cached, filename
        content = _build(db)
        changed = data_version(db) != version  # มีการนำเข้าระหว่างสร้าง: ไม่เก็บ cache ชื่อเวอร์ชันเก่า
        db.rollback()
        if changed:
            return content, filename
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        work = CACHE_DIR / f".building-{os.getpid()}-{threading.get_ident()}.xlsx"
        try:
            work.write_bytes(content)
            os.replace(work, target)
        finally:
            work.unlink(missing_ok=True)
        for old in CACHE_DIR.glob("*.xlsx"):
            if old != target and not old.name.startswith(".building-"):
                old.unlink(missing_ok=True)
        return content, filename
