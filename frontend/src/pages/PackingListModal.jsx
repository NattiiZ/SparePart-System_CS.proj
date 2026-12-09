import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { FileSpreadsheet, UserPen, X } from "lucide-react";
import { exportPackingListExcel, getErrorMessage } from "../services/api";
import { formatEditorLabel } from "../services/packingStorage";

import styles from "../styles/PackingPage.module.css";
function formatDotDate(isoOrNow) {
  const d = isoOrNow ? new Date(isoOrNow) : new Date();
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function formatSavedDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmt2(n) {
  return Number.isFinite(n) ? n.toFixed(2) : "";
}

// แปลงรายการกล่องเป็นแถวตารางตามแบบฟอร์ม PACKING LIST
// (1 แถวต่อ 1 พาร์ท, เลข C/NO. นับสะสม เช่น 4-18 เมื่อ Q'ty box = 15)
function buildPackingRows(boxes, group) {
  const rows = [];
  let cursorCarton = 1;
  let sumQty = 0;
  let sumBoxes = 0;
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

  return {
    rows,
    totals: {
      qty: sumQty,
      boxes: sumBoxes,
      totalNet: sumTotalNet,
      totalGross: sumTotalGross,
      volume: sumVolume,
    },
  };
}

export default function PackingListModal({ open, group, boxes, savedAt, updatedBy, onClose }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    if (!open) {
      setExportError("");
      return;
    }
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const { rows, totals } = useMemo(() => buildPackingRows(boxes, group), [boxes, group]);

  if (!open || !group) return null;

  const dateText = formatDotDate(savedAt);
  const editorText = formatEditorLabel(updatedBy);
  const savedTimeText = formatSavedDateTime(savedAt);

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      setExportError("");
      await exportPackingListExcel({
        customer: group.customer || "-",
        po_no: group.poNo || "-",
        so: group.so || "-",
        week: group.week || "-",
        saved_at: savedAt || new Date().toISOString(),
        updated_by_name: updatedBy?.name || "",
        updated_by_id: updatedBy?.id || "",
        boxes: (boxes || []).map((b) => ({
          boxNo: b.boxNo,
          items: b.items || [],
          width: b.width,
          length: b.length,
          height: b.height,
          netWeight: b.netWeight,
          grossWeight: b.grossWeight,
          cartonCount: b.cartonCount || 1,
        })),
      });
    } catch (err) {
      setExportError(getErrorMessage(err, "Export ไฟล์ Excel ไม่สำเร็จ"));
    } finally {
      setExporting(false);
    }
  };

  return createPortal(
    <div className={styles.plModalOverlay} onClick={onClose}>
      <div className={styles.plModal} onClick={(e) => e.stopPropagation()}>
        {/* แถบปุ่มจัดการด้านบน */}
        <div className={`${styles.plToolbar} ${styles.noPrint}`}>
          <div>
            <h3 className="text-sm font-bold text-slate-800">ตัวอย่างใบ Packing List</h3>
            <p className="text-xs text-slate-500">
              {group.customer} • {group.week} • PO: {group.poNo}
            </p>
            {(editorText || savedTimeText) && (
              <p className="inline-flex items-center gap-1.5 mt-1 text-xs font-medium text-[#0C5CA8]">
                <UserPen className="w-3.5 h-3.5" />
                <span>
                  แก้ไขล่าสุดโดย: <strong>{editorText || "-"}</strong>
                  {savedTimeText ? ` • ${savedTimeText}` : ""}
                </span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting || rows.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exporting ? "กำลังสร้างไฟล์ Excel..." : "Export Excel (.xlsx)"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
              title="ปิด"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {exportError && (
          <div className="px-5 py-2 text-xs font-semibold text-red-700 bg-red-50 border-b border-red-200">
            {exportError}
          </div>
        )}

        {/* ตัวเอกสาร PACKING LIST ตามแบบฟอร์ม */}
        <div className={styles.plSheetScroll}>
          <div className={styles.plSheet}>
            <table className={styles.plTable}>
              <thead>
                {/* แถวหัวใหญ่สุด: PACKING LIST */}
                <tr className={styles.plTitleRow}>
                  <th colSpan={20}>PACKING LIST</th>
                </tr>

                {/* แถวชื่อลูกค้า + ORDER No. */}
                <tr className="pl-banner-row">
                  <th colSpan={3} className={styles.plBannerAttn}>ATTN</th>
                  <th colSpan={10} className={styles.plBannerCustomer}>
                    {String(group.customer || "-").toUpperCase()}
                  </th>
                  <th colSpan={7} className={styles.plBannerOrder}>
                    ORDER No. {group.poNo || "-"}
                  </th>
                </tr>

                {/* แถวข้อมูลย่อย: Attn | K. | EXPORT | HEAD OFFICE | DATE */}
                <tr className={styles.plMetaRow}>
                  <th className="pl-meta-cell">Attn</th>
                  <th className="pl-meta-cell">K.</th>
                  <th className="pl-meta-cell"></th>
                  <th className={styles.plMetaPoTint}></th>
                  <th colSpan={9} className={styles.plMetaCenter}>EXPORT</th>
                  <th colSpan={3} className={styles.plMetaCenter}>HEAD OFFICE</th>
                  <th className="pl-meta-cell"></th>
                  <th className={styles.plMetaCenter}>DATE</th>
                  <th colSpan={2} className={styles.plMetaDate}>{dateText}</th>
                </tr>

                {/* แถวหัวคอลัมน์ตาราง 16 คอลัมน์หลัก (รวมช่องย่อย W X L X H = 20 ช่อง) */}
                <tr className={styles.plColHeader}>
                  <th className="w-14">C / NO.</th>
                  <th className="w-12">ITEM NO.</th>
                  <th className="w-16">ITEM PLAN</th>
                  <th className={`${styles.plPoCol} min-w-[180px]`}>Customer PO</th>
                  <th className="min-w-[115px]">PART P/O</th>
                  <th className="min-w-[125px]">PART HTC</th>
                  <th className="min-w-[240px]">PART NAME</th>
                  <th className="w-12">Q'ty<br />/Box</th>
                  <th className="w-14">Q'ty</th>
                  <th colSpan={5} className="min-w-[140px]">
                    Size W x L x H (CM)<br />
                    <span className="font-normal text-[9px]">กล่องกระดาษ</span>
                  </th>
                  <th className="w-16">Net Weight<br />(Kg)</th>
                  <th className="w-16">Gross Weight<br />(Kg)</th>
                  <th className="w-12">Q'ty<br />box</th>
                  <th className="w-16">TOTAL Net<br />Weight (Kg)</th>
                  <th className="w-16">TOTAL Gross<br />Weight (Kg)</th>
                  <th className="w-14">VOLUME</th>
                </tr>
              </thead>

              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={20} className="py-10 text-center text-slate-400">
                      ยังไม่มีรายการสินค้าที่ถูกจัดลงกล่อง
                    </td>
                  </tr>
                ) : (
                  <>
                    {rows.map((r) => (
                      <tr key={r.key} className={styles.plDataRow}>
                        <td className="text-center font-bold">{r.cNo}</td>
                        <td className="text-center">{r.itemNo}</td>
                        <td className="text-center font-semibold">{r.itemPlan}</td>
                        <td className={`${styles.plPoCol} text-center`}>{r.customerPo}</td>
                        <td className="font-mono text-[11px]">{r.partPO}</td>
                        <td className="font-mono font-bold text-[12px]">{r.partHTC}</td>
                        <td className="text-left font-medium">{r.partName}</td>
                        <td className="text-center font-semibold">{r.qtyPerBox}</td>
                        <td className="text-center font-bold text-[13px]">{r.qty.toLocaleString()}</td>
                        <td className={`text-center ${styles.plDimCell}`}>{r.w}</td>
                        <td className={`text-center ${styles.plDimX}`}>{r.hasDims ? "X" : ""}</td>
                        <td className={`text-center ${styles.plDimCell}`}>{r.l}</td>
                        <td className={`text-center ${styles.plDimX}`}>{r.hasDims ? "X" : ""}</td>
                        <td className={`text-center ${styles.plDimCell}`}>{r.h}</td>
                        <td className="text-right">{r.net}</td>
                        <td className="text-right">{r.gross}</td>
                        <td className="text-center font-bold">{r.qtyBox}</td>
                        <td className="text-right">{r.totalNet}</td>
                        <td className="text-right">{r.totalGross}</td>
                        <td className="text-right">{r.volume}</td>
                      </tr>
                    ))}

                    {/* แถวสรุปผลรวมด้านล่าง */}
                    <tr className={styles.plTotalRow}>
                      <td colSpan={8} className="text-right font-bold">TOTAL</td>
                      <td className="text-center font-bold">{totals.qty.toLocaleString()}</td>
                      <td colSpan={7}></td>
                      <td className="text-center font-bold">{totals.boxes.toLocaleString()}</td>
                      <td className="text-right font-bold">{fmt2(totals.totalNet)}</td>
                      <td className="text-right font-bold">{fmt2(totals.totalGross)}</td>
                      <td className="text-right font-bold">{fmt2(totals.volume)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

            {(editorText || savedTimeText) && (
              <div className="px-3 py-2 text-[11px] text-slate-600 bg-slate-50 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  แก้ไขล่าสุดโดย: <strong className="text-slate-800">{editorText || "-"}</strong>
                </span>
                {savedTimeText && <span>บันทึกเมื่อ: {savedTimeText}</span>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
