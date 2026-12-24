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


def safe_packing_filename(po_no: str | None, week: str | None, suffix: str | None = None) -> str:
    parts = ["Packing_List"]
    if week and week != "-":
        parts.append(str(week).strip())
    if po_no and po_no != "-":
        parts.append(str(po_no).strip())
    if suffix:
        parts.append(str(suffix).strip())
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


def _format_slash_date(value: str | None) -> str:
    if value:
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return dt.strftime("%d/%m/%Y")
        except ValueError:
            pass
    return datetime.now().strftime("%d/%m/%Y")


# ความกว้างคอลัมน์ A..T สำหรับโหมดแยกตารางตามกล่อง (เผื่อช่อง ITEM PLAN และ Q'ty/Box ไม่ให้ตัวเลขใหญ่ขึ้น ###)
PER_BOX_COL_WIDTHS = {
    1: 8.5, 2: 6.5, 3: 11.5, 4: 32.0, 5: 20.0, 6: 22.0, 7: 46.0,
    8: 11.5, 9: 6.8, 10: 6.0, 11: 3.0, 12: 6.0, 13: 3.0, 14: 6.0,
    15: 9.0, 16: 9.5, 17: 8.5, 18: 9.5, 19: 9.5, 20: 11.5,
}


def _write_packing_per_box_sheet(ws, payload: dict) -> None:
    """วาดใบ Packing List แบบแยก 1 ตารางต่อ 1 กลุ่มกล่อง เรียงต่อกันลงมาในชีตเดียว (ตามแบบใบปะหน้ากล่อง)"""
    boxes = [b for b in (payload.get("boxes") or []) if isinstance(b.get("items"), list) and b["items"]]
    if not boxes:
        _write_packing_sheet(ws, payload)
        return

    default_customer = str(payload.get("customer") or "-").strip()
    default_po = str(payload.get("po_no") or "-").strip()
    date_text = _format_slash_date(payload.get("saved_at"))
    checker = str(payload.get("checked_by_name") or payload.get("updated_by_name") or "").strip()

    lines = payload.get("lines") or []
    customer_by_key = {
        ln.get("itemKey"): str(ln.get("customer") or "").strip()
        for ln in lines
        if ln.get("itemKey") and str(ln.get("customer") or "").strip()
    }

    # คำนวณเลข C/NO. สะสมแต่ละกลุ่มกล่อง (เช่น 1-20, 21-45, 46)
    groups = []
    cursor = 1
    for box in boxes:
        carton = max(_to_int(box.get("cartonCount"), 1), 1)
        label = f"{cursor}-{cursor + carton - 1}" if carton > 1 else str(cursor)
        cursor += carton
        groups.append({"box": box, "carton": carton, "label": label, "items": box["items"]})

    # รูปแบบสี / ฟอนต์ / เส้นขอบ ให้ตรงกับใบปะหน้ากล่องจริง
    thin = Side(style="thin", color="000000")
    box_border = Border(left=thin, right=thin, top=thin, bottom=thin)
    cut_line_top = Border(top=thin)
    attn_row_border = Border(bottom=thin)

    fill_yellow = PatternFill("solid", fgColor="FFFF00")
    fill_green = PatternFill("solid", fgColor="D8E4BC")
    fill_lavender = PatternFill("solid", fgColor="CCC0DA")

    f_title = Font(name="Arial", size=20, bold=True, color="000000")
    f_chk_sm = Font(name="Arial", size=8, bold=True, color="000000")
    f_chk = Font(name="Arial", size=9, bold=True, color="000000")
    f_attn = Font(name="Arial", size=11, bold=True, color="000000")
    f_cust = Font(name="Arial", size=14, bold=True, color="C00000")
    f_po = Font(name="Arial", size=11, bold=True, color="C00000")
    f_sub = Font(name="Arial", size=9, bold=True, color="000000")
    f_head = Font(name="Arial", size=10, bold=True, color="000000")
    f_head_sm = Font(name="Arial", size=8.5, bold=True, color="000000")
    f_data = Font(name="Arial", size=10, bold=True, color="000000")
    f_data_name = Font(name="Arial", size=9.5, bold=True, color="000000")
    f_big_num = Font(name="Arial", size=18, bold=True, color="000000")
    f_qbox = Font(name="Arial", size=13, bold=True, color="000000")
    f_total_lbl = Font(name="Arial", size=12, bold=True, color="000000")
    f_total_val = Font(name="Arial", size=14, bold=True, color="FF0000")
    f_cno = Font(name="Arial", size=18, bold=True, color="000000")
    f_origin = Font(name="Arial", size=15, bold=True, color="000000")
    f_checker = Font(name="Arial", size=9.5, bold=True, color="000000")

    al_center = Alignment(horizontal="center", vertical="center")
    al_center_wrap = Alignment(horizontal="center", vertical="center", wrap_text=True)
    al_left = Alignment(horizontal="left", vertical="center")
    al_right = Alignment(horizontal="right", vertical="center")
    al_center_shrink = Alignment(horizontal="center", vertical="center", shrink_to_fit=True)

    headers = {
        1: ("C / NO.", f_head_sm),
        2: ("ITEM\nNO.", f_head_sm),
        3: ("ITEM PLAN", f_head_sm),
        4: ("Customer PO", f_head),
        5: ("PART P/O", f_head),
        6: ("PART HTC", f_head),
        7: ("PART NAME", f_head),
        8: ("Q'ty\n/Box", f_head_sm),
        10: ("Size W x L x H  (CM)\nกล่องกระดาษ", f_head_sm),
        15: ("Net\nWeight\n(Kg)", f_head_sm),
        16: ("Gross\nWeight\n(Kg)", f_head_sm),
        17: ("Q'ty\nbox", f_head_sm),
    }

    top = 1
    last_row = 1
    for card_idx, info in enumerate(groups):
        box, carton, items = info["box"], info["carton"], info["items"]
        box_pos = sorted({str(it.get("poNo") or default_po).strip() for it in items if str(it.get("poNo") or default_po).strip()})
        box_po_label = box_pos[0] if len(box_pos) == 1 else "PO ALL"
        box_customers = sorted({customer_by_key.get(it.get("itemKey")) for it in items if customer_by_key.get(it.get("itemKey"))})
        box_customer = box_customers[0] if len(box_customers) == 1 else default_customer

        r0, r1, r2, r3, r4 = top, top + 1, top + 2, top + 3, top + 4

        # ----- แถวที่ 1 (r0): PACKING LIST + ช่องเช็คสีเหลือง 3 คู่ -----
        ws.row_dimensions[r0].height = 30
        if card_idx > 0:
            for cc in range(1, 18):
                ws.cell(r0, cc).border = cut_line_top

        ws.merge_cells(start_row=r0, start_column=4, end_row=r0, end_column=7)
        t_cell = ws.cell(r0, 4, "PACKING LIST")
        t_cell.font = f_title
        t_cell.alignment = al_center

        # ช่องติ๊กเหลืองเปล่าคู่กับป้ายเช็ค: H (เปล่า) + I:K (Parts No.CHECK), L (เปล่า) + M:N (QTY CHECK), O (เปล่า) + P:Q (ASN CHECK)
        for start_c, end_c, text, font in (
            (8, 8, None, f_chk),
            (9, 11, "Parts\nNo.CHECK", f_chk_sm),
            (12, 12, None, f_chk),
            (13, 14, "QTY CHECK", f_chk),
            (15, 15, None, f_chk),
            (16, 17, "ASN CHECK", f_chk),
        ):
            if end_c > start_c:
                ws.merge_cells(start_row=r0, start_column=start_c, end_row=r0, end_column=end_c)
            for cc in range(start_c, end_c + 1):
                c_obj = ws.cell(r0, cc)
                c_obj.fill = fill_yellow
                c_obj.border = box_border
            if text:
                lbl = ws.cell(r0, start_c, text)
                lbl.font = font
                lbl.alignment = al_center_wrap

        # ----- แถวที่ 2 (r1): ATTN + ลูกค้า (พื้นเขียว ตัวแดง) + ORDER No. + PO (พื้นเขียว ตัวแดง) -----
        ws.row_dimensions[r1].height = 22
        for cc in range(1, 18):
            ws.cell(r1, cc).border = attn_row_border

        attn_c = ws.cell(r1, 1, "ATTN")
        attn_c.font = f_attn
        attn_c.alignment = al_left

        ws.merge_cells(start_row=r1, start_column=4, end_row=r1, end_column=7)
        for cc in range(4, 8):
            ws.cell(r1, cc).fill = fill_green
        cust_c = ws.cell(r1, 4, box_customer)
        cust_c.font = f_cust
        cust_c.alignment = al_center_shrink

        ws.merge_cells(start_row=r1, start_column=8, end_row=r1, end_column=10)
        ord_c = ws.cell(r1, 8, "ORDER No.")
        ord_c.font = f_attn
        ord_c.alignment = al_left

        ws.merge_cells(start_row=r1, start_column=11, end_row=r1, end_column=17)
        for cc in range(11, 18):
            ws.cell(r1, cc).fill = fill_green
        po_c = ws.cell(r1, 11, box_po_label)
        po_c.font = f_po
        po_c.alignment = al_center_shrink

        # ----- แถวที่ 3 (r2): Attn | K. | EXPORT | HEAD OFFICE | DATE | DD/MM/YYYY -----
        ws.row_dimensions[r2].height = 18
        for cc in range(1, 18):
            ws.cell(r2, cc).border = Border(top=thin, bottom=thin)
        ws.cell(r2, 1, "Attn").font = f_sub
        ws.cell(r2, 1).alignment = al_center
        ws.cell(r2, 1).border = Border(top=thin, bottom=thin, left=thin, right=thin)

        ws.cell(r2, 2, "K.").font = f_sub
        ws.cell(r2, 2).alignment = al_left

        ws.merge_cells(start_row=r2, start_column=5, end_row=r2, end_column=7)
        ws.cell(r2, 5, "EXPORT").font = f_sub
        ws.cell(r2, 5).alignment = al_center

        ws.merge_cells(start_row=r2, start_column=8, end_row=r2, end_column=14)
        ws.cell(r2, 8, "HEAD OFFICE").font = f_sub
        ws.cell(r2, 8).alignment = al_center
        ws.cell(r2, 8).border = Border(top=thin, bottom=thin, left=thin)

        ws.cell(r2, 15, "DATE").font = f_sub
        ws.cell(r2, 15).alignment = al_center
        ws.cell(r2, 15).border = box_border

        ws.merge_cells(start_row=r2, start_column=16, end_row=r2, end_column=17)
        ws.cell(r2, 16, date_text).font = f_sub
        ws.cell(r2, 16).alignment = al_center
        ws.cell(r2, 16).border = Border(top=thin, bottom=thin, left=thin)
        ws.cell(r2, 17).border = Border(top=thin, bottom=thin, right=thin)

        # ----- แถวที่ 4-5 (r3..r4): หัวตารางพื้นขาวขอบบางสีดำ + ช่อง I แยก Q'ty ลงแถวล่าง -----
        ws.row_dimensions[r3].height = 14
        ws.row_dimensions[r4].height = 30
        for rr in (r3, r4):
            for cc in range(1, 18):
                ws.cell(rr, cc).border = box_border

        for col_c, (text, font) in headers.items():
            c_obj = ws.cell(r3, col_c, text)
            c_obj.font = font
            c_obj.alignment = al_center_wrap

        q_cell = ws.cell(r4, 9, "Q'ty")
        q_cell.font = f_head_sm
        q_cell.alignment = al_center

        ws.merge_cells(start_row=r3, start_column=10, end_row=r4, end_column=14)
        for c in range(1, 18):
            if c != 9 and not 10 <= c <= 14:
                ws.merge_cells(start_row=r3, start_column=c, end_row=r4, end_column=c)

        # ----- แถวรายการสินค้าในกล่องนี้ (จำนวนแถวตามรายการจริง ไม่มีแถวว่างเกิน) -----
        d1 = top + 5
        d2 = d1 + len(items) - 1

        w, l, h = (_to_float(box.get(k)) for k in ("width", "length", "height"))
        has_dims = all(v is not None and v > 0 for v in (w, l, h))
        net, gross = _to_float(box.get("netWeight")), _to_float(box.get("grossWeight"))

        for idx, it in enumerate(items):
            r = d1 + idx
            ws.row_dimensions[r].height = 25
            for cc in range(1, 18):
                ws.cell(r, cc).border = box_border

            qty = max(_to_int(it.get("qty"), 0), 0)
            part_po = it.get("customerPartNo") or it.get("partNo") or "-"
            part_htc = it.get("haierPartNo") or it.get("partNo") or "-"
            plan = it.get("itemPlan")
            plan_val = _num(plan) if isinstance(plan, (int, float)) or str(plan or "").replace(".", "", 1).isdigit() else (plan or "-")

            # A: C / NO. (เฉพาะแถวแรกเมื่อมีหลายลัง เช่น 1-20)
            c_a = ws.cell(r, 1, info["label"] if (idx == 0 and carton > 1) else None)
            c_a.font = f_data
            c_a.alignment = al_center

            # B: ITEM NO.
            c_b = ws.cell(r, 2, idx + 1)
            c_b.font = f_data
            c_b.alignment = al_center

            # C: ITEM PLAN (พื้นม่วงอ่อน #CCC0DA ตัวเลขใหญ่หนา)
            c_c = ws.cell(r, 3, plan_val)
            c_c.font = f_big_num
            c_c.fill = fill_lavender
            c_c.alignment = al_center

            # D: Customer PO
            c_d = ws.cell(r, 4, it.get("poNo") or default_po)
            c_d.font = f_data
            c_d.alignment = al_center_shrink

            # E: PART P/O
            c_e = ws.cell(r, 5, str(part_po))
            c_e.font = f_data
            c_e.alignment = al_left

            # F: PART HTC
            c_f = ws.cell(r, 6, str(part_htc))
            c_f.font = f_data
            c_f.alignment = al_left

            # G: PART NAME
            c_g = ws.cell(r, 7, str(it.get("description") or "-"))
            c_g.font = f_data_name
            c_g.alignment = al_left

            # H: Q'ty/Box (พื้นเหลืองสด #FFFF00 ตัวเลขใหญ่หนา)
            c_h = ws.cell(r, 8, _num(qty / carton))
            c_h.font = f_big_num
            c_h.fill = fill_yellow
            c_h.alignment = al_center

            # I: Q'ty (รวมทั้งหมดของรายการนี้ในกลุ่มกล่อง)
            c_i = ws.cell(r, 9, qty)
            c_i.font = f_data
            c_i.alignment = al_center

            # J..N: ขนาด W x L x H (ใส่ X ใน K และ M ทุกแถวเหมือนตัวอย่าง)
            ws.cell(r, 11, "X").font = f_data
            ws.cell(r, 11).alignment = al_center
            ws.cell(r, 13, "X").font = f_data
            ws.cell(r, 13).alignment = al_center

            if idx == 0:
                if has_dims:
                    for col_d, val_d in ((10, _num(w)), (12, _num(l)), (14, _num(h))):
                        cd = ws.cell(r, col_d, val_d)
                        cd.font = f_data
                        cd.alignment = al_center
                if net is not None:
                    tare = round(gross - net, 4) if gross is not None else None
                    c_o = ws.cell(r, 15, f"={_num(gross)}-{_num(tare)}" if tare is not None and tare > 0 else net)
                    c_o.font = f_data
                    c_o.alignment = al_center
                    c_o.number_format = "0.00"
                if gross is not None:
                    c_p = ws.cell(r, 16, gross)
                    c_p.font = f_data
                    c_p.alignment = al_center
                    c_p.number_format = "0.00"
                c_q = ws.cell(r, 17, carton)
                c_q.font = f_qbox
                c_q.alignment = al_center
                # คอลัมน์คำนวณเสริม R..T นอกพื้นที่พิมพ์ (เหมือนต้นฉบับ)
                if net is not None:
                    ws.cell(r, 18, f"=+O{r}*Q{r}").number_format = "0.00"
                if gross is not None:
                    ws.cell(r, 19, f"=+P{r}*Q{r}").number_format = "0.00"
                if has_dims:
                    ws.cell(r, 20, f"=+Q{r}*J{r}*L{r}*N{r}/1000000").number_format = "0.0000"

        # ----- แถว Total (G = Total ชิดขวา, H = ผลรวมตัวแดงพื้นเหลืองสด ชิดขวา) -----
        r_total = d2 + 1
        ws.row_dimensions[r_total].height = 22
        tot_lbl = ws.cell(r_total, 7, "Total")
        tot_lbl.font = f_total_lbl
        tot_lbl.alignment = al_right

        tot_val = ws.cell(r_total, 8, f"=SUM(H{d1}:H{d2})")
        tot_val.font = f_total_val
        tot_val.fill = fill_yellow
        tot_val.alignment = al_right
        tot_val.number_format = "#,##0"

        # ----- กรอบสี่เหลี่ยมคอลัมน์ G: C/NO. + แถวว่าง + MADE IN THAILAND (และชื่อผู้เช็คคอลัมน์ E) -----
        r_cno = r_total + 1
        r_mid = r_cno + 1
        r_footer = r_mid + 1
        ws.row_dimensions[r_cno].height = 24
        ws.row_dimensions[r_mid].height = 14
        ws.row_dimensions[r_footer].height = 22

        cno_cell = ws.cell(r_cno, 7, f"C/NO. {info['label']}")
        cno_cell.font = f_cno
        cno_cell.alignment = al_center
        cno_cell.border = Border(top=thin, left=thin, right=thin)

        ws.cell(r_mid, 7).border = Border(left=thin, right=thin)

        if checker:
            chk_cell = ws.cell(r_footer, 5, checker)
            chk_cell.font = f_checker
            chk_cell.alignment = al_left

        origin_cell = ws.cell(r_footer, 7, "MADE IN THAILAND")
        origin_cell.font = f_origin
        origin_cell.alignment = al_center
        origin_cell.border = Border(left=thin, right=thin, bottom=thin)

        # แถวว่างคั่นก่อนขึ้นใบถัดไป
        r_sep = r_footer + 1
        ws.row_dimensions[r_sep].height = 12
        last_row = r_footer
        top = r_sep + 1

    for c, width in PER_BOX_COL_WIDTHS.items():
        ws.column_dimensions[get_column_letter(c)].width = width

    ws.page_setup.orientation = ws.ORIENTATION_PORTRAIT
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_margins.left, ws.page_margins.right, ws.page_margins.top, ws.page_margins.bottom = 0.23, 0.17, 0.49, 0.25
    ws.print_area = f"A1:Q{last_row + 1}"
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
    """สร้างไฟล์ .xlsx ใบ Packing List (mode='normal' = ตารางรวม, mode='per_box' = แยกตารางตามกลุ่มกล่อง)"""
    wb = Workbook()
    confirm = wb.active
    confirm.title = "confirm"
    _write_confirm_sheet(confirm, payload)
    packing_ws = wb.create_sheet("PACKING")
    if payload.get("mode") == "per_box":
        _write_packing_per_box_sheet(packing_ws, payload)
    else:
        _write_packing_sheet(packing_ws, payload)
    # เปิดไฟล์มาเจอชีต PACKING ก่อน (เหมือนต้นฉบับ)
    wb.active = 1
    confirm.sheet_view.tabSelected = False

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
