// การ์ดตัวเลขสรุปด้านบนของหน้า Overview (ใช้ร่วมกันทุกฝ่าย)
import "../../styles/pages/overview.css";

// สีของไอคอนการ์ดสรุป ตาม tone ที่ส่งมา (ชื่อ class ประกอบจากข้อความไม่ได้เพราะ CSS Modules เปลี่ยนชื่อ)
const TONE = { blue: "overview-ov-tone-blue", green: "overview-ov-tone-green", amber: "overview-ov-tone-amber", red: "overview-ov-tone-red" };

export default function StatCard({ title, value, unit, sub, icon: Icon, tone, alert, onClick }) {
  return (
    <button type="button" onClick={onClick} className="ov-card overview-ov-stat group">
      <div className="overview-ov-row-between">
        <span className="ov-stat-title">{title}</span>
        <span className={`overview-ov-icon-box ${TONE[tone]}`}>
          <Icon className="overview-ov-icon" />
        </span>
      </div>
      <div className="overview-ov-stat-value-row">
        <span className={`overview-ov-stat-value ${alert ? "overview-stat-red" : ""}`}>{value}</span>
        <span className="overview-ov-stat-unit">{unit}</span>
      </div>
      <p className="overview-ov-stat-sub">{sub}</p>
    </button>
  );
}
