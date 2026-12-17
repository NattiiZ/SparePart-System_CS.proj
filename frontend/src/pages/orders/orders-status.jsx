// แท็กสถานะ Packed / Sent ในตาราง Orders (+ ปุ่มไอคอนลิงก์ข้างแท็ก)
import { ClipboardList, FileCheck, Info } from "lucide-react";
import { orderState } from "../../services/orders";
import "../../styles/pages/orders.css";

// สีแท็กสถานะแต่ละแบบ (กำหนดสีจริงใน orders.css)
const BADGE_CLASS = {
  done: "orders-badge-done",
  cancel: "orders-badge-cancel",
  progress: "orders-badge-progress",
  pending: "orders-badge-pending",
};

const LINK_ICONS = {
  packed: { done: ClipboardList, cancel: Info },
  sent: { done: FileCheck, cancel: Info },
};

export default function StatusBadge({ value, onLink, linkTitle, kind }) {
  if (!value) return <span className="orders-status-wrap"><span className="orders-status-empty">-</span></span>;
  const state = orderState(value);
  const badge = (
    <span className={`orders-status-badge ${BADGE_CLASS[state]}`}>
      {value}
    </span>
  );
  const Icon = onLink ? LINK_ICONS[kind]?.[state] : null;
  // ไม่มีไอคอนก็ห่อ statusWrap เหมือนกัน เพื่อให้เว้นขวาเท่ากันและแท็กตรงแถวทุกแถว
  if (!Icon) return <span className="orders-status-wrap">{badge}</span>;
  // ไอคอนลอยอยู่ขวาแท็ก (absolute) ไม่ดันความกว้างคอลัมน์ โผล่เฉพาะตอนชี้แท็ก
  return (
    <span className="orders-status-wrap">
      {badge}
      <span className="orders-status-action">
        <button
          type="button"
          className="orders-status-action-btn"
          onClick={(e) => { e.stopPropagation(); onLink(state); }}
          title={linkTitle?.[state]}
          aria-label={linkTitle?.[state]}
        >
          <Icon className="orders-status-action-icon" />
        </button>
      </span>
    </span>
  );
}
