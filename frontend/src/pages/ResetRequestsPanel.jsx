import { useEffect, useState } from "react";
import { Check, CheckCircle2, ChevronDown, KeyRound, Link2, X, XCircle } from "lucide-react";
import EmptyState from "./EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import {
  approvePasswordResetRequest,
  getErrorMessage,
  getPasswordResetRequests,
  reissueSetupLink,
  rejectPasswordResetRequest,
} from "../services/api";
import { getParam, setParams } from "../services/route";

// ข้อความในป็อปอัพยืนยันแต่ละแบบ
const CONFIRM_TEXT = {
  approve: { tone: "primary", title: "อนุมัติคำขอรีเซ็ตรหัสผ่าน", message: "ระบบจะสร้างลิงก์ตั้งรหัสผ่านใหม่", confirmLabel: "อนุมัติ" },
  approveMismatch: { tone: "danger", title: "อนุมัติทั้งที่ข้อมูลไม่ตรง", confirmLabel: "อนุมัติ" },
  reject: { tone: "danger", title: "ลบคำขอรีเซ็ตรหัสผ่าน", message: "คำขอนี้จะถูกลบออกจากระบบ", confirmLabel: "ลบคำขอ" },
  reissue: { tone: "primary", title: "สร้างลิงก์ตั้งรหัสผ่านใหม่", message: "ลิงก์เดิมจะใช้งานไม่ได้", confirmLabel: "สร้างลิงก์ใหม่" },
};

const TABS = [
  { id: "pending", label: "รออนุมัติ" },
  { id: "approved", label: "อนุมัติแล้ว" },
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
  // แท็บอ่าน/เก็บใน URL (?tab=approved)
  const [tab, setTab] = useState(() => getParam("tab", TABS, "pending"));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  // คำขอที่กดขยายดูรายละเอียด
  const [expanded, setExpanded] = useState(() => new Set());
  const toggle = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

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
    setParams({ tab: id === "pending" ? null : id });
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

  // ป็อปอัพยืนยัน { kind: "approve" | "reject" | "reissue", row, mismatched? }
  const [confirmDel, setConfirmDel] = useState(null);

  // ข้อมูลตรงทุกช่อง อนุมัติได้เลย ถ้าไม่ตรงต้องยืนยันก่อน
  const approve = (row) => {
    const mismatched = FIELDS.filter((f) => row.matches && !row.matches[f.key]).map((f) => f.label);
    setConfirmDel({ kind: mismatched.length ? "approveMismatch" : "approve", row, mismatched });
  };

  const reject = (row) => setConfirmDel({ kind: "reject", row });

  // ลิงก์หาย: ออกลิงก์ใหม่ ลิงก์เดิมจะใช้ไม่ได้
  const reissue = (row) => setConfirmDel({ kind: "reissue", row });

  const submitDelete = async () => {
    const { kind, row } = confirmDel;
    await run(row.id, async () => {
      if (kind === "reject") await rejectPasswordResetRequest(row.id);
      else if (kind === "approve" || kind === "approveMismatch") onLink(await approvePasswordResetRequest(row.id));
      else onLink(await reissueSetupLink(row.submitted.employee_id));
    });
    setConfirmDel(null);
  };

  return (
    <div className="space-y-4 fit-grow">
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

      {tab === "approved" && (
        <p className="px-3 py-2 text-xs text-[#0C5CA8] bg-blue-50 border-l-4 border-[#0C5CA8] rounded-r-lg">อนุมัติแล้ว รอผู้ใช้ตั้งรหัสผ่านใหม่ผ่านลิงก์</p>
      )}

      {error && <div className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">{error}</div>}

      {!loading && rows.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            icon={KeyRound}
            title={tab === "pending" ? "ไม่มีคำขอรีเซ็ตรหัสผ่านที่รออนุมัติ" : "ยังไม่มีคำขอที่อนุมัติแล้ว"}
            desc={tab === "pending" ? "เมื่อมีผู้ขอรีเซ็ตรหัสผ่าน รายการจะแสดงที่นี่" : "คำขอที่อนุมัติแล้วจะแสดงที่นี่"}
          />
        </div>
      )}

      <div className="fit-list space-y-3">
      {rows.map((row) => {
        const busy = busyId === row.id;
        const allMatch = row.matches && FIELDS.every((f) => row.matches[f.key]);
        // แท็บอนุมัติแล้ว แสดงแบบย่ออย่างเดียว ไม่ต้องขยาย
        const expandable = tab === "pending";
        const open = expandable && expanded.has(row.id);
        const badge = !expandable
          ? null
          : !row.account
          ? { label: "ไม่พบบัญชี", cls: "text-red-700 bg-red-50" }
          : allMatch
            ? { label: "ข้อมูลตรงทั้งหมด", cls: "text-emerald-700 bg-emerald-50" }
            : { label: "ข้อมูลไม่ตรงบางช่อง", cls: "text-amber-700 bg-amber-50" };

        return (
          <div key={row.id} className="overflow-hidden bg-white border border-slate-200 rounded-xl">
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <button type="button" onClick={() => expandable && toggle(row.id)} aria-expanded={expandable ? open : undefined}
                className={`flex flex-wrap items-center flex-1 min-w-[220px] gap-3 text-left ${expandable ? "cursor-pointer" : "cursor-default"}`}>
                {expandable && <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />}
                <div className="min-w-0">
                  <p className="text-sm truncate text-slate-800">
                    <span className="font-mono font-bold">{row.submitted.employee_id}</span>
                    <span className="ml-2">{row.submitted.first_name} {row.submitted.last_name}</span>
                  </p>
                  <p className="text-[11px] text-slate-400">ส่งคำขอ {formatDate(row.created_at)}</p>
                </div>
                {badge && <span className={`shrink-0 px-2 py-0.5 text-[11px] font-bold rounded-full ${badge.cls}`}>{badge.label}</span>}
              </button>

              <div className="flex justify-end gap-2 ml-auto shrink-0">
                {tab === "pending" && (
                  <>
                    <button type="button" disabled={busy || !row.account} onClick={() => approve(row)}
                      className="flex items-center justify-center w-20 gap-1 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer">
                      <Check className="w-3.5 h-3.5" /> อนุมัติ
                    </button>
                    <button type="button" disabled={busy} onClick={() => reject(row)}
                      className="flex items-center justify-center w-20 gap-1 py-1.5 text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 cursor-pointer">
                      <X className="w-3.5 h-3.5" /> ปฏิเสธ
                    </button>
                  </>
                )}
                {tab === "approved" && (
                  <button type="button" disabled={busy} onClick={() => reissue(row)}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#0C5CA8] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 cursor-pointer">
                    <Link2 className="w-3.5 h-3.5" /> สร้างลิงก์ใหม่
                  </button>
                )}
              </div>
            </div>

            {open && (
              <div className="px-4 pt-1 pb-4 border-t border-slate-100 bg-slate-50/60">
                <table className="w-full text-xs table-fixed">
                  <thead className="text-left text-slate-500">
                    <tr>
                      <th className="py-2 font-medium w-24">ข้อมูล</th>
                      <th className="py-2 font-medium">ที่กรอกมา</th>
                      <th className="py-2 font-medium">ในบัญชี</th>
                      <th className="py-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {FIELDS.map((f) => {
                      const ok = row.matches?.[f.key];
                      return (
                        <tr key={f.key} className="border-t border-slate-200/70">
                          <td className="py-2 text-slate-500">{f.label}</td>
                          <td className="py-2 truncate">{row.submitted[f.key]}</td>
                          <td className="py-2 truncate">{row.account ? row.account[f.key] : "-"}</td>
                          <td className="py-2">
                            {row.account &&
                              (ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-red-500" />)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}

      </div>

      {!loading && <div className="table-footer list-footer">แสดง {rows.length} จาก {rows.length} รายการ</div>}

      {confirmDel && (
        <ConfirmDialog
          open
          {...CONFIRM_TEXT[confirmDel.kind]}
          message={confirmDel.kind === "approveMismatch"
            ? `ข้อมูลไม่ตรงกับบัญชี: ${confirmDel.mismatched.join(", ")}`
            : CONFIRM_TEXT[confirmDel.kind].message}
          busy={busyId === confirmDel.row.id}
          onConfirm={submitDelete}
          onCancel={() => setConfirmDel(null)}
        >
          <div className="flex items-center justify-between px-4 py-3 text-sm border rounded-xl bg-slate-50 border-slate-200">
            <span className="font-semibold text-slate-800">{confirmDel.row.submitted.first_name} {confirmDel.row.submitted.last_name}</span>
            <span className="font-mono text-xs text-slate-500">{confirmDel.row.submitted.employee_id}</span>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
