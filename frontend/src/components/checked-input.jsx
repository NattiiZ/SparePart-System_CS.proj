// ช่องกรอกที่ตรวจรูปแบบเมื่อกรอกเสร็จ (ออกจากช่อง) ข้อความผิดพลาดอยู่มุมขวาบน ฟอร์มจึงไม่ขยับ
import { useId, useState } from "react";

import "../styles/components/checked-input.css";

// format(value) = จัดรูปแบบให้เองเมื่อออกจากช่องและค่าถูกต้อง
// check(value) = ข้อความผิดพลาด ("" = ผ่าน) / ช่องว่างยังไม่เตือน ให้ฟอร์มตรวจตอนกดส่ง
export default function CheckedInput({ check, format, value, onChange, className = "", ...props }) {
  const [left, setLeft] = useState(false);
  const errorId = useId();
  const text = value.trim();
  const problem = left && text ? check(text) : "";

  return (
    <span className="checked-input">
      <input
        {...props}
        value={value}
        onChange={(e) => {
          // มีข้อผิดพลาดอยู่ = ตรวจต่อทุกตัวอักษรจนกว่าจะถูก / ไม่มี = รอออกจากช่องอีกครั้ง
          if (!problem) setLeft(false);
          onChange(e);
        }}
        onBlur={() => {
          setLeft(true);
          if (!format || !text || check(text)) return;
          const formatted = format(text);
          if (formatted !== value) onChange({ target: { value: formatted } });
        }}
        aria-invalid={!!problem}
        aria-describedby={problem ? errorId : undefined}
        className={`checked-input-field ${className}`}
      />
      {problem && <span id={errorId} role="alert" className="checked-input-error">{problem}</span>}
    </span>
  );
}
