// ตัวบอกแท็บที่เลือก เลื่อนไปหาแท็บใหม่ตอนสลับ (วางไว้ในกล่องแท็บ ใช้ร่วมหน้า Packing / Shipment / Users)
// กล่องแท็บต้องมี position: relative และปุ่มที่เลือกต้องมี data-tab-on
// variant: "line" = ขีดเส้นใต้, "pill" = พื้นหลังของแท็บ
import { useLayoutEffect, useRef } from "react";

import "../styles/components/tab-indicator.css";

export default function TabIndicator({ value, variant = "line" }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const box = el.parentElement;
    let last = "";
    // slide = เลื่อนไปแบบมี transition เฉพาะตอนสลับแท็บ
    const place = (slide) => {
      const tab = box.querySelector(":scope > [data-tab-on]");
      if (!tab) return;
      const height = variant === "line" ? 2 : tab.offsetHeight;
      const next = [tab.offsetWidth, height, tab.offsetLeft, tab.offsetTop + tab.offsetHeight - height];
      if (String(next) === last) return; // ตำแหน่งเดิม ไม่แตะ (observer เรียกครั้งแรกเสมอ จะไปตัดการเลื่อนที่กำลังเล่น)
      last = String(next);
      if (!slide) el.style.transition = "none";
      el.style.width = `${next[0]}px`;
      el.style.height = `${next[1]}px`;
      el.style.transform = `translate(${next[2]}px, ${next[3]}px)`;
      if (!slide) {
        void el.offsetWidth; // บังคับให้วางตำแหน่งก่อนคืน transition
        el.style.transition = "";
      }
    };
    // เปิดหน้า/รีเฟรช: วางตรงแท็บที่เลือกทันที ไม่วิ่งมาจากมุมซ้าย
    place("ready" in el.dataset);
    // ความกว้างแท็บเปลี่ยนได้เอง (จำนวนในแท็บ, ขนาดจอ, ฟอนต์โหลดเสร็จ): ขยับตามทันที ไม่วิ่ง
    const observer = new ResizeObserver(() => place(false));
    observer.observe(box);
    box.querySelectorAll(":scope > button").forEach((b) => observer.observe(b));
    // เริ่มเลื่อนแบบมี transition หลังวางครั้งแรกแล้ว เปิดหน้ามาไม่วิ่งจากมุมซ้าย
    const frame = requestAnimationFrame(() => { el.dataset.ready = ""; });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, variant]);

  return <span ref={ref} aria-hidden="true" className={`tab-indicator tab-indicator-${variant}`} />;
}
