# รูปแบบข้อมูลไฟล์ที่ส่งกลับให้หน้าเว็บ
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class UploadedFileResponse(BaseModel):
    id: int
    original_filename: str
    file_size: int
    content_type: str | None
    uploaded_at: datetime
    week_no: int

    model_config = ConfigDict(from_attributes=True)