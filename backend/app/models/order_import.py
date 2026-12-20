# ตรงกับ sql/2_create_tables.sql (การนำเข้า / Order)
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


def week_start(year: int, week: int) -> date:
    """วันจันทร์ของสัปดาห์ ISO"""
    return date.fromisocalendar(year, week, 1)


class Import(Base):
    """ไฟล์ที่อัป 1 ไฟล์ = การนำเข้า 1 ครั้ง (pending = รอยืนยัน / committed = บันทึกแล้ว)"""

    __tablename__ = "imports"
    __table_args__ = (
        CheckConstraint("file_size >= 0", name="ck_imports_size"),
        CheckConstraint("plan_year BETWEEN 2000 AND 2100", name="ck_imports_year"),
        CheckConstraint("extract(isodow FROM cutoff_week) = 1", name="ck_imports_cutoff"),
        CheckConstraint("status IN ('pending', 'committed')", name="ck_imports_status"),
        CheckConstraint("(status = 'committed') = (committed_at IS NOT NULL)", name="ck_imports_committed"),
        Index("ux_imports_sha256_committed", "sha256", unique=True, postgresql_where=text("status = 'committed'")),
    )

    id = Column(Integer, primary_key=True)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), unique=True, nullable=False)
    file_size = Column(Integer, nullable=False)
    content_type = Column(String(100))
    sha256 = Column(String(64), nullable=False)
    plan_year = Column(SmallInteger, nullable=False)
    cutoff_week = Column(Date, nullable=False)
    status = Column(String(10), nullable=False, server_default="pending", index=True)
    blocked = Column(Boolean, nullable=False, server_default=text("false"))
    base_import_id = Column(Integer, ForeignKey("imports.id", ondelete="SET NULL"))
    summary = Column(JSONB)
    uploaded_by = Column(String(50), user_fk())
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    committed_by = Column(String(50), user_fk())
    committed_at = Column(DateTime(timezone=True))

    uploader = relationship("User", foreign_keys=[uploaded_by], lazy="joined")

    @property
    def lot_year(self) -> int:
        return self.cutoff_week.isocalendar().year

    @property
    def lot_week(self) -> int:
        return self.cutoff_week.isocalendar().week


class ImportRow(Base):
    """ผลเปรียบเทียบ 1 แถวของไฟล์ ที่พักรอยืนยัน"""

    __tablename__ = "import_rows"
    __table_args__ = (
        Index("ix_import_rows_import_result", "import_id", "result"),
        CheckConstraint("source IN ('DOOR', 'SP')", name="ck_import_rows_source"),
        CheckConstraint("result IN ('new', 'same', 'changed', 'conflict', 'error', 'missing')", name="ck_import_rows_result"),
        CheckConstraint("decision IN ('apply', 'keep')", name="ck_import_rows_decision"),
    )

    id = Column(Integer, primary_key=True)
    import_id = Column(Integer, ForeignKey("imports.id", ondelete="CASCADE"), nullable=False)
    source = Column(String(10), nullable=False)
    item_no = Column(Integer)
    row_no = Column(Integer)
    result = Column(String(10), nullable=False)
    data = Column(JSONB)
    diff = Column(JSONB)
    messages = Column(JSONB)
    decision = Column(String(10))


class Order(Base):
    """1 แถว = 1 Item ของ DOOR / SP ในปีของแผน (คอลัมน์ตาม services/orders/columns.py)"""

    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("source", "plan_year", "item_no", name="uq_orders_item"),
        CheckConstraint("source IN ('DOOR', 'SP')", name="ck_orders_source"),
        CheckConstraint("plan_year BETWEEN 2000 AND 2100", name="ck_orders_year"),
        CheckConstraint("item_no > 0", name="ck_orders_item_no"),
        CheckConstraint("week BETWEEN 1 AND 53", name="ck_orders_week"),
        CheckConstraint("order_qty >= 0", name="ck_orders_qty"),
        CheckConstraint("btrim(sales_doc) <> ''", name="ck_orders_sales_doc"),
        CheckConstraint("btrim(material_code) <> ''", name="ck_orders_material"),
    )

    id = Column(Integer, primary_key=True)
    source = Column(String(10), nullable=False)
    plan_year = Column(SmallInteger, nullable=False)
    item_no = Column(Integer, nullable=False)

    line = Column(Text)
    customer_name = Column(Text)
    sales_doc = Column(Text, nullable=False, index=True)
    customer_po = Column(Text, index=True)
    customer_part_no = Column(Text)
    material_code = Column(Text, nullable=False, index=True)
    description = Column(Text)
    product = Column(Text)
    week = Column(SmallInteger, nullable=False)
    create_date = Column(Date, nullable=False)
    req_date = Column(Date, nullable=False)
    order_qty = Column(Integer, nullable=False)
    loading = Column(Text)
    order_type = Column(Text)
    job = Column(Text)
    sp_remark = Column(Text)
    sale_remark = Column(Text)

    missing = Column(Boolean, nullable=False, server_default=text("false"))
    created_import_id = Column(Integer, ForeignKey("imports.id", ondelete="SET NULL"))
    updated_import_id = Column(Integer, ForeignKey("imports.id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    progress = relationship("OrderProgress", uselist=False, lazy="select", viewonly=True)


class OrderProgress(Base):
    """VIEW order_progress: จำนวนที่แพ็คแล้วของแต่ละ order (คำนวณจากใบที่ยืนยัน อ่านอย่างเดียว)"""

    __tablename__ = "order_progress"

    order_id = Column(Integer, ForeignKey("orders.id"), primary_key=True)
    finished_qty = Column(Integer)
    finished_at = Column(DateTime(timezone=True))
    packing_list_id = Column(Integer)


class OrderHistory(Base):
    __tablename__ = "order_history"
    __table_args__ = (
        CheckConstraint("source IN ('import', 'user')", name="ck_order_history_source"),
    )

    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    field = Column(String(50), nullable=False)
    old_value = Column(Text)
    new_value = Column(Text)
    source = Column(String(10), nullable=False, server_default="import")
    import_id = Column(Integer, ForeignKey("imports.id", ondelete="SET NULL"))
    changed_by = Column(String(50), user_fk())
    changed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
