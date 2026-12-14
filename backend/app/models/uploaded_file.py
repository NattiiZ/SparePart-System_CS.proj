# ตาราง uploaded_files (ไฟล์ Excel ที่อัปโหลด ตัวไฟล์อยู่ใน storage)
from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database.connection import Base


class UploadedFile(Base):
    __tablename__ = "uploaded_files"
    __table_args__ = (
        CheckConstraint("file_size >= 0", name="ck_uploaded_files_size"),
    )

    id = Column(Integer, primary_key=True)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), unique=True, nullable=False)
    file_size = Column(Integer, nullable=False)
    content_type = Column(String(100))
    # SHA-256 ของเนื้อไฟล์ (กันอัปไฟล์เดิมซ้ำ)
    sha256 = Column(String(64), nullable=False, index=True)
    uploaded_by = Column(String(50), ForeignKey("users.user_id", onupdate="CASCADE"))
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    batch = relationship("ImportBatch", uselist=False, viewonly=True, overlaps="file")
