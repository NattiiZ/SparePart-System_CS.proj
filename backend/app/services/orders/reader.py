"""อ่านชีต DOOR FOAM / Planning SP จากไฟล์ติดตามออเดอร์ให้เป็นรายการ โดยเก็บ "ทุกคอลัมน์" ครบ

เป็นฟังก์ชันล้วน ไม่แตะฐานข้อมูล

หลักการ: ห้ามข้อมูลหายหรือเพี้ยนเงียบๆ
- เก็บทุกคอลัมน์ รวมคอลัมน์ที่ซ่อน และคอลัมน์ที่ไม่มีหัวตาราง (ซ่อน/ไม่ซ่อนเก็บเป็นธงไว้)
- ค่าเก็บตามชนิดเดิม (ตัวเลข/ข้อความ/วันที่/ค่าจริงเท็จ) ไม่แปลงเป็นข้อความหมด
  วันที่ = {"$d": "2026-01-06"}, วันที่+เวลา = {"$dt": ...}, สูตร = {"$f": "=...", "v": ค่าที่คำนวณไว้},
  ค่า error ของ Excel = {"$e": "#REF!"}
- ช่องว่างไม่เก็บ (ไม่มีกุญแจ = ว่าง)
- ตรวจนับแถวซ้ำอีกทางจาก XML ของไฟล์ ถ้าไม่เท่ากับที่อ่านได้ถือว่าอ่านไม่ครบ ไม่ยอมนำเข้า
- ชนิดข้อมูลที่ระบบใช้งาน (Item, จำนวน, วันที่) ผิดรูปแบบ = error ไม่ยอมนำเข้าจนกว่าจะแก้ไฟล์
"""
import math
import re
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from posixpath import join as posix_join, normpath
from xml.etree import ElementTree

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from app.core.config import HEADER_SCAN_ROWS, ORDER_MAX_COLUMNS as MAX_COLUMNS, ORDER_MAX_ROWS as MAX_ROWS


WEEK_PATTERN = re.compile(r"^W(\d{1,2})$")
MAX_WEEK = 53

# (source, ชื่อชีตขึ้นต้นด้วย)
SOURCES = (("DOOR", "door foam"), ("SP", "planning sp"))

ERROR_CODES = {"#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#GETTING_DATA"}

# ชื่อคอลัมน์ (ตัวพิมพ์เล็ก) ที่ระบบใช้ -> ชื่อหัวตารางที่เป็นไปได้
ALIASES = {
    "item_no": ("item",),
    "sales_doc": ("sales document",),
    "material_code": ("material code",),
    "week": ("week",),
    "create_date": ("create date",),
    "req_date": ("req. delivery date",),
    "order_qty": ("pending",),
    "finished_qty": ("finshed", "finished"),
    "status_sent": ("status sent",),
    "customer_po": ("customer purchase order",),
    "order_type": ("order type",),
    "job": ("job", "job no.", "job no"),
    "customer_part_no": ("customer part no.", "customer part no"),
    "description": ("material description", "material desc", "material desp", "part description"),
    "customer_name": ("name", "customer", "customer name"),
    "loading": ("loading",),
}

REQUIRED = ("item_no", "sales_doc", "material_code", "week", "create_date", "req_date", "order_qty")

# ค่าที่ระบบเป็นเจ้าของ: Finshed (จำนวนที่แพ็ค) ตั้งจากไฟล์ตอนเพิ่มรายการครั้งแรกเท่านั้น
# หลังจากนั้นมาจากใบ Packing List ที่ยืนยัน ไม่เก็บใน order_items.cells และไม่เอามาเทียบ
SYSTEM_OWNED = {"finshed", "finished"}

# คอลัมน์ที่เก็บแต่ไม่เอามาเทียบว่า "เปลี่ยน" (วันที่บันทึกของไฟล์เอง ขยับทุกรอบ)
IGNORED_IN_DIFF = {"update"}


class ReaderError(Exception):
    """ไฟล์อ่านไม่ได้ทั้งไฟล์ (ไม่มีชีต / ขาดคอลัมน์ที่จำเป็น / อ่านแถวไม่ครบ)"""

    def __init__(self, messages):
        self.messages = [messages] if isinstance(messages, str) else list(messages)
        super().__init__("; ".join(self.messages))


@dataclass
class ColumnInfo:
    key: str
    header: str | None
    position: int  # เริ่มที่ 1
    letter: str
    hidden: bool
    formula: bool


@dataclass
class ParsedRow:
    row_no: int
    item_no: int | None
    cells: dict
    fields: dict = field(default_factory=dict)
    warnings: list = field(default_factory=list)
    errors: list = field(default_factory=list)


@dataclass
class ParsedSheet:
    source: str
    sheet: str
    plan_year: int
    header_row: int
    columns: list = field(default_factory=list)
    rows: list = field(default_factory=list)
    warnings: list = field(default_factory=list)


@dataclass
class ParsedFile:
    sheets: list = field(default_factory=list)


# ---------- เข้ารหัส / ถอดรหัสค่าในช่อง ----------

def _blank(value):
    return value is None or (isinstance(value, str) and not value.strip())


def encode(value):
    """ค่าจากช่อง Excel -> ค่าที่เก็บเป็น JSON ได้โดยไม่เสียชนิดข้อมูล"""
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return {"$e": "#NUM!"}
        return value
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        if value.time() == time(0):
            return {"$d": value.date().isoformat()}
        return {"$dt": value.isoformat()}
    if isinstance(value, date):
        return {"$d": value.isoformat()}
    if isinstance(value, time):
        return {"$t": value.isoformat()}
    if isinstance(value, timedelta):
        return {"$td": value.total_seconds()}
    text = str(value)
    if text in ERROR_CODES:
        return {"$e": text}
    return text.replace("\x00", "")


def is_formula_cell(value):
    return isinstance(value, dict) and "$f" in value


def is_error_cell(value):
    if is_formula_cell(value):
        value = value.get("v")
    return isinstance(value, dict) and "$e" in value


def plain(value):
    """ค่าที่ใช้คำนวณ/เทียบ: สูตรใช้ค่าที่คำนวณไว้ วันที่เป็น date"""
    if is_formula_cell(value):
        value = value.get("v")
    if isinstance(value, dict):
        if "$d" in value:
            return date.fromisoformat(value["$d"])
        if "$dt" in value:
            return datetime.fromisoformat(value["$dt"])
        return None  # error / เวลา / ระยะเวลา ไม่ใช้เป็นค่าในระบบ
    return value


def is_empty_cell(value):
    return _blank(plain(value)) and not (isinstance(value, dict) and "$e" in value)


def to_text(value):
    value = plain(value)
    if _blank(value):
        return None
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value).strip()


def to_date(value):
    value = plain(value)
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return None


def to_qty(value):
    value = plain(value)
    if isinstance(value, bool) or _blank(value):
        return None
    if isinstance(value, (int, float)):
        try:
            return Decimal(str(value)).quantize(Decimal("0.001"))
        except InvalidOperation:
            return None
    return None  # ข้อความที่ดูเป็นตัวเลขไม่ยอมรับ ต้องแก้ในไฟล์ (กันอ่านผิด เช่น 1,000 / 1.000)


def to_item_no(value):
    value = plain(value)
    if isinstance(value, bool) or _blank(value):
        return None
    if isinstance(value, (int, float)):
        return int(value) if float(value).is_integer() and value > 0 else None
    text = str(value).strip()
    return int(text) if text.isdigit() and int(text) > 0 else None


def base_key(key):
    """ชื่อคอลัมน์ตัวพิมพ์เล็ก ตัดตัวเลขกำกับท้ายชื่อที่ซ้ำ เช่น "Sale Remark (2)" -> "sale remark" """
    return re.sub(r"\s\(\d+\)$", "", key).casefold()


def find_cell(cells, name):
    """คืน (กุญแจ, ค่า) ของคอลัมน์ตามชื่อฟิลด์ใน ALIASES (หัวซ้ำกันไม่นับ)"""
    for key, value in cells.items():
        if key.casefold() in ALIASES[name]:
            return key, value
    return None, None


def week_number(week):
    """ "W05" -> 5 (รูปแบบผิด / นอกช่วง 1-53 = None)"""
    match = WEEK_PATTERN.match(week or "")
    number = int(match.group(1)) if match else None
    return number if number and 1 <= number <= MAX_WEEK else None


def whole(qty):
    """จำนวนชิ้น (Decimal) -> int  ไม่ใช่จำนวนเต็ม = None"""
    if qty is None or qty != qty.to_integral_value():
        return None
    return int(qty)


def stored_cells(cells):
    """cells ที่เก็บลง order_items: ตัดคอลัมน์ที่ระบบเป็นเจ้าของ (Finshed) ออก"""
    return {key: value for key, value in cells.items() if base_key(key) not in SYSTEM_OWNED}


def derive_fields(cells):
    """ค่าที่ระบบใช้ค้นหา/กรอง ดึงจาก cells (ใช้ทั้งตอนอ่านไฟล์และตอนบันทึก ให้ตรงกันเสมอ)"""
    get = lambda name: find_cell(cells, name)[1]
    week = to_text(get("week"))
    return {
        "item_no": to_item_no(get("item_no")),
        "sales_doc": to_text(get("sales_doc")),
        "material_code": to_text(get("material_code")),
        "week": week.upper() if week else None,
        "create_date": to_date(get("create_date")),
        "req_date": to_date(get("req_date")),
        "order_qty": to_qty(get("order_qty")),
        "finished_qty": to_qty(get("finished_qty")),
        "status_sent": to_text(get("status_sent")),
        "customer_po": to_text(get("customer_po")),
        "order_type": to_text(get("order_type")),
        "job": to_text(get("job")),
        "customer_part_no": to_text(get("customer_part_no")),
        "description": to_text(get("description")),
        "customer_name": to_text(get("customer_name")),
        "loading": to_text(get("loading")),
    }


def item_values(cells):
    """ค่าคอลัมน์ของ order_items ที่ได้จาก cells (ชนิดตรงกับตาราง) ใช้ทุกที่ที่เขียน order_items"""
    fields = derive_fields(cells)
    return {
        "sales_doc": fields["sales_doc"],
        "material_code": fields["material_code"],
        "customer_part_no": fields["customer_part_no"],
        "description": fields["description"],
        "customer_name": fields["customer_name"],
        "customer_po": fields["customer_po"],
        "week": week_number(fields["week"]),
        "create_date": fields["create_date"],
        "req_date": fields["req_date"],
        "order_qty": whole(fields["order_qty"]),
        "order_type": fields["order_type"],
        "job": fields["job"],
        "loading": fields["loading"],
        "status_sent": fields["status_sent"],
    }


# ---------- อ่านไฟล์ ----------

def _sheet_part(archive, sheet_name):
    workbook = ElementTree.fromstring(archive.read("xl/workbook.xml"))
    rels = ElementTree.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    targets = {rel.get("Id"): rel.get("Target") for rel in rels}
    ns_main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    ns_rel = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

    for item in workbook.iter(f"{ns_main}sheet"):
        if item.get("name") == sheet_name:
            target = targets.get(item.get(f"{ns_rel}id"))
            if target:
                return target.lstrip("/") if target.startswith("/") else normpath(posix_join("xl", target))
    raise ReaderError(f"Sheet {sheet_name} not found in the file")


def _last_row_with_data(xml):
    """เลขแถวสุดท้ายที่มีค่าจริง (บางไฟล์มีแถวว่างที่จัดรูปแบบไว้เป็นล้านแถว)"""
    pos = max(xml.rfind(b"<v>"), xml.rfind(b"<is>"), xml.rfind(b"<v "))
    if pos < 0:
        return 0
    start = xml.rfind(b"<c ", 0, pos)
    match = re.match(rb'<c\s[^>]*?\br="[A-Z]+(\d+)"', xml[start:pos])
    return int(match.group(1)) if match else None


def _hidden_ranges(xml):
    ranges = []
    for match in re.finditer(rb"<col\b[^>]*>", xml):
        tag = match.group()
        if not re.search(rb'\shidden="(?:1|true)"', tag):
            continue
        low = re.search(rb'\smin="(\d+)"', tag)
        high = re.search(rb'\smax="(\d+)"', tag)
        if low and high:
            ranges.append((int(low.group(1)), int(high.group(1))))
    return ranges


def _count_item_cells(xml, letter, header_row):
    """เลขแถวที่ช่อง Item มีค่า นับจาก XML ตรงๆ (ไม่ผ่าน openpyxl) ไว้ตรวจว่าอ่านครบ"""
    pattern = re.compile(
        rb'<c\s[^>]*?\br="' + letter.encode() + rb'(\d+)"[^>]*?(?:/>|>(.*?)</c>)', re.S
    )
    rows = set()
    for match in pattern.finditer(xml):
        row = int(match.group(1))
        body = match.group(2) or b""
        if row > header_row and (re.search(rb"<v>[^<]", body) or b"<is>" in body):
            rows.add(row)
    return rows


def _source_of(title):
    name = " ".join(title.split()).casefold()
    for source, prefix in SOURCES:
        if name.startswith(prefix):
            return source
    return None


def _year_of(title):
    match = re.search(r"(20\d\d)", title)
    return int(match.group(1)) if match else None


def _find_header(rows):
    for number, row in enumerate(rows[:HEADER_SCAN_ROWS], 1):
        names = {" ".join(str(v).split()).casefold() for v in row if not _blank(v)}
        if "item" in names and "week" in names:
            return number
    return None


def _column_keys(header):
    """ชื่อกุญแจของแต่ละคอลัมน์ ชื่อซ้ำจะต่อท้าย (2), (3) ตามลำดับซ้ายไปขวา"""
    keys, seen = [], {}
    for index, value in enumerate(header):
        if _blank(value):
            keys.append(None)
            continue
        text = " ".join(str(value).split())
        seen[text] = seen.get(text, 0) + 1
        keys.append(text if seen[text] == 1 else f"{text} ({seen[text]})")
    return keys


def _read_sheet(wb_formula, wb_value, archive, title, source, plan_year):
    ws_formula, ws_value = wb_formula[title], wb_value[title]
    xml = archive.read(_sheet_part(archive, title))

    last_row = _last_row_with_data(xml)
    if last_row is None:
        last_row = ws_value.max_row or 0
    if last_row == 0:
        raise ReaderError(f"Sheet {title} has no data")
    if last_row > MAX_ROWS + HEADER_SCAN_ROWS:
        raise ReaderError(f"Sheet {title} has more than {MAX_ROWS} rows")

    ws_formula.reset_dimensions()
    ws_value.reset_dimensions()
    formula_rows = [list(r) for r in ws_formula.iter_rows(min_row=1, max_row=last_row, values_only=True)]
    value_rows = [list(r) for r in ws_value.iter_rows(min_row=1, max_row=last_row, values_only=True)]
    if len(formula_rows) != len(value_rows):
        raise ReaderError(f"Sheet {title}: two reads returned different row counts")

    header_row = _find_header(value_rows)
    if not header_row:
        raise ReaderError(f"Sheet {title}: header row not found (must have Item and WEEK columns)")

    width = max((len(r) for r in value_rows), default=0)
    if width > MAX_COLUMNS:
        raise ReaderError(f"Sheet {title} has more than {MAX_COLUMNS} columns")

    def at(rows, row_index, col):
        row = rows[row_index]
        return row[col] if col < len(row) else None

    hidden = _hidden_ranges(xml)
    header = [at(value_rows, header_row - 1, c) for c in range(width)]
    data_indexes = range(header_row, len(value_rows))

    def has_value(col):
        return any(not _blank(at(value_rows, i, col)) or not _blank(at(formula_rows, i, col)) for i in data_indexes)

    keys = _column_keys(header)
    sheet = ParsedSheet(source=source, sheet=title, plan_year=plan_year, header_row=header_row)

    # คอลัมน์ไม่มีหัวแต่มีข้อมูล ห้ามทิ้ง ตั้งชื่อตามตัวอักษรคอลัมน์
    for col in range(width):
        if keys[col] is None and has_value(col):
            keys[col] = f"(คอลัมน์ {get_column_letter(col + 1)})"
            sheet.warnings.append(f"Column {get_column_letter(col + 1)} has data but no header; stored as {keys[col]}")

    for col in range(width):
        if keys[col] is None:
            continue
        values = [at(formula_rows, i, col) for i in data_indexes]
        non_blank = [v for v in values if not _blank(v)]
        formulas = sum(1 for v in non_blank if _is_formula_raw(v))
        sheet.columns.append(ColumnInfo(
            key=keys[col],
            header=" ".join(str(header[col]).split()) if not _blank(header[col]) else None,
            position=col + 1,
            letter=get_column_letter(col + 1),
            hidden=any(low <= col + 1 <= high for low, high in hidden),
            formula=bool(non_blank) and formulas * 2 >= len(non_blank),
        ))

    # ชื่อคอลัมน์ที่จำเป็นต้องมีครบ และห้ามซ้ำ (ซ้ำ = ไม่รู้ว่าอันไหนจริง)
    names = [c.key for c in sheet.columns]
    problems = []
    for name in REQUIRED:
        found = [k for k in names if base_key(k) in ALIASES[name]]
        if not found:
            problems.append(f"Missing column {ALIASES[name][0]}")
        elif len(found) > 1:
            problems.append(f"Column {ALIASES[name][0]} appears {len(found)} times; cannot tell which one is correct")
    for name in ("finished_qty", "status_sent"):
        if sum(1 for k in names if base_key(k) in ALIASES[name]) > 1:
            problems.append(f"Column {ALIASES[name][0]} is duplicated")
    if problems:
        raise ReaderError([f"Sheet {title}: {p}" for p in problems])

    column_index = {c.key: c.position - 1 for c in sheet.columns}

    for row_index in data_indexes:
        row_no = row_index + 1
        cells, has_real_data = {}, False

        for key, col in column_index.items():
            raw_formula = at(formula_rows, row_index, col)
            cached = at(value_rows, row_index, col)

            if _is_formula_raw(raw_formula):
                text = raw_formula if isinstance(raw_formula, str) else getattr(raw_formula, "text", None) or str(raw_formula)
                cells[key] = {"$f": text, "v": encode(cached)}
                continue

            value = encode(raw_formula if raw_formula is not None else cached)
            if value is None or (isinstance(value, str) and not value.strip()):
                continue
            cells[key] = value
            has_real_data = True

        if not has_real_data:
            continue  # แถวว่าง / มีแต่สูตรที่ลากต่อลงมา

        fields = derive_fields(cells)
        parsed = ParsedRow(row_no=row_no, item_no=fields["item_no"], cells=cells, fields=fields)
        _validate_row(parsed)
        sheet.rows.append(parsed)

    if not sheet.rows:
        raise ReaderError(f"Sheet {title}: no items")

    # ตรวจนับซ้ำจาก XML: แถวที่ช่อง Item มีค่าต้องตรงกับที่อ่านได้ทุกแถว
    item_key = next(c for c in sheet.columns if base_key(c.key) in ALIASES["item_no"])
    in_file = _count_item_cells(xml, item_key.letter, header_row)
    parsed_rows = {r.row_no for r in sheet.rows if not _blank(plain(r.cells.get(item_key.key)))}
    if in_file != parsed_rows:
        diff = sorted(in_file ^ parsed_rows)
        raise ReaderError(
            f"Sheet {title}: rows read do not match the file ({len(diff)} rows differ, e.g. rows {diff[:5]}). Import aborted"
        )

    _check_sheet(sheet)
    return sheet


def _is_formula_raw(value):
    return (isinstance(value, str) and value.startswith("=")) or (
        value is not None and not isinstance(value, (str, int, float, bool, datetime, date, time, timedelta, Decimal))
        and hasattr(value, "text")
    )


def _validate_row(row: ParsedRow):
    """ตรวจชนิดข้อมูลที่ระบบใช้งาน: error = ต้องแก้ไฟล์ / warning = เตือนแต่นำเข้าได้"""
    cells, fields = row.cells, row.fields

    for key, value in cells.items():
        if is_error_cell(value):
            row.errors.append(f"Column {key} contains an Excel error value")

    if _blank(plain(find_cell(cells, "item_no")[1])):
        row.errors.append("Missing Item number")
    elif row.item_no is None:
        row.errors.append(f"Item is not a positive integer ({plain(find_cell(cells, 'item_no')[1])!r})")

    for name, label in (("sales_doc", "Sales Document"), ("material_code", "Material Code")):
        if not fields[name]:
            row.errors.append(f"Missing {label}")

    week = fields["week"]
    original = to_text(find_cell(cells, "week")[1])
    if not week:
        row.errors.append("Missing WEEK")
    else:
        if original != week:
            row.warnings.append(f"WEEK is lowercase ({original})")
        match = WEEK_PATTERN.match(week)
        if not match:
            row.warnings.append(f"WEEK has an invalid format ({original})")
        elif not 1 <= int(match.group(1)) <= MAX_WEEK:
            row.warnings.append(f"WEEK is out of range ({week})")

    for name, label in (("create_date", "Create Date"), ("req_date", "Req. Delivery date")):
        raw = find_cell(cells, name)[1]
        if _blank(plain(raw)):
            row.warnings.append(f"Missing {label}")
        elif fields[name] is None:
            row.errors.append(f"{label} is not a date ({plain(raw)!r})")
        elif not 2000 <= fields[name].year <= 2100:
            row.warnings.append(f"{label} has an unusual year ({fields[name].isoformat()})")

    created, required = fields["create_date"], fields["req_date"]
    if created and required and required < created:
        row.warnings.append(f"Delivery date ({required.isoformat()}) is before create date ({created.isoformat()})")

    for name, label, mandatory in (("order_qty", "Pending", True), ("finished_qty", "Finshed", False)):
        raw = plain(find_cell(cells, name)[1])
        if _blank(raw):
            if mandatory:
                row.errors.append(f"Missing {label} quantity")
        elif fields[name] is None:
            row.errors.append(f"{label} is not a number ({raw!r})")
        elif fields[name] < 0:
            row.errors.append(f"{label} is negative ({raw})")
        elif whole(fields[name]) is None:
            row.errors.append(f"{label} must be a whole number of pieces ({raw})")

    if fields["order_qty"] is not None and fields["finished_qty"] is not None \
            and fields["finished_qty"] > fields["order_qty"]:
        row.warnings.append(f"Finshed ({fields['finished_qty']}) is greater than Pending ({fields['order_qty']})")


def _check_sheet(sheet):
    """ตรวจที่ต้องดูทั้งชีต: Item ซ้ำ / เลข Item ไม่ต่อกัน / WEEK ย้อนเมื่อเรียงตาม Item"""
    seen = {}
    for row in sheet.rows:
        if row.item_no is not None:
            seen.setdefault(row.item_no, []).append(row)

    for item_no, rows in seen.items():
        if len(rows) > 1:
            where = ", ".join(str(r.row_no) for r in rows)
            for row in rows:
                row.errors.append(f"Item {item_no} is duplicated in the file (rows {where})")

    numbers = sorted(seen)
    if numbers:
        gaps = numbers[-1] - numbers[0] + 1 - len(numbers)
        if gaps:
            sheet.warnings.append(f"Item numbers are not continuous: {gaps} missing (range {numbers[0]}–{numbers[-1]})")

    ordered = [
        (item, week_number(rows[0].fields["week"])) for item, rows in sorted(seen.items())
    ]
    ordered = [(i, w) for i, w in ordered if w is not None and w <= MAX_WEEK]
    drops = [item for (_, before), (item, after) in zip(ordered, ordered[1:]) if after < before]
    if drops:
        shown = ", ".join(str(i) for i in drops[:5])
        sheet.warnings.append(f"Sorted by Item, WEEK goes backwards at {len(drops)} point(s) (e.g. Item {shown})")


def read_orders(path: Path) -> ParsedFile:
    """อ่านทุกชีตที่เกี่ยวข้อง คืน ParsedFile ถ้าไฟล์ใช้ไม่ได้ทั้งไฟล์จะ raise ReaderError"""
    try:
        wb_formula = load_workbook(path, read_only=True, data_only=False)
        wb_value = load_workbook(path, read_only=True, data_only=True)
    except Exception as error:
        raise ReaderError("Unable to open the Excel file") from error

    result = ParsedFile()

    try:
        targets = []
        for worksheet in wb_value.worksheets:
            if worksheet.sheet_state != "visible":
                continue
            source = _source_of(worksheet.title)
            if not source:
                continue
            year = _year_of(worksheet.title)
            if not year:
                raise ReaderError(f"Sheet {worksheet.title}: could not find the year in the sheet name")
            targets.append((worksheet.title, source, year))

        if not targets:
            raise ReaderError("No visible DOOR FOAM or Planning SP sheet found in the file")

        sources = [t[1] for t in targets]
        if len(set(sources)) != len(sources):
            raise ReaderError("The file contains duplicate sheets of the same type")

        with zipfile.ZipFile(path) as archive:
            for title, source, year in targets:
                result.sheets.append(_read_sheet(wb_formula, wb_value, archive, title, source, year))
    finally:
        wb_formula.close()
        wb_value.close()

    return result
