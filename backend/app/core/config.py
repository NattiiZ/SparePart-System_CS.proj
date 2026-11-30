import os
from pathlib import Path

from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parents[2]

load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")

UPLOAD_DIR = BASE_DIR / "uploads"

MAX_FILE_SIZE = 20 * 1024 * 1024

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

AUTH_ENABLED = os.getenv("AUTH_ENABLED", "false").lower() == "true"

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


# ---------- ที่เก็บไฟล์ ----------
# local  = เก็บไฟล์ใน uploads/ ของเครื่องนี้ (ใช้บน server)
# remote = ดึง/ส่งไฟล์จาก server ผ่าน /internal/storage (ใช้บนเครื่อง dev ที่ต่อ DB เดียวกัน)
STORAGE_MODE = os.getenv("STORAGE_MODE", "local").lower()

# URL ของ backend บน server เช่น https://sp-tracking.natt-server.online/api
STORAGE_URL = os.getenv("STORAGE_URL", "").rstrip("/")

# key ที่ใช้ร่วมกันระหว่าง server กับเครื่อง dev (server: ว่าง = ปิด endpoint)
STORAGE_KEY = os.getenv("STORAGE_KEY", "")

if STORAGE_MODE == "remote" and not (STORAGE_URL and STORAGE_KEY):
    raise RuntimeError("STORAGE_MODE=remote ต้องตั้ง STORAGE_URL และ STORAGE_KEY ใน .env")
