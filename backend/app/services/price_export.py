"""สร้างไฟล์ Excel (.xlsx) ตารางราคาหน้าส้ม 12 คอลัมน์ (พร้อมสูตร Excel จริงสำหรับคำนวณต่อได้ทันที)"""
from io import BytesIO
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


PRICE_HEADERS = [
    "Item",
    "Name",
    "Sales Document",
    "Customer purchase order",
    "CUSTOMER PART NO.",
    "Material Code",
    "Material Description",
    "Pending",
    "Finshed",
    "Balance",
    "Price USD",
    "Amount",
]

PRICE_WIDTHS = [
    9.0,   # A: Item
    38.0,  # B: Name
    16.0,  # C: Sales Document
    30.0,  # D: Customer purchase order
    21.0,  # E: CUSTOMER PART NO.
    21.0,  # F: Material Code
    44.0,  # G: Material Description
    11.0,  # H: Pending
    11.0,  # I: Finshed
    11.0,  # J: Balance
    13.0,  # K: Price USD
    15.0,  # L: Amount
]


def _num(val, default=0):
    if val is None or val == "":
        return default
    try:
        f = float(val)
        return int(f) if f.is_integer() else round(f, 4)
    except (TypeError, ValueError):
        return default


def _opt_float(val) -> float | None:
    if val is None or val == "":
        return None
    try:
        f = float(val)
        return round(f, 4) if f >= 0 else None
    except (TypeError, ValueError):
        return None


def safe_price_filename(po_no: str | None, week: str | None) -> str:
    parts = ["Price"]
    if week and week != "-":
        parts.append(str(week).strip())
    if po_no and po_no != "-":
        parts.append(str(po_no).strip())
    raw = "_".join(parts)
    cleaned = re.sub(r'[\\/:*?"<>|%]+', "_", raw).strip("_ ")
    cleaned = re.sub(r"\s+", "_", cleaned)[:100]
    return f"{cleaned or 'Price_Table'}.xlsx"


def build_price_table_xlsx(payload: dict) -> bytes:
    """สร้างไฟล์ .xlsx ตารางราคา 12 คอลัมน์ หัวสีส้ม (#FCD5B4) พร้อมสูตร Balance, Amount และ TOTAL"""
    rows = payload.get("rows") or []

    wb = Workbook()
    ws = wb.active
    ws.title = "Price"

    thin = Side(style="thin", color="94A3B8")
    med = Side(style="medium", color="475569")

    border_head = Border(left=med, right=med, top=med, bottom=med)
    border_cell = Border(left=thin, right=thin, top=thin, bottom=thin)
    border_total = Border(left=thin, right=thin, top=med, bottom=med)

    fill_head = PatternFill("solid", fgColor="FCD5B4")
    fill_total = PatternFill("solid", fgColor="FFEDD5")

    font_head = Font(name="Arial", size=10, bold=True, color="000000")
    font_cell = Font(name="Calibri", size=11, color="0F172A")
    font_blue = Font(name="Calibri", size=11, color="1D4ED8")
    font_total = Font(name="Calibri", size=11, bold=True, color="0F172A")
    font_total_amt = Font(name="Calibri", size=11, bold=True, color="9A3412")

    al_center = Alignment(horizontal="center", vertical="center")
    al_left = Alignment(horizontal="left", vertical="center")
    al_right = Alignment(horizontal="right", vertical="center")

    # แถวหัวตารางสีส้ม
    for c, text in enumerate(PRICE_HEADERS, 1):
        cell = ws.cell(1, c, text)
        cell.font = font_head
        cell.fill = fill_head
        cell.border = border_head
        cell.alignment = al_center
    ws.row_dimensions[1].height = 24

    # แถวข้อมูล
    for idx, ln in enumerate(rows):
        r = idx + 2
        item_val = _num(ln.get("item"), ln.get("item") or "-")
        pending = _num(ln.get("pending"), 0)
        finished = _num(ln.get("finished"), 0)
        price_usd = _opt_float(ln.get("priceUsd"))

        values = [
            item_val,
            str(ln.get("name") or "-"),
            str(ln.get("salesDoc") or "-"),
            str(ln.get("poNo") or "-"),
            str(ln.get("customerPartNo") or "-"),
            str(ln.get("materialCode") or "-"),
            str(ln.get("materialDesc") or "-"),
            pending,
            finished,
            f"=H{r}-I{r}",
            price_usd,
            f'=IF(K{r}="","",I{r}*K{r})',
        ]

        for c, val in enumerate(values, 1):
            cell = ws.cell(r, c, val)
            cell.border = border_cell

            if c in (1, 3, 4):
                cell.font = font_cell
                cell.alignment = al_center
                if c == 3:
                    cell.number_format = "@"
            elif c in (2, 5, 6, 7):
                cell.font = font_cell
                cell.alignment = al_left
                if c in (5, 6):
                    cell.number_format = "@"
            elif c in (8, 9):
                cell.font = font_cell
                cell.alignment = al_center
                cell.number_format = "#,##0"
            elif c == 10:
                cell.font = font_blue
                cell.alignment = al_center
                cell.number_format = "#,##0"
            elif c == 11:
                cell.font = font_blue
                cell.alignment = al_right
                cell.number_format = "#,##0.00"
            elif c == 12:
                cell.font = font_cell
                cell.alignment = al_right
                cell.number_format = "#,##0.00"

        ws.row_dimensions[r].height = 21

    last_data_row = len(rows) + 1

    # เปิด AutoFilter บนหัวตารางเหมือนไฟล์ต้นฉบับ
    if rows:
        ws.auto_filter.ref = f"A1:L{last_data_row}"

    # แถวสรุป TOTAL
    total_r = last_data_row + 1
    for c in range(1, 13):
        cell = ws.cell(total_r, c)
        cell.fill = fill_total
        cell.border = border_total
        cell.font = font_total
        cell.alignment = al_center

    lbl = ws.cell(total_r, 7, "TOTAL")
    lbl.alignment = al_right

    if rows:
        c_pen = ws.cell(total_r, 8, f"=SUM(H2:H{last_data_row})")
        c_fin = ws.cell(total_r, 9, f"=SUM(I2:I{last_data_row})")
        c_bal = ws.cell(total_r, 10, f"=SUM(J2:J{last_data_row})")
        c_usd = ws.cell(total_r, 11, "USD")
        c_amt = ws.cell(total_r, 12, f"=SUM(L2:L{last_data_row})")

        for cell in (c_pen, c_fin, c_bal):
            cell.number_format = "#,##0"
        c_usd.alignment = al_center
        c_amt.font = font_total_amt
        c_amt.alignment = al_right
        c_amt.number_format = "#,##0.00"
    ws.row_dimensions[total_r].height = 23

    # ตั้งความกว้างคอลัมน์ + หน้ากระดาษแนวนอนพอดี 1 หน้ากว้าง
    for c, w in enumerate(PRICE_WIDTHS, 1):
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.freeze_panes = "A2"
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
