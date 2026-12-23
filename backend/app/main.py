# จุดเริ่มของ FastAPI: สร้าง app, ตั้ง CORS และรวม router ทุกตัว
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.core.config import API_DOCS
from app.routers.admin import router as admin_router
from app.routers.auth import router as auth_router
from app.routers.files import router as files_router
from app.routers.order_import import router as order_import_router
from app.routers.orders import router as orders_router
from app.routers.packing import router as packing_router
from app.routers.storage import router as storage_router


# โครงสร้างตารางสร้าง/แก้ด้วยไฟล์ใน sql/ เท่านั้น (user ของระบบสร้างตารางเองไม่ได้ และกันสร้างตารางไม่ครบโดยไม่รู้ตัว)


app = FastAPI(
    title="Spare Part System",
    description="Backend API for Spare Part System",
    version="1.0.0",
    openapi_url="/openapi.json" if API_DOCS else None  # None = ปิด /docs และ /redoc ด้วย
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