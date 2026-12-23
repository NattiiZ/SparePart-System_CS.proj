// ตัวอย่าง Packing List (ผังเดียวกับไฟล์ Excel ต้นฉบับ) + ดาวน์โหลด (แบบปกติ หรือ แยกตารางตามกล่อง)
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, ChevronDown, FileSpreadsheet, Layers, Loader2, Table2, X } from "lucide-react";
import { downloadPackingList, getErrorMessage } from "../../services/api";

import useModalExit from "../../hooks/use-modal-exit";
import "../../styles/pages/packing.css";
import "../../styles/pages/packing-station.css";
function formatDotDate(isoOrNow) {
  const d = isoOrNow ? new Date(isoOrNow) : new Date();
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function fmt2(n) {
  return Number.isFinite(n) ? n.toFixed(2) : "";
}

// ความกว้างคอลัมน์ A..T ตามไฟล์ Excel ต้นฉบับ (หน่วยของ Excel)
// หน้าจอแสดง A..Q (ถึง Q'ty box) พอดีกรอบ ส่วน R..T (TOTAL / VOLUME) เลื่อนดูทางขวา
const SHEET_COL_WIDTHS = [7.5, 5.83, 7.5, 40, 22.17, 27.33, 59.17, 6.83, 6.83, 5.67, 1.67, 5.5, 1.67, 5, 7.17, 7.83, 7.67, 9, 9, 11.83];
const FIT_COLS = 17;
const SUM_ALL = SHEET_COL_WIDTHS.reduce((a, b) => a + b, 0);
const SUM_FIT = SHEET_COL_WIDTHS.slice(0, FIT_COLS).reduce((a, b) => a + b, 0);

// แบบฟอร์มจริงเว้นช่องรายการไว้ 16 แถว (รายการน้อยกว่านี้ = เติมแถวว่าง)
const MIN_DATA_ROWS = 16;

// แปลงรายการกล่องเป็นแถวตารางตามแบบฟอร์ม PACKING LIST
// (1 แถวต่อ 1 พาร์ท, เลข C/NO. นับสะสม เช่น 4-18 เมื่อ Q'ty box = 15)
function buildPackingRows(boxes, group, lines) {
  const rows = [];
  let cursorCarton = 1;
  let sumQty = 0;
  let sumBoxes = 0;
  let sumNet = 0;
  let sumGross = 0;
  let sumTotalNet = 0;
  let sumTotalGross = 0;
  let sumVolume = 0;

  const filledBoxes = (boxes || []).filter((b) => Array.isArray(b.items) && b.items.length > 0);

  filledBoxes.forEach((box) => {
    const qtyBox = Math.max(parseInt(box.cartonCount, 10) || 1, 1);
    const startNo = cursorCarton;
    const endNo = cursorCarton + qtyBox - 1;
    const cNoLabel = qtyBox > 1 ? `${startNo}-${endNo}` : String(startNo);
    cursorCarton = endNo + 1;

    const w = parseFloat(box.width);
    const l = parseFloat(box.length);
    const h = parseFloat(box.height);
    const hasDims = Number.isFinite(w) && Number.isFinite(l) && Number.isFinite(h) && w > 0 && l > 0 && h > 0;

    const net = parseFloat(box.netWeight);
    const gross = parseFloat(box.grossWeight);
    const hasNet = Number.isFinite(net) && net >= 0;
    const hasGross = Number.isFinite(gross) && gross >= 0;

    const totalNet = hasNet ? net * qtyBox : null;
    const totalGross = hasGross ? gross * qtyBox : null;
    const volume = hasDims ? ((w * l * h) / 1000000) * qtyBox : null;

    sumBoxes += qtyBox;
    if (hasNet) sumNet += net;
    if (hasGross) sumGross += gross;
    if (totalNet !== null) sumTotalNet += totalNet;
    if (totalGross !== null) sumTotalGross += totalGross;
    if (volume !== null) sumVolume += volume;

    box.items.forEach((it, itemIdx) => {
      const qty = Number(it.qty) || 0;
      sumQty += qty;

      const qtyPerBoxRaw = qty / qtyBox;
      const qtyPerBox = Number.isInteger(qtyPerBoxRaw)
        ? qtyPerBoxRaw.toLocaleString()
        : qtyPerBoxRaw.toFixed(1);

      const isFirstInBox = itemIdx === 0;
      const partPO = it.customerPartNo && it.customerPartNo !== "-" ? it.customerPartNo : it.partNo || "-";
      const partHTC = it.haierPartNo && it.haierPartNo !== "-" ? it.haierPartNo : it.partNo || "-";

      rows.push({
        key: `${box.id}-${it.itemKey}-${itemIdx}`,
        itemKey: it.itemKey,
        cNo: isFirstInBox ? cNoLabel : "",
        itemNo: itemIdx + 1,
        itemPlan: it.itemPlan ?? "-",
        customerPo: it.poNo || group?.poNo || "-",
        partPO,
        partHTC,
        partName: it.description || "-",
        qtyPerBox,
        qty,
        w: isFirstInBox && hasDims ? w : "",
        l: isFirstInBox && hasDims ? l : "",
        h: isFirstInBox && hasDims ? h : "",
        hasDims: isFirstInBox && hasDims,
        net: isFirstInBox && hasNet ? fmt2(net) : "",
        gross: isFirstInBox && hasGross ? fmt2(gross) : "",
        qtyBox: isFirstInBox ? qtyBox : "",
        totalNet: isFirstInBox && totalNet !== null ? fmt2(totalNet) : "",
        totalGross: isFirstInBox && totalGross !== null ? fmt2(totalGross) : "",
        volume: isFirstInBox && volume !== null ? fmt2(volume) : "",
      });
    });
  });

  // รายการที่ยังไม่ได้ลงกล่องแสดงต่อท้าย (ยังไม่แพ็คเลยก็ดูได้) ช่องกล่อง/จำนวนเว้นว่าง
  {
    const boxed = new Set(filledBoxes.flatMap((b) => b.items.map((it) => it.itemKey)));
    (lines || []).filter((l) => Number(l.pending) > 0 && !boxed.has(l.itemKey)).forEach((l) => {
      rows.push({
        key: `open-${l.itemKey}`,
        itemKey: l.itemKey,
        itemPlan: l.item ?? "-",
        customerPo: l.poNo || group?.poNo || "-",
        partPO: l.customerPartNo && l.customerPartNo !== "-" ? l.customerPartNo : "-",
        partHTC: l.haierPartNo && l.haierPartNo !== "-" ? l.haierPartNo : "-",
        partName: l.description || "-",
      });
    });
  }

  return {
    rows,
    totals: {
      qty: sumQty,
      boxes: sumBoxes,
      net: sumNet,
      gross: sumGross,
      totalNet: sumTotalNet,
      totalGross: sumTotalGross,
      volume: sumVolume,
    },
  };
}

// mode="review": ตรวจใบก่อนยืนยันออกใบ (มีปุ่มยืนยันด้านล่าง ไม่มีปุ่ม Export เพราะยังไม่ได้ออกใบ)
export default function PackingListModal({
  open, group, boxes, lines, savedAt, updatedBy, onClose,
  mode = "view", onConfirm, confirming = false, reviewNote = "", reviewNoteTone = "ok", canConfirm = true, canExport = true, swap = false,
}) {
  const review = mode === "review";
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportWrapRef = useRef(null);
  const [closing, close] = useModalExit(onClose);

  // นับจำนวนกลุ่มกล่องที่มีของสำหรับแสดงในเมนู Export แบบแยกตาราง
  const boxGroupCount = useMemo(
    () => (boxes || []).filter((b) => Array.isArray(b.items) && b.items.length > 0).length,
    [boxes]
  );

  useEffect(() => {
    if (!open) {
      setExportError("");
      setExportMenuOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (exportMenuOpen) setExportMenuOpen(false);
      else if (!confirming) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close, confirming, exportMenuOpen]);

  // คลิกนอกเมนูเลือกรูปแบบ Export = ปิดเมนู
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [exportMenuOpen]);

  const { rows, totals } = useMemo(() => buildPackingRows(boxes, group, lines), [boxes, group, lines]);

  // รายการที่แพ็คครบตามจำนวนสั่งแล้ว (ช่อง Customer PO ของแถวนั้นเป็นสีเหลือง)
  // ใบเก่าที่ไม่มีข้อมูลรายการ = เหลืองตามเดิม
  const openKeys = new Set(
    (lines || []).filter((l) => !(Number(l.pending) > 0 && Number(l.packed) >= Number(l.pending))).map((l) => l.itemKey)
  );

  if (!open || !group) return null;

  const dateText = formatDotDate(savedAt);

  const handleExportExcel = async (exportMode = "normal") => {
    try {
      setExporting(true);
      setExportError("");
      setExportMenuOpen(false);
      // ออกไฟล์จากข้อมูลที่บันทึกในระบบ ("normal" = ตารางรวม, "per_box" = แยกตารางตามกลุ่มกล่อง)
      await downloadPackingList(group.key, exportMode);
    } catch (err) {
      setExportError(getErrorMessage(err, "Couldn't export Excel file"));
    } finally {
      setExporting(false);
    }
  };

  // ใบรวมหลาย PO: หัวใบเขียน PO ALL (เลข PO ของแต่ละรายการอยู่ในคอลัมน์ Customer PO) ตรงกับ list_export.py
  const manyPos = new Set((lines || []).map((l) => String(l.poNo || "-").trim())).size > 1;

  return createPortal(
    <div className="packing-pl-modal-overlay" data-anim={swap ? "swap" : ""} data-closing={closing || undefined} onClick={() => !confirming && close()}>
      <div className="packing-pl-modal" onClick={(e) => e.stopPropagation()}>
        {/* แถบปุ่มจัดการด้านบน */}
        <div className="packing-pl-toolbar packing-no-print">
          <div>
            <h3 className="packing-pl-head-title">{review ? (canConfirm ? "Review Packing List" : "Packing List Preview") : "Packing List"}</h3>
            <p className="packing-pl-head-sub">
              {group.customer} • {group.week} • PO: {group.poNo}
            </p>
          </div>
          <div className="packing-pl-actions">
            {!review && canExport && (
            <div className="packing-pl-export-wrap" ref={exportWrapRef}>
              <button
                type="button"
                disabled={exporting || rows.length === 0}
                onClick={() => setExportMenuOpen((v) => !v)}
                className="packing-pl-export-button"
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
              >
                <FileSpreadsheet className="packing-pl-icon" />
                <span>{exporting ? "Exporting…" : "Export Excel"}</span>
                <ChevronDown className={`packing-pl-export-caret ${exportMenuOpen ? "open" : ""}`} />
              </button>

              {exportMenuOpen && (
                <div className="packing-pl-export-menu" role="menu" aria-label="Export Excel format">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exporting}
                    onClick={() => handleExportExcel("normal")}
                    className="packing-pl-export-option"
                  >
                    <span className="packing-pl-export-opt-icon">
                      <Table2 className="packing-pl-icon" />
                    </span>
                    <span className="packing-pl-export-opt-text">
                      <strong>Standard Packing List</strong>
                      <span>All boxes combined in one table</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={exporting || boxGroupCount === 0}
                    onClick={() => handleExportExcel("per_box")}
                    className="packing-pl-export-option"
                  >
                    <span className="packing-pl-export-opt-icon">
                      <Layers className="packing-pl-icon" />
                    </span>
                    <span className="packing-pl-export-opt-text">
                      <strong>Split by Box</strong>
                      <span>
                        {boxGroupCount > 0
                          ? `1 table per box (${boxGroupCount} ${boxGroupCount === 1 ? "table" : "tables"})`
                          : "No boxes packed yet"}
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>
            )}
            <button
              type="button"
              onClick={close}
              className="packing-pl-close-button"
              title="Close"
            >
              <X className="packing-pl-icon" />
            </button>
          </div>
        </div>

        {exportError && (
          <div className="packing-pl-error">
            {exportError}
          </div>
        )}

        {/* ตัวเอกสาร PACKING LIST ตามแบบฟอร์ม */}
        <div className="packing-pl-sheet-scroll">
          <div className="packing-pl-sheet">
            <table className="packing-pl-table" style={{ width: `calc((100cqw - 4px) * ${SUM_ALL / SUM_FIT})` }}>
              <colgroup>
                {SHEET_COL_WIDTHS.map((w, i) => <col key={i} style={{ width: `${(w / SUM_ALL) * 100}%` }} />)}
              </colgroup>
              <thead>
                {/* ผังเดียวกับไฟล์จริง: คอลัมน์ A..T (20 ช่อง) / คอลัมน์ D (Customer PO) พื้นเหลืองทั้งแนว */}
                <tr className="packing-pl-title-row">
                  <th colSpan={17}>PACKING LIST</th>
                  <th colSpan={3} className="packing-pl-blank"></th>
                </tr>

                {/* ATTN | ชื่อลูกค้า (E:G) | ORDER No. (H:Q) */}
                <tr>
                  <th colSpan={2} className="packing-pl-banner-attn">ATTN</th>
                  <th className="packing-pl-blank"></th>
                  <th className="packing-pl-white"></th>
                  <th colSpan={3} className="packing-pl-banner-customer">
                    {String(group.customer || "-").toUpperCase()}
                  </th>
                  <th colSpan={10} className="packing-pl-banner-order">
                    {manyPos ? "ORDER No. PO ALL" : `ORDER No. PO.${group.poNo || "-"}`}
                  </th>
                  <th colSpan={3} className="packing-pl-blank"></th>
                </tr>

                {/* Attn | K. | EXPORT (E:G) | HEAD OFFICE (H:N) | DATE | วันที่ (P:Q) */}
                <tr className="packing-pl-meta-row">
                  <th>Attn</th>
                  <th className="packing-pl-meta-left">K.</th>
                  <th></th>
                  <th></th>
                  <th colSpan={3} className="packing-pl-meta-center">EXPORT</th>
                  <th colSpan={7} className="packing-pl-meta-center">HEAD OFFICE</th>
                  <th className="packing-pl-meta-center packing-pl-red-text">DATE</th>
                  <th colSpan={2} className="packing-pl-meta-date">{dateText}</th>
                  <th colSpan={3} className="packing-pl-blank"></th>
                </tr>

                <tr className="packing-pl-col-header">
                  <th className="packing-pl-col-14">C / NO.</th>
                  <th className="packing-pl-col-12">ITEM NO.</th>
                  <th className="packing-pl-col-16">ITEM PLAN</th>
                  <th className="packing-pl-po-col packing-pl-min-180">Customer PO</th>
                  <th className="packing-pl-min-115">PART P/O</th>
                  <th className="packing-pl-min-125">PART HTC</th>
                  <th className="packing-pl-min-240">PART NAME</th>
                  <th className="packing-pl-col-12">Q'ty<br />/Box</th>
                  <th className="packing-pl-col-14">Q'ty</th>
                  <th colSpan={5} className="packing-pl-min-140">
                    Size W x L x H (CM)<br />
                    <span className="packing-pl-th-note">กล่องกระดาษ</span>
                  </th>
                  <th className="packing-pl-col-16">Net Weight<br />(Kg)</th>
                  <th className="packing-pl-col-16">Gross Weight<br />(Kg)</th>
                  <th className="packing-pl-col-12">Q'ty<br />box</th>
                  <th className="packing-pl-col-16">TOTAL Net<br />Weight (Kg)</th>
                  <th className="packing-pl-col-16">TOTAL Gross<br />Weight (Kg)</th>
                  <th className="packing-pl-col-14">VOLUME</th>
                </tr>
              </thead>

              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={20} className="packing-pl-empty">
                      No items have been packed into cartons yet
                    </td>
                  </tr>
                ) : (
                  <>
                    {rows.map((r) => (
                      <tr key={r.key} className="packing-pl-data-row">
                        <td className="packing-pl-center-bold">{r.cNo}</td>
                        <td className="packing-pl-center">{r.itemNo}</td>
                        <td className="packing-pl-center-semibold">{r.itemPlan}</td>
                        <td className={`${openKeys.has(r.itemKey) ? "" : "packing-pl-po-col"} packing-pl-center`}>{r.customerPo}</td>
                        <td className="packing-pl-mono-sm">{r.partPO}</td>
                        <td className="packing-pl-mono-bold">{r.partHTC}</td>
                        <td className="packing-pl-left-medium">{r.partName}</td>
                        <td className="packing-pl-center-semibold">{r.qtyPerBox}</td>
                        <td className="packing-pl-center-lg">{r.qty?.toLocaleString()}</td>
                        <td className="packing-pl-center packing-pl-dim-cell">{r.w}</td>
                        <td className="packing-pl-center packing-pl-dim-x">{r.hasDims ? "X" : ""}</td>
                        <td className="packing-pl-center packing-pl-dim-cell">{r.l}</td>
                        <td className="packing-pl-center packing-pl-dim-x">{r.hasDims ? "X" : ""}</td>
                        <td className="packing-pl-center packing-pl-dim-cell">{r.h}</td>
                        <td className="packing-pl-right">{r.net}</td>
                        <td className="packing-pl-right">{r.gross}</td>
                        <td className="packing-pl-center-bold">{r.qtyBox}</td>
                        <td className="packing-pl-right">{r.totalNet}</td>
                        <td className="packing-pl-right">{r.totalGross}</td>
                        <td className="packing-pl-right">{r.volume}</td>
                      </tr>
                    ))}

                    {/* แถวว่างให้เต็มแบบฟอร์ม */}
                    {Array.from({ length: Math.max(MIN_DATA_ROWS - rows.length, 0) }, (_, i) => (
                      <tr key={`pad-${i}`} className="packing-pl-data-row">
                        {Array.from({ length: 20 }, (_, c) => (
                          <td key={c} className={c === 3 ? "packing-pl-po-col" : undefined}>&nbsp;</td>
                        ))}
                      </tr>
                    ))}

                    {/* ID- / SO # (พื้นเหลือง) */}
                    <tr className="packing-pl-foot-row">
                      <td colSpan={3}></td>
                      <td className="packing-pl-po-col"></td>
                      <td></td>
                      <td className="packing-pl-id-cell">ID-</td>
                      <td className="packing-pl-id-cell">SO #</td>
                      <td colSpan={13}></td>
                    </tr>

                    {/* แถวรวม: Total ใต้ PART NAME / Q'ty กับ Q'ty box สีฟ้า ตัวแดง / น้ำหนัก ปริมาตร สีม่วง */}
                    <tr className="packing-pl-total-row">
                      <td colSpan={3}></td>
                      <td className="packing-pl-po-col"></td>
                      <td colSpan={2}></td>
                      <td className="packing-pl-center-bold">Total</td>
                      <td></td>
                      <td className="packing-pl-total-qty">{totals.qty.toLocaleString()}</td>
                      <td colSpan={5}></td>
                      <td className="packing-pl-total-wt">{fmt2(totals.net)}</td>
                      <td className="packing-pl-total-wt">{fmt2(totals.gross)}</td>
                      <td className="packing-pl-total-qty">{totals.boxes.toLocaleString()}</td>
                      <td className="packing-pl-total-wt">{fmt2(totals.totalNet)}</td>
                      <td className="packing-pl-total-wt">{fmt2(totals.totalGross)}</td>
                      <td className="packing-pl-total-wt">{fmt2(totals.volume)}</td>
                    </tr>

                    {/* ลายเซ็น */}
                    <tr className="packing-pl-sign-row">
                      <td colSpan={7}>CHECKED BY :<span className="packing-pl-sign-name">{(typeof updatedBy === "string" ? updatedBy : updatedBy?.name) || "\u00a0"}</span></td>
                      <td colSpan={13}>PACKED BY : ………………………………..</td>
                    </tr>
                    <tr className="packing-pl-sign-row">
                      <td colSpan={20} className="packing-pl-receiver">ผู้รับของ : …………………………………………..</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

          </div>
        </div>

        {review && (
          <div className="packing-station-review-foot packing-no-print">
            <span className={`packing-station-review-note ${reviewNoteTone === "warn" ? "packing-station-review-note-warn" : ""}`}>
              {reviewNoteTone === "warn" ? <AlertTriangle className="packing-station-icon" /> : <CheckCircle2 className="packing-station-icon" />}
              {reviewNote}
            </span>
            <div className="packing-station-review-actions">
              <button type="button" className="packing-station-secondary-btn" onClick={close} disabled={confirming}>
                Back
              </button>
              {canConfirm && (
              <button type="button" className="packing-station-primary-btn" onClick={onConfirm} disabled={confirming || rows.length === 0}>
                {confirming ? <Loader2 className="packing-station-icon packing-station-spin" /> : <CheckCircle2 className="packing-station-icon" />}
                <span>{confirming ? "Issuing…" : "Confirm & issue"}</span>
              </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
