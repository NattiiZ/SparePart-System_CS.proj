import "../styles/components/table-count.css";

// จำนวนใต้ตาราง "แสดง of ทั้งหมด"  ช่องเลขแรกกว้างเท่าเลขทั้งหมดเสมอ (ตัวเงาที่ซ่อนไว้กันที่) ข้อความจึงไม่ขยับ
// children = ข้อความเพิ่มเติม (เช่น Urgent only) ต่อท้ายเสมอ ไม่ดันตัวเลข
const fmt = (n) => Number(n).toLocaleString();

export default function TableCount({ shown, total, unit, children }) {
  const t = fmt(total);
  return (
    <span className="table-count">
      <span className="table-count-num">
        <span className="table-count-ghost" aria-hidden="true">{t}</span>
        <span>{fmt(shown)}</span>
      </span>
      {" "}of {t}{unit ? ` ${unit}` : ""}
      {children && <span className="table-count-extra">{children}</span>}
    </span>
  );
}
