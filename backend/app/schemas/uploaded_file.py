# รูปแบบข้อมูลไฟล์ที่ส่งกลับให้หน้าเว็บ
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class UploadedFileResponse(BaseModel):
    id: int
    original_filename: str
    file_size: int
    content_type: str | None
    uploaded_at: datetime
    uploaded_by: str | None = None  # รหัสพนักงานคนอัปโหลด
    # สัปดาห์ตัดยอดของการนำเข้าที่สร้างไฟล์นี้ (import_batches.lot_year / lot_week) ไม่ได้เก็บซ้ำในตารางไฟล์
    week_year: int | None = None
    week_no: int | None = None

    model_config = ConfigDict(from_attributes=True)