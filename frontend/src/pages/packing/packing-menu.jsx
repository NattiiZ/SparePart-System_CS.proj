// ปุ่ม ⋯ เมนูงานรองของแต่ละแถวในตาราง Packing
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "lucide-react";
import packingPageStyles from "../../styles/pages/packing.module.css";

// ปุ่ม ⋯ งานรองของแถว (เมนูวาดที่ body ไม่ถูกขอบตารางตัด) / ไม่มีงานรอง = เว้นช่องไว้ ปุ่มหลักตรงแนว
export default function PackingRowMenu({ items }) {
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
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
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
  };
  return (
    <>
      <button ref={btnRef} type="button" className={`${packingPageStyles.actionMore} ${pos ? packingPageStyles.actionMoreOn : ""}`} onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos} aria-label="More actions" title="More actions">
        <Ellipsis className={packingPageStyles.iconSm} />
      </button>
      {pos && createPortal(
        <div ref={menuRef} className={packingPageStyles.rowMenu} style={{ top: pos.top, right: pos.right }} role="menu">
          {items.map(({ label, icon: Icon, onClick }) => (
            <button key={label} type="button" role="menuitem" onClick={() => { setPos(null); onClick(); }}>
              <Icon className={packingPageStyles.iconSm} />
              {label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
