// กล่องยืนยันก่อนทำรายการ (ใช้ร่วมกันทุกหน้า)
import { useEffect, useLayoutEffect, useRef } from "react";
import popupMotion from "../utils/popup-motion";
import { createPortal } from "react-dom";
import { AlertTriangle, Info } from "lucide-react";

import "../styles/components/confirm-dialog.css";
// ป็อปอัพยืนยันก่อนทำรายการสำคัญ
// tone: "danger" (แดง) | "primary" (ฟ้า) | "warning" (ไอคอนเหลือง ปุ่มฟ้า) / icon: ไอคอน lucide แทนค่าเริ่มต้นของ tone (ไม่ใส่ก็ได้)
export default function ConfirmDialog({
  open,
  title,
  message,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  icon,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);

  // ย้ายโฟกัสออกจากปุ่มที่เปิดป็อปอัพ ไม่งั้นกด Enter/Space จะไปกดปุ่มหลังฉากซ้ำ
  // โฟกัสที่ตัวกล่อง ไม่ใช่ปุ่มยืนยัน: Enter ที่กดค้าง/กดเผลอจึงไม่ยืนยันรายการเอง
  useLayoutEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog.contains(document.activeElement)) dialog.focus();

    // กันคีย์หลุดไปหลังฉาก: Tab วนอยู่ในกล่อง และ Enter/Space นอกกล่องไม่มีผล
    const guard = (e) => {
      const inside = dialog.contains(document.activeElement);
      if (e.key === "Tab") {
        const items = [...dialog.querySelectorAll("button, input, select, textarea, a[href]")].filter((el) => !el.disabled);
        const first = items[0];
        const last = items[items.length - 1];
        const current = document.activeElement;
        const atEdge = !inside || current === dialog || current === (e.shiftKey ? first : last);
        if (!atEdge) return;
        e.preventDefault();
        ((e.shiftKey ? last : first) || dialog).focus();
      } else if (!inside && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        e.stopPropagation();
        dialog.focus();
      }
    };
    document.addEventListener("keydown", guard, true);
    return () => document.removeEventListener("keydown", guard, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !busy && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const danger = tone === "danger";
  const Icon = icon || (danger ? AlertTriangle : Info);

  // วาดที่ body: ฉากเบลอคลุมทั้งจอ ไม่ถูกกรอบของหน้า (main) ตัดครึ่งล่าง
  return createPortal(
    <div
      ref={popupMotion}
      data-anim=""
      className="confirm-dialog-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-label={title} tabIndex={-1} className="confirm-dialog-dialog">
        <div className={`confirm-dialog-icon-wrap ${
          danger ? "confirm-dialog-icon-danger" : tone === "warning" ? "confirm-dialog-icon-warning" : "confirm-dialog-icon-primary"
        }`}>
          <Icon className="confirm-dialog-icon" />
        </div>
        <h2 className="confirm-dialog-title">{title}</h2>
        {message && <p className="confirm-dialog-message">{message}</p>}
        {children && <div className="confirm-dialog-body">{children}</div>}
        <div className="confirm-dialog-actions">
          {/* cancelLabel={null} = กล่องแจ้งอย่างเดียว มีปุ่มเดียว */}
          {cancelLabel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="confirm-dialog-cancel-button"
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`confirm-dialog-confirm-button ${
              danger ? "confirm-dialog-confirm-danger" : "confirm-dialog-confirm-primary"
            }`}
          >
            {busy ? <><span className="spinner" />Processing...</> : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
