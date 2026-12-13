// คืน true หลังผ่านไป ms (ใช้หน่วงงานหนักไว้หลัง animation)
import { useEffect, useState } from "react";

// true หลังเปิดหน้าไปแล้ว ms มิลลิวินาที (ครั้งเดียวต่อการเปิดหน้า)
// ใช้เลื่อนการวาดตารางใหญ่ไปหลังแอนิเมชันเมนูย่อยหด (350ms) ซึ่งเป็นแอนิเมชันที่หยุดเมื่อหน้าจอทำงานหนัก
export default function useAfterDelay(ms) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return ready;
}
