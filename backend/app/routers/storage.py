import hmac

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import FileResponse, Response

from app.core.config import MAX_FILE_SIZE, STORAGE_KEY, UPLOAD_DIR
from app.services.file_service import is_stored_name


# ให้ backend บนเครื่อง dev (STORAGE_MODE=remote) อ่าน/เขียนไฟล์ใน uploads/ ของ server
# เปิดใช้เมื่อตั้ง STORAGE_KEY ใน .env ของ server เท่านั้น
router = APIRouter(prefix="/internal/storage", tags=["Internal"], include_in_schema=False)


def _check(name: str, key: str | None):
    if not STORAGE_KEY or not key or not hmac.compare_digest(key, STORAGE_KEY):
        raise HTTPException(403, "Forbidden")
    if not is_stored_name(name):
        raise HTTPException(400, "Invalid file name")
    return UPLOAD_DIR / name


@router.get("/{name}")
def get_file(name: str, x_storage_key: str | None = Header(default=None)):
    path = _check(name, x_storage_key)
    if not path.is_file():
        raise HTTPException(404, "Stored file not found")
    return FileResponse(path, media_type="application/octet-stream")


@router.put("/{name}")
async def put_file(name: str, request: Request, x_storage_key: str | None = Header(default=None)):
    path = _check(name, x_storage_key)
    body = await request.body()
    if not body or len(body) > MAX_FILE_SIZE:
        raise HTTPException(400, "Invalid file size")
    tmp = path.with_suffix(".part")
    tmp.write_bytes(body)
    tmp.replace(path)
    return {"stored": name, "size": len(body)}


@router.delete("/{name}")
def delete_file(name: str, x_storage_key: str | None = Header(default=None)):
    path = _check(name, x_storage_key)
    path.unlink(missing_ok=True)
    return Response(status_code=204)
