import uuid
from datetime import date
from pathlib import Path

from fastapi import UploadFile
from openpyxl import load_workbook

from app.core.config import UPLOAD_DIR, MAX_FILE_SIZE


async def save_excel_file(file: UploadFile):
    if not file.filename:
        raise ValueError("Filename is required")

    original_name = file.filename.replace("\\", "/").split("/")[-1]

    if Path(original_name).suffix.lower() != ".xlsx":
        raise ValueError("Only .xlsx files are supported")

    stored_name = f"{uuid.uuid4().hex}.xlsx"
    file_path = UPLOAD_DIR / stored_name

    file_size = 0

    try:
        with file_path.open("wb") as buffer:
            while True:
                chunk = await file.read(1024 * 1024)

                if not chunk:
                    break

                file_size += len(chunk)

                if file_size > MAX_FILE_SIZE:
                    raise ValueError("File size exceeds 20 MB")

                buffer.write(chunk)

        if file_size == 0:
            raise ValueError("File is empty")

                # ตรวจสอบว่าเปิดเป็น Excel ได้จริง
        try:
            workbook = load_workbook(
                file_path,
                read_only=True,
                data_only=True
            )
            workbook.close()

        except Exception:
            raise ValueError("Invalid or corrupted Excel file")

        return {
            "original_filename": original_name,
            "stored_filename": stored_name,
            "file_size": file_size,
            "content_type": file.content_type,
            "week_no": date.today().isocalendar().week  # เลขสัปดาห์แบบ ISO
        }

    except Exception:
        file_path.unlink(missing_ok=True)
        raise

    finally:
        await file.close()


def get_stored_file(stored_filename: str) -> Path:
    # ใช้เฉพาะชื่อไฟล์ UUID ที่อยู่ในฐานข้อมูล
    file_path = UPLOAD_DIR / stored_filename

    if not file_path.is_file():
        raise FileNotFoundError("Stored file not found")

    return file_path


def remove_stored_file(stored_filename: str):
    file_path = UPLOAD_DIR / stored_filename
    file_path.unlink(missing_ok=True)