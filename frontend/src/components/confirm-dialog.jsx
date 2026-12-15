// กล่องยืนยันก่อนทำรายการ (ใช้ร่วมกันทุกหน้า)
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Info } from "lucide-react";

import styles from "../styles/components/confirm-dialog.module.css";
// ป็อปอัพยืนยันก่อนทำรายการสำคัญ
// tone: "danger" (แดง) | "primary" (ฟ้า)
export default function ConfirmDialog({
  open,
  title,
  message,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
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
  const Icon = danger ? AlertTriangle : Info;

  // วาดที่ body: ฉากเบลอคลุมทั้งจอ ไม่ถูกกรอบของหน้า (main) ตัดครึ่งล่าง
  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-label={title} tabIndex={-1} className={styles.dialog}>
        <div className={`${styles.iconWrap} ${
          danger ? styles.iconDanger : styles.iconPrimary
        }`}>
          <Icon className={styles.icon} />
        </div>
        <h2 className={styles.title}>{title}</h2>
        {message && <p className={styles.message}>{message}</p>}
        {children && <div className={styles.body}>{children}</div>}
        <div className={styles.actions}>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={styles.cancelButton}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`${styles.confirmButton} ${
              danger ? styles.confirmDanger : styles.confirmPrimary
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
