"""อ่าน/แก้ไขไฟล์ Excel

การบันทึกแก้เฉพาะช่องที่ต้องการใน XML ของ sheet โดยตรง ไม่ผ่าน openpyxl
เพราะ openpyxl จะทิ้งผลคำนวณของสูตร รูป กราฟ ฯลฯ ตอนบันทึก
"""
import os
import posixpath
import re
import threading
import zipfile
from datetime import date, datetime, time
from pathlib import Path
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from openpyxl import load_workbook
from openpyxl.utils import column_index_from_string, get_column_letter


STATUS_HEADERS = {"status", "สถานะ"}
STATUS_OPTIONS = ["Pending", "In Progress", "Done"]

HEADER_SCAN_ROWS = 15
MAX_EXISTING_OPTIONS = 20

NS_MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
NS_REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

_write_lock = threading.Lock()


class ExcelError(Exception):
    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.status_code = status_code


# ---------- อ่าน ----------

def display_value(value):
    """แปลงค่าให้แสดงผลใกล้เคียงกับที่เห็นใน Excel"""
    if isinstance(value, datetime):
        if value.time() == time(0):
            return value.strftime("%d/%m/%Y")
        return value.strftime("%d/%m/%Y %H:%M")

    if isinstance(value, date):
        return value.strftime("%d/%m/%Y")

    if isinstance(value, time):
        return value.strftime("%H:%M")

    if isinstance(value, float):
        value = round(value, 4)
        return int(value) if value.is_integer() else value

    if value is None or isinstance(value, (str, int, bool)):
        return value

    return str(value)


def _is_blank(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _normalize(value):
    return " ".join(str(value).split()).lower()


def _find_header(top_rows):
    """หาแถวหัวตาราง = แถวที่มีช่องข้อความมากที่สุดในช่วงต้น (คืนเลขแถวแบบ Excel)"""
    best_row, best_count = 1, 0

    for number, row in enumerate(top_rows, 1):
        count = sum(
            1 for v in row
            if isinstance(v, str) and not _is_blank(v)
        )
        if count > best_count:
            best_row, best_count = number, count

    return best_row


def _find_status_col(header_values):
    for index, value in enumerate(header_values, 1):
        if not _is_blank(value) and _normalize(value) in STATUS_HEADERS:
            return index
    return None


def _visible_sheets(workbook):
    return [ws.title for ws in workbook.worksheets if ws.sheet_state == "visible"]


def _pick_sheet(workbook, sheet):
    names = _visible_sheets(workbook)

    if not names:
        raise ExcelError("Excel has no worksheets")

    name = sheet or names[0]

    if name not in names:
        raise ExcelError("Worksheet not found", 404)

    return names, name


def _last_row_with_data(xml):
    """เลขแถวสุดท้ายที่มีค่าจริง (บางไฟล์มีแถวว่างที่จัดรูปแบบไว้เป็นล้านแถว)"""
    pos = max(xml.rfind(b"<v>"), xml.rfind(b"<is>"), xml.rfind(b"<v "))
    if pos < 0:
        return 0

    start = xml.rfind(b"<c ", 0, pos)
    match = re.match(rb'<c\s[^>]*?\br="[A-Z]+(\d+)"', xml[start:pos])
    return int(match.group(1)) if match else None


def _scan_sheet(workbook, name, xml):
    """อ่านทั้ง sheet เป็น list ของแถวตามตำแหน่งจริง"""
    worksheet = workbook[name]
    # ไม่เชื่อ dimension ในไฟล์ เพราะบางโปรแกรมเขียนผิดทำให้อ่านข้อมูลไม่ครบ
    worksheet.reset_dimensions()

    last_row = _last_row_with_data(xml)
    if last_row == 0:
        return []

    rows = [
        list(row)
        for row in worksheet.iter_rows(
            min_row=1, max_row=last_row, values_only=True
        )
    ]

    while rows and all(v is None for v in rows[-1]):
        rows.pop()

    return rows


def _max_col(rows):
    result = 0
    for row in rows:
        for index in range(len(row), result, -1):
            if row[index - 1] is not None:
                result = index
                break
    return result


def read_sheet(path: Path, sheet: str | None, offset: int, limit: int):
    workbook = load_workbook(path, read_only=True, data_only=True)

    try:
        names, name = _pick_sheet(workbook, sheet)

        with zipfile.ZipFile(path) as archive:
            xml = archive.read(_sheet_part(archive, name))

        rows = _scan_sheet(workbook, name, xml)
    finally:
        workbook.close()

    max_col = _max_col(rows)
    header_row = _find_header(rows[:HEADER_SCAN_ROWS])
    header = rows[header_row - 1] if rows else []
    status_col = _find_status_col(header)

    options = list(STATUS_OPTIONS)
    locked_rows = []

    if status_col:
        existing = []
        for row in rows[header_row:]:
            value = row[status_col - 1] if status_col <= len(row) else None
            if _is_blank(value):
                continue
            text = str(display_value(value))
            if text not in options and text not in existing:
                existing.append(text)
        if len(existing) <= MAX_EXISTING_OPTIONS:
            options += existing

        letter = get_column_letter(status_col).encode()
        locked_rows = [
            int(number)
            for number in re.findall(
                rb'<c\s[^>]*?\br="' + letter + rb'(\d+)"[^>]*?><f[\s>/]', xml
            )
            if offset < int(number) <= offset + limit
        ]

    page = [
        [display_value(row[i]) if i < len(row) else None for i in range(max_col)]
        for row in rows[offset:offset + limit]
    ]

    return {
        "sheets": names,
        "active_sheet": name,
        "column_count": max_col,
        "rows": page,
        "total_rows": len(rows),
        "offset": offset,
        "limit": limit,
        "header_row": header_row,
        "status_col": status_col,
        "status_options": options,
        "status_locked_rows": locked_rows,
    }


# ---------- แก้ไข XML ----------

def _sheet_part(archive, sheet_name):
    workbook = ElementTree.fromstring(archive.read("xl/workbook.xml"))
    rels = ElementTree.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    targets = {rel.get("Id"): rel.get("Target") for rel in rels}

    for item in workbook.iter(f"{NS_MAIN}sheet"):
        if item.get("name") == sheet_name:
            target = targets.get(item.get(f"{NS_REL}id"))
            if not target:
                break
            if target.startswith("/"):
                return target.lstrip("/")
            return posixpath.normpath(posixpath.join("xl", target))

    raise ExcelError("Worksheet not found", 404)


def _attr(tag, name):
    match = re.search(rb'\s' + name + rb'="([^"]*)"', tag)
    return match.group(1) if match else None


def _build_cell(ref, value, style):
    attrs = b'<c r="' + ref + b'"'
    if style:
        attrs += b' s="' + style + b'"'

    if value == "":
        return attrs + b"/>"

    # เก็บตัวเลขเป็นตัวเลข เพื่อไม่ให้ชนิดข้อมูลเดิมในคอลัมน์เปลี่ยน
    if re.fullmatch(r"-?(0|[1-9]\d{0,14})(\.\d+)?", value):
        return attrs + b"><v>" + value.encode() + b"</v></c>"

    # ตัดอักขระควบคุมที่ XML ไม่รองรับ
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]", "", value)
    return (
        attrs + b' t="inlineStr"><is><t xml:space="preserve">'
        + escape(text).encode("utf-8") + b"</t></is></c>"
    )


def _row_number(tag):
    return int(_attr(tag, b"r") or 0)


def set_cell(xml, row, col, value, style=None):
    """คืน XML ใหม่ที่เปลี่ยนค่าเฉพาะช่องเดียว"""
    ref = f"{get_column_letter(col)}{row}".encode()

    if b"<sheetData/>" in xml:
        xml = xml.replace(b"<sheetData/>", b"<sheetData></sheetData>", 1)

    data_start = xml.find(b"<sheetData>")
    data_end = xml.find(b"</sheetData>")
    if data_start < 0 or data_end < 0:
        raise ExcelError("รูปแบบไฟล์นี้ยังไม่รองรับการแก้ไข")

    row_match = re.compile(
        rb'<row\s(?:[^>]*?\s)?r="' + str(row).encode() + rb'"[^>]*>'
    ).search(xml, data_start, data_end)

    if not row_match:
        if value == "":
            return xml
        new_row = (
            f'<row r="{row}">'.encode() + _build_cell(ref, value, style) + b"</row>"
        )
        insert_at = data_end
        for match in re.compile(rb"<row\s[^>]*>").finditer(xml, data_start, data_end):
            if _row_number(match.group()) > row:
                insert_at = match.start()
                break
        result = xml[:insert_at] + new_row + xml[insert_at:]
        return _extend_dimension(result, row, col)

    tag = row_match.group()
    self_closed = tag.endswith(b"/>")

    if self_closed:
        body, row_end = b"", row_match.end()
    else:
        close = xml.find(b"</row>", row_match.end())
        body, row_end = xml[row_match.end():close], close + len(b"</row>")

    cell_match = re.search(
        rb'<c\s(?:[^>]*?\s)?r="' + ref + rb'"[^>]*?(?:/>|>.*?</c>)', body, re.S
    )

    if cell_match:
        old = cell_match.group()
        if re.search(rb"<f[\s>/]", old):
            raise ExcelError("ช่องนี้เป็นสูตร แก้ไขไม่ได้", 409)
        old_tag = old[:old.find(b">") + 1]
        new = _build_cell(ref, value, _attr(old_tag, b"s") or style)
        body = body[:cell_match.start()] + new + body[cell_match.end():]
    elif value != "":
        if style is None and _attr(tag, b"customFormat") == b"1":
            style = _attr(tag, b"s")
        insert_at = len(body)
        for match in re.finditer(rb'<c\s(?:[^>]*?\s)?r="([A-Z]+)\d+"', body):
            if column_index_from_string(match.group(1).decode()) > col:
                insert_at = match.start()
                break
        body = (
            body[:insert_at] + _build_cell(ref, value, style) + body[insert_at:]
        )

    # spans เป็นแค่ตัวช่วยเพิ่มความเร็ว ลบทิ้งเพราะช่วงคอลัมน์อาจเปลี่ยน
    tag = re.sub(rb'\sspans="[^"]*"', b"", tag)
    if self_closed:
        tag = tag[:-2].rstrip() + b">"

    result = xml[:row_match.start()] + tag + body + b"</row>" + xml[row_end:]
    return _extend_dimension(result, row, col)


def _extend_dimension(xml, row, col):
    match = re.search(rb'<dimension ref="([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?"', xml)
    if not match:
        return xml

    c1, r1, c2, r2 = match.groups()
    c1 = column_index_from_string(c1.decode())
    r1 = int(r1)
    c2 = column_index_from_string(c2.decode()) if c2 else c1
    r2 = int(r2) if r2 else r1

    ref = (
        f"{get_column_letter(min(c1, col))}{min(r1, row)}:"
        f"{get_column_letter(max(c2, col))}{max(r2, row)}"
    )
    new = b'<dimension ref="' + ref.encode() + b'"'
    return xml[:match.start()] + new + xml[match.end():]


def _recalc_on_open(workbook_xml):
    """ให้ Excel คำนวณสูตรใหม่ตอนเปิด เผื่อมีสูตรอ้างถึงช่องสถานะ"""
    if b"fullCalcOnLoad=" in workbook_xml:
        return workbook_xml
    return re.sub(
        rb"<calcPr\b", b'<calcPr fullCalcOnLoad="1"', workbook_xml, count=1
    )


def _write_parts(path, changes):
    """เขียนไฟล์ชั่วคราวให้เสร็จก่อนแล้วค่อยสลับ ถ้าพลาดไฟล์เดิมจะไม่เสีย"""
    temp = path.with_suffix(".tmp")

    try:
        with zipfile.ZipFile(path) as source, \
                zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED) as target:
            for info in source.infolist():
                data = changes.get(info.filename)
                if data is None:
                    data = source.read(info.filename)
                target.writestr(info, data)

        for name in changes:
            ElementTree.fromstring(changes[name])

        os.replace(temp, path)
    except PermissionError:
        raise ExcelError("ไฟล์กำลังถูกใช้งานอยู่ ลองใหม่อีกครั้ง", 409)
    finally:
        temp.unlink(missing_ok=True)


def _load_for_edit(path, sheet):
    workbook = load_workbook(path, read_only=True, data_only=True)

    try:
        _, name = _pick_sheet(workbook, sheet)

        with zipfile.ZipFile(path) as archive:
            part = _sheet_part(archive, name)
            xml = archive.read(part)
            workbook_xml = archive.read("xl/workbook.xml")

        rows = _scan_sheet(workbook, name, xml)
    finally:
        workbook.close()

    header_row = _find_header(rows[:HEADER_SCAN_ROWS])
    header = rows[header_row - 1] if rows else []

    return part, xml, workbook_xml, rows, header_row, header


def set_row_status(path: Path, sheet: str, row: int, status: str):
    with _write_lock:
        part, xml, workbook_xml, rows, header_row, header = _load_for_edit(path, sheet)
        col = _find_status_col(header)

        if not col:
            raise ExcelError("ไม่พบคอลัมน์ Status ใน sheet นี้")

        if not header_row < row <= len(rows):
            raise ExcelError("แถวนี้ไม่ใช่แถวข้อมูล")

        _write_parts(path, {
            part: set_cell(xml, row, col, status),
            "xl/workbook.xml": _recalc_on_open(workbook_xml),
        })


# ---------- อัปเดตจำนวนที่แพ็คแล้ว (คอลัมน์ Finshed) ----------

def _col_by_header(header, pattern):
    for index, value in enumerate(header, 1):
        if not _is_blank(value) and re.search(pattern, _normalize(value)):
            return index
    return None


def _cell_text(row, col):
    value = row[col - 1] if col <= len(row) else None
    return "" if _is_blank(value) else str(display_value(value)).strip()


def set_finished_quantities(path: Path, sheet: str, updates: list[dict]):
    """ตั้งค่า Finshed (แพ็คแล้วกี่ชิ้น) ของหลายแถวพร้อมกัน

    updates = [{row, so, part, value}]  ตรวจเลข SO และรหัสพาร์ทของแถวก่อนเขียนทุกครั้ง
    เพื่อไม่ให้เขียนผิดแถวถ้าไฟล์ถูกแก้/เรียงใหม่ระหว่างที่แพ็ค
    ค่าไม่เกินจำนวน Pending ของแถวนั้น คืน [{row, before, after}]
    ถ้ามีแถวใดไม่ผ่าน จะไม่เขียนอะไรเลย
    """
    with _write_lock:
        part, xml, workbook_xml, rows, header_row, header = _load_for_edit(path, sheet)

        fin = _col_by_header(header, r"^fin(i)?shed$")
        pending = _col_by_header(header, r"^pending$")
        so_col = _col_by_header(header, r"sales document|^so$|^so no")
        mat_col = _col_by_header(header, r"material code")

        if not (fin and pending):
            raise ExcelError("ไม่พบคอลัมน์ Pending / Finshed ใน sheet นี้")

        result = []
        for item in updates:
            row = int(item["row"])
            if not header_row < row <= len(rows):
                raise ExcelError(f"แถว {row} ไม่ใช่แถวข้อมูล", 409)
            data = rows[row - 1]

            if so_col and _cell_text(data, so_col) != str(item.get("so") or "").strip():
                raise ExcelError(f"แถว {row} ไม่ตรงกับใบสั่งซื้อ (ไฟล์อาจถูกเปลี่ยน) กรุณารีเฟรชหน้าแล้วลองใหม่", 409)
            if mat_col and _cell_text(data, mat_col) != str(item.get("part") or "").strip():
                raise ExcelError(f"แถว {row} ไม่ตรงกับรหัสพาร์ท (ไฟล์อาจถูกเปลี่ยน) กรุณารีเฟรชหน้าแล้วลองใหม่", 409)

            limit = float(_cell_text(data, pending).replace(",", "") or 0)
            value = max(0.0, min(float(item["value"]), limit))
            before = float(_cell_text(data, fin).replace(",", "") or 0)
            result.append({"row": row, "before": before, "after": value})

        for change in result:
            text = str(int(change["after"])) if float(change["after"]).is_integer() else str(change["after"])
            xml = set_cell(xml, change["row"], fin, text)

        _write_parts(path, {
            part: xml,
            "xl/workbook.xml": _recalc_on_open(workbook_xml),
        })

    return result
