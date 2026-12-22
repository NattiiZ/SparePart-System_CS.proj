// ปุ่ม i ข้างป้ายสถานะ: กดดูว่าใครแพ็ค/ออกใบ เวลาไหน
import { useCallback, useEffect, useRef, useState } from "react";
import popupMotion from "../../utils/popup-motion";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { formatEditorLabel } from "./packing-storage";
import { formatWhen, packedProgress } from "./packing-groups";
import "../../styles/pages/packing.css";

// ปุ่ม i เล็กข้างป้ายสถานะ กดดูว่าใครแพ็ค/ออกใบ เวลาไหน (กล่องวาดที่ body ไม่ถูกขอบตารางตัด)
export default function PackingInfo({ rec, sub }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const setPop = useCallback((el) => {
    popRef.current = el;
    const leave = popupMotion(el);
    return () => { popRef.current = null; leave(); };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const prog = packedProgress(rec, sub);
  // ไม่มีใบ: เว้นช่องไว้เท่าปุ่ม i ป้ายสถานะทุกแถวจะได้ตรงแนวกัน
  if (!prog) return <span className="packing-info-slot" aria-hidden="true" />;
  const issued = rec.status === "confirmed";
  const by = formatEditorLabel(issued ? rec.confirmedBy : rec.updatedBy);
  const at = formatWhen(issued ? rec.confirmedAt : rec.savedAt);

  const toggle = () => {
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left + r.width / 2 });
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`packing-info-btn ${open ? "packing-info-btn-on" : ""}`}
        onClick={toggle}
        aria-expanded={open}
        aria-label="Packing details"
        title="Packing details"
      >
        <Info />
      </button>
      {open && pos && createPortal(
        <div ref={setPop} data-menu="" className="packing-progress-pop" style={{ top: pos.top, left: pos.left }} role="dialog">
          <strong>{issued ? "Issued" : "In progress"} · {prog.packed.toLocaleString()}/{prog.total.toLocaleString()} pcs</strong>
          <dl>
            <dt>By</dt>
            <dd>{by || "-"}</dd>
            <dt>At</dt>
            <dd>{at || "-"}</dd>
          </dl>
        </div>,
        document.body
      )}
    </>
  );
}
