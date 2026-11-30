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

# ที่เก็บไฟล์ Excel
#   local  = เก็บใน backend/uploads ของเครื่องนี้ (ค่าเริ่มต้น ใช้บน server)
#   remote = ส่งไฟล์ไปเก็บที่ backend ของ server ผ่าน /storage (ใช้ตอน dev บน local)
FILE_STORAGE = os.getenv("FILE_STORAGE", "local").strip().lower()

# remote: URL ของ backend บน server เช่น https://sp-tracking.natt-server.online/api
REMOTE_STORAGE_URL = os.getenv("REMOTE_STORAGE_URL", "").rstrip("/")

# รหัสลับร่วมกันระหว่าง server กับเครื่อง dev
#   บน server: ตั้งค่าเพื่อเปิด endpoint /storage (ไม่ตั้ง = ปิด)
#   บน local : ต้องตรงกับของ server
STORAGE_API_KEY = os.getenv("STORAGE_API_KEY", "")

if FILE_STORAGE not in ("local", "remote"):
    raise ValueError("FILE_STORAGE must be 'local' or 'remote'")

if FILE_STORAGE == "remote" and not (REMOTE_STORAGE_URL and STORAGE_API_KEY):
    raise ValueError("FILE_STORAGE=remote requires REMOTE_STORAGE_URL and STORAGE_API_KEY")
