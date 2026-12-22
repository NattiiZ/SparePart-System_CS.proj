"""สร้างไฟล์ Excel (.xlsx) ใบ PACKING LIST ให้เหมือนไฟล์ตัวอย่างของ Haier (ชีต confirm + PACKING)

รูปแบบทุกช่อง (ฟอนต์ สี เส้นขอบ ความกว้าง/สูง การรวมช่อง) มาจากไฟล์ตัวอย่างจริง อยู่ใน list_layout.py
"""
from copy import copy
from datetime import datetime
from io import BytesIO
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.services.packing.list_layout import COL_WIDTHS, GRID, ROW_HEIGHTS, STYLES


def _format_dot_date(value: str | None) -> str:
    if value:
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return dt.strftime("%d.%m.%Y")
        except ValueError:
            pass
    return datetime.now().strftime("%d.%m.%Y")


def _format_saved_datetime(value: str | None) -> str:
    if not value:
        return ""
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone()
        return dt.strftime("%d/%m/%Y %H:%M")
    except ValueError:
        return value


def _to_float(val) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _to_int(val, default: int = 0) -> int:
    if val is None or val == "":
        return default
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return default


def safe_packing_filename(po_no: str | None, week: str | None) -> str:
    parts = ["Packing_List"]
    if week and week != "-":
        parts.append(str(week).strip())
    if po_no and po_no != "-":
        parts.append(str(po_no).strip())
    raw = "_".join(parts)
    cleaned = re.sub(r'[\\/:*?"<>|%]+', "_", raw).strip("_ ")
    cleaned = re.sub(r"\s+", "_", cleaned)[:100]
    return f"{cleaned or 'Packing_List'}.xlsx"


_style_cache: dict = {}


def _apply(cell, style_id: int) -> None:
    """ใส่รูปแบบของช่องตามรหัส style ในไฟล์ตัวอย่าง"""
    if style_id not in _style_cache:
        name, size, bold, italic, color, fill, bd, al, nf = STYLES[style_id]
        _style_cache[style_id] = (
            Font(name=name, size=size, bold=bold, italic=italic, color=color),
            PatternFill("solid", fgColor=fill) if fill else PatternFill(),
            Border(*[Side(style=x) if x else Side() for x in bd]),
            Alignment(horizontal={'centerSel': 'centerContinuous'}.get(al[0], al[0]), vertical=al[1], wrap_text=al[2]),
            nf,
        )
    font, fill, border, align, nf = _style_cache[style_id]
    cell.font, cell.fill, cell.border, cell.alignment, cell.number_format = font, fill, border, align, nf


def _num(val):
    """ตัวเลขที่เป็นจำนวนเต็มให้เป็น int (เหมือนที่เห็นในไฟล์ตัวอย่าง)"""
    return int(val) if float(val).is_integer() else round(float(val), 4)


# แถวของใบ Packing List (เลข 0 = แถวแรก) ในไฟล์ตัวอย่าง
HEADER_ROWS = 5          # หัวใบ 0-4
MIN_DATA_ROWS = 16       # ช่องรายการ 5-20 (แบบฟอร์มเว้นแถวว่างไว้ให้เต็ม)
LABEL_ROW, TOTAL_ROW, SPACER_1, SIGN_ROW, SPACER_2, RECEIVER_ROW = 21, 22, 23, 24, 25, 26


def _write_packing_sheet(ws, payload: dict) -> None:
    customer = str(payload.get("customer") or "-").strip()
    po_no = str(payload.get("po_no") or "-").strip()
    # ใบรวมหลาย PO: หัวใบเขียน PO ALL (เลข PO ของแต่ละรายการอยู่ในคอลัมน์ Customer PO) ตรงกับ packing-list.jsx
    many_pos = len({str(ln.get("poNo") or "-").strip() for ln in payload.get("lines") or []}) > 1
    boxes = [b for b in (payload.get("boxes") or []) if isinstance(b.get("items"), list) and b["items"]]
    date_text = _format_dot_date(payload.get("saved_at"))

    # จัดแถวรายการตามกล่อง (แต่ละกล่อง = กลุ่มแถวที่เลข C/NO. อยู่แถวแรก)
    rows = []
    cursor = 1
    for box in boxes:
        carton = max(_to_int(box.get("cartonCount"), 1), 1)
        label = f"{cursor}-{cursor + carton - 1}" if carton > 1 else str(cursor)
        cursor += carton
        rows.append({"box": box, "carton": carton, "label": label, "items": box["items"]})

    # เริ่มแพ็คแล้ว = รายการที่ยังไม่ได้ลงกล่องต่อท้ายด้วย
    boxed = {it.get("itemKey") for b in boxes for it in b["items"]}
    unboxed = [
        ln for ln in payload.get("lines") or []
        if boxes and (_to_float(ln.get("pending")) or 0) > 0 and ln.get("itemKey") not in boxed
    ]

    item_rows = sum(len(r["items"]) for r in rows) + len(unboxed)
    data_rows = max(MIN_DATA_ROWS, item_rows)
    # แถว (ฐาน 0) ของแต่ละส่วนในชีต
    first_data = HEADER_ROWS
    last_data = first_data + data_rows - 1
    shift = data_rows - MIN_DATA_ROWS
    r_label, r_total, r_sp1, r_sign, r_sp2, r_recv = (x + shift for x in (LABEL_ROW, TOTAL_ROW, SPACER_1, SIGN_ROW, SPACER_2, RECEIVER_ROW))

    # ----- รูปแบบทุกช่อง (A..U) -----
    def style_row(target: int, source: int):
        for c in range(21):
            _apply(ws.cell(target + 1, c + 1), GRID[source][c])
        if source in ROW_HEIGHTS and ROW_HEIGHTS[source]:
            ws.row_dimensions[target + 1].height = ROW_HEIGHTS[source]

    for r in range(HEADER_ROWS):
        style_row(r, r)
    for r in range(first_data, last_data + 1):
        style_row(r, 5)
    for target, source in ((r_label, LABEL_ROW), (r_total, TOTAL_ROW), (r_sp1, SPACER_1), (r_sign, SIGN_ROW), (r_sp2, SPACER_2), (r_recv, RECEIVER_ROW)):
        style_row(target, source)

    # แถวรวม: ช่องน้ำหนัก/ปริมาตรในต้นฉบับเป็นม่วงอีกเฉด (CC9CCC) ต่างจากแถบ ORDER No. (CCC0DA)
    for c in (15, 16, 18, 19, 20):
        ws.cell(r_total + 1, c).fill = PatternFill("solid", fgColor="CC9CCC")

    # ----- หัวใบ -----
    ws["A1"] = "PACKING LIST "
    ws["A2"] = "ATTN"
    ws["E2"] = customer
    ws["H2"] = "ORDER No. PO ALL" if many_pos else f"ORDER No. PO.{po_no}"
    ws["A3"] = "Attn "
    ws["B3"] = "K. "
    ws["E3"] = "EXPORT"
    ws["H3"] = "HEAD OFFICE"
    ws["O3"] = "DATE"
    ws["P3"] = date_text

    headers = {
        "A4": "C / NO.", "B4": "ITEM NO.", "C4": "ITEM PLAN", "D4": "Customer PO", "E4": "PART P/O",
        "F4": "PART HTC", "G4": "PART NAME", "H4": "Q'ty\n/Box", "I4": "Q'ty",
        "J4": "Size W x L x H  (CM)\nกล่องกระดาษ", "O4": "Net Weight (Kg)", "P4": "Gross Weight (Kg)",
        "Q4": "Q'ty\nbox", "R4": "TOTAL Net\nWeight (Kg)", "S4": "TOTAL Gross\nWeight (Kg)", "T4": "VOLUME",
    }
    # หัวตารางตัวใหญ่/หนากว่าต้นฉบับ (ต้นฉบับ 7-8pt อ่านยากเมื่อพิมพ์)
    header_font = Font(name="Arial Narrow", size=11, bold=True)
    for ref, text in headers.items():
        ws[ref] = text
        # TOTAL Net/Gross คอลัมน์แคบ: ตัวเล็กลงหน่อยไม่ให้ล้นช่อง
        ws[ref].font = Font(name="Arial Narrow", size=10, bold=True) if ref in ("R4", "S4") else header_font
    ws.row_dimensions[5].height = 48
    for rng in ("A1:Q1", "A2:B2", "E2:G2", "H2:Q2", "E3:G3", "H3:N3", "P3:Q3", "J4:N5"):
        ws.merge_cells(rng)
    # ใบรวมหลาย PO / หลายลูกค้า: ข้อความยาว ย่อตัวอักษรให้พอดีช่อง
    for ref in ("E2", "H2"):
        align = copy(ws[ref].alignment)
        align.shrink_to_fit = True
        ws[ref].alignment = align
    for c in range(1, 21):
        if not 10 <= c <= 14:
            ws.merge_cells(start_row=4, start_column=c, end_row=5, end_column=c)

    # รายการที่ยังแพ็คไม่ครบ: ช่อง Customer PO ไม่ระบายเหลือง
    open_keys = set()
    for ln in payload.get("lines") or []:
        pending = _to_float(ln.get("pending")) or 0
        if not (pending > 0 and (_to_float(ln.get("packed")) or 0) >= pending):
            open_keys.add(ln.get("itemKey"))

    # ----- รายการในกล่อง -----
    excel_row = first_data + 1
    for info in rows:
        box, carton = info["box"], info["carton"]
        w, l, h = (_to_float(box.get(k)) for k in ("width", "length", "height"))
        has_dims = all(v is not None and v > 0 for v in (w, l, h))
        net, gross = _to_float(box.get("netWeight")), _to_float(box.get("grossWeight"))

        for idx, it in enumerate(info["items"]):
            r = excel_row
            qty = max(_to_int(it.get("qty"), 0), 0)
            part_po = it.get("customerPartNo") or it.get("partNo") or "-"
            part_htc = it.get("haierPartNo") or it.get("partNo") or "-"
            plan = it.get("itemPlan")
            ws.cell(r, 1, info["label"] if idx == 0 else None)
            ws.cell(r, 2, idx + 1)
            ws.cell(r, 3, _num(plan) if isinstance(plan, (int, float)) or str(plan or "").replace(".", "", 1).isdigit() else (plan or "-"))
            ws.cell(r, 4, it.get("poNo") or po_no)
            if it.get("itemKey") in open_keys:
                ws.cell(r, 4).fill = PatternFill()
            ws.cell(r, 5, str(part_po))
            ws.cell(r, 6, str(part_htc))
            ws.cell(r, 7, str(it.get("description") or "-"))
            ws.cell(r, 8, _num(qty / carton))
            ws.cell(r, 9, qty)
            if idx == 0:
                if has_dims:
                    ws.cell(r, 10, _num(w))
                    ws.cell(r, 11, "X")
                    ws.cell(r, 12, _num(l))
                    ws.cell(r, 13, "X")
                    ws.cell(r, 14, _num(h))
                if net is not None:
                    # ต้นฉบับพิมพ์ Net เป็น =Gross-น้ำหนักกล่อง (เช่น =1.7-0.87)
                    tare = round(gross - net, 4) if gross is not None else None
                    ws.cell(r, 15, f"={_num(gross)}-{_num(tare)}" if tare is not None and tare > 0 else net)
                if gross is not None:
                    ws.cell(r, 16, gross)
                ws.cell(r, 17, carton)
                if net is not None:
                    ws.cell(r, 18, f"=+O{r}*Q{r}")
                if gross is not None:
                    ws.cell(r, 19, f"=+P{r}*Q{r}")
                if has_dims:
                    ws.cell(r, 20, f"=+Q{r}*J{r}*L{r}*N{r}/1000000")
            excel_row += 1

    # รายการที่ยังไม่ได้ลงกล่อง: เว้นช่องกล่อง/จำนวน ไม่ระบายเหลือง
    for ln in unboxed:
        plan = ln.get("item")
        ws.cell(excel_row, 3, _num(plan) if isinstance(plan, (int, float)) or str(plan or "").replace(".", "", 1).isdigit() else (plan or "-"))
        ws.cell(excel_row, 4, ln.get("poNo") or po_no)
        ws.cell(excel_row, 4).fill = PatternFill()
        ws.cell(excel_row, 5, str(ln.get("customerPartNo") or "-"))
        ws.cell(excel_row, 6, str(ln.get("haierPartNo") or "-"))
        ws.cell(excel_row, 7, str(ln.get("description") or "-"))
        excel_row += 1

    # ----- แถว ID / SO, รวม, ลายเซ็น -----
    lr, tr = r_label + 1, r_total + 1
    ws.cell(lr, 6, "ID-")
    ws.cell(lr, 7, "SO #")  # เว้นเลขไว้ตามแบบฟอร์ม
    ws.cell(tr, 7, "Total")
    d1, d2 = first_data + 1, last_data + 1
    for col in (9, 15, 16, 17, 18, 19, 20):
        letter = get_column_letter(col)
        ws.cell(tr, col, f"=SUM({letter}{d1}:{letter}{d2})")
    # ส่วนลายเซ็น: ป้ายชื่ออยู่ในช่องที่รวมไว้ (ย่อให้พอดี) แล้วเส้นจุดเริ่มต่อท้ายป้ายทันที
    #   คนเช็ค/คนรับ: เส้นจุด C:D จบที่ปลายแถบเหลือง (Customer PO) ตรงกัน / ชื่อคนเช็คอยู่ในช่อง D
    #   คนแพ็ค: ป้าย H:I เส้นจุด J:O จบที่ปลายช่อง Net Weight (ช่องม่วงแรกของแถวรวม ใต้ DATE)
    checker = str(payload.get("checked_by_name") or payload.get("updated_by_name") or "").strip()
    sign, recv = r_sign + 1, r_recv + 1
    dotted = Border(bottom=Side(style="dotted"))

    def sign_line(row, label, label_cols, line_cols, size, bold):
        ws.merge_cells(start_row=row, start_column=label_cols[0], end_row=row, end_column=label_cols[1])
        cell = ws.cell(row, label_cols[0], label)
        cell.font = Font(name="Arial Narrow", size=size, bold=bold)
        cell.alignment = Alignment(horizontal="left", vertical="bottom", shrink_to_fit=True)
        for c in range(line_cols[0], line_cols[1] + 1):
            ws.cell(row, c).border = dotted

    sign_line(sign, "CHECKED BY :", (1, 2), (3, 4), 14, False)
    sign_line(sign, "PACKED  BY:", (8, 9), (10, 15), 14, False)
    sign_line(recv, "ผู้รับของ :", (1, 2), (3, 4), 15, True)
    if checker:
        name_cell = ws.cell(sign, 4, checker)
        name_cell.font = Font(name="Arial Narrow", size=14, bold=True)
        name_cell.alignment = Alignment(horizontal="center", vertical="bottom", shrink_to_fit=True)

    for c, width in COL_WIDTHS.items():
        ws.column_dimensions[get_column_letter(c + 1)].width = width

    # ตั้งหน้ากระดาษตามต้นฉบับ: แนวตั้ง พอดี 1 หน้า พื้นที่พิมพ์ A:Q
    # เปิดในโหมด Page Break Preview (มีลายน้ำ "Page 1" และขอบพื้นที่พิมพ์ นอกขอบเป็นสีเทา)
    ws.page_setup.orientation = ws.ORIENTATION_PORTRAIT
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1
    ws.page_margins.left, ws.page_margins.right, ws.page_margins.top, ws.page_margins.bottom = 0.23, 0.17, 0.49, 0
    # เผื่อแถวว่างใต้บรรทัดผู้รับของ 1 แถว ไม่ให้เส้นขอบพื้นที่พิมพ์ (Page Break Preview) ทับเส้นจุด
    ws.print_area = f"A1:Q{r_recv + 2}"
    ws.sheet_view.view = "pageBreakPreview"
    ws.sheet_view.zoomScale = 90
    ws.sheet_view.zoomScaleSheetLayoutView = 90


# ชีต confirm = รายการสั่งซื้อของ PO นี้ (ชื่อหัวคอลัมน์และรูปแบบตามไฟล์ตัวอย่าง)
CONFIRM_HEADERS = [
    "Item", "Name", "Sales Document", "Customer purchase order", "CUSTOMER PART NO.", "Material Code",
    "Material Description", "Plan Date", "month", "Pending", "Finshed", "Balance", "Loading",
]
CONFIRM_WIDTHS = [8.49, 43.88, 13.69, 33.06, 22.06, 22.06, 45.88, 9.46, 15.49, 10.88, 10.88, 10.88, 7.46]


def _confirm_style(kind: str):
    """(font, fill, border, align, number_format) ของชีต confirm"""
    key = ("confirm", kind)
    if key not in _style_cache:
        thin = Side(style="thin")
        medium = Side(style="medium")
        if kind == "head":
            _style_cache[key] = (Font(name="Arial", size=8, bold=True, color="000000"), PatternFill("solid", fgColor="FCD5B4"),
                                 Border(medium, medium, medium, medium), Alignment(horizontal="center", vertical="center"), "General")
        else:
            nf = {"date": "m/d/yy", "int": "0", "money": "#,##0.00"}.get(kind, "General")
            _style_cache[key] = (Font(name="Calibri", size=12), PatternFill(),
                                 Border(thin, thin, thin, thin), Alignment(horizontal="center", vertical="center"), nf)
    return _style_cache[key]


def _put(cell, kind: str):
    cell.font, cell.fill, cell.border, cell.alignment, cell.number_format = _confirm_style(kind)


# สีแถวในชีต confirm: รายการที่แพ็คอยู่กล่องเดียวกัน = สีเดียวกัน (วนสีตามลำดับกล่อง เหมือนต้นฉบับ)
BOX_COLORS = ["B7DEE8", "CCC0DA", "C4D79B", "FCD5B4", "FFFF99", "DAEEF3", "F2DCDB", "D8E4BC", "E4DFEC", "FDE9D9"]


def _box_color_of_items(boxes) -> dict:
    colors = {}
    for i, box in enumerate(b for b in boxes if b.get("items")):
        for it in box["items"]:
            plan = str(it.get("itemPlan") or "").strip()
            if plan.endswith(".0"):
                plan = plan[:-2]
            if plan and plan not in colors:
                colors[plan] = BOX_COLORS[i % len(BOX_COLORS)]
    return colors


def _write_confirm_sheet(ws, payload: dict) -> None:
    lines = [ln for ln in payload.get("lines") or [] if not ln.get("cancelled")]  # ไม่ใส่รายการที่ยกเลิก
    colors = _box_color_of_items(payload.get("boxes") or [])
    # มีราคา (export จากหน้าราคา) = เพิ่มคอลัมน์ N, O ต่อท้าย
    prices = payload.get("prices")
    headers, widths = CONFIRM_HEADERS, CONFIRM_WIDTHS
    if prices is not None:
        headers, widths = headers + ["Price USD", "Amount"], widths + [14.0, 18.0]
    for c, text in enumerate(headers, 1):
        _put(ws.cell(1, c, text), "head")
    ws.row_dimensions[1].height = 21.75

    for i, ln in enumerate(lines):
        r = i + 2
        pending = _to_float(ln.get("pending")) or 0
        packed = _to_float(ln.get("packed")) or 0
        req = ln.get("reqDate")
        values = [
            ln.get("item"), ln.get("customer"), _to_int(ln.get("so"), 0) or ln.get("so"), ln.get("poNo"),
            ln.get("customerPartNo"), ln.get("haierPartNo"), ln.get("description"), ln.get("week"),
            _parse_date(req) or req, _num(pending), _num(packed), f"=J{r}-K{r}", ln.get("loading"),
        ]
        for c, v in enumerate(values, 1):
            cell = ws.cell(r, c, v)
            _put(cell, "date" if c == 9 else "int" if c in (1,) else "text")
            item = str(ln.get("item") or "").strip()
            color = colors.get(item[:-2] if item.endswith(".0") else item)
            if color:
                cell.fill = PatternFill("solid", fgColor=color)
        if prices is not None:
            for c, v in ((14, prices.get(ln.get("itemKey"))), (15, f"=K{r}*N{r}")):
                cell = ws.cell(r, c, v)
                _put(cell, "money")
                cell.fill = PatternFill(fill_type=ws.cell(r, 13).fill.fill_type, fgColor=ws.cell(r, 13).fill.fgColor)
        ws.row_dimensions[r].height = 22.5

    total_row = len(lines) + 3
    if lines:
        ws.cell(total_row, 11, f"=SUM(K2:K{len(lines) + 1})")
        if prices is not None:
            total = ws.cell(total_row, 15, f"=SUM(O2:O{len(lines) + 1})")
            total.number_format = "#,##0.00"
            total.font = Font(name="Calibri", size=12, bold=True)
    for c, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = ws.page_setup.fitToHeight = 1
    ws.sheet_view.zoomScale = 90


def _parse_date(value):
    if not value:
        return None
    text = str(value).strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%b-%y", "%d/%b/%Y"):
        try:
            return datetime.strptime(text[:11].strip(), fmt)
        except ValueError:
            continue
    return None


def build_packing_list_xlsx(payload: dict) -> bytes:
    """สร้างไฟล์ .xlsx ใบ Packing List จากข้อมูล customer, po_no, week, boxes, lines, saved_at"""
    wb = Workbook()
    confirm = wb.active
    confirm.title = "confirm"
    _write_confirm_sheet(confirm, payload)
    _write_packing_sheet(wb.create_sheet("PACKING"), payload)
    # เปิดไฟล์มาเจอชีต PACKING ก่อน (เหมือนต้นฉบับ)
    wb.active = 1
    confirm.sheet_view.tabSelected = False

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
