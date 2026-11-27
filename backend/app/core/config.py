import os
from pathlib import Path

from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parents[2]

load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")

UPLOAD_DIR = BASE_DIR / "uploads"

MAX_FILE_SIZE = 20 * 1024 * 1024

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
# ปิด/เปิดระบบ login (ตั้ง AUTH_ENABLED=true ใน .env เพื่อเปิด)
AUTH_ENABLED = os.getenv("AUTH_ENABLED", "false").lower() == "true"

# ใช้สร้างลิงก์ตั้งรหัสผ่าน
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
