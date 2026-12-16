// ตัวโหลด: ฉากเบลอทับเฉพาะกรอบข้อมูลที่ครอบอยู่ + การ์ดวงหมุนตรงกลางกรอบ
// กรอบที่ครอบต้องมี position: relative (.table-scroll, .order-table-container, .preview-modal)
// ปกติวงหมุนอยู่กลางพื้นที่เนื้อหาหลักของหน้า (ไม่นับแถบเมนู) / local = อยู่กลางกรอบที่ครอบ ใช้กับ "Updating..." ตอนกรอง
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function LoadingCenter({ children, local = false }) {
  const main = !local;
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!main) return;
    const el = ref.current;
    const r = document.querySelector(".app-page")?.getBoundingClientRect();
    if (!el || !r) return;
    el.style.left = `${r.left}px`;
    el.style.top = `${r.top}px`;
    el.style.right = `${window.innerWidth - r.right}px`;
    el.style.bottom = `${window.innerHeight - r.bottom}px`;
  }, [main]);

  const body = (
    <div className={main ? "loading-overlay loading-overlay-main" : "loading-overlay"} ref={ref}>
      <div className="loading-center" role="status">
        <span className="loading-spinner" />
        {/* โหลดหน้า = "Loading..." เฉยๆ ไม่ระบุว่าโหลดอะไร / local (Updating...) ใช้ข้อความที่ส่งมา */}
        {main ? "Loading..." : children}
      </div>
    </div>
  );
  return main ? createPortal(body, document.body) : body;
}
