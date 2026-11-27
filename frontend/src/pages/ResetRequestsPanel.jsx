import { useEffect, useState } from "react";
import { Check, CheckCircle2, X, XCircle } from "lucide-react";
import {
  approvePasswordResetRequest,
  getErrorMessage,
  getPasswordResetRequests,
  rejectPasswordResetRequest,
} from "../services/api";

const TABS = [
  { id: "pending", label: "รอตรวจสอบ" },
  { id: "approved", label: "รอตั้งรหัสใหม่" },
  { id: "completed", label: "เปลี่ยนแล้ว" },
  { id: "rejected", label: "ปฏิเสธ" },
];

const FIELDS = [
  { key: "email", label: "อีเมล" },
  { key: "first_name", label: "ชื่อ" },
  { key: "last_name", label: "นามสกุล" },
];

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

// แสดงลิงก์ที่ได้หลังอนุมัติ ใช้ตัวเดียวกับหน้าคำขอสร้างบัญชี
export default function ResetRequestsPanel({ onLink }) {
  const [tab, setTab] = useState("pending");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    getPasswordResetRequests(tab)
      .then((data) => !cancelled && setRows(data))
      .catch((err) => !cancelled && setError(getErrorMessage(err, "โหลดรายการไม่สำเร็จ")))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [tab, reloadKey]);

  const load = () => {
    setLoading(true);
    setError("");
    setReloadKey((k) => k + 1);
  };

  const changeTab = (id) => {
    if (id === tab) return;
    setRows([]);
    setTab(id);
    load();
  };

  const run = async (id, action) => {
    setBusyId(id);
    setError("");
    try {
      await action();
      load();
    } catch (err) {
      setError(getErrorMessage(err, "ดำเนินการไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  };

  const approve = (row) => {
    const mismatched = FIELDS.filter((f) => row.matches && !row.matches[f.key]).map((f) => f.label);
    if (mismatched.length && !window.confirm(`ข้อมูลไม่ตรง: ${mismatched.join(", ")}\nยืนยันอนุมัติ?`)) return;
    run(row.id, async () => onLink(await approvePasswordResetRequest(row.id)));
  };

  const reject = (row) => {
    const reason = window.prompt("เหตุผลที่ปฏิเสธ (ไม่บังคับ)");
    if (reason === null) return;
    run(row.id, () => rejectPasswordResetRequest(row.id, reason));
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => changeTab(t.id)}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
              tab === t.id ? "bg-white text-[#0C5CA8] shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">{error}</div>}

      {!loading && rows.length === 0 && (
        <div className="px-4 py-8 text-xs text-center text-slate-400 bg-white border border-slate-200 rounded-xl">ไม่มีรายการ</div>
      )}

      {rows.map((row) => {
        const busy = busyId === row.id;
        const allMatch = row.matches && FIELDS.every((f) => row.matches[f.key]);

        return (
          <div key={row.id} className="p-4 space-y-3 bg-white border border-slate-200 rounded-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-slate-800">
                  รหัสพนักงาน <span className="font-mono">{row.submitted.employee_id}</span>
                  {row.account && <span className="ml-2 text-xs font-normal text-slate-500">({row.account.role})</span>}
                </p>
                <p className="text-[11px] text-slate-500">ส่งคำขอ {formatDate(row.created_at)}</p>
              </div>
              {!row.account ? (
                <span className="px-2 py-1 text-[11px] font-bold text-red-700 bg-red-50 rounded-lg">ไม่พบบัญชีของรหัสนี้</span>
              ) : allMatch ? (
                <span className="px-2 py-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 rounded-lg">ข้อมูลตรงทั้งหมด</span>
              ) : (
                <span className="px-2 py-1 text-[11px] font-bold text-amber-700 bg-amber-50 rounded-lg">ข้อมูลไม่ตรงบางช่อง</span>
              )}
            </div>

            <table className="w-full text-xs">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1 w-24"></th>
                  <th className="py-1">ข้อมูลที่กรอกมา</th>
                  <th className="py-1">ข้อมูลในบัญชี</th>
                  <th className="py-1 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {FIELDS.map((f) => {
                  const ok = row.matches?.[f.key];
                  return (
                    <tr key={f.key} className="border-t border-slate-100">
                      <td className="py-1.5 text-slate-500">{f.label}</td>
                      <td className="py-1.5">{row.submitted[f.key]}</td>
                      <td className="py-1.5">{row.account ? row.account[f.key] : "-"}</td>
                      <td className="py-1.5">
                        {row.account &&
                          (ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-red-500" />)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {tab === "rejected" && row.reject_reason && (
              <p className="text-xs text-slate-500">เหตุผล: {row.reject_reason}</p>
            )}

            {tab === "pending" && (
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy || !row.account} onClick={() => approve(row)}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
                  <Check className="w-3.5 h-3.5" /> อนุมัติให้ตั้งรหัสใหม่
                </button>
                <button type="button" disabled={busy} onClick={() => reject(row)}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 cursor-pointer">
                  <X className="w-3.5 h-3.5" /> ปฏิเสธ
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
