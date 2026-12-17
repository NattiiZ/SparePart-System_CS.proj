// ตัวจองความกว้างคอลัมน์: ใส่ใน <th> พร้อมข้อความที่ยาวสุดของคอลัมน์จากข้อมูลทั้งหมด
// มองไม่เห็นและสูง 0 แต่ดันความกว้างไว้ ค้นหา/กรอง/เปลี่ยนหน้าแล้วคอลัมน์จึงไม่ขยับ
import "../styles/components/column-sizer.css";

// ข้อความที่ยาวสุดไม่กี่อัน (ตัวอักษรกว้างไม่เท่ากัน อันที่ยาวสุดจึงไม่ได้กว้างสุดเสมอ)
export default function ColumnSizer({ texts, className = "", lead = null }) {
  return (
    <span className={`column-sizer-sizer ${className}`} aria-hidden="true">
      {texts.map((t) => <span key={t} className="column-sizer-line">{lead}{t}</span>)}
    </span>
  );
}
