"""เปรียบเทียบรายการจากไฟล์ (ParsedFile) กับรายการที่อยู่ในระบบแล้ว (orders) ทีละคอลัมน์ของไฟล์

ฟังก์ชันล้วน ไม่แตะฐานข้อมูล ผลลัพธ์ของแต่ละแถว:
  new       Item ยังไม่เคยมีในระบบ
  same      มีแล้วและไม่มีคอลัมน์ไหนเปลี่ยน
  changed   มีแล้วแต่มีคอลัมน์เปลี่ยน แต่ละคอลัมน์ที่เปลี่ยนมี 3 แบบ:
              fill       เดิมว่าง ไฟล์ใหม่มีค่า -> ใส่ให้เสมอ
              overwrite  เดิมมีค่า ไฟล์ใหม่เป็นค่าอื่น -> ผู้ใช้ต้องเลือก (ค่าเริ่มต้น = คงเดิม)
              clear      เดิมมีค่า ไฟล์ใหม่ว่าง   -> ผู้ใช้ต้องเลือก (ค่าเริ่มต้น = คงเดิม)
  conflict  Item เดิมแต่ Sales Document หรือ Material Code ไม่ตรง (เลขถูกรันใหม่/ใช้ซ้ำ) ไม่บันทึกแถวนี้
  error     แถวในไฟล์ผิดรูปแบบ ต้องแก้ไฟล์
  missing   มีในระบบแต่หายจากไฟล์ (ติดป้าย ไม่ลบ) นับเฉพาะ WEEK ที่อยู่ในไฟล์นี้
            (อัปไฟล์ทีละสัปดาห์ได้ สัปดาห์ที่ไม่อยู่ในไฟล์ไม่ถือว่าหาย)

เทียบเฉพาะคอลัมน์ที่ไฟล์เป็นเจ้าของและมีอยู่ในชีตนี้ (คอลัมน์ที่ไฟล์ไม่มี ข้อมูลเดิมคงไว้)
"""
from dataclasses import dataclass, field

from app.services.orders.reader import order_cells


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


def compare_item(order, cells, file_headers):
    """คืน (result, diff) ของ Item เดียวที่มีอยู่แล้ว  order = แถวใน orders"""
    old_cells = order_cells(order)
    conflict = any(
        old_cells.get(name) != cells.get(name) for name in ("Sales Document", "Material Code")
    )

    diff = {}
    for name in file_headers:
        if name == "Item":
            continue
        old, new = old_cells.get(name), cells.get(name)
        if old == new:
            continue
        kind = "fill" if old is None else ("clear" if new is None else "overwrite")
        diff[name] = [old, new, kind]

    if conflict:
        return "conflict", diff
    return ("changed", diff) if diff else ("same", None)


def default_decision(diff):
    """ทุกช่องที่เปลี่ยนเป็น fill (ไม่ทับค่าเดิม) = ใช้ได้เลย ไม่งั้นคงเดิมจนกว่าผู้ใช้จะเลือก"""
    return "apply" if diff and all(kind == "fill" for _, _, kind in diff.values()) else "keep"


def compare(parsed_file, existing):
    """เปรียบเทียบทั้งไฟล์

    existing: {(source, plan_year, item_no): Order} ของ (source, plan_year) ที่อยู่ในไฟล์
    คืน list ของ DiffRow
    """
    rows = []
    seen = set()
    weeks = {}   # (source, plan_year) -> WEEK ที่อยู่ในไฟล์

    for sheet in parsed_file.sheets:
        headers = list(dict.fromkeys(name for name, _ in sheet.columns))
        sheet_weeks = weeks.setdefault((sheet.source, sheet.plan_year), set())
        for parsed in sheet.rows:
            messages = [*parsed.errors, *parsed.warnings]
            base = dict(source=sheet.source, plan_year=sheet.plan_year, item_no=parsed.item_no, row_no=parsed.row_no)
            if parsed.fields.get("week"):
                sheet_weeks.add(parsed.fields["week"])

            if parsed.errors:
                rows.append(DiffRow(**base, result="error", data=parsed.cells, messages=messages))
                if parsed.item_no is not None:
                    seen.add((sheet.source, sheet.plan_year, parsed.item_no))
                continue

            key = (sheet.source, sheet.plan_year, parsed.item_no)
            seen.add(key)
            order = existing.get(key)
            if order is None:
                rows.append(DiffRow(**base, result="new", data=parsed.cells, messages=messages))
                continue

            result, diff = compare_item(order, parsed.cells, headers)
            rows.append(DiffRow(
                **base, result=result,
                data=None if result == "same" else parsed.cells,
                diff=diff, messages=messages,
            ))

    for key, order in sorted(existing.items(), key=lambda kv: kv[0]):
        source, plan_year, item_no = key
        if key in seen or order.missing or order.week not in weeks.get((source, plan_year), ()):
            continue
        rows.append(DiffRow(source=source, plan_year=plan_year, item_no=item_no, row_no=None, result="missing"))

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
