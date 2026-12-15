// การ์ดตัวเลขสรุปด้านบนของหน้า Overview (ใช้ร่วมกันทุกฝ่าย)
import styles from "../../styles/pages/overview.module.css";

// สีของไอคอนการ์ดสรุป ตาม tone ที่ส่งมา (ชื่อ class ประกอบจากข้อความไม่ได้เพราะ CSS Modules เปลี่ยนชื่อ)
const TONE = { blue: styles.ovToneBlue, green: styles.ovToneGreen, amber: styles.ovToneAmber, red: styles.ovToneRed };

export default function StatCard({ title, value, unit, sub, icon: Icon, tone, alert, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`ov-card ${styles.ovStat} group`}>
      <div className={styles.ovRowBetween}>
        <span className="ov-stat-title">{title}</span>
        <span className={`${styles.ovIconBox} ${TONE[tone]}`}>
          <Icon className={styles.ovIcon} />
        </span>
      </div>
      <div className={styles.ovStatValueRow}>
        <span className={`${styles.ovStatValue} ${alert ? styles.statRed : ""}`}>{value}</span>
        <span className={styles.ovStatUnit}>{unit}</span>
      </div>
      <p className={styles.ovStatSub}>{sub}</p>
    </button>
  );
}
