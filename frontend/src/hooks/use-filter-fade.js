// เปลี่ยนตัวกรอง/การเรียง/หน้า: แถวชุดใหม่ค่อยๆ ชัดขึ้นอยู่กับที่ (ไม่เลื่อน ไม่เด้ง)
import { useLayoutEffect, useRef } from "react";

// ref = <tbody> ของตาราง / filterKey = ข้อความรวมค่าตัวกรองของแถวที่แสดงอยู่ (null = ยังไม่มีแถว)
// ไม่ใส่คำค้นหาใน filterKey: พิมพ์ทีละตัวตารางจะกะพริบ
export default function useFilterFade(ref, filterKey) {
  const last = useRef(null);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = filterKey;
    if (before == null || filterKey == null || before === filterKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ref.current?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  }, [ref, filterKey]);
}
