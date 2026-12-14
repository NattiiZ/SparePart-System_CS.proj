// ตัวอย่าง Packing List (ผังเดียวกับไฟล์ Excel ต้นฉบับ) + ดาวน์โหลด
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, X } from "lucide-react";
import { downloadPackingList, getErrorMessage } from "../../services/api";

import useModalExit from "../../hooks/use-modal-exit";
import styles from "../../styles/pages/packing.module.css";
import wsStyles from "../../styles/pages/packing-station.module.css";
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
  const [closing, close] = useModalExit(onClose);

  useEffect(() => {
    if (!open) {
      setExportError("");
      return;
    }
    const onKey = (e) => {
      if (e.key === "Escape" && !confirming) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close, confirming]);

  const { rows, totals } = useMemo(() => buildPackingRows(boxes, group, lines), [boxes, group, lines]);

  // รายการที่แพ็คครบตามจำนวนสั่งแล้ว (ช่อง Customer PO ของแถวนั้นเป็นสีเหลือง)
  // ใบเก่าที่ไม่มีข้อมูลรายการ = เหลืองตามเดิม
  const openKeys = new Set(
    (lines || []).filter((l) => !(Number(l.pending) > 0 && Number(l.packed) >= Number(l.pending))).map((l) => l.itemKey)
  );

  if (!open || !group) return null;

  const dateText = formatDotDate(savedAt);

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
    <div className={styles.plModalOverlay} data-anim={swap ? "swap" : ""} data-closing={closing || undefined} onClick={() => !confirming && close()}>
      <div className={styles.plModal} onClick={(e) => e.stopPropagation()}>
        {/* แถบปุ่มจัดการด้านบน */}
        <div className={`${styles.plToolbar} ${styles.noPrint}`}>
          <div>
            <h3 className={styles.plHeadTitle}>{review ? (canConfirm ? "Review Packing List" : "Packing List Preview") : "Packing List"}</h3>
            <p className={styles.plHeadSub}>
              {group.customer} • {group.week} • PO: {group.poNo}
            </p>
          </div>
          <div className={styles.plActions}>
            {!review && canExport && (
            <button
              type="button"
              disabled={exporting || rows.length === 0}
              onClick={handleExportExcel}
              className={styles.plExportButton}
            >
              <FileSpreadsheet className={styles.plIcon} />
              <span>{exporting ? "Exporting…" : "Export Excel"}</span>
            </button>
            )}
            <button
              type="button"
              onClick={close}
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
            <table className={styles.plTable} style={{ width: `calc((100cqw - 4px) * ${SUM_ALL / SUM_FIT})` }}>
              <colgroup>
                {SHEET_COL_WIDTHS.map((w, i) => <col key={i} style={{ width: `${(w / SUM_ALL) * 100}%` }} />)}
              </colgroup>
              <thead>
                {/* ผังเดียวกับไฟล์จริง: คอลัมน์ A..T (20 ช่อง) / คอลัมน์ D (Customer PO) พื้นเหลืองทั้งแนว */}
                <tr className={styles.plTitleRow}>
                  <th colSpan={17}>PACKING LIST</th>
                  <th colSpan={3} className={styles.plBlank}></th>
                </tr>

                {/* ATTN | ชื่อลูกค้า (E:G) | ORDER No. (H:Q) */}
                <tr>
                  <th colSpan={2} className={styles.plBannerAttn}>ATTN</th>
                  <th className={styles.plBlank}></th>
                  <th className={styles.plWhite}></th>
                  <th colSpan={3} className={styles.plBannerCustomer}>
                    {String(group.customer || "-").toUpperCase()}
                  </th>
                  <th colSpan={10} className={styles.plBannerOrder}>
                    ORDER No. PO.{group.poNo || "-"}
                  </th>
                  <th colSpan={3} className={styles.plBlank}></th>
                </tr>

                {/* Attn | K. | EXPORT (E:G) | HEAD OFFICE (H:N) | DATE | วันที่ (P:Q) */}
                <tr className={styles.plMetaRow}>
                  <th>Attn</th>
                  <th className={styles.plMetaLeft}>K.</th>
                  <th></th>
                  <th></th>
                  <th colSpan={3} className={styles.plMetaCenter}>EXPORT</th>
                  <th colSpan={7} className={styles.plMetaCenter}>HEAD OFFICE</th>
                  <th className={`${styles.plMetaCenter} ${styles.plRedText}`}>DATE</th>
                  <th colSpan={2} className={styles.plMetaDate}>{dateText}</th>
                  <th colSpan={3} className={styles.plBlank}></th>
                </tr>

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
                    <span className={styles.plThNote}>กล่องกระดาษ</span>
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
                        <td className={`${openKeys.has(r.itemKey) ? "" : styles.plPoCol} ${styles.plCenter}`}>{r.customerPo}</td>
                        <td className={styles.plMonoSm}>{r.partPO}</td>
                        <td className={styles.plMonoBold}>{r.partHTC}</td>
                        <td className={styles.plLeftMedium}>{r.partName}</td>
                        <td className={styles.plCenterSemibold}>{r.qtyPerBox}</td>
                        <td className={styles.plCenterLg}>{r.qty?.toLocaleString()}</td>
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

                    {/* แถวว่างให้เต็มแบบฟอร์ม */}
                    {Array.from({ length: Math.max(MIN_DATA_ROWS - rows.length, 0) }, (_, i) => (
                      <tr key={`pad-${i}`} className={styles.plDataRow}>
                        {Array.from({ length: 20 }, (_, c) => (
                          <td key={c} className={c === 3 ? styles.plPoCol : undefined}>&nbsp;</td>
                        ))}
                      </tr>
                    ))}

                    {/* ID- / SO # (พื้นเหลือง) */}
                    <tr className={styles.plFootRow}>
                      <td colSpan={3}></td>
                      <td className={styles.plPoCol}></td>
                      <td></td>
                      <td className={styles.plIdCell}>ID-</td>
                      <td className={styles.plIdCell}>SO # {group.so && group.so !== "-" ? group.so : ""}</td>
                      <td colSpan={13}></td>
                    </tr>

                    {/* แถวรวม: Total ใต้ PART NAME / Q'ty กับ Q'ty box สีฟ้า ตัวแดง / น้ำหนัก ปริมาตร สีม่วง */}
                    <tr className={styles.plTotalRow}>
                      <td colSpan={3}></td>
                      <td className={styles.plPoCol}></td>
                      <td colSpan={2}></td>
                      <td className={styles.plCenterBold}>Total</td>
                      <td></td>
                      <td className={styles.plTotalQty}>{totals.qty.toLocaleString()}</td>
                      <td colSpan={5}></td>
                      <td className={styles.plTotalWt}>{fmt2(totals.net)}</td>
                      <td className={styles.plTotalWt}>{fmt2(totals.gross)}</td>
                      <td className={styles.plTotalQty}>{totals.boxes.toLocaleString()}</td>
                      <td className={styles.plTotalWt}>{fmt2(totals.totalNet)}</td>
                      <td className={styles.plTotalWt}>{fmt2(totals.totalGross)}</td>
                      <td className={styles.plTotalWt}>{fmt2(totals.volume)}</td>
                    </tr>

                    {/* ลายเซ็น */}
                    <tr className={styles.plSignRow}>
                      <td colSpan={7}>CHECKED BY :<span className={styles.plSignName}>{(typeof updatedBy === "string" ? updatedBy : updatedBy?.name) || "\u00a0"}</span></td>
                      <td colSpan={13}>PACKED BY : ………………………………..</td>
                    </tr>
                    <tr className={styles.plSignRow}>
                      <td colSpan={20} className={styles.plReceiver}>ผู้รับของ : …………………………………………..</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

          </div>
        </div>

        {review && (
          <div className={`${wsStyles.reviewFoot} ${styles.noPrint}`}>
            <span className={`${wsStyles.reviewNote} ${reviewNoteTone === "warn" ? wsStyles.reviewNoteWarn : ""}`}>
              {reviewNoteTone === "warn" ? <AlertTriangle className={wsStyles.icon} /> : <CheckCircle2 className={wsStyles.icon} />}
              {reviewNote}
            </span>
            <div className={wsStyles.reviewActions}>
              <button type="button" className={wsStyles.secondaryBtn} onClick={close} disabled={confirming}>
                Back
              </button>
              {canConfirm && (
              <button type="button" className={wsStyles.primaryBtn} onClick={onConfirm} disabled={confirming || rows.length === 0}>
                {confirming ? <Loader2 className={`${wsStyles.icon} ${wsStyles.spin}`} /> : <CheckCircle2 className={wsStyles.icon} />}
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
