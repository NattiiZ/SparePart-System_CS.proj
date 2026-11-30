import re
import urllib.error
import urllib.request
import uuid
from datetime import date
from pathlib import Path

from fastapi import UploadFile
from openpyxl import load_workbook

from app.core.config import MAX_FILE_SIZE, STORAGE_KEY, STORAGE_MODE, STORAGE_URL, UPLOAD_DIR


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


STORED_NAME = re.compile(r"^[0-9a-f]{32}\.xlsx$")


def is_stored_name(name: str) -> bool:
    return bool(STORED_NAME.match(name))


# ---------- remote storage (เครื่อง dev ดึง/ส่งไฟล์จาก server) ----------
def _remote(method: str, stored_filename: str, data: bytes | None = None) -> bytes:
    request = urllib.request.Request(
        f"{STORAGE_URL}/internal/storage/{stored_filename}",
        data=data,
        method=method,
        headers={
            "X-Storage-Key": STORAGE_KEY,
            "Content-Type": "application/octet-stream",
            "User-Agent": "sp-tracking-backend",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        if error.code == 404:
            raise FileNotFoundError("Stored file not found on server")
        raise RuntimeError(f"Storage server error {error.code}")
    except urllib.error.URLError as error:
        raise RuntimeError(f"Cannot reach storage server: {error.reason}")


def push_stored_file(stored_filename: str):
    """ส่งไฟล์ในเครื่องขึ้น server (เรียกหลังอัปโหลดหรือแก้ไฟล์)"""
    if STORAGE_MODE != "remote":
        return
    _remote("PUT", stored_filename, (UPLOAD_DIR / stored_filename).read_bytes())


def get_stored_file(stored_filename: str) -> Path:
    # ใช้เฉพาะชื่อไฟล์ UUID ที่อยู่ในฐานข้อมูล
    if not is_stored_name(stored_filename):
        raise FileNotFoundError("Stored file not found")

    file_path = UPLOAD_DIR / stored_filename

    if STORAGE_MODE == "remote":
        # ดึงใหม่ทุกครั้ง เพื่อให้ได้ไฟล์ล่าสุดที่คนอื่นแก้บน server
        content = _remote("GET", stored_filename)
        tmp = file_path.with_suffix(".part")
        tmp.write_bytes(content)
        tmp.replace(file_path)
        return file_path

    if not file_path.is_file():
        raise FileNotFoundError("Stored file not found")

    return file_path


def remove_stored_file(stored_filename: str):
    if not is_stored_name(stored_filename):
        return
    (UPLOAD_DIR / stored_filename).unlink(missing_ok=True)
    if STORAGE_MODE == "remote":
        try:
            _remote("DELETE", stored_filename)
        except FileNotFoundError:
            pass
