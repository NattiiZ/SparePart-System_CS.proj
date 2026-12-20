# โหลด model ทุกตัวพร้อมกัน (relationship อ้างชื่อคลาสข้ามไฟล์ เช่น "User", "Order")
from app.models import order_import, packing_list, user  # noqa: F401
