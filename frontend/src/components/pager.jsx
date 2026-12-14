import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "../styles/components/pager.module.css";

// ปุ่มแบ่งหน้า ‹ x–y of z ›  ช่องข้อความกว้างเท่ากรณีเลขยาวสุดเสมอ (ตัวเงาที่ซ่อนไว้กันที่) ปุ่มจึงไม่เด้ง
const fmt = (n) => Number(n).toLocaleString();

export default function Pager({ from, to, total, onPrev, onNext, prevDisabled, nextDisabled }) {
  const t = fmt(total);
  return (
    <span className={styles.pager}>
      <button type="button" className={styles.btn} onClick={onPrev} disabled={prevDisabled} aria-label="Previous page" title="Previous page">
        <ChevronLeft size={16} />
      </button>
      <span className={styles.label}>
        <span className={styles.ghost} aria-hidden="true">{t}–{t} of {t}</span>
        <span>{fmt(from)}–{fmt(to)} of {t}</span>
      </span>
      <button type="button" className={styles.btn} onClick={onNext} disabled={nextDisabled} aria-label="Next page" title="Next page">
        <ChevronRight size={16} />
      </button>
    </span>
  );
}
