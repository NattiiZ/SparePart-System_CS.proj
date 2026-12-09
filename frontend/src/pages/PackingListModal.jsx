import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";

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

export default function PackingListModal({ open, group, boxes, savedAt, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const { rows, totals } = useMemo(() => buildPackingRows(boxes, group), [boxes, group]);

  if (!open || !group) return null;

  const dateText = formatDotDate(savedAt);

  return createPortal(
    <div className="pl-modal-overlay" onClick={onClose}>
      <div className="pl-modal" onClick={(e) => e.stopPropagation()}>
        {/* แถบปุ่มจัดการด้านบน (ซ่อนตอนพิมพ์) */}
        <div className="pl-toolbar no-print">
          <div>
            <h3 className="text-sm font-bold text-slate-800">ตัวอย่างใบ Packing List</h3>
            <p className="text-xs text-slate-500">
              {group.customer} • {group.week} • PO: {group.poNo}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0C5CA8] hover:bg-[#0a4d8c] text-[#ffffff] text-xs font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ / Save PDF</span>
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

        {/* ตัวเอกสาร PACKING LIST ตามแบบฟอร์ม */}
        <div className="pl-sheet-scroll">
          <div className="pl-sheet">
            <table className="pl-table">
              <thead>
                {/* แถวหัวใหญ่สุด: PACKING LIST */}
                <tr className="pl-title-row">
                  <th colSpan={20}>PACKING LIST</th>
                </tr>

                {/* แถวชื่อลูกค้า + ORDER No. */}
                <tr className="pl-banner-row">
                  <th colSpan={3} className="pl-banner-attn">ATTN</th>
                  <th colSpan={10} className="pl-banner-customer">
                    {String(group.customer || "-").toUpperCase()}
                  </th>
                  <th colSpan={7} className="pl-banner-order">
                    ORDER No. {group.poNo || "-"}
                  </th>
                </tr>

                {/* แถวข้อมูลย่อย: Attn | K. | EXPORT | HEAD OFFICE | DATE */}
                <tr className="pl-meta-row">
                  <th className="pl-meta-cell">Attn</th>
                  <th className="pl-meta-cell">K.</th>
                  <th className="pl-meta-cell"></th>
                  <th className="pl-meta-po-tint"></th>
                  <th colSpan={9} className="pl-meta-center">EXPORT</th>
                  <th colSpan={3} className="pl-meta-center">HEAD OFFICE</th>
                  <th className="pl-meta-cell"></th>
                  <th className="pl-meta-center">DATE</th>
                  <th colSpan={2} className="pl-meta-date">{dateText}</th>
                </tr>

                {/* แถวหัวคอลัมน์ตาราง 16 คอลัมน์หลัก (รวมช่องย่อย W X L X H = 20 ช่อง) */}
                <tr className="pl-col-header">
                  <th className="w-14">C / NO.</th>
                  <th className="w-12">ITEM NO.</th>
                  <th className="w-16">ITEM PLAN</th>
                  <th className="pl-po-col min-w-[180px]">Customer PO</th>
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
                      <tr key={r.key} className="pl-data-row">
                        <td className="text-center font-bold">{r.cNo}</td>
                        <td className="text-center">{r.itemNo}</td>
                        <td className="text-center font-semibold">{r.itemPlan}</td>
                        <td className="pl-po-col text-center">{r.customerPo}</td>
                        <td className="font-mono text-[11px]">{r.partPO}</td>
                        <td className="font-mono font-bold text-[12px]">{r.partHTC}</td>
                        <td className="text-left font-medium">{r.partName}</td>
                        <td className="text-center font-semibold">{r.qtyPerBox}</td>
                        <td className="text-center font-bold text-[13px]">{r.qty.toLocaleString()}</td>
                        <td className="text-center pl-dim-cell">{r.w}</td>
                        <td className="text-center pl-dim-x">{r.hasDims ? "X" : ""}</td>
                        <td className="text-center pl-dim-cell">{r.l}</td>
                        <td className="text-center pl-dim-x">{r.hasDims ? "X" : ""}</td>
                        <td className="text-center pl-dim-cell">{r.h}</td>
                        <td className="text-right">{r.net}</td>
                        <td className="text-right">{r.gross}</td>
                        <td className="text-center font-bold">{r.qtyBox}</td>
                        <td className="text-right">{r.totalNet}</td>
                        <td className="text-right">{r.totalGross}</td>
                        <td className="text-right">{r.volume}</td>
                      </tr>
                    ))}

                    {/* แถวสรุปผลรวมด้านล่าง */}
                    <tr className="pl-total-row">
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
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
