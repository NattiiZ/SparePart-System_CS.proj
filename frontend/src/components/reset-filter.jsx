// ปุ่มล้างตัวกรอง
import { RotateCcw } from "lucide-react";
import "../styles/components/reset-filter.css";

// ปุ่มไอคอนรีเซ็ตตัวกรอง/การเรียงของแต่ละหน้า: แสดงตลอด (ตำแหน่งไม่ขยับ) กดได้เฉพาะตอนมีอะไรเปลี่ยนจากค่าเริ่มต้น
export default function ResetFilterButton({ onClick, active, title = "Reset filters and sorting" }) {
  return (
    <button type="button" className="filter-reset reset-filter-reset-button" onClick={onClick} disabled={!active} title={title} aria-label={title}>
      <RotateCcw className="reset-filter-reset-icon" />
    </button>
  );
}
