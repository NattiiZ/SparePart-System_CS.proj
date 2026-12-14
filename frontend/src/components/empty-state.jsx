// ข้อความตอนไม่มีข้อมูล (ใช้ร่วมกันทุกหน้า)
import { Inbox } from "lucide-react";

import styles from "../styles/components/empty-state.module.css";
// กล่องแจ้งว่าไม่มีรายการ ใช้ในหน้าคำขอต่างๆ
// action: { label, onClick, icon } = ปุ่มพาไปทำต่อ เช่น ไปหน้า Files เพื่ออัปโหลด
export default function EmptyState({ title, desc, icon: Icon = Inbox, action }) {
  const ActionIcon = action?.icon;
  return (
    <div className={styles.empty}>
      <div className={styles.iconWrap}>
        <Icon className={styles.icon} />
      </div>
      <p className={styles.title}>{title}</p>
      {desc && <p className={styles.hint}>{desc}</p>}
      {action && (
        <button type="button" className={styles.action} onClick={action.onClick}>
          {ActionIcon && <ActionIcon className={styles.actionIcon} />}
          {action.label}
        </button>
      )}
    </div>
  );
}
