import { useEffect, useState } from "react";

// true เมื่อ active ค้างนานเกิน ms (งานเร็วไม่ต้องโชว์โหลด หน้าไม่วูบ / งานนานค่อยโชว์ให้รู้ว่ากำลังทำ)
export default function useDelayedFlag(active, ms = 300) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return;
    const id = setTimeout(() => setLate(true), ms);
    return () => {
      clearTimeout(id);
      setLate(false);
    };
  }, [active, ms]);
  return active && late;
}
