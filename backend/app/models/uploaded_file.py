# ตาราง uploaded_files (ไฟล์ Excel ที่อัปโหลด)
from sqlalchemy import Column, Integer, String, DateTime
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