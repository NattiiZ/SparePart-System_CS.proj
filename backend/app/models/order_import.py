# ตรงกับ sql/2_create_tables.sql (ไฟล์ที่นำเข้า / Order)
from datetime import date

from sqlalchemy import (
    Boolean, CheckConstraint, Column, Date, DateTime, ForeignKey, Index, Integer, SmallInteger,
    String, Text, UniqueConstraint, text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database.connection import Base


def user_fk():
    # บัญชีที่เคยใช้งานแล้วลบไม่ได้ (ปิดใช้งานแทน) ชื่อผู้ทำจึงอ่านจาก users ได้เสมอ
    return ForeignKey("users.user_id", onupdate="CASCADE")


class ImportBatch(Base):
    """การนำเข้า 1 ครั้งของไฟล์ 1 ไฟล์ (pending = รอยืนยัน / committed = บันทึกแล้ว)"""

    __tablename__ = "import_batches"
    __table_args__ = (
        CheckConstraint("state IN ('pending', 'committed')", name="ck_import_batches_state"),
        CheckConstraint("(state = 'committed') = (committed_at IS NOT NULL)", name="ck_import_batches_committed"),
        CheckConstraint("extract(isodow FROM cutoff_week) = 1", name="ck_import_batches_cutoff"),
    )

    id = Column(Integer, primary_key=True)
    file_id = Column(Integer, ForeignKey("uploaded_files.id", ondelete="CASCADE"), unique=True, nullable=False)
    # วันจันทร์ของสัปดาห์ตัดยอด (ISO)
    cutoff_week = Column(Date, nullable=False)
    state = Column(String(10), nullable=False, server_default="pending", index=True)
    blocked = Column(Boolean, nullable=False, server_default=text("false"))
    base_batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="SET NULL"))
    summary = Column(JSONB)
    created_by = Column(String(50), user_fk())
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    committed_at = Column(DateTime(timezone=True))

    file = relationship("UploadedFile", lazy="joined")
    creator = relationship("User", lazy="joined")

    @property
    def lot_year(self) -> int:
        return self.cutoff_week.isocalendar().year

    @property
    def lot_week(self) -> int:
        return self.cutoff_week.isocalendar().week


def week_start(year: int, week: int) -> date:
    """วันจันทร์ของสัปดาห์ ISO"""
    return date.fromisocalendar(year, week, 1)


class OrderSheet(Base):
    """ชีต 1 ชีต = แหล่ง (DOOR / SP) + ปีของแผน"""

    __tablename__ = "order_sheets"
    __table_args__ = (
        UniqueConstraint("source", "plan_year", name="uq_order_sheets"),
        CheckConstraint("source IN ('DOOR', 'SP')", name="ck_order_sheets_source"),
        CheckConstraint("plan_year BETWEEN 2000 AND 2100", name="ck_order_sheets_year"),
    )

    id = Column(Integer, primary_key=True)
    source = Column(String(10), nullable=False)
    plan_year = Column(SmallInteger, nullable=False)
    sheet_name = Column(String(100), nullable=False)
    last_batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="SET NULL"))


class SheetColumn(Base):
    """หัวตารางของแต่ละชีต (ไว้แสดงข้อมูลใน order_items.cells ให้เหมือน Excel)"""

    __tablename__ = "sheet_columns"
    __table_args__ = (
        UniqueConstraint("sheet_id", "col_key", name="uq_sheet_columns_key"),
        CheckConstraint("position >= 1", name="ck_sheet_columns_position"),
    )

    id = Column(Integer, primary_key=True)
    sheet_id = Column(Integer, ForeignKey("order_sheets.id", ondelete="CASCADE"), nullable=False)
    col_key = Column(String(300), nullable=False)
    header = Column(Text)
    position = Column(SmallInteger, nullable=False)
    letter = Column(String(3), nullable=False)
    hidden = Column(Boolean, nullable=False, server_default=text("false"))
    is_formula = Column(Boolean, nullable=False, server_default=text("false"))
    present = Column(Boolean, nullable=False, server_default=text("true"))
    last_batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="SET NULL"))


class OrderItem(Base):
    """1 แถว = 1 Item ของชีต

    คอลัมน์ปกติ = ค่าที่ระบบใช้ (ได้จาก cells ด้วย reader.derive_fields ตอนนำเข้าเท่านั้น)
    cells = ค่าดิบตามไฟล์ทุกคอลัมน์ ยกเว้น Finshed (ระบบเป็นเจ้าของ ดู OrderItemProgress)
    """

    __tablename__ = "order_items"
    __table_args__ = (
        UniqueConstraint("sheet_id", "item_no", name="uq_order_items_sheet_item"),
        CheckConstraint("item_no > 0", name="ck_order_items_item_no"),
        CheckConstraint("week BETWEEN 1 AND 53", name="ck_order_items_week"),
        CheckConstraint("order_qty >= 0", name="ck_order_items_qty"),
        CheckConstraint("imported_finished_qty >= 0", name="ck_order_items_finished"),
    )

    id = Column(Integer, primary_key=True)
    sheet_id = Column(Integer, ForeignKey("order_sheets.id", ondelete="RESTRICT"), nullable=False)
    item_no = Column(Integer, nullable=False)

    sales_doc = Column(Text, nullable=False, index=True)
    material_code = Column(Text, nullable=False, index=True)
    customer_part_no = Column(Text)
    description = Column(Text)
    customer_name = Column(Text)
    customer_po = Column(Text, index=True)
    week = Column(SmallInteger)
    create_date = Column(Date)
    req_date = Column(Date)
    order_qty = Column(Integer, nullable=False)
    order_type = Column(Text)
    job = Column(Text)
    loading = Column(Text)
    status_sent = Column(Text)
    imported_finished_qty = Column(Integer, nullable=False, server_default="0")

    cells = Column(JSONB, nullable=False)

    missing = Column(Boolean, nullable=False, server_default=text("false"))
    first_batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="SET NULL"))
    last_batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    sheet = relationship("OrderSheet", lazy="joined")
    progress = relationship("OrderItemProgress", uselist=False, lazy="select", viewonly=True)


class OrderItemProgress(Base):
    """VIEW order_item_progress: จำนวนที่แพ็คแล้วของแต่ละรายการ (คำนวณจากใบที่ยืนยัน อ่านอย่างเดียว)"""

    __tablename__ = "order_item_progress"

    order_item_id = Column(Integer, ForeignKey("order_items.id"), primary_key=True)
    finished_qty = Column(Integer)
    finished_at = Column(DateTime(timezone=True))
    packing_list_id = Column(Integer)


class ImportRow(Base):
    """ผลเปรียบเทียบที่พักรอยืนยัน"""

    __tablename__ = "import_rows"
    __table_args__ = (
        Index("ix_import_rows_batch_result", "batch_id", "result"),
        CheckConstraint("source IN ('DOOR', 'SP')", name="ck_import_rows_source"),
        CheckConstraint("result IN ('new', 'same', 'changed', 'conflict', 'error', 'missing')", name="ck_import_rows_result"),
        CheckConstraint("decision IN ('apply', 'keep')", name="ck_import_rows_decision"),
    )

    id = Column(Integer, primary_key=True)
    batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="CASCADE"), nullable=False)
    source = Column(String(10), nullable=False)
    plan_year = Column(SmallInteger, nullable=False)
    item_no = Column(Integer)
    row_no = Column(Integer)
    # new / same / changed / conflict / error / missing
    result = Column(String(10), nullable=False)
    data = Column(JSONB)
    diff = Column(JSONB)
    messages = Column(JSONB)
    # เฉพาะ changed: apply / keep
    decision = Column(String(10))


class ItemHistory(Base):
    __tablename__ = "item_history"
    __table_args__ = (
        CheckConstraint("source IN ('import', 'user')", name="ck_item_history_source"),
    )

    id = Column(Integer, primary_key=True)
    item_id = Column(Integer, ForeignKey("order_items.id", ondelete="CASCADE"), nullable=False, index=True)
    field = Column(String(300), nullable=False)
    old_value = Column(Text)
    new_value = Column(Text)
    source = Column(String(10), nullable=False, server_default="import")
    batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="SET NULL"))
    changed_by = Column(String(50), user_fk())
    changed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
