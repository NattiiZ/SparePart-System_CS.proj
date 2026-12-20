"""อ่านชีต DOOR FOAM / Planning SP จากไฟล์ order ให้เป็นรายการ (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล)

หลักการ
- อ่านเฉพาะคอลัมน์ที่ไฟล์เป็นเจ้าของ (columns.FILE_COLUMNS) จับจากชื่อหัวตาราง ลำดับคอลัมน์สลับได้
- คอลัมน์ระบบ (Status Packed, Finshed, Balance, Update ...) และคอลัมน์อื่นๆ ไม่อ่าน
- ค่าของแถว (cells) = {ชื่อหัวตารางมาตรฐาน: ค่า} แปลงชนิดแล้ว รูปแบบเดียวกับ order_cells(order)
  เทียบกับข้อมูลในระบบได้ตรงๆ: ข้อความ = str, จำนวน = int, วันที่ = {"$d": "2027-01-06"}, WEEK = "W05"
- ชนิดข้อมูลผิด / ขาดค่าที่ต้องมี = error ไม่ยอมนำเข้าจนกว่าจะแก้ไฟล์
- ตรวจนับแถวซ้ำอีกทางจาก XML ของไฟล์ ถ้าไม่เท่ากับที่อ่านได้ถือว่าอ่านไม่ครบ ไม่ยอมนำเข้า
"""
import math
import re
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from posixpath import join as posix_join, normpath
from xml.etree import ElementTree

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from app.core.config import HEADER_SCAN_ROWS, ORDER_MAX_COLUMNS as MAX_COLUMNS, ORDER_MAX_ROWS as MAX_ROWS
from app.services.orders.columns import BY_FIELD, FILE_COLUMNS, SHEET_PREFIX, column_of, normalize


WEEK_PATTERN = re.compile(r"^W(\d{1,2})$", re.I)
MAX_WEEK = 53
ERROR_CODES = {"#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#GETTING_DATA"}


class ReaderError(Exception):
    def __init__(self, messages):
        self.messages = [messages] if isinstance(messages, str) else list(messages)
        super().__init__("; ".join(self.messages))


@dataclass
class ParsedRow:
    row_no: int
    item_no: int | None
    cells: dict                       # {header: ค่า} ของแถว (แถวที่มี error = ค่าดิบเท่าที่อ่านได้ ไว้แสดง)
    fields: dict = field(default_factory=dict)   # {field ของ orders: ค่า python}
    warnings: list = field(default_factory=list)
    errors: list = field(default_factory=list)


@dataclass
class ParsedSheet:
    source: str
    sheet: str
    plan_year: int
    header_row: int
    columns: list = field(default_factory=list)   # [(header มาตรฐาน, ตัวอักษรคอลัมน์ในไฟล์)]
    rows: list = field(default_factory=list)
    warnings: list = field(default_factory=list)


@dataclass
class ParsedFile:
    sheets: list = field(default_factory=list)


# ---------- แปลงค่า ----------

def _blank(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _is_error(value):
    return isinstance(value, str) and value.strip() in ERROR_CODES


def to_text(value):
    if _blank(value):
        return None
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, datetime):
        return value.date().isoformat() if value.time() == datetime.min.time() else value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value).replace("\x00", "").strip() or None


def to_int(value):
    """จำนวนเต็ม >= 0 จากช่องตัวเลข (ข้อความที่ดูเป็นตัวเลขไม่ยอมรับ กันอ่านผิด เช่น 1,000 / 1.000)"""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        return None
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    number = Decimal(str(value))
    return int(number) if number == number.to_integral_value() else None


def to_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return None


def week_number(text):
    """ "W05" -> 5 (รูปแบบผิด / นอกช่วง 1-53 = None)"""
    match = WEEK_PATTERN.match((text or "").strip())
    number = int(match.group(1)) if match else None
    return number if number and 1 <= number <= MAX_WEEK else None


def week_text(number):
    return f"W{number:02d}" if number else None


def cell_value(col, value):
    """ค่า python ของ field -> ค่าใน cells (JSON)"""
    if value is None:
        return None
    if col.kind == "date":
        return {"$d": value.isoformat()}
    if col.kind == "week":
        return week_text(value)
    return value


def field_value(col, value):
    """ค่าใน cells (JSON) -> ค่า python ของ field"""
    if value is None:
        return None
    if col.kind == "date":
        return date.fromisoformat(value["$d"]) if isinstance(value, dict) else None
    if col.kind == "week":
        return week_number(value) if isinstance(value, str) else None
    return value


def to_cells(fields: dict) -> dict:
    """{field: ค่า python} -> {header: ค่า JSON} (ช่องว่างไม่ใส่กุญแจ)"""
    cells = {}
    for col in FILE_COLUMNS:
        value = cell_value(col, fields.get(col.field))
        if value is not None:
            cells[col.header] = value
    return cells


def from_cells(cells: dict) -> dict:
    """{header: ค่า JSON} -> {field: ค่า python} ครบทุก field"""
    return {col.field: field_value(col, cells.get(col.header)) for col in FILE_COLUMNS}


def order_cells(order) -> dict:
    """แถวใน orders -> cells รูปแบบเดียวกับที่อ่านจากไฟล์"""
    return to_cells({col.field: getattr(order, col.field) for col in FILE_COLUMNS})


def parse_input(col, text):
    """ค่าที่ผู้ใช้พิมพ์ (ข้อความ) -> ค่าใน cells  แปลงไม่ได้ = ValueError"""
    if text is None or not str(text).strip():
        return None
    text = str(text).strip()
    if col.kind == "date":
        return {"$d": date.fromisoformat(text).isoformat()}
    if col.kind == "int":
        number = to_int(float(text))
        if number is None:
            raise ValueError(f"{col.header} must be a whole number")
        return number
    if col.kind == "week":
        number = week_number(text)
        if number is None:
            raise ValueError(f"{col.header} must be W01-W53")
        return week_text(number)
    return text


# ---------- ตรวจค่าของแถว ----------

def validate_fields(fields: dict, errors: list, warnings: list):
    """ตรวจค่าที่จะลง orders (ใช้ทั้งตอนอ่านไฟล์และตอนผู้ใช้แก้ค่าเอง)"""
    if fields.get("item_no") is None or fields["item_no"] <= 0:
        errors.append("Item must be a positive whole number")
    for name in ("sales_doc", "material_code"):
        if not fields.get(name):
            errors.append(f"Missing {BY_FIELD[name].header}")
    if fields.get("week") is None:
        errors.append("WEEK must be W01-W53")
    for name in ("create_date", "req_date"):
        value = fields.get(name)
        if value is None:
            errors.append(f"Missing or invalid {BY_FIELD[name].header}")
        elif not 2000 <= value.year <= 2100:
            warnings.append(f"{BY_FIELD[name].header} has an unusual year ({value.isoformat()})")
    created, required = fields.get("create_date"), fields.get("req_date")
    if created and required and required < created:
        warnings.append(f"Delivery date ({required.isoformat()}) is before create date ({created.isoformat()})")
    if fields.get("order_qty") is None or fields["order_qty"] < 0:
        errors.append("Pending must be a whole number of pieces, 0 or more")


def _parse_row(row_no, raw: dict) -> ParsedRow:
    """raw = {field: [ค่าจาก openpyxl, ...]} (หลายค่า = หัวซ้ำ เช่น Sale Remark) -> ParsedRow"""
    errors, warnings, fields = [], [], {}
    for col in FILE_COLUMNS:
        values = [v for v in raw.get(col.field, []) if not _blank(v)]
        for value in values:
            if _is_error(value):
                errors.append(f"Column {col.header} contains an Excel error value ({value.strip()})")
        values = [v for v in values if not _is_error(v)]
        if not values:
            fields[col.field] = None
            continue
        value = values[0]
        if col.kind == "int":
            fields[col.field] = to_int(value)
            if fields[col.field] is None:
                errors.append(f"{col.header} is not a whole number ({value!r})")
        elif col.kind == "date":
            fields[col.field] = to_date(value)
            if fields[col.field] is None:
                errors.append(f"{col.header} is not a date ({value!r})")
        elif col.kind == "week":
            text = to_text(value)
            fields[col.field] = week_number(text)
            if fields[col.field] is not None and text != week_text(fields[col.field]):
                warnings.append(f"WEEK written as {text!r}, read as {week_text(fields[col.field])}")
        else:
            parts = [to_text(v) for v in values]
            fields[col.field] = " / ".join(dict.fromkeys(p for p in parts if p)) or None

    validate_fields(fields, errors, warnings)
    if errors:
        # แสดงค่าดิบเท่าที่อ่านได้ (ไม่ใช้บันทึก)
        cells = {BY_FIELD[name].header: to_text(values[0]) for name, values in raw.items() if values}
        cells = {k: v for k, v in cells.items() if v is not None}
    else:
        cells = to_cells(fields)
    return ParsedRow(row_no=row_no, item_no=fields.get("item_no"), cells=cells, fields=fields,
                     warnings=warnings, errors=errors)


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


def _count_item_cells(xml, letter, header_row):
    """เลขแถวที่ช่อง Item มีค่า นับจาก XML ตรงๆ (ไม่ผ่าน openpyxl) ไว้ตรวจว่าอ่านครบ"""
    pattern = re.compile(rb'<c\s[^>]*?\br="' + letter.encode() + rb'(\d+)"[^>]*?(?:/>|>(.*?)</c>)', re.S)
    rows = set()
    for match in pattern.finditer(xml):
        row = int(match.group(1))
        body = match.group(2) or b""
        if row > header_row and (re.search(rb"<v>\s*[^<\s]", body) or b"<is>" in body):
            rows.add(row)
    return rows


def _source_of(title):
    name = normalize(title)
    for source, prefix in SHEET_PREFIX.items():
        if name.startswith(prefix.casefold()):
            return source
    return None


def _year_of(title):
    match = re.search(r"(20\d\d)", title)
    return int(match.group(1)) if match else None


def _find_header(rows):
    for number, row in enumerate(rows[:HEADER_SCAN_ROWS], 1):
        found = {column_of(v).field for v in row if column_of(v) is not None and column_of(v).field}
        if {"item_no", "week"} <= found:
            return number
    return None


def _read_sheet(workbook, archive, title, source, plan_year):
    ws = workbook[title]
    xml = archive.read(_sheet_part(archive, title))

    last_row = _last_row_with_data(xml)
    if last_row is None:
        last_row = ws.max_row or 0
    if last_row == 0:
        raise ReaderError(f"Sheet {title} has no data")
    if last_row > MAX_ROWS + HEADER_SCAN_ROWS:
        raise ReaderError(f"Sheet {title} has more than {MAX_ROWS} rows")

    ws.reset_dimensions()
    rows = [list(r) for r in ws.iter_rows(min_row=1, max_row=last_row, values_only=True)]
    header_row = _find_header(rows)
    if not header_row:
        raise ReaderError(f"Sheet {title}: header row not found (must have Item and WEEK columns)")

    header = rows[header_row - 1]
    if len(header) > MAX_COLUMNS:
        raise ReaderError(f"Sheet {title} has more than {MAX_COLUMNS} columns")

    sheet = ParsedSheet(source=source, sheet=title, plan_year=plan_year, header_row=header_row)

    # คอลัมน์ของไฟล์ -> field (คอลัมน์ระบบ / ไม่รู้จัก ข้ามเงียบๆ ไม่แจ้งผู้ใช้)
    positions = {}   # field -> [index]
    for index, value in enumerate(header):
        col = column_of(value)
        if col is None:
            continue
        if col.owner != "file" or source not in col.sources:
            continue
        positions.setdefault(col.field, []).append(index)
        sheet.columns.append((col.header, get_column_letter(index + 1)))

    problems = []
    for col in FILE_COLUMNS:
        if source not in col.sources:
            continue
        found = positions.get(col.field, [])
        if col.required and not found:
            problems.append(f"Missing column {col.header}")
        elif len(found) > 1 and col.field != "sale_remark":
            problems.append(f"Column {col.header} appears {len(found)} times; cannot tell which one is correct")
    if problems:
        raise ReaderError([f"Sheet {title}: {p}" for p in problems])

    def at(row, index):
        return row[index] if index < len(row) else None

    for row_index in range(header_row, len(rows)):
        row = rows[row_index]
        raw = {name: [at(row, i) for i in indexes] for name, indexes in positions.items()}
        if all(_blank(v) for values in raw.values() for v in values):
            continue  # แถวว่าง
        sheet.rows.append(_parse_row(row_index + 1, raw))

    if not sheet.rows:
        raise ReaderError(f"Sheet {title}: no items")

    # ตรวจนับซ้ำจาก XML: แถวที่ช่อง Item มีค่าต้องตรงกับที่อ่านได้ทุกแถว
    item_index = positions["item_no"][0]
    in_file = _count_item_cells(xml, get_column_letter(item_index + 1), header_row)
    parsed = {r.row_no for r in sheet.rows if not _blank(at(rows[r.row_no - 1], item_index))}
    if in_file != parsed:
        diff = sorted(in_file ^ parsed)
        raise ReaderError(
            f"Sheet {title}: rows read do not match the file ({len(diff)} rows differ, e.g. rows {diff[:5]}). Import aborted"
        )

    _check_sheet(sheet)
    return sheet


def _check_sheet(sheet):
    """ตรวจที่ต้องดูทั้งชีต: Item ซ้ำ / เลข Item ไม่ต่อกัน"""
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
            # เลข Item ที่หายทีละเลข + อยู่ระหว่างแถวไหน (ไม่เกิน 30 เลข)
            # "157 between row 162 and 163" = ควรอยู่ระหว่าง Excel แถว 162 กับ 163
            have, shown = set(numbers), []
            for n in range(numbers[0], numbers[-1] + 1):
                if n in have:
                    continue
                before = seen[max(x for x in numbers if x < n)][0].row_no
                after = seen[min(x for x in numbers if x > n)][0].row_no
                shown.append(f"{n} between row {before} and {after}")
            more = f", +{len(shown) - 30}" if len(shown) > 30 else ""
            sheet.warnings.append(
                f"Item numbers are not continuous: {gaps} missing (range {numbers[0]}-{numbers[-1]}; missing {', '.join(shown[:30])}{more})")


def read_orders(path: Path, plan_year: int | None = None) -> ParsedFile:
    """อ่านทุกชีตที่เกี่ยวข้อง คืน ParsedFile ถ้าไฟล์ใช้ไม่ได้ทั้งไฟล์จะ raise ReaderError

    plan_year: ปีที่เลือกตอนอัปโหลด ไม่ส่ง = ใช้ปีจากชื่อชีต (ใช้ตอนอ่านไฟล์เก่า)
    """
    try:
        workbook = load_workbook(path, read_only=True, data_only=True)
    except Exception as error:
        raise ReaderError("Unable to open the Excel file") from error

    result = ParsedFile()
    try:
        targets = []
        for worksheet in workbook.worksheets:
            if worksheet.sheet_state != "visible":
                continue
            source = _source_of(worksheet.title)
            if not source:
                continue
            year = plan_year or _year_of(worksheet.title)
            if not year:
                raise ReaderError(f"Sheet {worksheet.title}: select the plan year (the sheet name has no year)")
            targets.append((worksheet.title, source, year))

        if not targets:
            raise ReaderError("No visible DOOR FOAM or Planning SP sheet found in the file")
        sources = [t[1] for t in targets]
        if len(set(sources)) != len(sources):
            raise ReaderError("The file contains duplicate sheets of the same type")

        with zipfile.ZipFile(path) as archive:
            for title, source, year in targets:
                result.sheets.append(_read_sheet(workbook, archive, title, source, year))
    finally:
        workbook.close()

    return result
