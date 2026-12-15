// แท็บสถานะเหนือตาราง (หน้า Packing / Shipment): ขีดเส้นใต้แท็บที่เลือก พร้อมจำนวน
import styles from "../styles/components/status-tabs.module.css";

export default function StatusTabs({ tabs, value, onChange, loading = false }) {
  return (
    <div className={styles.tabs} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`${styles.tab} ${value === t.id ? styles.tabActive : ""}`}
        >
          {t.label}
          <span className={styles.count}>{loading ? "…" : t.count.toLocaleString()}</span>
        </button>
      ))}
    </div>
  );
}
