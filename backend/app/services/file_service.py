# บันทึก / เปิด / ลบไฟล์ที่อัปโหลด (เก็บในเครื่องหรือเซิร์ฟเวอร์อื่น)
import tempfile
import urllib.error
import urllib.request
import uuid
from contextlib import contextmanager
from datetime import date
from pathlib import Path

from fastapi import UploadFile
from openpyxl import load_workbook

from app.core.config import (
    FILE_STORAGE,
    MAX_FILE_SIZE,
    REMOTE_STORAGE_URL,
    STORAGE_API_KEY,
    UPLOAD_DIR,
)


IS_REMOTE = FILE_STORAGE == "remote"


# ---------- remote storage (ส่งไฟล์ไปเก็บที่ backend ของ server) ----------

def _remote_request(method: str, stored_filename: str, data: bytes | None = None):
    request = urllib.request.Request(
        f"{REMOTE_STORAGE_URL}/storage/{stored_filename}",
        data=data,
        method=method,
        headers={
            "X-Storage-Key": STORAGE_API_KEY,
            "User-Agent": "sp-system-backend",
            "Content-Type": "application/octet-stream",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        if error.code == 404 and method == "GET":
            raise FileNotFoundError("Stored file not found") from error
        raise RuntimeError(f"Remote storage {method} failed: HTTP {error.code}") from error


def _upload_remote(stored_filename: str, path: Path):
    _remote_request("PUT", stored_filename, path.read_bytes())


async def save_excel_file(file: UploadFile):
    if not file.filename:
        raise ValueError("Filename is required")

    original_name = file.filename.replace("\\", "/").split("/")[-1]

    if Path(original_name).suffix.lower() != ".xlsx":
        raise ValueError("Only .xlsx files are supported")

    stored_name = f"{uuid.uuid4().hex}.xlsx"
    # remote: พักไฟล์ไว้ในโฟลเดอร์ชั่วคราวก่อนส่งไป server
    staging_dir = Path(tempfile.gettempdir()) if IS_REMOTE else UPLOAD_DIR
    file_path = staging_dir / stored_name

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

        if IS_REMOTE:
            _upload_remote(stored_name, file_path)
            file_path.unlink(missing_ok=True)

        return {
            "original_filename": original_name,
            "stored_filename": stored_name,
            "file_size": file_size,
            "content_type": file.content_type,
            "week_no": date.today().isocalendar().week
        }

    except Exception:
        file_path.unlink(missing_ok=True)
        raise

    finally:
        await file.close()


@contextmanager
def open_stored_file(stored_filename: str, write: bool = False):
    """คืน path ของไฟล์ให้อ่าน/แก้ไขได้
    local : path ใน uploads ตรงๆ
    remote: ดาวน์โหลดมาไว้ไฟล์ชั่วคราว ถ้า write=True จะอัปโหลดกลับเมื่อแก้เสร็จ
    """
    # ใช้เฉพาะชื่อไฟล์ UUID ที่อยู่ในฐานข้อมูล
    if not IS_REMOTE:
        file_path = UPLOAD_DIR / stored_filename

        if not file_path.is_file():
            raise FileNotFoundError("Stored file not found")

        yield file_path
        return

    data = _remote_request("GET", stored_filename)

    with tempfile.TemporaryDirectory() as temp_dir:
        file_path = Path(temp_dir) / stored_filename
        file_path.write_bytes(data)

        yield file_path

        if write:
            _upload_remote(stored_filename, file_path)


def remove_stored_file(stored_filename: str):
    if IS_REMOTE:
        _remote_request("DELETE", stored_filename)
        return

    file_path = UPLOAD_DIR / stored_filename
    file_path.unlink(missing_ok=True)
