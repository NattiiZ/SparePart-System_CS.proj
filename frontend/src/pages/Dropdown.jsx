import "../styles/Dropdown.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

// dropdown แทน <select> ที่ตกแต่งรายการไม่ได้
// เมนูใช้ position: fixed จึงไม่ถูกตัดเมื่ออยู่ในตารางที่ overflow
// และ render ไว้ที่ body (portal) เพราะแอนิเมชัน transform ของหน้าเพจทำให้ fixed เพี้ยนตำแหน่ง
// options: [{ value, label }]
export default function Dropdown({
  options,
  value,
  onChange,
  placeholder = "เลือก",
  disabled = false,
  title,
  icon: Icon,
  className = "",
  highlight = false,
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const selected = options.find((o) => o.value === value);

  // วางเมนูใต้ปุ่ม (หรือเหนือปุ่มถ้าที่ด้านล่างไม่พอ)
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = triggerRef.current.getBoundingClientRect();
      const menuH = Math.min(options.length * 36 + 12, 240);
      const below = window.innerHeight - r.bottom > menuH + 8;
      setPos({
        left: r.left,
        width: Math.max(r.width, 160),
        top: below ? r.bottom + 6 : r.top - menuH - 6,
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!triggerRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`dropdown-trigger ${open ? "dropdown-trigger-open" : ""} ${highlight ? "dropdown-trigger-highlight" : ""} ${className}`}
      >
        {Icon && <Icon className="dropdown-icon" />}
        <span className={selected ? "dropdown-value" : "dropdown-placeholder"}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className={`dropdown-chevron ${open ? "rotate-180" : ""}`} />
      </button>

      {open && pos && createPortal(
        <ul
          ref={menuRef}
          role="listbox"
          className="dropdown-menu"
          style={{ top: pos.top, left: pos.left, minWidth: pos.width }}
        >
          {options.map((o) => {
            const active = o.value === value;
            return (
              <li key={o.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={`dropdown-option ${active ? "dropdown-option-active" : ""}`}
                >
                  <span>{o.label}</span>
                  {active && <Check className="dropdown-check" />}
                </button>
              </li>
            );
          })}
        </ul>,
        document.body
      )}
    </>
  );
}
