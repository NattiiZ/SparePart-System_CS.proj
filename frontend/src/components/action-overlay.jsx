// วงหมุน / Success กลางจอ ของงานที่ทำกับข้อมูล (ควบคุมด้วย runAction ใน utils/action-status.js) วางไว้ครั้งเดียวที่ App
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import popupMotion from "../utils/popup-motion";
import { createPortal } from "react-dom";
import { CheckCircle2 } from "lucide-react";
import { getActionState, subscribeAction } from "../utils/action-status";

export default function ActionOverlay() {
  const s = useSyncExternalStore(subscribeAction, getActionState);
  const ref = useRef(null);
  const open = Boolean(s);
  // วางกลางพื้นที่เนื้อหาหลัก (ไม่นับแถบเมนูซ้าย / แถบบน)
  useLayoutEffect(() => {
    const el = ref.current;
    const r = document.querySelector(".app-page")?.getBoundingClientRect();
    if (!el || !r) return;
    el.style.left = `${r.left}px`;
    el.style.top = `${r.top}px`;
    el.style.right = `${window.innerWidth - r.right}px`;
    el.style.bottom = `${window.innerHeight - r.bottom}px`;
  }, [open]);
  if (!s) return null;
  return createPortal(
    <div ref={popupMotion} className="action-overlay" role="status" aria-live="polite">
      <div className="action-area" ref={ref}>
      <div className="action-card" key={s.phase}>
        {s.phase === "busy" ? <span className="loading-spinner" /> : <CheckCircle2 className="action-check" />}
        <span>{s.label}</span>
      </div>
      </div>
    </div>,
    document.body
  );
}
