# ตาราง Packing List: หัวใบ / รายการในใบ (ผูกกับ order_items) / กล่อง / ของในกล่อง
#
# ข้อมูลของ order (SO, PO, Part, คำอธิบาย, จำนวนที่สั่ง) ไม่คัดลอกมาเก็บซ้ำ อ่านจาก order_items เสมอ
# 1 รายการของ order อยู่ได้แค่ใบเดียว (UNIQUE order_item_id) ฐานข้อมูลกันซ้ำให้เอง
# กล่องกับรายการที่ใส่ในกล่องต้องเป็นของใบเดียวกัน (FK แบบหลายคอลัมน์)
from sqlalchemy import (
    CheckConstraint, Column, Date, DateTime, ForeignKey, ForeignKeyConstraint, Integer, Numeric,
    SmallInteger, String, UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database.connection import Base


def user_fk():
    # บัญชีที่เคยใช้งานแล้วลบไม่ได้ (ปิดใช้งานแทน) ชื่อผู้ทำจึงอ่านจาก users ได้เสมอ
    return ForeignKey("users.user_id", onupdate="CASCADE")


def _user(column):
    return relationship("User", foreign_keys=[column], lazy="joined", viewonly=True)


class PackingList(Base):
    """หัวใบ Packing List (ใบเดียว = 1 SO ของสัปดาห์นั้น หรือใบรวมหลาย SO ของ PO เดียวกัน)"""

    __tablename__ = "packing_lists"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'confirmed')", name="ck_packing_lists_status"),
        CheckConstraint("(status = 'confirmed') = (confirmed_at IS NOT NULL)", name="ck_packing_lists_confirmed"),
        CheckConstraint("price_status IN ('draft', 'confirmed')", name="ck_packing_lists_price_status"),
        # ราคายืนยันได้เฉพาะใบที่ยืนยันแพ็คแล้ว
        CheckConstraint("price_status IS DISTINCT FROM 'confirmed' OR status = 'confirmed'", name="ck_packing_lists_price_needs_confirmed"),
        CheckConstraint("price_status IS DISTINCT FROM 'confirmed' OR price_confirmed_at IS NOT NULL", name="ck_packing_lists_price_confirmed"),
    )

    id = Column(Integer, primary_key=True)

    # คีย์ที่หน้าเว็บใช้เปิดใบ: ใบปกติ = สัปดาห์__PO__SO__ลูกค้า / ใบรวม = combo__PO__ลูกค้า__เลขสุ่ม
    group_key = Column(String(500), unique=True, nullable=False)

    status = Column(String(10), nullable=False, server_default="draft")

    saved_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    saved_by = Column(String(50), user_fk())
    confirmed_at = Column(DateTime(timezone=True))
    confirmed_by = Column(String(50), user_fk())

    # ราคา (ทำหลังยืนยันแพ็ค) NULL = ยังไม่เคยบันทึกราคา
    price_status = Column(String(10))
    price_saved_at = Column(DateTime(timezone=True))
    price_saved_by = Column(String(50), user_fk())
    price_confirmed_at = Column(DateTime(timezone=True))
    price_confirmed_by = Column(String(50), user_fk())

    # ข้อมูลการจัดส่ง (Sales/Admin กรอกหลังยืนยันราคา) NULL = ยังไม่กรอก
    invoice_no = Column(String(100))
    ship_date = Column(Date)
    ship_method = Column(String(50))
    ship_saved_at = Column(DateTime(timezone=True))
    ship_saved_by = Column(String(50), user_fk())

    # แก้อะไรก็ตามในใบ ใช้เป็นเวอร์ชันข้อมูลของหน้าเว็บ (จำนวนที่แพ็คคำนวณจากใบที่ยืนยัน)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    saver = _user(saved_by)
    confirmer = _user(confirmed_by)
    price_saver = _user(price_saved_by)
    price_confirmer = _user(price_confirmed_by)
    ship_saver = _user(ship_saved_by)

    items = relationship(
        "PackingListItem", back_populates="packing_list", cascade="all, delete-orphan",
        passive_deletes=True, order_by="(PackingListItem.position, PackingListItem.id)",
    )
    boxes = relationship(
        "PackingBox", back_populates="packing_list", cascade="all, delete-orphan",
        passive_deletes=True, order_by="PackingBox.box_no",
    )


class PackingListItem(Base):
    """รายการของ order ที่อยู่ในใบนี้ (รวมรายการที่ยังไม่ได้ลงกล่อง)"""

    __tablename__ = "packing_list_items"
    __table_args__ = (
        UniqueConstraint("order_item_id", name="uq_packing_list_items_order_item"),
        UniqueConstraint("id", "packing_list_id", name="uq_packing_list_items_id_list"),
        CheckConstraint("unit_price >= 0", name="ck_packing_list_items_price"),
    )

    id = Column(Integer, primary_key=True)
    packing_list_id = Column(Integer, ForeignKey("packing_lists.id", ondelete="CASCADE"), nullable=False, index=True)
    # RESTRICT: ลบรายการ order ที่อยู่ในใบแพ็คไม่ได้ (ต้องเอาออกจากใบก่อน)
    order_item_id = Column(Integer, ForeignKey("order_items.id", ondelete="RESTRICT"), nullable=False)
    # ลำดับรายการในใบ (ตามที่ผู้ใช้จัด)
    position = Column(SmallInteger, nullable=False, server_default="0")

    # ราคาต่อชิ้น (USD)
    unit_price = Column(Numeric(14, 4))

    packing_list = relationship("PackingList", back_populates="items")
    order_item = relationship("OrderItem", lazy="joined")


class PackingBox(Base):
    """กล่อง 1 แบบ (cartons = จำนวนกล่องที่แพ็คเหมือนกัน)"""

    __tablename__ = "packing_boxes"
    __table_args__ = (
        UniqueConstraint("packing_list_id", "box_no", name="uq_packing_boxes_no"),
        UniqueConstraint("id", "packing_list_id", name="uq_packing_boxes_id_list"),
        CheckConstraint("box_no >= 1", name="ck_packing_boxes_no"),
        CheckConstraint("cartons >= 1", name="ck_packing_boxes_cartons"),
        # ติดลบไม่ได้ (NULL = ร่างที่ยังไม่กรอก) ตอนยืนยันใบตรวจเพิ่มว่าต้อง > 0 และ Gross >= Net
        CheckConstraint(
            "width >= 0 AND length >= 0 AND height >= 0 AND net_weight >= 0 AND gross_weight >= 0",
            name="ck_packing_boxes_size",
        ),
    )

    id = Column(Integer, primary_key=True)
    packing_list_id = Column(Integer, ForeignKey("packing_lists.id", ondelete="CASCADE"), nullable=False, index=True)
    box_no = Column(SmallInteger, nullable=False)
    cartons = Column(SmallInteger, nullable=False, server_default="1")
    # ขนาด (ซม.) และน้ำหนัก (กก.) ต่อกล่อง  ร่างที่ยังกรอกไม่ครบ = NULL
    width = Column(Numeric(10, 2))
    length = Column(Numeric(10, 2))
    height = Column(Numeric(10, 2))
    net_weight = Column(Numeric(10, 3))
    gross_weight = Column(Numeric(10, 3))

    packing_list = relationship("PackingList", back_populates="boxes")
    contents = relationship(
        "PackingBoxItem", back_populates="box", cascade="all, delete-orphan",
        passive_deletes=True, order_by="PackingBoxItem.position",
    )


class PackingBoxItem(Base):
    """จำนวนของรายการหนึ่งในกล่อง (รวมทุก carton ของกล่องแบบนั้น)"""

    __tablename__ = "packing_box_items"
    __table_args__ = (
        ForeignKeyConstraint(
            ["box_id", "packing_list_id"], ["packing_boxes.id", "packing_boxes.packing_list_id"],
            ondelete="CASCADE", name="fk_packing_box_items_box",
        ),
        ForeignKeyConstraint(
            ["list_item_id", "packing_list_id"], ["packing_list_items.id", "packing_list_items.packing_list_id"],
            ondelete="CASCADE", name="fk_packing_box_items_list_item",
        ),
        CheckConstraint("qty > 0", name="ck_packing_box_items_qty"),
    )

    box_id = Column(Integer, primary_key=True)
    list_item_id = Column(Integer, primary_key=True, index=True)
    packing_list_id = Column(Integer, nullable=False)
    qty = Column(Integer, nullable=False)
    # ลำดับในกล่อง (ตามที่ผู้ใช้ใส่)
    position = Column(SmallInteger, nullable=False, server_default="0")

    box = relationship("PackingBox", back_populates="contents")
    list_item = relationship("PackingListItem", viewonly=True)
