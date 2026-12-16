// ปุ่มล้างตัวกรอง
import { RotateCcw } from "lucide-react";
import styles from "../styles/components/reset-filter.module.css";

// ปุ่มไอคอนรีเซ็ตตัวกรอง/การเรียงของแต่ละหน้า: แสดงตลอด (ตำแหน่งไม่ขยับ) กดได้เฉพาะตอนมีอะไรเปลี่ยนจากค่าเริ่มต้น
export default function ResetFilterButton({ onClick, active, title = "Reset filters and sorting" }) {
  return (
    <button type="button" className={`filter-reset ${styles.resetButton}`} onClick={onClick} disabled={!active} title={title} aria-label={title}>
      <RotateCcw className={styles.resetIcon} />
    </button>
  );
}
