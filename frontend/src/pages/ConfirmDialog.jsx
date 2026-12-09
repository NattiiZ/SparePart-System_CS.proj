import { useEffect } from "react";
import { AlertTriangle, Info } from "lucide-react";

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div role="alertdialog" aria-modal="true" className="w-full max-w-sm p-5 bg-white shadow-2xl rounded-2xl">
        <div className={`flex items-center justify-center w-10 h-10 mx-auto mb-2.5 rounded-full ${
          danger ? "bg-red-50 text-red-500" : "bg-[#0C5CA8]/10 text-[#0C5CA8]"
        }`}>
          <Icon className="w-5 h-5" />
        </div>
        <h2 className="text-base font-bold text-center text-slate-800">{title}</h2>
        {message && <p className="mt-1 text-sm text-center text-slate-500">{message}</p>}
        {children && <div className="mt-4">{children}</div>}
        <div className="grid grid-cols-2 gap-2 mt-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="py-2 text-sm font-bold border rounded-xl border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`py-2 text-sm font-bold text-[#ffffff] rounded-xl disabled:opacity-60 cursor-pointer ${
              danger ? "bg-red-600 hover:bg-red-700" : "bg-[#0C5CA8] hover:bg-[#0a4d8c]"
            }`}
          >
            {busy ? "กำลังดำเนินการ..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
