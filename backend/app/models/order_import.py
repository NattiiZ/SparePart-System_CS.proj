# ตรงกับ sql/2_create_tables.sql (ส่วน Order Import)
from sqlalchemy import (
    JSON, Boolean, Column, Date, DateTime, ForeignKey, Index, Integer,
    Numeric, String, Text, UniqueConstraint, text,
)
from sqlalchemy.sql import func

from app.database.connection import Base


class ImportBatch(Base):
    """การอัปไฟล์ 1 ครั้ง"""

    __tablename__ = "import_batches"

    id = Column(Integer, primary_key=True)
    # ตอนรอยืนยันมีแค่ stored_filename (ยังไม่ขึ้นรายการไฟล์ที่หน้าเว็บใช้เลือก "ไฟล์ล่าสุด")
    # พอบันทึกจริงถึงสร้างแถว uploaded_files แล้วใส่ file_id
    stored_filename = Column(String(255), nullable=True)
    original_filename = Column(String(255), nullable=True)
    file_size = Column(Integer, nullable=True)
    content_type = Column(String(100), nullable=True)
    file_id = Column(Integer, ForeignKey("uploaded_files.id", ondelete="SET NULL"), nullable=True)
    lot_year = Column(Integer, nullable=False)
    lot_week = Column(Integer, nullable=False)
    # pending / committed / cancelled
    state = Column(String(20), nullable=False, server_default="pending", index=True)
    blocked = Column(Boolean, nullable=False, server_default=text("false"))
    file_hash = Column(String(64), nullable=False, index=True)
    base_batch_id = Column(Integer, nullable=True)
    summary = Column(JSON, nullable=True)
    uploaded_by_id = Column(String(50), nullable=True)
    uploaded_by_name = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    committed_at = Column(DateTime(timezone=True), nullable=True)


class SheetColumn(Base):
    """หัวตารางของแต่ละชีต (ไว้แสดงข้อมูลใน order_items.cells ให้เหมือน Excel)"""

    __tablename__ = "sheet_columns"
    __table_args__ = (
        UniqueConstraint("source", "plan_year", "col_key", name="uq_sheet_columns_key"),
    )

    id = Column(Integer, primary_key=True)
    source = Column(String(10), nullable=False)
    plan_year = Column(Integer, nullable=False)
    col_key = Column(String(300), nullable=False)
    header = Column(Text)
    position = Column(Integer, nullable=False)
    letter = Column(String(10), nullable=False)
    hidden = Column(Boolean, nullable=False, server_default=text("false"))
    is_formula = Column(Boolean, nullable=False, server_default=text("false"))
    present = Column(Boolean, nullable=False, server_default=text("true"))
    last_batch_id = Column(Integer)


class OrderItem(Base):
    """1 แถว = 1 Item ของชีต เก็บทุกคอลัมน์ไว้ใน cells"""

    __tablename__ = "order_items"
    __table_args__ = (
        UniqueConstraint("source", "plan_year", "item_no", name="uq_order_items_source_year_item"),
    )

    id = Column(Integer, primary_key=True)
    source = Column(String(10), nullable=False)
    plan_year = Column(Integer, nullable=False)
    item_no = Column(Integer, nullable=False)

    cells = Column(JSON, nullable=False)

    sales_doc = Column(String(50), nullable=False, index=True)
    material_code = Column(String(100), nullable=False)
    week = Column(String(10), index=True)
    create_date = Column(Date)
    req_date = Column(Date)
    order_qty = Column(Numeric(14, 3))
    customer_po = Column(String(255))
    order_type = Column(String(50))
    job = Column(String(50))

    # ระบบเป็นเจ้าของ (ตั้งจากไฟล์เฉพาะตอนเพิ่มรายการใหม่)
    finished_qty = Column(Numeric(14, 3), nullable=False, server_default="0")
    status_sent = Column(String(30))

    missing = Column(Boolean, nullable=False, server_default=text("false"))
    first_batch_id = Column(Integer)
    last_batch_id = Column(Integer)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ImportRow(Base):
    """ผลเปรียบเทียบที่พักรอยืนยัน"""

    __tablename__ = "import_rows"
    __table_args__ = (Index("ix_import_rows_batch_result", "batch_id", "result"),)

    id = Column(Integer, primary_key=True)
    batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    source = Column(String(10), nullable=False)
    plan_year = Column(Integer, nullable=False)
    item_no = Column(Integer)
    row_no = Column(Integer)
    # new / same / changed / conflict / error / missing
    result = Column(String(20), nullable=False)
    data = Column(JSON)
    diff = Column(JSON)
    messages = Column(JSON)
    # เฉพาะ changed: apply / keep
    decision = Column(String(10))


class ItemHistory(Base):
    __tablename__ = "item_history"

    id = Column(Integer, primary_key=True)
    item_id = Column(Integer, ForeignKey("order_items.id", ondelete="CASCADE"), nullable=False, index=True)
    field = Column(String(300), nullable=False)
    old_value = Column(Text)
    new_value = Column(Text)
    source = Column(String(20), nullable=False, server_default="import")
    batch_id = Column(Integer)
    changed_by_id = Column(String(50))
    changed_by_name = Column(String(255))
    changed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
