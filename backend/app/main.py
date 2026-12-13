# จุดเริ่มของ FastAPI: สร้าง app, ตั้ง CORS และรวม router ทุกตัว
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy.exc import ProgrammingError

from app.database.connection import Base, engine

from app.models.order_import import ImportBatch, ImportRow, ItemHistory, OrderItem, SheetColumn
from app.models.packing_list import PackingList
from app.models.uploaded_file import UploadedFile
from app.models.user import PasswordResetRequest, PasswordSetupToken, RegisterRequest, Role, User, UserSession

from app.routers.admin import router as admin_router
from app.routers.auth import router as auth_router
from app.routers.display import router as display_router
from app.routers.files import router as files_router
from app.routers.order_import import router as order_import_router
from app.routers.orders import router as orders_router
from app.routers.packing import router as packing_router
from app.routers.storage import router as storage_router


try:
    Base.metadata.create_all(bind=engine)
except ProgrammingError as error:
    # user ของระบบ (sp_dev) สร้างตารางเองไม่ได้ ถ้ามีตารางใหม่ต้องให้ผู้ดูแลรันไฟล์ใน sql/ ก่อน
    # (ไม่ทำให้ระบบทั้งหมดล่ม ส่วนที่ใช้ตารางใหม่จะแจ้งเตือนเอง)
    logging.getLogger(__name__).warning("create_all failed: %s", str(error).splitlines()[0])


app = FastAPI(
    title="Spare Part System",
    description="Backend API for Spare Part System",
    version="1.0.0"
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

# บีบอัด response ที่ใหญ่กว่า 1 KB (ตารางคำสั่งซื้อหลายพันแถวเล็กลงหลายเท่า)
app.add_middleware(GZipMiddleware, minimum_size=1000)


app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(files_router)
app.include_router(order_import_router)
app.include_router(orders_router)
app.include_router(packing_router)
app.include_router(storage_router)
app.include_router(display_router)


@app.get("/")
def root():
    return {
        "message": "Spare Part System - API",
        "status": "running"
    }


@app.get("/status")
def health_check():
    return {
        "status": "Ready"
    }