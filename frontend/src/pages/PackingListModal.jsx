import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, UserPen, X } from "lucide-react";
import { downloadPackingList, getErrorMessage } from "../services/api";
import { formatEditorLabel } from "../services/packingStorage";

import styles from "../styles/PackingPage.module.css";
import wsStyles from "../styles/PackingWorkstation.module.css";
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

// mode="review": ตรวจใบก่อนยืนยันออกใบ (มีปุ่มยืนยันด้านล่าง ไม่มีปุ่ม Export เพราะยังไม่ได้ออกใบ)
export default function PackingListModal({
  open, group, boxes, savedAt, updatedBy, onClose,
  mode = "view", onConfirm, confirming = false, reviewNote = "", reviewNoteTone = "ok",
}) {
  const review = mode === "review";
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    if (!open) {
      setExportError("");
      return;
    }
    const onKey = (e) => {
      if (e.key === "Escape" && !confirming) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, confirming]);

  const { rows, totals } = useMemo(() => buildPackingRows(boxes, group), [boxes, group]);

  if (!open || !group) return null;

  const dateText = formatDotDate(savedAt);
  const editorText = formatEditorLabel(updatedBy);
  const savedTimeText = formatSavedDateTime(savedAt);

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      setExportError("");
      // ออกไฟล์จากข้อมูลที่บันทึกในระบบ (รูปแบบเดียวกับไฟล์ตัวอย่าง)
      await downloadPackingList(group.key);
    } catch (err) {
      setExportError(getErrorMessage(err, "Couldn't export Excel file"));
    } finally {
      setExporting(false);
    }
  };

  return createPortal(
    <div className={styles.plModalOverlay} onClick={() => !confirming && onClose()}>
      <div className={styles.plModal} onClick={(e) => e.stopPropagation()}>
        {/* แถบปุ่มจัดการด้านบน */}
        <div className={`${styles.plToolbar} ${styles.noPrint}`}>
          <div>
            <h3 className={styles.plHeadTitle}>{review ? "Review Packing List" : "Packing List"}</h3>
            <p className={styles.plHeadSub}>
              {group.customer} • {group.week} • PO: {group.poNo}
            </p>
            {!review && (editorText || savedTimeText) && (
              <p className={styles.plHeadLink}>
                <UserPen className={styles.plIconSm} />
                <span>
                  Last edited by: <strong>{editorText || "-"}</strong>
                  {savedTimeText ? ` • ${savedTimeText}` : ""}
                </span>
              </p>
            )}
          </div>
          <div className={styles.plActions}>
            {!review && (
            <button
              type="button"
              disabled={exporting || rows.length === 0}
              onClick={handleExportExcel}
              className={styles.plExportButton}
            >
              <FileSpreadsheet className={styles.plIcon} />
              <span>{exporting ? "Generating Excel..." : "Export Excel (.xlsx)"}</span>
            </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={styles.plCloseButton}
              title="Close"
            >
              <X className={styles.plIcon} />
            </button>
          </div>
        </div>

        {exportError && (
          <div className={styles.plError}>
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
                  <th className={styles.plCol14}>C / NO.</th>
                  <th className={styles.plCol12}>ITEM NO.</th>
                  <th className={styles.plCol16}>ITEM PLAN</th>
                  <th className={`${styles.plPoCol} ${styles.plMin180}`}>Customer PO</th>
                  <th className={styles.plMin115}>PART P/O</th>
                  <th className={styles.plMin125}>PART HTC</th>
                  <th className={styles.plMin240}>PART NAME</th>
                  <th className={styles.plCol12}>Q'ty<br />/Box</th>
                  <th className={styles.plCol14}>Q'ty</th>
                  <th colSpan={5} className={styles.plMin140}>
                    Size W x L x H (CM)<br />
                    <span className={styles.plThNote}>Carton Box</span>
                  </th>
                  <th className={styles.plCol16}>Net Weight<br />(Kg)</th>
                  <th className={styles.plCol16}>Gross Weight<br />(Kg)</th>
                  <th className={styles.plCol12}>Q'ty<br />box</th>
                  <th className={styles.plCol16}>TOTAL Net<br />Weight (Kg)</th>
                  <th className={styles.plCol16}>TOTAL Gross<br />Weight (Kg)</th>
                  <th className={styles.plCol14}>VOLUME</th>
                </tr>
              </thead>

              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={20} className={styles.plEmpty}>
                      No items have been packed into cartons yet
                    </td>
                  </tr>
                ) : (
                  <>
                    {rows.map((r) => (
                      <tr key={r.key} className={styles.plDataRow}>
                        <td className={styles.plCenterBold}>{r.cNo}</td>
                        <td className={styles.plCenter}>{r.itemNo}</td>
                        <td className={styles.plCenterSemibold}>{r.itemPlan}</td>
                        <td className={`${styles.plPoCol} ${styles.plCenter}`}>{r.customerPo}</td>
                        <td className={styles.plMonoSm}>{r.partPO}</td>
                        <td className={styles.plMonoBold}>{r.partHTC}</td>
                        <td className={styles.plLeftMedium}>{r.partName}</td>
                        <td className={styles.plCenterSemibold}>{r.qtyPerBox}</td>
                        <td className={styles.plCenterLg}>{r.qty.toLocaleString()}</td>
                        <td className={`${styles.plCenter} ${styles.plDimCell}`}>{r.w}</td>
                        <td className={`${styles.plCenter} ${styles.plDimX}`}>{r.hasDims ? "X" : ""}</td>
                        <td className={`${styles.plCenter} ${styles.plDimCell}`}>{r.l}</td>
                        <td className={`${styles.plCenter} ${styles.plDimX}`}>{r.hasDims ? "X" : ""}</td>
                        <td className={`${styles.plCenter} ${styles.plDimCell}`}>{r.h}</td>
                        <td className={styles.plRight}>{r.net}</td>
                        <td className={styles.plRight}>{r.gross}</td>
                        <td className={styles.plCenterBold}>{r.qtyBox}</td>
                        <td className={styles.plRight}>{r.totalNet}</td>
                        <td className={styles.plRight}>{r.totalGross}</td>
                        <td className={styles.plRight}>{r.volume}</td>
                      </tr>
                    ))}

                    {/* แถวสรุปผลรวมด้านล่าง */}
                    <tr className={styles.plTotalRow}>
                      <td colSpan={8} className={styles.plRightBold}>TOTAL</td>
                      <td className={styles.plCenterBold}>{totals.qty.toLocaleString()}</td>
                      <td colSpan={7}></td>
                      <td className={styles.plCenterBold}>{totals.boxes.toLocaleString()}</td>
                      <td className={styles.plRightBold}>{fmt2(totals.totalNet)}</td>
                      <td className={styles.plRightBold}>{fmt2(totals.totalGross)}</td>
                      <td className={styles.plRightBold}>{fmt2(totals.volume)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

            {!review && (editorText || savedTimeText) && (
              <div className={styles.plFooter}>
                <span>
                  Last edited by: <strong className={styles.plFooterStrong}>{editorText || "-"}</strong>
                </span>
                {savedTimeText && <span>Saved at: {savedTimeText}</span>}
              </div>
            )}
          </div>
        </div>

        {review && (
          <div className={`${wsStyles.reviewFoot} ${styles.noPrint}`}>
            <span className={`${wsStyles.reviewNote} ${reviewNoteTone === "warn" ? wsStyles.reviewNoteWarn : ""}`}>
              {reviewNoteTone === "warn" ? <AlertTriangle className={wsStyles.icon} /> : <CheckCircle2 className={wsStyles.icon} />}
              {reviewNote}
            </span>
            <div className={wsStyles.reviewActions}>
              <button type="button" className={wsStyles.secondaryBtn} onClick={onClose} disabled={confirming}>
                Back to editing
              </button>
              <button type="button" className={wsStyles.primaryBtn} onClick={onConfirm} disabled={confirming || rows.length === 0}>
                {confirming ? <Loader2 className={`${wsStyles.icon} ${wsStyles.spin}`} /> : <CheckCircle2 className={wsStyles.icon} />}
                <span>{confirming ? "Issuing…" : "Confirm & issue packing list"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
