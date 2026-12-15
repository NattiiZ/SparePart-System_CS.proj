"""ข้อมูลที่แสดงในใบ Packing List ของแต่ละรายการ อ่านจากคอลัมน์ของ order_items (ไม่เก็บซ้ำในตารางใบแพ็ค)

ค่าแปลงด้วย display_value เหมือนตาราง /orders/sheet ผลจึงตรงกับที่หน้าเว็บเห็น
คีย์ใบย่อย (subkey) ต้องตรงกับ subKeyOf ใน frontend/src/pages/packing/packing-groups.js
"""
import re

from sqlalchemy.orm import Session

from app.models.order_import import OrderItem
from app.services.files.excel import display_value


DEFAULT_CUSTOMER = "Haier Electrical Appliances (Thailand)"


class LineBuilder:
    """สร้างข้อมูลแสดงผลของรายการ order (คงชื่อเดิมไว้ ผู้เรียกไม่ต้องแก้)"""

    def __init__(self, db: Session | None = None):
        self.db = db

    def line(self, item: OrderItem) -> dict:
        def text(value):
            return "" if value is None else display_value(value)

        haier = text(item.material_code) or "-"
        customer_part = text(item.customer_part_no) or "-"
        return {
            "itemKey": str(item.id),
            "item": item.item_no,
            "itemPlan": item.item_no,
            "source": item.sheet.source,
            "customer": text(item.customer_name) or DEFAULT_CUSTOMER,
            "so": text(item.sales_doc),
            "poNo": text(item.customer_po) or "-",
            "customerPartNo": customer_part,
            "haierPartNo": haier,
            "partNo": haier if haier != "-" else customer_part,
            "description": text(item.description) or "-",
            # WEEK ตามไฟล์ (รูปแบบผิดใช้ข้อความดิบในไฟล์)
            "week": f"W{item.week:02d}" if item.week else week_text(item),
            "reqDate": str(text(item.req_date)),
            "loading": text(item.loading),
            "pending": max(item.order_qty or 0, 0),
            # ยกเลิก = Pending เป็น 0 หรือ Status Sent เป็น Cancel (เกณฑ์เดียวกับหน้า Orders)
            "cancelled": (item.order_qty or 0) <= 0 or "cancel" in str(item.status_sent or "").lower(),
        }


def week_text(item: OrderItem) -> str:
    for key, value in (item.cells or {}).items():
        if key.casefold() == "week" and value is not None and not isinstance(value, dict):
            return str(value).strip()
    return ""


def week_label(week) -> str:
    match = re.search(r"\d+", str(week or ""))
    number = int(match.group()) if match else 0
    return f"W{number:02d}" if number > 0 else (str(week or "-").strip() or "-")


def week_number(week) -> int:
    match = re.search(r"\d+", str(week or ""))
    return int(match.group()) if match else 0


def sub_key(line: dict) -> str:
    """คีย์ใบย่อย (สัปดาห์ + PO + SO + ลูกค้า) เหมือน subKeyOf ของหน้าเว็บ"""
    text = lambda v: str(v if v not in (None, "") else "-").strip() or "-"
    return f"{week_label(line['week'])}__{text(line['poNo'])}__{text(line['so'])}__{text(line['customer'])}"


def header_of(lines: list[dict]) -> dict:
    """หัวใบ (ลูกค้า / PO / SO / สัปดาห์) คำนวณจากรายการในใบ"""
    if not lines:
        return {"customer": "-", "poNo": "-", "so": "-", "week": "-"}
    first = lines[0]
    sos = sorted({str(ln["so"]).strip() or "-" for ln in lines})
    weeks = sorted({week_number(ln["week"]) for ln in lines} - {0})
    if not weeks:
        week = week_label(first["week"])
    elif len(weeks) == 1:
        week = f"W{weeks[0]:02d}"
    else:
        week = f"W{weeks[0]:02d}–W{weeks[-1]:02d}"
    return {
        "customer": str(first["customer"]).strip() or "-",
        "poNo": str(first["poNo"]).strip() or "-",
        "so": ", ".join(sos),
        "week": week,
    }
