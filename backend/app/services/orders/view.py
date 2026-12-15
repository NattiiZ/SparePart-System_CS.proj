"""แสดงข้อมูลคำสั่งซื้อจาก DB (order_items) ในรูปแบบเดียวกับการอ่านไฟล์ Excel (excel.read_sheet)

หน้าเว็บทุกหน้าอ่านข้อมูลจริงจากที่นี่ ไม่อ่านจากไฟล์ที่อัปโหลดอีกแล้ว
ไฟล์ต้นฉบับเก็บไว้เป็นหลักฐาน/ใช้ย้อนดู และเป็นแม่แบบตอน export เท่านั้น

รูปแบบที่ส่งกลับเหมือน read_sheet ทุกช่อง หน้าเว็บจึงใช้โค้ดแปลงข้อมูลเดิมได้:
- แถวที่ 1 = หัวตาราง (header_row = 1) แถวถัดไป = 1 Item เรียงตามเลข Item
- ชื่อชีตเป็นชื่อจริงจากไฟล์ที่นำเข้าล่าสุดของชีตนั้น (เช่น "DOOR FOAM 2026")
- ค่าในช่องแปลงด้วย display_value เหมือนอ่านจากไฟล์ (วันที่เป็น วว/ดด/ปปปป)
- Finshed ใช้ค่าปัจจุบันของระบบ (view order_item_progress)
- รายการที่ไม่อยู่ในไฟล์ล่าสุดแล้ว (missing) ไม่แสดง เหมือนตอนที่หน้าเว็บอ่านจากไฟล์ล่าสุด
"""
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.order_import import ImportBatch, ItemHistory, OrderItem, OrderItemProgress, OrderSheet, SheetColumn
from app.models.packing_list import PackingList, PackingListItem
from app.services.files.excel import display_value
from app.services.orders.reader import SYSTEM_OWNED, base_key, is_formula_cell


FINISH_DATE_HEADER = "Finish Date (system)"
LOCAL_TZ = timezone(timedelta(hours=7))


class SheetNotFound(Exception):
    pass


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


def latest_batch(db: Session):
    return (
        db.query(ImportBatch)
        .filter(ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .first()
    )


def sheet_list(db: Session):
    """[OrderSheet] ของชีตในไฟล์ที่นำเข้าล่าสุด (เฉพาะชีตที่ยังมีรายการ) เรียงตามลำดับชีตในไฟล์

    ใช้เฉพาะชีตของไฟล์ล่าสุด ตรงกับไฟล์ที่ export (ชีตที่ไม่มีในไฟล์ล่าสุดแล้ว เช่น ปีเก่า ไม่แสดง)
    """
    batch = latest_batch(db)
    if batch is None:
        return []
    sheets = (
        db.query(OrderSheet)
        .filter(
            OrderSheet.last_batch_id == batch.id,
            db.query(OrderItem.id)
            .filter(OrderItem.sheet_id == OrderSheet.id, OrderItem.missing.is_(False))
            .exists(),
        )
        .all()
    )
    order = [(s.get("source"), s.get("plan_year")) for s in (batch.summary or {}).get("sheets", [])]

    def rank(sheet):
        key = (sheet.source, sheet.plan_year)
        return order.index(key) if key in order else len(order)

    return sorted(sheets, key=lambda sheet: (rank(sheet), sheet.id))


def data_version(db: Session) -> str:
    """เลขเวอร์ชันของข้อมูล เปลี่ยนทุกครั้งที่ข้อมูลที่หน้าเว็บเห็นเปลี่ยน (นำเข้า / แพ็ค / ลบรายการ)

    ใช้เป็นกุญแจ cache ทั้งฝั่งหน้าเว็บและ server จึงต้องไม่พลาดการเปลี่ยนแปลงใดเลย:
    - order_items: จำนวนแถว + เวลาแก้ล่าสุด (ละเอียดถึงไมโครวินาที)
    - item_history: id สูงสุด + จำนวน (กันสองธุรกรรม commit สลับลำดับ)
    - packing_lists: จำนวนใบ + เวลาแก้ล่าสุด (จำนวนที่แพ็คคำนวณจากใบที่ยืนยัน)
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
        db.query(func.count(PackingList.id)).scalar_subquery(),
        db.query(func.max(PackingList.updated_at)).scalar_subquery(),
    ).one()
    batch_id, history_max, history_count, items, changed, lists, packed = row

    def stamp(value):
        # ตัวเลขล้วน (ไม่มี ":") ใช้เป็นส่วนของชื่อไฟล์ cache ได้ทุกระบบปฏิบัติการ
        return f"{value.timestamp():.6f}" if value else "0"

    return f"{batch_id or 0}-{history_max or 0}-{history_count or 0}-{items or 0}-{stamp(changed)}-{lists or 0}-{stamp(packed)}"


def sheets_info(db: Session) -> dict:
    """ชีตที่มีข้อมูล + ข้อมูลการนำเข้าล่าสุด (ไฟล์ที่ใช้เป็นข้อมูลชุดปัจจุบัน)"""
    sheets = sheet_list(db)
    batch = latest_batch(db)
    latest = None
    if batch is not None and sheets:
        latest = {
            "id": batch.file_id,
            "original_filename": batch.file.original_filename,
            "week_no": batch.lot_week,
            "uploaded_at": batch.committed_at.isoformat() if batch.committed_at else None,
        }
    return {
        "sheets": [s.sheet_name for s in sheets],
        "file": latest,
        "version": data_version(db),
    }


def read_db_sheet(db: Session, sheet: str | None, offset: int, limit: int) -> dict:
    """เหมือน excel.read_sheet แต่ข้อมูลมาจาก DB"""
    sheets = sheet_list(db)
    if not sheets:
        raise SheetNotFound("No order data in the system yet")

    if sheet:
        match = next((s for s in sheets if s.sheet_name == sheet), None)
        if match is None:
            raise SheetNotFound("Worksheet not found")
    else:
        match = sheets[0]

    columns = (
        db.query(SheetColumn)
        .filter(SheetColumn.sheet_id == match.id, SheetColumn.present.is_(True))
        .order_by(SheetColumn.position)
        .all()
    )
    data_cols = max((c.position for c in columns), default=0)
    # คอลัมน์เสริมท้ายตาราง: วันที่ยืนยันใบ Packing List ของรายการ (หน้าเว็บแสดงเฉพาะงานที่เสร็จแล้ว)
    max_col = data_cols + 1

    query = db.query(OrderItem).filter(OrderItem.sheet_id == match.id, OrderItem.missing.is_(False))
    total = query.count() + 1  # + แถวหัวตาราง

    rows, item_ids = [], []
    if offset == 0 and limit > 0:
        header = [None] * max_col
        for c in columns:
            header[c.position - 1] = c.header
        header[data_cols] = FINISH_DATE_HEADER
        rows.append(header)
        item_ids.append(None)

    first = max(offset - 1, 0)
    count = limit - len(rows)
    if count > 0:
        found = (
            db.query(OrderItem, OrderItemProgress.finished_qty, OrderItemProgress.finished_at, PackingList.ship_date)
            .outerjoin(OrderItemProgress, OrderItemProgress.order_item_id == OrderItem.id)
            .outerjoin(PackingListItem, PackingListItem.order_item_id == OrderItem.id)
            .outerjoin(PackingList, PackingList.id == PackingListItem.packing_list_id)
            .filter(OrderItem.sheet_id == match.id, OrderItem.missing.is_(False))
            .order_by(OrderItem.item_no)
            .offset(first)
            .limit(count)
            .all()
        )
        for item, finished, done_at, ship_date in found:
            cells = item.cells or {}
            row = [None] * max_col
            for c in columns:
                if base_key(c.col_key) in SYSTEM_OWNED:
                    value = finished or 0
                elif ship_date and base_key(c.col_key) == "status sent":
                    # กรอกข้อมูลจัดส่งแล้ว = ส่งแล้ว (ไม่แก้ไฟล์เดิม จึงไม่ถูกทับตอนนำเข้าใหม่)
                    value = "Finish"
                else:
                    value = decode_cell(cells.get(c.col_key))
                row[c.position - 1] = display_value(value)
            row[data_cols] = display_value(done_at.astimezone(LOCAL_TZ).date()) if done_at else None
            rows.append(row)
            item_ids.append(item.id)

    return {
        "sheets": [s.sheet_name for s in sheets],
        "active_sheet": match.sheet_name,
        "column_count": max_col,
        "rows": rows,
        # id ของ order_items แต่ละแถว (ตรงตำแหน่งกับ rows, แถวหัวตาราง = null) ใช้อ้างอิงรายการตอนแพ็ค/ทำราคา
        "item_ids": item_ids,
        "total_rows": total,
        "offset": offset,
        "limit": limit,
        "header_row": 1,
        # ข้อมูลจาก DB แก้ในตารางนี้ไม่ได้ (สถานะแก้ผ่านขั้นตอนแพ็คเท่านั้น)
        "status_col": None,
        "status_options": [],
        "status_locked_rows": [],
    }
