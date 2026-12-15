// ดูชีต confirm บนจอ (คอลัมน์เดียวกับไฟล์ Excel + ราคา) ดูอย่างเดียว ดาวน์โหลดที่หน้าดู Packing List
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import useModalExit from "../../../hooks/use-modal-exit";
import plStyles from "../../../styles/pages/packing.module.css";
import styles from "../../../styles/pages/packing-price.module.css";

// สีแถวตามกล่อง ชุดเดียวกับ BOX_COLORS ใน backend (list_export.py)
const BOX_COLORS = ["#B7DEE8", "#CCC0DA", "#C4D79B", "#FCD5B4", "#FFFF99", "#DAEEF3", "#F2DCDB", "#D8E4BC", "#E4DFEC", "#FDE9D9"];

const HEADERS = [
  "Item", "Name", "Sales Document", "Customer purchase order", "CUSTOMER PART NO.", "Material Code",
  "Material Description", "Plan Date", "month", "Pending", "Finshed", "Balance", "Loading", "Price USD", "Amount",
];

const planKey = (v) => String(v ?? "").trim().replace(/\.0$/, "");
const money = (n) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ConfirmSheetModal({ group, lines, boxes, prices, onClose }) {
  const [closing, close] = useModalExit(onClose);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  const colors = {};
  (boxes || []).filter((b) => b.items?.length).forEach((box, i) => {
    box.items.forEach((it) => {
      const plan = planKey(it.itemPlan);
      if (plan && !colors[plan]) colors[plan] = BOX_COLORS[i % BOX_COLORS.length];
    });
  });

  let totalQty = 0;
  let totalAmount = 0;
  // ไม่แสดงรายการที่ยกเลิก
  const rows = lines.filter((ln) => !ln.cancelled && Number(ln.pending) > 0).map((ln) => {
    const pending = Number(ln.pending) || 0;
    const packed = Number(ln.packed) || 0;
    const unit = parseFloat(prices[ln.itemKey]);
    const hasPrice = Number.isFinite(unit) && unit >= 0;
    totalQty += packed;
    if (hasPrice) totalAmount += packed * unit;
    return {
      key: ln.itemKey,
      color: colors[planKey(ln.item)],
      cells: [
        ln.item, ln.customer, ln.so, ln.poNo, ln.customerPartNo, ln.haierPartNo, ln.description, ln.week,
        ln.reqDate, pending, packed, pending - packed, ln.loading,
        hasPrice ? money(unit) : "", hasPrice ? money(packed * unit) : "",
      ],
    };
  });

  return createPortal(
    <div className={plStyles.plModalOverlay} data-anim="" data-closing={closing || undefined} onClick={close}>
      <div className={plStyles.plModal} onClick={(e) => e.stopPropagation()}>
        <div className={plStyles.plToolbar}>
          <div>
            <h3 className={plStyles.plHeadTitle}>Price Sheet</h3>
            <p className={plStyles.plHeadSub}>{group.customer} • {group.week} • PO: {group.poNo}</p>
          </div>
          <div className={plStyles.plActions}>
            <button type="button" onClick={close} className={plStyles.plCloseButton} title="Close">
              <X className={plStyles.plIcon} />
            </button>
          </div>
        </div>

        <div className={styles.sheetScroll}>
          <table className={styles.sheet}>
            <thead>
              <tr>{HEADERS.map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} style={r.color ? { background: r.color } : undefined}>
                  {r.cells.map((c, i) => <td key={i}>{c ?? ""}</td>)}
                </tr>
              ))}
              <tr className={styles.sheetTotal}>
                <td colSpan={10}></td>
                <td>{totalQty.toLocaleString()}</td>
                <td colSpan={3}></td>
                <td>{money(totalAmount)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body
  );
}
