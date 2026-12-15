// แท็กสถานะ Packed / Sent ในตาราง Orders (+ ปุ่มไอคอนลิงก์ข้างแท็ก)
import { ClipboardList, FileCheck, Info } from "lucide-react";
import { orderState } from "../../services/orders";
import orderPageStyles from "../../styles/pages/orders.module.css";

// สีแท็กสถานะแต่ละแบบ (กำหนดสีจริงใน orders.module.css)
const BADGE_CLASS = {
  done: orderPageStyles.badgeDone,
  cancel: orderPageStyles.badgeCancel,
  progress: orderPageStyles.badgeProgress,
  pending: orderPageStyles.badgePending,
};

const LINK_ICONS = {
  packed: { done: ClipboardList, cancel: Info },
  sent: { done: FileCheck, cancel: Info },
};

export default function StatusBadge({ value, onLink, linkTitle, kind }) {
  if (!value) return <span className={orderPageStyles.statusWrap}><span className={orderPageStyles.statusEmpty}>-</span></span>;
  const state = orderState(value);
  const badge = (
    <span className={`${orderPageStyles.statusBadge} ${BADGE_CLASS[state]}`}>
      {value}
    </span>
  );
  const Icon = onLink ? LINK_ICONS[kind]?.[state] : null;
  // ไม่มีไอคอนก็ห่อ statusWrap เหมือนกัน เพื่อให้เว้นขวาเท่ากันและแท็กตรงแถวทุกแถว
  if (!Icon) return <span className={orderPageStyles.statusWrap}>{badge}</span>;
  // ไอคอนลอยอยู่ขวาแท็ก (absolute) ไม่ดันความกว้างคอลัมน์ โผล่เฉพาะตอนชี้แท็ก
  return (
    <span className={orderPageStyles.statusWrap}>
      {badge}
      <span className={orderPageStyles.statusAction}>
        <button
          type="button"
          className={orderPageStyles.statusActionBtn}
          onClick={(e) => { e.stopPropagation(); onLink(state); }}
          title={linkTitle?.[state]}
          aria-label={linkTitle?.[state]}
        >
          <Icon className={orderPageStyles.statusActionIcon} />
        </button>
      </span>
    </span>
  );
}
