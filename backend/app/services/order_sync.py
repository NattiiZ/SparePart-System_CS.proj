"""เชื่อมข้อมูลใน DB (order_items) กับหน้าเดิม: preview ไฟล์ และการยืนยัน/ยกเลิกใบ packing

หลักการ: หน้าจอและรูปแบบข้อมูลที่ส่งออกไปเหมือนเดิมทุกอย่าง
- preview: ถ้าไฟล์นั้นคือไฟล์ที่นำเข้าล่าสุด ค่า Finshed / Status Sent ในแถวที่ส่งให้หน้าเว็บ
  ใช้ค่าปัจจุบันของระบบ (DB) แทนค่าในไฟล์ Excel ที่อาจเก่ากว่า
- packing: ยืนยัน/ยกเลิกใบ นอกจากเขียนไฟล์ Excel เดิมแล้ว ยังอัปเดต finished_qty ใน DB ด้วย
ทุกฟังก์ชันไม่ทำอะไรเลย (ไม่ error) ถ้ายังไม่มีตารางหรือไฟล์ไม่ได้มาจากการนำเข้า
"""
import logging
from decimal import Decimal

from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.models.order_import import ImportBatch, ImportRow, ItemHistory, OrderItem, SheetColumn
from app.services.order_reader import _source_of, _year_of, base_key


logger = logging.getLogger(__name__)

_ready = False


def tables_ready(db: Session) -> bool:
    """ตารางนำเข้ามีครบ และคอลัมน์ตรงกับ model (กันตารางที่สร้างไว้ด้วยโครงสร้างเก่า)"""
    global _ready
    if not _ready:
        ok = True
        for model in (ImportBatch, SheetColumn, OrderItem, ItemHistory, ImportRow):
            name = model.__tablename__
            have = {
                row[0] for row in db.execute(
                    text("SELECT column_name FROM information_schema.columns WHERE table_name = :t"),
                    {"t": name},
                )
            } if db.get_bind().dialect.name == "postgresql" else {
                c["name"] for c in inspect(db.get_bind()).get_columns(name)
            } if inspect(db.get_bind()).has_table(name) else set()
            if not have:
                ok = False
                break
            if not {c.name for c in model.__table__.columns} <= have:
                logger.warning("Table %s has an outdated structure. Run sql/4_reset_order_import_tables.sql", name)
                ok = False
                break
        _ready = ok
    return _ready


def _sheet_key(sheet_name):
    source, year = _source_of(sheet_name or ""), _year_of(sheet_name or "")
    return (source, year) if source and year else (None, None)


def latest_import_file_id(db: Session):
    return (
        db.query(ImportBatch.file_id)
        .filter(ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .limit(1)
        .scalar()
    )


def is_import_file(db: Session, file_id) -> bool:
    return bool(file_id) and db.query(ImportBatch.id).filter(
        ImportBatch.state == "committed", ImportBatch.file_id == file_id
    ).first() is not None


def _number(value):
    number = float(value or 0)
    return int(number) if number.is_integer() else number


def overlay_preview(db: Session, file_id, data: dict) -> dict:
    """แทนค่า Finshed / Status Sent ในแถวที่ preview ด้วยค่าปัจจุบันจาก DB (เฉพาะไฟล์นำเข้าล่าสุด)"""
    try:
        if not tables_ready(db) or file_id != latest_import_file_id(db):
            return data

        source, year = _sheet_key(data.get("active_sheet"))
        if not source:
            return data

        columns = {
            base_key(c.col_key): c.position
            for c in db.query(SheetColumn).filter(
                SheetColumn.source == source, SheetColumn.plan_year == year, SheetColumn.present.is_(True)
            )
        }
        item_col = columns.get("item")
        fin_col = columns.get("finshed") or columns.get("finished")
        sent_col = columns.get("status sent")
        header_row = data.get("header_row") or 0
        if not item_col or not (fin_col or sent_col):
            return data

        offset = data.get("offset", 0)
        rows = data["rows"]

        wanted = {}
        for index, row in enumerate(rows):
            if offset + index + 1 <= header_row or item_col > len(row):
                continue
            try:
                wanted[offset + index] = int(float(row[item_col - 1]))
            except (TypeError, ValueError):
                continue

        if not wanted:
            return data

        items = {
            i.item_no: i
            for i in db.query(OrderItem).filter(
                OrderItem.source == source, OrderItem.plan_year == year,
                OrderItem.item_no.in_(set(wanted.values())),
            )
        }

        for index, item_no in wanted.items():
            item = items.get(item_no)
            row = rows[index - offset]
            if not item:
                continue
            if fin_col and fin_col <= len(row):
                row[fin_col - 1] = _number(item.finished_qty)
            if sent_col and sent_col <= len(row) and item.status_sent is not None:
                row[sent_col - 1] = item.status_sent
    except Exception:
        # ซ้อนข้อมูลไม่ได้ก็แสดงตามไฟล์ตามเดิม ห้ามทำให้หน้าเว็บพัง
        logger.exception("Unable to overlay DB values on preview")

    return data


def _item_for_line(db: Session, source, year, line):
    try:
        item_no = int(float(line.get("item")))
    except (TypeError, ValueError):
        return None
    return db.query(OrderItem).filter(
        OrderItem.source == source, OrderItem.plan_year == year, OrderItem.item_no == item_no
    ).first()


def apply_packed(db: Session, file_id, sheet, lines, user_id=None, user_name=None):
    """ตั้ง finished_qty ใน DB ตามจำนวนที่แพ็ค (lines = [{row,item,so,part,value}]) คืน [{item,row,before,after}]

    ตรวจ Sales Document / Material Code ของ Item ก่อน ไม่ตรงถือว่าผิดแถว (ไม่เขียนอะไรเลย)
    ไม่ commit ให้ผู้เรียก commit พร้อมกับใบ packing
    """
    if not tables_ready(db) or not is_import_file(db, file_id):
        return []

    source, year = _sheet_key(sheet)
    if not source:
        return []

    result = []
    for line in lines:
        item = _item_for_line(db, source, year, line)
        if item is None:
            # ไฟล์นี้อยู่ใน DB แต่หา Item ของแถวไม่เจอ ห้ามข้ามเงียบๆ (จำนวนที่แพ็คจะหาย)
            raise ValueError(f"Row {line.get('row')} (item {line.get('item')}) was not found in the database. Please refresh and try again")
        if (line.get("so") and str(line["so"]).strip() != item.sales_doc) or \
           (line.get("part") and str(line["part"]).strip() != item.material_code):
            raise ValueError(f"Item {item.item_no} does not match the purchase order / part number. Please refresh and try again")

        limit = item.order_qty if item.order_qty is not None else Decimal("0")
        after = max(Decimal("0"), min(Decimal(str(line["value"])), limit))
        before = item.finished_qty or Decimal("0")
        result.append((item, before, after, line))

    applied = []
    for item, before, after, line in result:
        item.finished_qty = after
        db.add(ItemHistory(
            item_id=item.id, field="Finshed", old_value=str(_number(before)), new_value=str(_number(after)),
            source="user", changed_by_id=user_id, changed_by_name=user_name,
        ))
        applied.append({"item": item.item_no, "row": line.get("row"), "before": _number(before), "after": _number(after)})

    return applied


def import_on_upload(db: Session, file_data: dict, path, user):
    """อัปไฟล์จากปุ่มเดิม: อ่านทุกคอลัมน์เข้า DB และบันทึกทันที (ช่องที่ทับค่าเดิมคงค่าเดิมไว้)

    คืนแถว UploadedFile ที่สร้างตอนบันทึก  ผิดพลาดจะ raise ValueError(ข้อความภาษาอังกฤษ/ไทยแบบข้อความเดียว)
    """
    from datetime import date

    from app.models.order_import import ImportRow
    from app.models.uploaded_file import UploadedFile
    from app.services import order_import as svc
    from app.services.order_reader import ReaderError, read_orders

    # เก็บข้อมูลผู้ใช้ไว้ก่อน แล้วปิดธุรกรรมที่ค้างจากขั้นตอนยืนยันตัวตน
    # (เซิร์ฟเวอร์ DB ตัดการเชื่อมต่อที่ค้างในธุรกรรมนานเกินไป ระหว่างนั้นเราต้องอ่านไฟล์ Excel ซึ่งช้า)
    user_id, user_name = getattr(user, "user_id", None), user.full_name
    db.rollback()

    digest = svc.file_sha256(path)
    try:
        parsed = read_orders(path)  # ขั้นตอนช้า ทำก่อนแตะ DB
    except ReaderError as error:
        raise svc.ImportProblem("; ".join(error.messages[:5]), 400)

    duplicate = svc.find_committed_by_hash(db, digest)
    if duplicate:
        raise svc.ImportProblem(f"This file has already been uploaded and saved (week {duplicate.lot_week}, {duplicate.committed_at.astimezone():%d/%m/%Y %H:%M})", 409)

    today = date.today().isocalendar()
    batch = ImportBatch(
        stored_filename=file_data["stored_filename"], original_filename=file_data["original_filename"],
        file_size=file_data["file_size"], content_type=file_data["content_type"],
        lot_year=today.year, lot_week=file_data.get("week_no") or today.week, state="pending",
        file_hash=digest, uploaded_by_id=user_id, uploaded_by_name=user_name,
    )
    db.add(batch)
    db.flush()

    svc.stage(db, batch, path, parsed)

    if batch.blocked:
        errors = (
            db.query(ImportRow).filter(ImportRow.batch_id == batch.id, ImportRow.result == "error")
            .order_by(ImportRow.source, ImportRow.row_no).limit(8).all()
        )
        lines = [f"{r.source} row {r.row_no}: {'; '.join(r.messages or [])}" for r in errors]
        total = batch.summary["total"]["error"]
        db.rollback()
        raise svc.ImportProblem(f"The file has {total} invalid row(s) and cannot be imported. " + " | ".join(lines), 400)

    batch_id = batch.id
    db.commit()
    svc.commit(db, batch_id, user_id, user_name)
    return db.get(UploadedFile, db.get(ImportBatch, batch_id).file_id)
