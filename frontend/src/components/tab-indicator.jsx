// ตัวบอกแท็บที่เลือก เลื่อนไปหาแท็บใหม่ตอนสลับ (วางไว้ในกล่องแท็บ ใช้ร่วมหน้า Packing / Shipment / Users)
// กล่องแท็บต้องมี position: relative และปุ่มที่เลือกต้องมี data-tab-on
// variant: "line" = ขีดเส้นใต้, "pill" = พื้นหลังของแท็บ
import { useLayoutEffect, useRef } from "react";

import styles from "../styles/components/tab-indicator.module.css";

export default function TabIndicator({ value, variant = "line" }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const box = el.parentElement;
    const place = () => {
      const tab = box.querySelector(":scope > [data-tab-on]");
      if (!tab) return;
      const height = variant === "line" ? 2 : tab.offsetHeight;
      el.style.width = `${tab.offsetWidth}px`;
      el.style.height = `${height}px`;
      el.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop + tab.offsetHeight - height}px)`;
    };
    place();
    // ความกว้างแท็บเปลี่ยนได้เอง (จำนวนในแท็บ, ขนาดจอ, ฟอนต์โหลดเสร็จ)
    const observer = new ResizeObserver(place);
    observer.observe(box);
    box.querySelectorAll(":scope > button").forEach((b) => observer.observe(b));
    // เริ่มเลื่อนแบบมี transition หลังวางครั้งแรกแล้ว เปิดหน้ามาไม่วิ่งจากมุมซ้าย
    const frame = requestAnimationFrame(() => { el.dataset.ready = ""; });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, variant]);

  return <span ref={ref} aria-hidden="true" className={`${styles.indicator} ${styles[variant]}`} />;
}
