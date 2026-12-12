"""แสดงข้อมูลคำสั่งซื้อจาก DB (order_items) ในรูปแบบเดียวกับการอ่านไฟล์ Excel (excel_service.read_sheet)

หน้าเว็บทุกหน้าอ่านข้อมูลจริงจากที่นี่ ไม่อ่านจากไฟล์ที่อัปโหลดอีกแล้ว
ไฟล์ต้นฉบับเก็บไว้เป็นหลักฐาน/ใช้ย้อนดู และเป็นแม่แบบตอน export เท่านั้น

รูปแบบที่ส่งกลับเหมือน read_sheet ทุกช่อง หน้าเว็บจึงใช้โค้ดแปลงข้อมูลเดิมได้:
- แถวที่ 1 = หัวตาราง (header_row = 1) แถวถัดไป = 1 Item เรียงตามเลข Item
- ชื่อชีตเป็นชื่อจริงจากไฟล์ที่นำเข้าล่าสุดของชีตนั้น (เช่น "DOOR FOAM 2026")
- ค่าในช่องแปลงด้วย display_value เหมือนอ่านจากไฟล์ (วันที่เป็น วว/ดด/ปปปป)
- Finshed / Status Sent ใช้ค่าปัจจุบันของระบบ
- รายการที่ไม่อยู่ในไฟล์ล่าสุดแล้ว (missing) ไม่แสดง เหมือนตอนที่หน้าเว็บอ่านจากไฟล์ล่าสุด
"""
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.order_import import ImportBatch, ItemHistory, OrderItem, SheetColumn
from app.services.excel_service import display_value
from app.services.order_reader import base_key, is_formula_cell


FINISH_DATE_HEADER = "Finish Date (system)"
LOCAL_TZ = timezone(timedelta(hours=7))


class SheetNotFound(Exception):
    pass


def _number(value):
    number = float(value or 0)
    return int(number) if number.is_integer() else number


def decode_cell(value):
    """ค่าที่เก็บใน cells -> ค่าแบบที่ openpyxl อ่านได้จากไฟล์ (สูตรใช้ค่าที่คำนวณไว้)"""
    if is_formula_cell(value):
        value = value.get("v")
    if not isinstance(value, dict):
        return value
    if "$d" in value:
        return datetime.fromisoformat(value["$d"])
    if "$dt" in value:
        return datetime.fromisoformat(value["$dt"])
    if "$t" in value:
        return time.fromisoformat(value["$t"])
    if "$td" in value:
        return timedelta(seconds=value["$td"])
    if "$e" in value:
        return value["$e"]
    return None


def sheet_list(db: Session):
    """[(ชื่อชีต, source, plan_year)] ของชีตในไฟล์ที่นำเข้าล่าสุด (เฉพาะชีตที่ยังมีรายการ)

    ใช้เฉพาะชีตของไฟล์ล่าสุด เหมือนตอนหน้าเว็บอ่านจากไฟล์ล่าสุด และตรงกับไฟล์ที่ export
    (ชีตที่ไม่มีในไฟล์ล่าสุดแล้ว เช่น ปีเก่า ไม่แสดง)
    """
    summary = (
        db.query(ImportBatch.summary)
        .filter(ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .limit(1)
        .scalar()
    )
    wanted = {
        (source, year)
        for source, year in db.query(OrderItem.source, OrderItem.plan_year)
        .filter(OrderItem.missing.is_(False))
        .distinct()
    }
    found = []
    for sheet in (summary or {}).get("sheets", []):
        key = (sheet.get("source"), sheet.get("plan_year"))
        if key in wanted and all(key != (s, y) for _, s, y in found):
            found.append((sheet["sheet"], *key))
    return found


def data_version(db: Session) -> str:
    """เลขเวอร์ชันของข้อมูล เปลี่ยนทุกครั้งที่ order_items เปลี่ยน (นำเข้า / แพ็ค / ลบรายการ)

    ใช้เป็นกุญแจ cache ทั้งฝั่งหน้าเว็บและ server จึงต้องไม่พลาดการเปลี่ยนแปลงใดเลย:
    - นับจำนวนประวัติด้วย (ไม่ใช่แค่ id สูงสุด) เผื่อสองคนแพ็คพร้อมกันแล้วรายการ id น้อยกว่า commit ทีหลัง
    - เวลาแก้ล่าสุดละเอียดถึงไมโครวินาที (แก้สองครั้งในวินาทีเดียวกันก็เปลี่ยน)
    - รวมเป็นคำสั่งเดียว ไปกลับฐานข้อมูลรอบเดียว
    """
    batch = (
        db.query(func.max(ImportBatch.id)).filter(ImportBatch.state == "committed").scalar_subquery()
    )
    row = db.query(
        batch,
        db.query(func.max(ItemHistory.id)).scalar_subquery(),
        db.query(func.count(ItemHistory.id)).scalar_subquery(),
        db.query(func.count(OrderItem.id)).scalar_subquery(),
        db.query(func.max(OrderItem.updated_at)).scalar_subquery(),
    ).one()
    batch_id, history_max, history_count, items, changed = row
    stamp = changed.isoformat() if changed else "0"
    return f"{batch_id or 0}-{history_max or 0}-{history_count or 0}-{items or 0}-{stamp}"


def sheets_info(db: Session) -> dict:
    """ชีตที่มีข้อมูล + ข้อมูลการนำเข้าล่าสุด (ไฟล์ที่ใช้เป็นข้อมูลชุดปัจจุบัน)"""
    sheets = sheet_list(db)
    batch = (
        db.query(ImportBatch)
        .filter(ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .first()
    )
    latest = None
    if batch is not None and sheets:
        latest = {
            "id": batch.file_id,
            "original_filename": batch.original_filename,
            "week_no": batch.lot_week,
            "uploaded_at": batch.committed_at.isoformat() if batch.committed_at else None,
        }
    return {
        "sheets": [name for name, _, _ in sheets],
        "file": latest,
        "version": data_version(db),
    }


def _live_value(item, key, value):
    name = base_key(key)
    if name in ("finshed", "finished"):
        return _number(item.finished_qty)
    if name == "status sent" and item.status_sent is not None:
        return item.status_sent
    return decode_cell(value)


def read_db_sheet(db: Session, sheet: str | None, offset: int, limit: int) -> dict:
    """เหมือน excel_service.read_sheet แต่ข้อมูลมาจาก DB"""
    sheets = sheet_list(db)
    if not sheets:
        raise SheetNotFound("No order data in the system yet")

    if sheet:
        match = next((s for s in sheets if s[0] == sheet), None)
        if match is None:
            raise SheetNotFound("Worksheet not found")
    else:
        match = sheets[0]
    name, source, year = match

    columns = (
        db.query(SheetColumn)
        .filter(SheetColumn.source == source, SheetColumn.plan_year == year, SheetColumn.present.is_(True))
        .order_by(SheetColumn.position)
        .all()
    )
    data_cols = max((c.position for c in columns), default=0)
    # คอลัมน์เสริมท้ายตาราง: วันที่แก้จำนวนแพ็ค/สถานะส่งครั้งล่าสุด (หน้าเว็บแสดงเฉพาะงานที่เสร็จแล้ว)
    max_col = data_cols + 1

    query = (
        db.query(OrderItem)
        .filter(OrderItem.source == source, OrderItem.plan_year == year, OrderItem.missing.is_(False))
    )
    total = query.count() + 1  # + แถวหัวตาราง

    rows = []
    if offset == 0 and limit > 0:
        header = [None] * max_col
        for c in columns:
            header[c.position - 1] = c.header
        header[data_cols] = FINISH_DATE_HEADER
        rows.append(header)

    first = max(offset - 1, 0)
    count = limit - len(rows)
    if count > 0:
        items = query.order_by(OrderItem.item_no).offset(first).limit(count).all()
        finished_at = dict(
            db.query(ItemHistory.item_id, func.max(ItemHistory.changed_at))
            .join(OrderItem, OrderItem.id == ItemHistory.item_id)
            .filter(
                OrderItem.source == source, OrderItem.plan_year == year,
                ItemHistory.field.in_(("Finshed", "Finished", "Status Sent")),
            )
            .group_by(ItemHistory.item_id)
            .all()
        ) if items else {}
        for item in items:
            cells = item.cells or {}
            row = [None] * max_col
            for c in columns:
                row[c.position - 1] = display_value(_live_value(item, c.col_key, cells.get(c.col_key)))
            done_at = finished_at.get(item.id)
            row[data_cols] = display_value(done_at.astimezone(LOCAL_TZ).date()) if done_at else None
            rows.append(row)

    return {
        "sheets": [s[0] for s in sheets],
        "active_sheet": name,
        "column_count": max_col,
        "rows": rows,
        "total_rows": total,
        "offset": offset,
        "limit": limit,
        "header_row": 1,
        # ข้อมูลจาก DB แก้ในตารางนี้ไม่ได้ (สถานะแก้ผ่านขั้นตอนแพ็คเท่านั้น)
        "status_col": None,
        "status_options": [],
        "status_locked_rows": [],
    }
