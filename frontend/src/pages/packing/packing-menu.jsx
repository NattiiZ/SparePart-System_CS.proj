// ปุ่ม ⋯ เมนูงานรองของแต่ละแถวในตาราง Packing
import { useCallback, useEffect, useRef, useState } from "react";
import popupMotion from "../../utils/popup-motion";
import { createPortal } from "react-dom";
import { Ellipsis } from "lucide-react";
import "../../styles/pages/packing.css";

// ปุ่ม ⋯ งานรองของแถว (เมนูวาดที่ body ไม่ถูกขอบตารางตัด) / ไม่มีงานรอง = เว้นช่องไว้ ปุ่มหลักตรงแนว
// รายการที่มี panel = กดแล้วเปิดกล่องข้อมูลตรงตำแหน่งเดิมแทนการสั่งงาน
export default function PackingRowMenu({ items }) {
  const [pos, setPos] = useState(null);
  const [panel, setPanel] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const setMenu = useCallback((el) => {
    menuRef.current = el;
    // แถวล่างๆ กล่องล้นขอบจอ: เปิดขึ้นด้านบนปุ่มแทน
    const btn = btnRef.current?.getBoundingClientRect();
    if (btn && btn.bottom + 4 + el.offsetHeight > window.innerHeight - 8) {
      el.style.top = `${Math.max(8, btn.top - 4 - el.offsetHeight)}px`;
    }
    const leave = popupMotion(el);
    return () => { menuRef.current = null; leave(); };
  }, []);
  useEffect(() => {
    if (!pos) return undefined;
    const close = (e) => {
      if (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setPos(null);
    };
    const onKey = (e) => e.key === "Escape" && setPos(null);
    const onScroll = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [pos]);
  if (!items.length) return null;
  const toggle = () => {
    if (pos) return setPos(null);
    setPanel(null);
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
  };
  return (
    <>
      <button ref={btnRef} type="button" className={`packing-action-more ${pos ? "packing-action-more-on" : ""}`} onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos} aria-label="More actions" title="More actions">
        <Ellipsis className="packing-icon-sm" />
      </button>
      {pos && panel && createPortal(
        <div ref={setMenu} data-menu="" className="packing-progress-pop" style={{ top: pos.top, right: pos.right }} role="dialog" aria-label="Status detail">
          {panel}
        </div>,
        document.body
      )}
      {pos && !panel && createPortal(
        <div ref={setMenu} data-menu="" className="packing-row-menu" style={{ top: pos.top, right: pos.right }} role="menu">
          {items.map(({ label, icon: Icon, onClick, panel: content }) => (
            <button key={label} type="button" role="menuitem" onClick={() => { if (content) return setPanel(content); setPos(null); onClick(); }}>
              <Icon className="packing-icon-sm" />
              {label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
