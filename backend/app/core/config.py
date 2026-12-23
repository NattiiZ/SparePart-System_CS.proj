# =====================================================================
# ค่าตั้งค่าของ backend รวมไว้ที่เดียว
#   - ค่าที่ต่างกันตามเครื่อง/เซิร์ฟเวอร์ อ่านจากไฟล์ backend/.env
#   - ค่าคงที่ของระบบ (limit, เวลา, role) ปรับได้ที่ไฟล์นี้
# =====================================================================
import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv


# ---------- Paths / .env ----------
BASE_DIR = Path(__file__).resolve().parents[2]

load_dotenv(BASE_DIR / ".env")


# ---------- Database ----------
DATABASE_URL = os.getenv("DATABASE_URL")

# ฐานข้อมูลอยู่ไกล (DDNS) เน็ตหลุดเป็นช่วงๆ: สายที่ค้างต้องถูกตัดเร็ว ไม่ใช่ค้างจนหน้าเว็บ timeout
DB_POOL_RECYCLE_SECONDS = 300


# ---------- File upload / storage ----------
UPLOAD_DIR = BASE_DIR.parent / "uploads"

MAX_FILE_SIZE = 20 * 1024 * 1024

# ไฟล์ template ให้ผู้ใช้โหลดจากหน้า Files (วางไฟล์เองที่ backend/templates/SparePartTacking_SP_RF_ Template.xlsx)
TEMPLATE_FILE = BASE_DIR / "templates" / "SparePartTacking_SP_RF_ Template.xlsx"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


# หน้า /docs เปิดเฉพาะตอนรันในเครื่อง (ตั้ง API_DOCS=on / off เพื่อบังคับ)
API_DOCS = os.getenv("API_DOCS", "").strip().lower()
API_DOCS = API_DOCS == "on" if API_DOCS else FRONTEND_URL.startswith(("http://localhost", "http://127.0.0.1"))


FILE_STORAGE = os.getenv("FILE_STORAGE", "local").strip().lower()

REMOTE_STORAGE_URL = os.getenv("REMOTE_STORAGE_URL", "").rstrip("/")

STORAGE_API_KEY = os.getenv("STORAGE_API_KEY", "")


if FILE_STORAGE not in ("local", "remote"):
    raise ValueError("FILE_STORAGE must be 'local' or 'remote'")

if FILE_STORAGE == "remote" and not (REMOTE_STORAGE_URL and STORAGE_API_KEY):
    raise ValueError("FILE_STORAGE=remote requires REMOTE_STORAGE_URL and STORAGE_API_KEY")


# ---------- HTTP ----------
XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# ห้าม browser / CDN เก็บ cache คำตอบ
NO_STORE = {"Cache-Control": "no-store, private", "CDN-Cache-Control": "no-store"}


# ---------- Roles ----------
REGISTER_ROLES = ("sales", "packer")  # สมัครเป็น admin เองไม่ได้
# role ที่ตั้งผ่านเว็บได้ (superadmin สร้างได้จาก python -m app.create_admin เท่านั้น)
ROLES = ("admin", *REGISTER_ROLES)
# role ที่เข้าหน้าจัดการผู้ใช้ได้
ADMIN_ROLES = ("superadmin", "admin")
# สิทธิ์ตามฝ่าย (ต้องตรงกับ ROLE_MENUS ใน frontend/src/config.js)
FILE_ROLES = (*ADMIN_ROLES, "sales")   # อัปโหลด / นำเข้า / ลบไฟล์
PACK_ROLES = (*ADMIN_ROLES, "packer")  # บันทึก / ยืนยัน / ยกเลิกใบแพ็ค


# ---------- Session / login ----------
# login ผิดเกินนี้ภายในช่วงเวลา ต้องรอ (นับแยกตาม IP)
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_MAX_FAILS_ACCOUNT = 5   # ต่อบัญชี
LOGIN_MAX_FAILS_IP = 30       # รวมทุกบัญชี (ออฟฟิศเดียวกันมักใช้ IP เดียวกัน)

SESSION_AGE = timedelta(hours=12)
REMEMBER_AGE = timedelta(days=7)
# ไม่ได้ใช้งานเกินนี้ต้อง login ใหม่ (ทั้งแบบจดจำและไม่จดจำ)
IDLE_TIMEOUT = timedelta(minutes=30)
# อัปเดต last_seen_at ไม่ถี่กว่านี้ ไม่ต้องเขียน DB ทุก request
TOUCH_INTERVAL = timedelta(seconds=30)

# ลิงก์ตั้ง/รีเซ็ตรหัสผ่านหมดอายุหลังออกลิงก์ (ยังใช้ได้ครั้งเดียว และแอดมินยกเลิกได้)
SETUP_TOKEN_AGE = timedelta(hours=72)

# รหัสผ่าน 8-128 ตัว (ต้องตรงกับ frontend/src/config.js)
MIN_PASSWORD = 8
MAX_PASSWORD = 128
# ชื่อ / นามสกุล ช่องละไม่เกิน 50 ตัว (ต้องตรงกับ varchar(50) ใน DB และ frontend/src/config.js)
MAX_NAME = 50


# ---------- Excel / order import limits ----------
# หาแถวหัวตารางใน N แถวแรกของชีต
HEADER_SCAN_ROWS = 15
# ไฟล์ order: จำกัดขนาดชีตที่อ่าน
ORDER_MAX_ROWS = 50000
ORDER_MAX_COLUMNS = 200
# จำนวนชีตที่ cache ไว้ในหน่วยความจำ (หน้า Orders)
ORDER_SHEET_CACHE_MAX = 8
