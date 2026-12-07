import os
from pathlib import Path

from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parents[2]

load_dotenv(BASE_DIR / ".env")


DATABASE_URL = os.getenv("DATABASE_URL")

UPLOAD_DIR = BASE_DIR.parent / "uploads"

MAX_FILE_SIZE = 20 * 1024 * 1024

# ไฟล์ template ให้ผู้ใช้โหลดจากหน้า Files (วางไฟล์เองที่ backend/templates/template.xlsx)
TEMPLATE_FILE = BASE_DIR / "templates" / "template.xlsx"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


FILE_STORAGE = os.getenv("FILE_STORAGE", "local").strip().lower()

REMOTE_STORAGE_URL = os.getenv("REMOTE_STORAGE_URL", "").rstrip("/")

# กุญแจของหน้าจอแสดงผล (/monitor) เปิดดูสรุปงานได้โดยไม่ต้อง login (ว่าง = ปิดหน้าจอแสดงผล)
DISPLAY_API_KEY = os.getenv("DISPLAY_API_KEY", "").strip()

STORAGE_API_KEY = os.getenv("STORAGE_API_KEY", "")


if FILE_STORAGE not in ("local", "remote"):
    raise ValueError("FILE_STORAGE must be 'local' or 'remote'")

if FILE_STORAGE == "remote" and not (REMOTE_STORAGE_URL and STORAGE_API_KEY):
    raise ValueError("FILE_STORAGE=remote requires REMOTE_STORAGE_URL and STORAGE_API_KEY")
