// หน้าต่างรายละเอียดของ order หนึ่งแถว (กดไอคอนรูปตาในตาราง)
import { useEffect } from "react";
import popupMotion from "../../utils/popup-motion";
import { TriangleAlert, X } from "lucide-react";
import StatusBadge from "./orders-status";
import { AGING_CLASS, agingText, isUrgent } from "./orders-display";
import "../../styles/pages/orders.css";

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
      ref={popupMotion}
      data-anim=""
      className="orders-detail-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && e.detail < 2 && onClose()} // detail 2 = จังหวะที่สองของดับเบิ้ลคลิกที่แถว ไม่ปิด
    >
      <div role="dialog" aria-modal="true" className="orders-detail-dialog">
        <div className="orders-detail-header">
          <div className="orders-shrink-box">
            <div className="orders-detail-eyebrow">Order #{order.item}</div>
            <h2 className="orders-detail-title">
              <span className="orders-ellipsis">PO {order.poNo}</span>
              {isUrgent(order) && (
                <span className="orders-detail-urgent">
                  <TriangleAlert className="orders-icon-sm" /> Urgent
                </span>
              )}
            </h2>
            <p className="orders-detail-sub">SO {order.so}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="orders-detail-close">
            <X className="orders-icon-lg" />
          </button>
        </div>
        <div className="orders-detail-body">
          <p className="orders-detail-name">{order.partDescription}</p>
          <dl className="orders-detail-summary">
            {[
              ["Status Packed", <StatusBadge key="p" value={order.statusPacked} />],
              ["Status Sent", <StatusBadge key="s" value={order.statusSent} />],
              ["Aging (days)", <span key="a" className={AGING_CLASS[order.agingLevel]}>{agingText(order)}</span>],
              ["Q'TY", order.qty?.toLocaleString()],
              ["Target Delivery", order.targetDelivery],
              ["Order Type", order.orderType],
            ].map(([label, value]) => (
              <div key={label} className="orders-shrink-box">
                <dt className="orders-summary-label">{label}</dt>
                <dd className="orders-summary-value">{value || "-"}</dd>
              </div>
            ))}
          </dl>
          <h3 className="orders-detail-section-title">All Details</h3>
          <dl className="orders-detail-fields">
            {(order.details || []).map(([label, value], i) => (
              <div key={i} className="orders-detail-row">
                <dt className="orders-detail-key">{label}</dt>
                <dd className="orders-detail-value">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
