// หน้าต่างรายละเอียดของ order หนึ่งแถว (กดไอคอนรูปตาในตาราง)
import { useEffect } from "react";
import { TriangleAlert, X } from "lucide-react";
import StatusBadge from "./orders-status";
import { AGING_CLASS, agingText, isUrgent } from "./orders-display";
import orderPageStyles from "../../styles/pages/orders.module.css";

export default function OrderDetailModal({ order, onClose }) {
  useEffect(() => {
    if (!order) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [order, onClose]);

  if (!order) return null;

  return (
    <div
      className={orderPageStyles.detailOverlay}
      onMouseDown={(e) => e.target === e.currentTarget && e.detail < 2 && onClose()} // detail 2 = จังหวะที่สองของดับเบิ้ลคลิกที่แถว ไม่ปิด
    >
      <div role="dialog" aria-modal="true" className={orderPageStyles.detailDialog}>
        <div className={orderPageStyles.detailHeader}>
          <div className={orderPageStyles.shrinkBox}>
            <div className={orderPageStyles.detailEyebrow}>Order #{order.item}</div>
            <h2 className={orderPageStyles.detailTitle}>
              <span className={orderPageStyles.ellipsis}>PO {order.poNo}</span>
              {isUrgent(order) && (
                <span className={orderPageStyles.detailUrgent}>
                  <TriangleAlert className={orderPageStyles.iconSm} /> Urgent
                </span>
              )}
            </h2>
            <p className={orderPageStyles.detailSub}>SO {order.so}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={orderPageStyles.detailClose}>
            <X className={orderPageStyles.iconLg} />
          </button>
        </div>
        <div className={orderPageStyles.detailBody}>
          <p className={orderPageStyles.detailName}>{order.partDescription}</p>
          <dl className={orderPageStyles.detailSummary}>
            {[
              ["Status Packed", <StatusBadge key="p" value={order.statusPacked} />],
              ["Status Sent", <StatusBadge key="s" value={order.statusSent} />],
              ["Aging (days)", <span key="a" className={AGING_CLASS[order.agingLevel]}>{agingText(order)}</span>],
              ["Q'TY", order.qty?.toLocaleString()],
              ["Target Delivery", order.targetDelivery],
              ["Order Type", order.orderType],
            ].map(([label, value]) => (
              <div key={label} className={orderPageStyles.shrinkBox}>
                <dt className={orderPageStyles.summaryLabel}>{label}</dt>
                <dd className={orderPageStyles.summaryValue}>{value || "-"}</dd>
              </div>
            ))}
          </dl>
          <h3 className={orderPageStyles.detailSectionTitle}>All Details</h3>
          <dl className={orderPageStyles.detailFields}>
            {(order.details || []).map(([label, value], i) => (
              <div key={i} className={orderPageStyles.detailRow}>
                <dt className={orderPageStyles.detailKey}>{label}</dt>
                <dd className={orderPageStyles.detailValue}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
