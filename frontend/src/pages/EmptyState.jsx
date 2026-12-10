import { Inbox } from "lucide-react";

import styles from "../styles/EmptyState.module.css";
// กล่องแจ้งว่าไม่มีรายการ ใช้ในหน้าคำขอต่างๆ
export default function EmptyState({ title, desc, icon: Icon = Inbox }) {
  return (
    <div className={styles.empty}>
      <div className={styles.iconWrap}>
        <Icon className={styles.icon} />
      </div>
      <p className={styles.title}>{title}</p>
      {desc && <p className={styles.hint}>{desc}</p>}
    </div>
  );
}
