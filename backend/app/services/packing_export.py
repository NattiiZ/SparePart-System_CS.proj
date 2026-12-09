"""สร้างไฟล์ Excel (.xlsx) สำหรับใบ PACKING LIST ตามแบบฟอร์ม Haier"""
from datetime import datetime
from io import BytesIO
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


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


def build_packing_list_xlsx(payload: dict) -> bytes:
    """สร้างไฟล์ .xlsx ใบ Packing List จากข้อมูล group, boxes, saved_at, updated_by"""
    wb = Workbook()
    ws = wb.active
    ws.title = "Packing List"

    customer = str(payload.get("customer") or "-").strip().upper()
    po_no = str(payload.get("po_no") or "-").strip()
    so = str(payload.get("so") or "-").strip()
    week = str(payload.get("week") or "-").strip()
    saved_at = payload.get("saved_at")
    updated_by_name = str(payload.get("updated_by_name") or "").strip()
    updated_by_id = str(payload.get("updated_by_id") or "").strip()
    boxes = payload.get("boxes") or []

    date_text = _format_dot_date(saved_at)

    # สไตล์พื้นฐาน
    font_family = "Calibri"
    thin_side = Side(style="thin", color="64748B")
    med_side = Side(style="medium", color="334155")
    border_all = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    border_header = Border(left=thin_side, right=thin_side, top=thin_side, bottom=med_side)
    border_total = Border(left=thin_side, right=thin_side, top=med_side, bottom=med_side)

    fill_blue = PatternFill("solid", fgColor="B7DDE8")
    fill_po = PatternFill("solid", fgColor="FFFFCC")
    fill_date = PatternFill("solid", fgColor="FFFF00")
    fill_head = PatternFill("solid", fgColor="F8FAFC")
    fill_total = PatternFill("solid", fgColor="F1F5F9")

    align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    align_left = Alignment(horizontal="left", vertical="center", wrap_text=False)
    align_right = Alignment(horizontal="right", vertical="center")

    # ---------- แถว 1: PACKING LIST ----------
    ws.merge_cells("A1:T1")
    ws["A1"] = "PACKING LIST"
    ws["A1"].font = Font(name=font_family, size=20, bold=True, color="000000")
    ws["A1"].alignment = align_center
    ws.row_dimensions[1].height = 30

    # ---------- แถว 2: ATTN | CUSTOMER | ORDER No. ----------
    ws.merge_cells("A2:C2")
    ws["A2"] = "ATTN"
    ws["A2"].font = Font(name=font_family, size=11, bold=True, color="000000")
    ws["A2"].alignment = align_left

    ws.merge_cells("D2:M2")
    ws["D2"] = customer
    ws["D2"].font = Font(name=font_family, size=16, bold=True, color="000000")
    ws["D2"].alignment = align_center
    ws["D2"].fill = fill_blue

    ws.merge_cells("N2:T2")
    ws["N2"] = f"ORDER No. {po_no}"
    ws["N2"].font = Font(name=font_family, size=13, bold=True, color="DC2626")
    ws["N2"].alignment = align_center
    ws["N2"].fill = fill_blue
    ws.row_dimensions[2].height = 26

    # ---------- แถว 3: Attn | K. | EXPORT | HEAD OFFICE | DATE ----------
    ws["A3"] = "Attn"
    ws["B3"] = "K."
    ws["D3"].fill = fill_po

    ws.merge_cells("E3:M3")
    ws["E3"] = "EXPORT"

    ws.merge_cells("N3:P3")
    ws["N3"] = "HEAD OFFICE"

    ws["R3"] = "DATE"
    ws.merge_cells("S3:T3")
    ws["S3"] = date_text

    for col_idx in range(1, 21):
        cell = ws.cell(row=3, column=col_idx)
        cell.font = Font(name=font_family, size=10, bold=True, color="111827")
        cell.alignment = align_center
        cell.border = border_all
    ws["S3"].font = Font(name=font_family, size=12, bold=True, color="DC2626")
    ws["S3"].fill = fill_date
    ws["T3"].fill = fill_date
    ws.row_dimensions[3].height = 20

    # ใส่เส้นขอบให้แถว 1-2
    for row_idx in (1, 2):
        for col_idx in range(1, 21):
            c = ws.cell(row=row_idx, column=col_idx)
            c.border = border_all
            if row_idx == 2 and col_idx >= 4:
                c.fill = fill_blue

    # ---------- แถว 4: หัวคอลัมน์ ----------
    headers = [
        (1, "C / NO."),
        (2, "ITEM NO."),
        (3, "ITEM PLAN"),
        (4, "Customer PO"),
        (5, "PART P/O"),
        (6, "PART HTC"),
        (7, "PART NAME"),
        (8, "Q'ty\n/Box"),
        (9, "Q'ty"),
        (10, "Size W x L x H (CM)\nกล่องกระดาษ"),
        (15, "Net Weight\n(Kg)"),
        (16, "Gross Weight\n(Kg)"),
        (17, "Q'ty\nbox"),
        (18, "TOTAL Net\nWeight (Kg)"),
        (19, "TOTAL Gross\nWeight (Kg)"),
        (20, "VOLUME"),
    ]
    ws.merge_cells("J4:N4")
    for col_idx, text in headers:
        ws.cell(row=4, column=col_idx, value=text)

    for col_idx in range(1, 21):
        cell = ws.cell(row=4, column=col_idx)
        cell.font = Font(name=font_family, size=9, bold=True, color="0F172A")
        cell.alignment = align_center
        cell.fill = fill_po if col_idx == 4 else fill_head
        cell.border = border_header
    ws.row_dimensions[4].height = 28

    # ---------- แถวข้อมูล (เริ่มแถว 5) ----------
    start_data_row = 5
    current_row = start_data_row
    cursor_carton = 1

    filled_boxes = [b for b in boxes if isinstance(b.get("items"), list) and len(b["items"]) > 0]

    for box in filled_boxes:
        qty_box = max(_to_int(box.get("cartonCount"), 1), 1)
        start_no = cursor_carton
        end_no = cursor_carton + qty_box - 1
        c_no_label = f"{start_no}-{end_no}" if qty_box > 1 else str(start_no)
        cursor_carton = end_no + 1

        w = _to_float(box.get("width"))
        l = _to_float(box.get("length"))
        h = _to_float(box.get("height"))
        has_dims = w is not None and l is not None and h is not None and w > 0 and l > 0 and h > 0

        net = _to_float(box.get("netWeight"))
        gross = _to_float(box.get("grossWeight"))
        has_net = net is not None and net >= 0
        has_gross = gross is not None and gross >= 0

        for item_idx, it in enumerate(box["items"]):
            is_first = item_idx == 0
            qty = max(_to_int(it.get("qty"), 0), 0)
            qty_per_box = qty / qty_box
            qty_per_box_val = int(qty_per_box) if qty_per_box.is_integer() else round(qty_per_box, 2)

            part_po = it.get("customerPartNo") or it.get("partNo") or "-"
            part_htc = it.get("haierPartNo") or it.get("partNo") or "-"
            if part_po == "-" and it.get("partNo"):
                part_po = it["partNo"]
            if part_htc == "-" and it.get("partNo"):
                part_htc = it["partNo"]

            item_plan = it.get("itemPlan")
            if item_plan is None or item_plan == "":
                item_plan = "-"

            customer_po = it.get("poNo") or po_no

            r = current_row
            ws.cell(r, 1, c_no_label if is_first else "")
            ws.cell(r, 2, item_idx + 1)
            ws.cell(r, 3, item_plan)
            ws.cell(r, 4, customer_po)
            ws.cell(r, 5, str(part_po))
            ws.cell(r, 6, str(part_htc))
            ws.cell(r, 7, str(it.get("description") or "-"))
            ws.cell(r, 8, qty_per_box_val)
            ws.cell(r, 9, qty)

            if is_first:
                if has_dims:
                    ws.cell(r, 10, w)
                    ws.cell(r, 11, "X")
                    ws.cell(r, 12, l)
                    ws.cell(r, 13, "X")
                    ws.cell(r, 14, h)
                if has_net:
                    ws.cell(r, 15, net)
                if has_gross:
                    ws.cell(r, 16, gross)
                ws.cell(r, 17, qty_box)
                if has_net:
                    ws.cell(r, 18, f"=O{r}*Q{r}")
                if has_gross:
                    ws.cell(r, 19, f"=P{r}*Q{r}")
                if has_dims:
                    ws.cell(r, 20, f"=(J{r}*L{r}*N{r}/1000000)*Q{r}")

            # จัดสไตล์แต่ละช่อง
            for col_idx in range(1, 21):
                c = ws.cell(r, col_idx)
                c.border = border_all
                c.font = Font(
                    name=font_family,
                    size=10,
                    bold=col_idx in (1, 3, 6, 8, 9, 17),
                    color="111827",
                )
                if col_idx == 4:
                    c.fill = fill_po
                    c.alignment = align_center
                elif col_idx in (5, 6, 7):
                    c.alignment = align_left
                elif col_idx in (15, 16, 18, 19, 20):
                    c.alignment = align_right
                    c.number_format = "0.00"
                elif col_idx in (8, 9, 17):
                    c.alignment = align_center
                    c.number_format = "#,##0"
                else:
                    c.alignment = align_center

            ws.row_dimensions[r].height = 20
            current_row += 1

    # ---------- แถว TOTAL ----------
    last_data_row = current_row - 1
    total_row = current_row
    ws.merge_cells(start_row=total_row, start_column=1, end_row=total_row, end_column=8)
    ws.cell(total_row, 1, "TOTAL")

    if last_data_row >= start_data_row:
        ws.cell(total_row, 9, f"=SUM(I{start_data_row}:I{last_data_row})")
        ws.cell(total_row, 17, f"=SUM(Q{start_data_row}:Q{last_data_row})")
        ws.cell(total_row, 18, f"=SUM(R{start_data_row}:R{last_data_row})")
        ws.cell(total_row, 19, f"=SUM(S{start_data_row}:S{last_data_row})")
        ws.cell(total_row, 20, f"=SUM(T{start_data_row}:T{last_data_row})")
    else:
        ws.cell(total_row, 9, 0)
        ws.cell(total_row, 17, 0)
        ws.cell(total_row, 18, 0)
        ws.cell(total_row, 19, 0)
        ws.cell(total_row, 20, 0)

    for col_idx in range(1, 21):
        c = ws.cell(total_row, col_idx)
        c.border = border_total
        c.fill = fill_total
        c.font = Font(name=font_family, size=11, bold=True, color="0F172A")
        if col_idx == 1:
            c.alignment = align_right
        elif col_idx in (9, 17):
            c.alignment = align_center
            c.number_format = "#,##0"
        elif col_idx in (18, 19, 20):
            c.alignment = align_right
            c.number_format = "0.00"
        else:
            c.alignment = align_center
    ws.row_dimensions[total_row].height = 22

    # ---------- แถวข้อมูลผู้จัดทำ/แก้ไขล่าสุด ----------
    info_parts = []
    if updated_by_name or updated_by_id:
        editor = updated_by_name
        if updated_by_id:
            editor = f"{editor} ({updated_by_id})" if editor else updated_by_id
        info_parts.append(f"แก้ไขล่าสุดโดย: {editor}")
    saved_dt = _format_saved_datetime(saved_at)
    if saved_dt:
        info_parts.append(f"บันทึกเมื่อ: {saved_dt}")
    if so and so != "-":
        info_parts.append(f"SO: {so}")
    if week and week != "-":
        info_parts.append(f"Week: {week}")

    if info_parts:
        note_row = total_row + 2
        ws.merge_cells(start_row=note_row, start_column=1, end_row=note_row, end_column=20)
        note_cell = ws.cell(note_row, 1, "  |  ".join(info_parts))
        note_cell.font = Font(name=font_family, size=10, italic=True, color="475569")
        note_cell.alignment = align_left

    # ---------- ความกว้างคอลัมน์ ----------
    col_widths = {
        1: 9,    # C / NO.
        2: 8,    # ITEM NO.
        3: 10,   # ITEM PLAN
        4: 28,   # Customer PO
        5: 17,   # PART P/O
        6: 18,   # PART HTC
        7: 42,   # PART NAME
        8: 8,    # Q'ty/Box
        9: 9,    # Q'ty
        10: 6,   # W
        11: 3,   # X
        12: 6,   # L
        13: 3,   # X
        14: 6,   # H
        15: 11,  # Net Weight
        16: 12,  # Gross Weight
        17: 8,   # Q'ty box
        18: 13,  # TOTAL Net
        19: 13,  # TOTAL Gross
        20: 10,  # VOLUME
    }
    for col_idx, width in col_widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width

    # ตั้งค่าหน้ากระดาษ (แนวนอน พอดี 1 หน้ากว้าง)
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
