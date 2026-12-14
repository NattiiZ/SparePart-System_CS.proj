"""เปรียบเทียบรายการจากไฟล์ (ParsedFile) กับรายการที่อยู่ในระบบแล้ว (order_items) ทุกคอลัมน์

ฟังก์ชันล้วน ไม่แตะฐานข้อมูล ผลลัพธ์ของแต่ละแถว:
  new       Item ยังไม่เคยมีในระบบ
  same      มีแล้วและไม่มีคอลัมน์ไหนเปลี่ยน
  changed   มีแล้วแต่มีคอลัมน์เปลี่ยน แต่ละคอลัมน์ที่เปลี่ยนมี 3 แบบ:
              fill       เดิมว่าง ไฟล์ใหม่มีค่า -> ใส่ให้เสมอ (ไม่ได้ทับข้อมูลใคร เช่นคอลัมน์ใหม่ของไฟล์)
              overwrite  เดิมมีค่า ไฟล์ใหม่เป็นค่าอื่น -> ผู้ใช้ต้องเลือก (ค่าเริ่มต้น = คงเดิม)
              clear      เดิมมีค่า ไฟล์ใหม่ว่าง   -> ผู้ใช้ต้องเลือก (ค่าเริ่มต้น = คงเดิม)
  conflict  Item เดิมแต่ Sales Document หรือ Material Code ไม่ตรง (เลขถูกรันใหม่/ใช้ซ้ำ) ไม่บันทึกแถวนี้
  error     แถวในไฟล์ผิดรูปแบบ ต้องแก้ไฟล์
  missing   มีในระบบแต่หายจากไฟล์ (ติดป้าย ไม่ลบ)

ไม่เอามาเทียบ: คอลัมน์ที่ระบบเป็นเจ้าของ (Finshed, Status Sent), คอลัมน์ที่เป็นสูตร (ค่าที่คำนวณได้
ขยับตามแถว/ชีตอื่น), คอลัมน์ Update และคอลัมน์ที่ไฟล์ใหม่ไม่มี (ข้อมูลเดิมคงไว้)
"""
from dataclasses import dataclass, field

from app.services.orders.reader import (
    IGNORED_IN_DIFF, SYSTEM_OWNED, base_key, derive_fields, is_formula_cell, plain,
)


@dataclass
class DiffRow:
    source: str
    plan_year: int
    item_no: int | None
    row_no: int | None
    result: str
    data: dict | None = None
    diff: dict | None = None
    messages: list = field(default_factory=list)


def _norm(value):
    """ค่าที่ใช้เทียบ: ช่องว่างหน้าหลังข้อความไม่นับว่าต่าง ว่าง = None"""
    if isinstance(value, dict):
        value = plain(value) if "$d" in value or "$dt" in value else value
    value = value.isoformat() if hasattr(value, "isoformat") else value
    if isinstance(value, str):
        value = value.strip()
    return None if value in ("", None) else value


def comparable_key(key):
    name = base_key(key)
    return name not in SYSTEM_OWNED and name not in IGNORED_IN_DIFF


def compare_item(existing, cells, file_keys):
    """คืน (result, diff) ของ Item เดียวที่มีอยู่แล้ว

    existing: OrderItem หรือ dict ที่มี sales_doc, material_code, cells
    file_keys: ชื่อทุกคอลัมน์ของชีตในไฟล์ใหม่ (รวมคอลัมน์ที่แถวนี้ว่าง) ไว้ตรวจว่า "ถูกล้างค่า"
    """
    get = existing.get if isinstance(existing, dict) else lambda name: getattr(existing, name)
    old_cells = get("cells") or {}
    fields = derive_fields(cells)

    conflict = any(_norm(get(name)) != _norm(fields[name]) for name in ("sales_doc", "material_code"))

    diff = {}
    for key in file_keys:
        if not comparable_key(key):
            continue
        old, new = old_cells.get(key), cells.get(key)
        if is_formula_cell(old) or is_formula_cell(new):
            continue
        if _norm(old) == _norm(new):
            continue
        kind = "fill" if _norm(old) is None else ("clear" if _norm(new) is None else "overwrite")
        diff[key] = [old, new, kind]

    if conflict:
        return "conflict", diff
    return ("changed", diff) if diff else ("same", None)


def default_decision(diff):
    """ทุกช่องที่เปลี่ยนเป็น fill (ไม่ทับค่าเดิม) = ใช้ได้เลย ไม่งั้นคงเดิมจนกว่าผู้ใช้จะเลือก"""
    return "apply" if diff and all(kind == "fill" for _, _, kind in diff.values()) else "keep"


def compare(parsed_file, existing):
    """เปรียบเทียบทั้งไฟล์

    existing: dict ของรายการในระบบ {(source, plan_year, item_no): OrderItem หรือ dict}
              ต้องส่งมาเฉพาะ (source, plan_year) ที่อยู่ในไฟล์ เพราะ missing ตัดสินจากชุดนี้
    คืน list ของ DiffRow
    """
    rows = []
    seen = set()

    for sheet in parsed_file.sheets:
        file_keys = [c.key for c in sheet.columns]
        for parsed in sheet.rows:
            messages = [*parsed.errors, *parsed.warnings]
            base = dict(
                source=sheet.source, plan_year=sheet.plan_year,
                item_no=parsed.item_no, row_no=parsed.row_no,
            )

            if parsed.errors:
                rows.append(DiffRow(**base, result="error", data=parsed.cells, messages=messages))
                if parsed.item_no is not None:
                    seen.add((sheet.source, sheet.plan_year, parsed.item_no))
                continue

            key = (sheet.source, sheet.plan_year, parsed.item_no)
            seen.add(key)
            item = existing.get(key)

            if item is None:
                rows.append(DiffRow(**base, result="new", data=parsed.cells, messages=messages))
                continue

            result, diff = compare_item(item, parsed.cells, file_keys)
            rows.append(DiffRow(
                **base, result=result,
                data=None if result == "same" else parsed.cells,  # same ไม่ต้องเก็บ (ไม่ได้ใช้ตอนบันทึก)
                diff=diff, messages=messages,
            ))

    sheet_keys = {(s.source, s.plan_year) for s in parsed_file.sheets}
    for key, item in sorted(existing.items(), key=lambda kv: kv[0]):
        source, plan_year, item_no = key
        if (source, plan_year) not in sheet_keys or key in seen:
            continue
        already = item.get("missing") if isinstance(item, dict) else item.missing
        if not already:
            rows.append(DiffRow(
                source=source, plan_year=plan_year, item_no=item_no,
                row_no=None, result="missing",
            ))

    return rows


def summarize(rows):
    """นับผลตามประเภท แยกต่อแหล่ง (DOOR/SP) และรวม"""
    names = ("new", "same", "changed", "conflict", "error", "missing", "warning")
    total = dict.fromkeys(names, 0)
    by_source = {}

    for row in rows:
        counts = by_source.setdefault(row.source, dict.fromkeys(names, 0))
        counts[row.result] += 1
        total[row.result] += 1
        if row.result != "error" and row.messages:
            counts["warning"] += 1
            total["warning"] += 1

    return {"total": total, "by_source": by_source}
