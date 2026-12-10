import { useEffect } from "react";
import { AlertTriangle, Info } from "lucide-react";

import styles from "../styles/ConfirmDialog.module.css";
// ป็อปอัพยืนยันก่อนทำรายการสำคัญ
// tone: "danger" (แดง) | "primary" (ฟ้า)
export default function ConfirmDialog({
  open,
  title,
  message,
  children,
  confirmLabel = "ยืนยัน",
  cancelLabel = "ยกเลิก",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !busy && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const danger = tone === "danger";
  const Icon = danger ? AlertTriangle : Info;

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div role="alertdialog" aria-modal="true" className={styles.dialog}>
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
            {busy ? "กำลังดำเนินการ..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
