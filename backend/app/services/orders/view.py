"""แสดงข้อมูล order จาก DB (orders) ในรูปแบบเดียวกับการอ่านไฟล์ Excel (excel.read_sheet)

หน้าเว็บทุกหน้าอ่านข้อมูลจริงจากที่นี่ ไม่อ่านจากไฟล์ที่อัปโหลด
- แถวที่ 1 = หัวตาราง (header_row = 1) แถวถัดไป = 1 Item เรียงตามเลข Item
- คอลัมน์ตาม columns.py (เหมือนกันทุกปี) ชื่อชีต = "DOOR FOAM 2027" / "Planning SP 2027"
- คอลัมน์ระบบ (Status Packed, Finshed, Balance, Update, CF. Delivery date, Status, Packing List) คำนวณจากระบบ
- รายการที่หายจากไฟล์ล่าสุด (missing) ไม่แสดง
"""
from datetime import timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.order_import import Import, Order, OrderHistory, OrderProgress
from app.models.packing_list import PackingList, PackingListItem
from app.services.files.excel import display_value
from app.services.orders.columns import columns_for, sheet_name
from app.services.orders.reader import from_cells, order_cells


FINISH_DATE_HEADER = "Finish Date (system)"
LOCAL_TZ = timezone(timedelta(hours=7))


class SheetNotFound(Exception):
    pass


def latest_import(db: Session):
    return db.query(Import).filter(Import.status == "committed").order_by(Import.id.desc()).first()


def sheet_list(db: Session):
    """[(source, plan_year)] ที่มีรายการ เรียง: ปีใหม่ก่อน แล้ว DOOR ก่อน SP"""
    found = (
        db.query(Order.source, Order.plan_year)
        .filter(Order.missing.is_(False))
        .distinct()
        .all()
    )
    return sorted(found, key=lambda key: (-key[1], 0 if key[0] == "DOOR" else 1))


def data_version(db: Session) -> str:
    """เลขเวอร์ชันของข้อมูล เปลี่ยนทุกครั้งที่ข้อมูลที่หน้าเว็บเห็นเปลี่ยน (นำเข้า / แพ็ค / ลบรายการ)

    ใช้เป็นกุญแจ cache ทั้งฝั่งหน้าเว็บและ server รวมเป็นคำสั่งเดียว ไปกลับฐานข้อมูลรอบเดียว
    """
    row = db.query(
        db.query(func.max(Import.id)).filter(Import.status == "committed").scalar_subquery(),
        db.query(func.max(OrderHistory.id)).scalar_subquery(),
        db.query(func.count(OrderHistory.id)).scalar_subquery(),
        db.query(func.count(Order.id)).scalar_subquery(),
        db.query(func.max(Order.updated_at)).scalar_subquery(),
        db.query(func.count(PackingList.id)).scalar_subquery(),
        db.query(func.max(PackingList.updated_at)).scalar_subquery(),
    ).one()
    import_id, history_max, history_count, orders, changed, lists, packed = row

    def stamp(value):
        return f"{value.timestamp():.6f}" if value else "0"

    return f"{import_id or 0}-{history_max or 0}-{history_count or 0}-{orders or 0}-{stamp(changed)}-{lists or 0}-{stamp(packed)}"


def sheets_info(db: Session) -> dict:
    """ชีตที่มีข้อมูล + ไฟล์ที่นำเข้าล่าสุด"""
    sheets = sheet_list(db)
    imp = latest_import(db)
    latest = None
    if imp is not None and sheets:
        latest = {
            "id": imp.id,
            "original_filename": imp.original_filename,
            "week_no": imp.lot_week,
            "uploaded_at": imp.committed_at.isoformat() if imp.committed_at else None,
        }
    return {"sheets": [sheet_name(s, y) for s, y in sheets], "file": latest, "version": data_version(db)}


def system_values(db: Session, orders) -> dict:
    """{order_id: {หัวคอลัมน์ระบบ: ค่า}} ค่าปัจจุบันจากใบ Packing List"""
    ids = [o.id for o in orders]
    info = {}
    if ids:
        for order_id, finished, done_at, list_id, status, ship_date, invoice in (
            db.query(
                Order.id, OrderProgress.finished_qty, OrderProgress.finished_at,
                PackingList.id, PackingList.status, PackingList.ship_date, PackingList.invoice_no,
            )
            .outerjoin(OrderProgress, OrderProgress.order_id == Order.id)
            .outerjoin(PackingListItem, PackingListItem.order_id == Order.id)
            .outerjoin(PackingList, PackingList.id == PackingListItem.packing_list_id)
            .filter(Order.id.in_(ids))
        ):
            info[order_id] = (finished or 0, done_at, list_id, status, ship_date, invoice)

    result = {}
    for order in orders:
        finished, done_at, list_id, status, ship_date, invoice = info.get(order.id, (0, None, None, None, None, None))
        qty = order.order_qty or 0
        # Status = สถานะการส่ง (หน้าเว็บใช้แทน Status Sent เดิม): ส่งแล้ว = Finish / ยกเลิก = Cancel / ยังไม่ส่ง = ว่าง
        state = "Cancel" if qty == 0 else ("Finish" if ship_date else None)
        result[order.id] = {
            "Status Packed": "Cancel." if qty == 0 else ("Preparing" if finished < qty else "Prepared"),
            "Finshed": finished,
            "Balance": qty - finished,
            "Update": order.updated_at.astimezone(LOCAL_TZ).date() if order.updated_at else None,
            "CF. Delivery date": ship_date,
            "Status": state,
            "Packing List": invoice or (f"#{list_id}" if list_id else None),
            FINISH_DATE_HEADER: done_at.astimezone(LOCAL_TZ).date() if done_at else None,
        }
    return result


def _match(db: Session, sheet: str | None):
    sheets = sheet_list(db)
    if not sheets:
        raise SheetNotFound("No order data in the system yet")
    names = {sheet_name(s, y): (s, y) for s, y in sheets}
    if not sheet:
        return sheets, sheets[0]
    if sheet not in names:
        raise SheetNotFound("Worksheet not found")
    return sheets, names[sheet]


def read_db_sheet(db: Session, sheet: str | None, offset: int, limit: int) -> dict:
    """เหมือน excel.read_sheet แต่ข้อมูลมาจาก DB"""
    sheets, (source, plan_year) = _match(db, sheet)
    columns = columns_for(source)
    max_col = len(columns) + 1   # + วันที่ยืนยันใบ Packing List (หน้าเว็บแสดงเฉพาะงานที่เสร็จแล้ว)

    query = db.query(Order).filter(Order.source == source, Order.plan_year == plan_year, Order.missing.is_(False))
    total = query.count() + 1

    rows, item_ids = [], []
    if offset == 0 and limit > 0:
        rows.append([c.header for c in columns] + [FINISH_DATE_HEADER])
        item_ids.append(None)

    count = limit - len(rows)
    if count > 0:
        orders = query.order_by(Order.item_no).offset(max(offset - 1, 0)).limit(count).all()
        extra = system_values(db, orders)
        for order in orders:
            fields = from_cells(order_cells(order))
            row = []
            for col in columns:
                value = fields.get(col.field) if col.owner == "file" else extra[order.id][col.header]
                if col.kind == "week" and value:
                    value = f"W{value:02d}"
                row.append(display_value(value))
            row.append(display_value(extra[order.id][FINISH_DATE_HEADER]))
            rows.append(row)
            item_ids.append(order.id)

    return {
        "sheets": [sheet_name(s, y) for s, y in sheets],
        "active_sheet": sheet_name(source, plan_year),
        "column_count": max_col,
        "rows": rows,
        # id ของ orders แต่ละแถว (ตรงตำแหน่งกับ rows, แถวหัวตาราง = null) ใช้อ้างอิงรายการตอนแพ็ค/ทำราคา
        "item_ids": item_ids,
        "total_rows": total,
        "offset": offset,
        "limit": limit,
        "header_row": 1,
        "status_col": None,
        "status_options": [],
        "status_locked_rows": [],
    }
