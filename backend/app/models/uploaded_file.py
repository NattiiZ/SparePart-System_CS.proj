from sqlalchemy import Column, DateTime, Integer, LargeBinary, String
from sqlalchemy.orm import deferred
from sqlalchemy.sql import func

from app.database.connection import Base


class UploadedFile(Base):
    __tablename__ = "uploaded_files"

    id = Column(Integer, primary_key=True, index=True)

    original_filename = Column(
        String(255),
        nullable=False
    )

    stored_filename = Column(
        String(255),
        unique=True,
        nullable=False
    )

    file_size = Column(
        Integer,
        nullable=False
    )

    content_type = Column(
        String(100),
        nullable=True
    )

    uploaded_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    week_no = Column(
        Integer,
        nullable=False,
        server_default="0"
    )

    # ตัวไฟล์ (โหลดเมื่อใช้เท่านั้น) ทำให้ทุกเครื่องที่ต่อ DB เดียวกันเปิดไฟล์ได้
    file_data = deferred(Column(LargeBinary, nullable=True))

    file_sha256 = Column(
        String(64),
        nullable=True
    )
