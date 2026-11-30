import re
import secrets

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import FileResponse

from app.core.config import MAX_FILE_SIZE, STORAGE_API_KEY, UPLOAD_DIR


# endpoint ภายในสำหรับให้ backend บนเครื่อง dev มาอ่าน/เขียนไฟล์ใน uploads ของ server
# เปิดใช้เฉพาะเมื่อตั้ง STORAGE_API_KEY ไว้ใน .env ของ server
router = APIRouter(prefix="/storage", tags=["Storage"], include_in_schema=False)

NAME_PATTERN = re.compile(r"^[0-9a-f]{32}\.xlsx$")

# ห้าม Cloudflare/proxy cache เด็ดขาด (ไฟล์ .xlsx ถูก cache ตามนามสกุลโดยอัตโนมัติ)
NO_STORE = {"Cache-Control": "no-store, private", "CDN-Cache-Control": "no-store"}


def check_access(stored_filename: str, key: str | None):
    if not STORAGE_API_KEY or not key or not secrets.compare_digest(key, STORAGE_API_KEY):
        raise HTTPException(404, "Not found", headers=NO_STORE)

    if not NAME_PATTERN.match(stored_filename):
        raise HTTPException(400, "Invalid filename", headers=NO_STORE)

    return UPLOAD_DIR / stored_filename


@router.get("/{stored_filename}")
def read_file(stored_filename: str, x_storage_key: str | None = Header(default=None)):
    path = check_access(stored_filename, x_storage_key)

    if not path.is_file():
        raise HTTPException(404, "Stored file not found", headers=NO_STORE)

    return FileResponse(path, headers=NO_STORE)


@router.put("/{stored_filename}")
async def write_file(
    stored_filename: str,
    request: Request,
    x_storage_key: str | None = Header(default=None)
):
    path = check_access(stored_filename, x_storage_key)

    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_FILE_SIZE:
            raise HTTPException(413, "File size exceeds 20 MB")

    # เขียนไฟล์ชั่วคราวก่อนแล้วค่อยแทนที่ กันไฟล์เสียถ้าเขียนไม่ครบ
    temp_path = path.with_suffix(".tmp")
    temp_path.write_bytes(data)
    temp_path.replace(path)

    return {"stored_filename": stored_filename, "file_size": len(data)}


@router.delete("/{stored_filename}")
def delete_file(stored_filename: str, x_storage_key: str | None = Header(default=None)):
    path = check_access(stored_filename, x_storage_key)
    path.unlink(missing_ok=True)

    return {"deleted": stored_filename}
