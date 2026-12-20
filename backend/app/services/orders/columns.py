"""คอลัมน์ของไฟล์ order (DOOR FOAM / Planning SP) ที่เดียวของทั้งระบบ

ทุกส่วนอ่านจากที่นี่: อ่านไฟล์ (reader) / เทียบ (diff) / บันทึก (importer) / แสดง (view) / export
owner
  file    = ค่ามาจากไฟล์ เก็บในคอลัมน์ของตาราง orders
  system  = ระบบเป็นคนอัปเดต ไม่รับค่าจากไฟล์ (ค่าในไฟล์ถูกข้าม) export เติมค่าจากระบบ
คอลัมน์อื่นในไฟล์ที่ไม่อยู่ในรายการนี้ (Stock, Job Qty, Production, PD Finished, คอลัมน์ว่าง ฯลฯ) ไม่เก็บ
"""
from dataclasses import dataclass


@dataclass(frozen=True)
class Col:
    header: str             # ชื่อหัวตารางมาตรฐาน (ใช้ตอน export และเป็นกุญแจของค่าในแถว)
    field: str | None       # คอลัมน์ในตาราง orders (None = คอลัมน์ระบบที่คำนวณ)
    owner: str              # file / system
    aliases: tuple = ()     # ชื่อหัวตารางอื่นที่ยอมรับ (ไม่สนตัวพิมพ์ใหญ่-เล็ก ช่องว่างซ้ำ)
    kind: str = "text"      # text / int / date / week
    required: bool = False  # ไฟล์ต้องมีคอลัมน์นี้
    sources: tuple = ("DOOR", "SP")
    width: int = 14         # ความกว้างตอน export


COLUMNS = (
    Col("Status Packed", None, "system", width=12),
    Col("Item", "item_no", "file", kind="int", required=True, width=7),
    Col("LINE", "line", "file", sources=("DOOR",), width=10),
    Col("Name", "customer_name", "file", aliases=("customer", "customer name"), width=28),
    Col("Sales Document", "sales_doc", "file", required=True),
    Col("Customer purchase order", "customer_po", "file", width=24),
    Col("CUSTOMER PART NO.", "customer_part_no", "file", aliases=("customer part no",), width=18),
    Col("Material Code", "material_code", "file", required=True, width=18),
    Col("Material Description", "description", "file", aliases=("material desc", "part description"), width=30),
    Col("Product", "product", "file", width=9),
    Col("WEEK", "week", "file", kind="week", required=True, width=8),
    Col("Create Date", "create_date", "file", kind="date", required=True, width=12),
    Col("Req. Delivery date", "req_date", "file", kind="date", required=True, width=12),
    Col("Pending", "order_qty", "file", kind="int", required=True, width=9),
    Col("Finshed", None, "system", aliases=("finished",), width=9),
    Col("Balance", None, "system", width=9),
    Col("Loading", "loading", "file", width=10),
    Col("Order Type", "order_type", "file", width=10),
    Col("JOB", "job", "file", aliases=("job no.", "job no"), width=14),
    Col("SP Remark", "sp_remark", "file", aliases=("planning remark",), width=24),
    # หัวซ้ำได้ (ไฟล์ SP เดิมมี Sale Remark 2 คอลัมน์): ข้อความต่อกันด้วย " / "
    Col("Sale Remark", "sale_remark", "file", width=24),
    Col("Update", None, "system", width=12),
    Col("CF. Delivery date", None, "system", width=12),
    Col("Status", None, "system", width=10),
    Col("Packing List", None, "system", width=18),
)

FILE_COLUMNS = tuple(c for c in COLUMNS if c.owner == "file")
FIELDS = tuple(c.field for c in FILE_COLUMNS)              # คอลัมน์ของ orders ที่มาจากไฟล์ (รวม item_no)
VALUE_FIELDS = tuple(f for f in FIELDS if f != "item_no")  # คอลัมน์ที่เทียบ / แก้ได้
BY_FIELD = {c.field: c for c in FILE_COLUMNS}

SHEET_PREFIX = {"DOOR": "DOOR FOAM", "SP": "Planning SP"}


def normalize(header) -> str:
    return " ".join(str(header).split()).casefold()


_LOOKUP = {}
for _col in COLUMNS:
    for _name in (_col.header, *_col.aliases):
        _LOOKUP[normalize(_name)] = _col


def column_of(header):
    """หัวตารางในไฟล์ -> Col (ไม่รู้จัก = None = ไม่เก็บ)"""
    if header is None:
        return None
    return _LOOKUP.get(normalize(header))


def columns_for(source: str):
    return tuple(c for c in COLUMNS if source in c.sources)


def sheet_name(source: str, plan_year: int) -> str:
    return f"{SHEET_PREFIX[source]} {plan_year}"
