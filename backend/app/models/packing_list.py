# ตาราง packing_lists (ใบแพ็คที่บันทึกไว้ต่อใบสั่งซื้อ)
from sqlalchemy import JSON, Column, DateTime, Integer, String
from sqlalchemy.orm import deferred
from sqlalchemy.sql import func

from app.database.connection import Base


class PackingList(Base):
    """ผลการจัดกล่องของ 1 ใบสั่งซื้อ (1 แถว = 1 กลุ่ม สัปดาห์ + PO + SO + ลูกค้า)"""

    __tablename__ = "packing_lists"

    id = Column(Integer, primary_key=True, index=True)

    # รหัสกลุ่มเดียวกับที่หน้า Packing ใช้ เช่น W28__1% Rwanda__2300008260__HAIER ...
    group_key = Column(String(500), unique=True, nullable=False, index=True)

    file_id = Column(Integer, nullable=True)
    sheet = Column(String(255), nullable=True)

    customer = Column(String(255), nullable=False, server_default="-")
    po_no = Column(String(255), nullable=False, server_default="-")
    so = Column(String(100), nullable=False, server_default="-")
    week = Column(String(20), nullable=False, server_default="-")

    # กล่องทั้งหมด + รายการทั้งหมดของ PO (ใช้ออกไฟล์ Packing List ซ้ำได้โดยไม่ต้องโหลดไฟล์ Excel)
    boxes = Column(JSON, nullable=False)
    lines = Column(JSON, nullable=True)

    # ใบที่รวมหลาย SO ของ PO เดียวกัน: คีย์ใบย่อยที่รวมอยู่ (ใบปกติ = NULL)
    # deferred: ไม่อยู่ใน SELECT ปกติ ฐานข้อมูลเก่าที่ยังไม่มีคอลัมน์นี้ ยังใช้งานใบปกติได้
    members = deferred(Column(JSON, nullable=True))

    # ราคา USD ต่อรายการของใบนี้ {prices: {itemKey: ราคา}, status, savedAt, savedBy, confirmedAt, confirmedBy}
    # deferred เหมือน members: ฐานข้อมูลที่ยังไม่มีคอลัมน์นี้ ยังแพ็คได้ตามปกติ
    price = deferred(Column(JSON, nullable=True))

    # draft = บันทึกร่าง แก้ไขได้ / confirmed = ยืนยันแล้ว (ล็อก และอัปเดต Finshed ในไฟล์ Excel แล้ว)
    status = Column(String(20), nullable=False, server_default="draft")

    # ค่า Finshed ในไฟล์ Excel ก่อน/หลังยืนยัน [{row, before, after}] ใช้ย้อนกลับได้
    applied = Column(JSON, nullable=True)

    updated_by_id = Column(String(50), nullable=True)
    updated_by_name = Column(String(255), nullable=True)
    saved_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    confirmed_by_id = Column(String(50), nullable=True)
    confirmed_by_name = Column(String(255), nullable=True)
