"""เชื่อมข้อมูลใน DB (order_items) กับการอัปไฟล์

หลักการ: DB คือข้อมูลจริงที่เดียว ไฟล์ที่อัปโหลดเก็บเป็นต้นฉบับ ไม่ถูกแก้
- อัปไฟล์: อ่านทุกคอลัมน์เข้า DB แล้วบันทึกทันที
- การแก้ Finshed จากการแพ็ค อยู่ใน routers/packing.py (ผูกกับ packing_list_items)
"""
import logging

from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.models.order_import import (
    ImportBatch, ImportRow, ItemHistory, OrderItem, OrderItemProgress, OrderSheet, SheetColumn, week_start,
)
from app.models.uploaded_file import UploadedFile


logger = logging.getLogger(__name__)

_ready = False


def tables_ready(db: Session) -> bool:
    """ตารางนำเข้ามีครบ และคอลัมน์ตรงกับ model (กันตารางที่สร้างไว้ด้วยโครงสร้างเก่า)"""
    global _ready
    if not _ready:
        ok = True
        for model in (UploadedFile, ImportBatch, OrderSheet, SheetColumn, OrderItem, OrderItemProgress, ItemHistory, ImportRow):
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
                logger.warning("Table %s has an outdated structure. Update it to match sql/2_create_tables.sql", name)
                ok = False
                break
        _ready = ok
    return _ready


def latest_import_file_id(db: Session):
    return (
        db.query(ImportBatch.file_id)
        .filter(ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .limit(1)
        .scalar()
    )


def import_on_upload(db: Session, file_data: dict, path, user):
    """อัปไฟล์จากปุ่มเดิม: อ่านทุกคอลัมน์เข้า DB และบันทึกทันที (ช่องที่ทับค่าเดิมคงค่าเดิมไว้)

    คืนแถว UploadedFile  ผิดพลาดจะ raise ImportProblem
    """
    from datetime import date

    from app.services.orders import importer as svc
    from app.services.orders.reader import ReaderError, read_orders

    # เก็บข้อมูลผู้ใช้ไว้ก่อน แล้วปิดธุรกรรมที่ค้างจากขั้นตอนยืนยันตัวตน
    # (เซิร์ฟเวอร์ DB ตัดการเชื่อมต่อที่ค้างในธุรกรรมนานเกินไป ระหว่างนั้นเราต้องอ่านไฟล์ Excel ซึ่งช้า)
    user_id = getattr(user, "user_id", None)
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
    file = UploadedFile(**file_data, sha256=digest, uploaded_by=user_id)
    db.add(file)
    db.flush()
    batch = ImportBatch(
        file_id=file.id, cutoff_week=week_start(today.year, today.week), state="pending", created_by=user_id,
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

    batch_id, file_id = batch.id, file.id
    db.commit()
    try:
        svc.commit(db, batch_id, user_id)
    except Exception:
        # บันทึกไม่ผ่าน: เอารอบที่ค้างออก (ไฟล์ใน storage ผู้เรียกลบเอง)
        leftover = db.get(UploadedFile, file_id)
        if leftover:
            db.delete(leftover)
            db.commit()
        raise
    return db.get(UploadedFile, file_id)
