// ตัวเลือกแบบ dropdown (ใช้ร่วมกันทุกหน้า)
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import popupMotion from "../utils/popup-motion";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

import "../styles/components/dropdown.css";

const FILTER_SIZE = { sm: "dropdown-filter-sm", md: "dropdown-filter-md", lg: "dropdown-filter-lg" };

// dropdown แทน <select> ที่ตกแต่งรายการไม่ได้
// เมนูใช้ position: fixed จึงไม่ถูกตัดเมื่ออยู่ในตารางที่ overflow
// และ render ไว้ที่ body (portal) เพราะแอนิเมชัน transform ของหน้าเพจทำให้ fixed เพี้ยนตำแหน่ง
// options: [{ value, label, valueLabel? }] valueLabel = ข้อความบนปุ่มเมื่อเลือกแล้ว (ไม่ใส่ = ใช้ label)
// prefix: ชื่อตัวกรองหน้าค่าที่เลือก เช่น "Packed:" (แสดงบนปุ่มเท่านั้น ไม่ซ้ำในรายการ)
// icon: ตัวกรองบนจอคอมไม่แสดง (ใช้ prefix) / จอเล็ก (ใน .filter-bar) แสดงแทน prefix และเหลือแต่ไอคอนเมื่อยังไม่ได้กรอง
// filter: ช่องตัวกรองของหน้า เมนูกว้างเท่าปุ่ม ปุ่มยืดตามข้อความได้ / ความกว้างขั้นต่ำ: true = กลาง, "sm" = Orders Packing, "md" = Files, "lg" = Users
export default function Dropdown({
  options,
  value,
  onChange,
  placeholder = "Select",
  disabled = false,
  title,
  icon: Icon,
  prefix,
  className = "",
  highlight = false,
  filter = false,
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const setMenu = useCallback((el) => {
    menuRef.current = el;
    const leave = popupMotion(el);
    return () => { menuRef.current = null; leave(); };
  }, []);
  const selected = options.find((o) => o.value === value);
  const unfiltered = filter && Icon && (value === "all" || value === ""); // ยังไม่ได้กรอง

  // วางเมนูใต้ปุ่ม (หรือเหนือปุ่มถ้าที่ด้านล่างไม่พอ)
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = triggerRef.current.getBoundingClientRect();
      const menuH = Math.min(options.length * 36 + 12, 240);
      const below = window.innerHeight - r.bottom > menuH + 8;
      // จอเล็กปุ่มเหลือแต่ไอคอน เมนูจึงต้องกว้างกว่าปุ่ม
      const width = filter && window.innerWidth >= 1024 ? r.width : Math.max(r.width, 160);
      setPos({
        // ไม่ให้เมนูล้นขอบขวาของหน้าจอ
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 12)),
        width,
        up: !below,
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
  }, [open, options.length, filter]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!triggerRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false);
    };
    // Esc ปิดแค่เมนู (capture + preventDefault) ป็อปอัพที่ครอบอยู่จะไม่ปิดตามไปด้วย
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey, true);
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
        className={`dropdown-trigger ${filter ? "dropdown-filter" : ""} ${FILTER_SIZE[filter] ?? ""} ${unfiltered ? "dropdown-unfiltered" : ""} ${open ? "dropdown-trigger-open" : ""} ${highlight ? "dropdown-trigger-highlight" : ""} ${className}`}
      >
        {Icon && <Icon className="dropdown-icon" />}
        <span className={selected ? "dropdown-value" : "dropdown-placeholder"}>
          {prefix && <span className="dropdown-prefix">{prefix} </span>}
          {selected ? selected.valueLabel ?? selected.label : placeholder}
        </span>
        <ChevronDown className={`dropdown-chevron ${open ? "dropdown-chevron-open" : ""}`} />
      </button>

      {open && pos && createPortal(
        <ul
          ref={setMenu}
          data-menu=""
          role="listbox"
          className={`dropdown-menu ${pos.up ? "dropdown-menu-up" : ""}`}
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
