import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, RefreshCw, Trash2, X } from "lucide-react";
import Dropdown from "./Dropdown";
import EmptyState from "./EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import {
  approveRegisterRequest,
  deleteUser,
  getAllRoles,
  getErrorMessage,
  getRegisterRequests,
  getUsers,
  reissueSetupLink,
  rejectRegisterRequest,
} from "../services/api";
import { getParam, setParams } from "../services/route";
import ResetRequestsPanel from "./ResetRequestsPanel";
import UsersPanel from "./UsersPanel";

const TABS = [
  { id: "pending", label: "รออนุมัติ" },
  { id: "approved", label: "อนุมัติแล้ว" },
];

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

// ข้อความในป็อปอัพยืนยันแต่ละแบบ
const CONFIRM_TEXT = {
  approve: { tone: "primary", title: "อนุมัติคำขอสร้างบัญชี", message: "ระบบจะสร้างบัญชีและลิงก์ตั้งรหัสผ่าน", confirmLabel: "อนุมัติ" },
  reject: { tone: "danger", title: "ลบคำขอสร้างบัญชี", message: "คำขอนี้จะถูกลบออกจากระบบ", confirmLabel: "ลบคำขอ" },
  remove: { tone: "danger", title: "ยกเลิกบัญชีที่ยังไม่ยืนยัน", message: "บัญชีจะถูกลบถาวร และลิงก์เดิมจะใช้ไม่ได้", confirmLabel: "ยกเลิกบัญชี" },
  reissue: { tone: "primary", title: "สร้างลิงก์ตั้งรหัสผ่านใหม่", message: "ลิงก์เดิมจะใช้งานไม่ได้", confirmLabel: "สร้างลิงก์ใหม่" },
};

const SECTIONS = [
  { id: "users", label: "รายชื่อผู้ใช้", title: "จัดการผู้ใช้", desc: "ดู แก้ไข และกำหนดสิทธิ์การเข้าใช้งานของบัญชีผู้ใช้ทั้งหมดในระบบ" },
  { id: "register", label: "คำขอสร้างบัญชี", title: "คำขอสร้างบัญชี", desc: "ตรวจสอบ อนุมัติ หรือปฏิเสธคำขอเปิดบัญชีผู้ใช้ใหม่ พร้อมสร้างลิงก์ตั้งรหัสผ่าน" },
  { id: "reset", label: "คำขอรีเซ็ตรหัสผ่าน", title: "คำขอรีเซ็ตรหัสผ่าน", desc: "ตรวจสอบและอนุมัติคำขอรีเซ็ตรหัสผ่าน เพื่อส่งลิงก์ตั้งรหัสผ่านใหม่ให้ผู้ใช้" },
];

export default function UserManagementPage({ currentUser }) {
  const isSuperadmin = !!currentUser?.is_superadmin;
  // users = รายชื่อผู้ใช้, register = คำขอสร้างบัญชี, reset = คำขอรีเซ็ตรหัสผ่าน
  // แท็บย่อยอ่าน/เก็บใน URL (?section=...&tab=...) ค่าเริ่มต้นไม่ใส่ใน URL
  const [section, setSection] = useState(() => getParam("section", SECTIONS, "users"));
  const current = SECTIONS.find((s) => s.id === section);
  // ชื่อ role ดึงจาก user_roles (name_th)
  const [roles, setRoles] = useState([]);

  useEffect(() => {
    getAllRoles().then(setRoles).catch(() => {});
  }, []);

  const roleLabel = (code) => roles.find((r) => r.name === code)?.name_th || code;
  const [panelKey, setPanelKey] = useState(0);
  const [tab, setTab] = useState(() => (section === "register" ? getParam("tab", TABS, "pending") : "pending"));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const setErrorStable = useCallback((msg) => setError(msg), []);
  // ลิงก์ล่าสุดที่สร้าง ให้แอดมินคัดลอกไปส่งให้ผู้ใช้
  const [link, setLink] = useState(null);
  const [copied, setCopied] = useState(false);
  // แอดมินแก้แผนกก่อนอนุมัติได้
  const [edits, setEdits] = useState({});

  useEffect(() => {
    let cancelled = false;

    const fetchRows =
      tab === "approved"
        ? // ทุกบัญชีที่ยังไม่ได้ตั้งรหัสผ่าน (ทั้งจากคำขอและที่แอดมินสร้างเอง)
          getUsers().then((users) =>
            users
              .filter((u) => u.is_active && !u.has_password)
              .map((u) => ({ ...u, employee_id: u.id }))
          )
        : getRegisterRequests(tab);

    fetchRows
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

  const changeSection = (id) => {
    setSection(id);
    setError("");
    // แท็บของคำขอสร้างบัญชีจำไว้ ส่วนคำขอรีเซ็ตเริ่มที่รออนุมัติ
    setParams({ section: id === "users" ? null : id, tab: id === "register" && tab !== "pending" ? tab : null });
  };

  const showLink = (data) => {
    setCopied(false);
    setLink({ url: data.setup_url, userId: data.user.id, name: data.user.full_name });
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

  const approve = (row) => setConfirmDel({ kind: "approve", row });

  // ป็อปอัพยืนยัน { kind: "reject" | "remove" | "reissue", row }
  const [confirmDel, setConfirmDel] = useState(null);

  const reject = (row) => setConfirmDel({ kind: "reject", row });
  const reissue = (row) => setConfirmDel({ kind: "reissue", row });

  const submitDelete = async () => {
    const { kind, row } = confirmDel;
    await run(row.id, async () => {
      if (kind === "approve") {
        const role = edits[row.id]?.role;
        showLink(await approveRegisterRequest(row.id, { role: role && role !== row.role ? role : null }));
      } else if (kind === "reject") await rejectRegisterRequest(row.id);
      else if (kind === "remove") await deleteUser(row.employee_id);
      else showLink(await reissueSetupLink(row.employee_id));
    });
    setConfirmDel(null);
  };

  // ลบบัญชีที่ยังไม่ได้ตั้งรหัสผ่าน (เช่น สร้างผิด) ลบแล้วกู้คืนไม่ได้
  const remove = (row) => setConfirmDel({ kind: "remove", row });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      window.prompt("คัดลอกลิงก์นี้", link.url);
    }
  };

  const setEdit = (id, key, value) =>
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));

  return (
    <div className="p-3.5 md:p-6 space-y-4 page-fit">
      <div>
        <h1 className="text-[21px] font-bold text-slate-800">{current.title}</h1>
        <p className="text-[13.5px] text-slate-500">{current.desc}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => changeSection(s.id)}
            className={`px-4 py-2.5 text-sm font-bold rounded-xl border cursor-pointer ${
              section === s.id
                ? "bg-[#0C5CA8] text-[#ffffff] border-[#0C5CA8]"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {s.label}
          </button>
        ))}
        {/* ปุ่มรีเฟรชอยู่แถวเดียวกับแท็บ ชิดขวา */}
        <button
          type="button"
          onClick={() => (section === "register" ? load() : setPanelKey((k) => k + 1))}
          className="ml-auto refresh-button"
        >
          <RefreshCw className={`w-4 h-4 ${section === "register" && loading ? "animate-spin" : ""}`} /> รีเฟรช
        </button>
      </div>

      {section === "register" && (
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
      )}

      {section === "register" && tab === "approved" && (
        <p className="px-3 py-2 text-xs text-[#0C5CA8] bg-blue-50 border-l-4 border-[#0C5CA8] rounded-r-lg">อนุมัติแล้ว รอผู้ใช้ตั้งรหัสผ่านผ่านลิงก์เพื่อเปิดใช้งานบัญชี</p>
      )}

      {error && <div className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">{error}</div>}

      {link && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm" onClick={() => setLink(null)}>
        <div role="dialog" aria-modal="true" className="w-full max-w-md p-5 bg-white shadow-2xl rounded-2xl" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-center w-10 h-10 mx-auto mb-2.5 rounded-full bg-emerald-50 text-emerald-600">
            <Link2 className="w-5 h-5" />
          </div>
          <h2 className="text-base font-bold text-center text-slate-800">สร้างลิงก์ตั้งรหัสผ่านแล้ว</h2>
          <p className="mt-1 text-sm text-center text-slate-500">คัดลอกลิงก์และส่งให้ผู้ใช้ ลิงก์ใช้ได้ครั้งเดียว</p>
          <div className="flex items-center justify-between px-4 py-3 mt-4 text-sm border rounded-xl bg-slate-50 border-slate-200">
            <span className="font-semibold text-slate-800">{link.name}</span>
            <span className="font-mono text-xs text-slate-500">{link.userId}</span>
          </div>
          <div className="flex gap-2 mt-2">
            <input readOnly value={link.url} onFocus={(e) => e.target.select()}
              className="flex-1 min-w-0 px-3 py-2 font-mono text-xs bg-white border rounded-xl border-slate-200" />
            <button type="button" onClick={copyLink}
              className={`flex items-center gap-1 px-3 py-2 text-xs font-bold text-[#ffffff] rounded-xl cursor-pointer ${copied ? "bg-emerald-600" : "bg-[#0C5CA8] hover:bg-[#0a4d8c]"}`}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "คัดลอกแล้ว" : "คัดลอก"}
            </button>
          </div>
          <p className="mt-2 text-xs text-center text-slate-400">ลิงก์จะแสดงครั้งนี้เท่านั้น หากทำหายให้สร้างใหม่</p>
          <button type="button" onClick={() => setLink(null)}
            className="w-full py-2 mt-4 text-sm font-bold border rounded-xl border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer">ปิด</button>
        </div>
        </div>
      )}

      {section === "users" ? (
        <UsersPanel key={panelKey} roles={roles} currentUser={currentUser} onLink={showLink} onError={setErrorStable} />
      ) : section === "reset" ? (
        <ResetRequestsPanel key={panelKey} onLink={showLink} />
      ) : (
      <div className="table-card">
      <div className="table-scroll">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500 bg-slate-50">
            <tr>
              <th className="px-3 py-2">รหัสพนักงาน</th>
              <th className="px-3 py-2">ชื่อ - นามสกุล</th>
              <th className="px-3 py-2">อีเมล</th>
              <th className="px-3 py-2">แผนก</th>
              <th className="px-3 py-2">{tab === "approved" ? "สร้างบัญชีเมื่อ" : "วันที่ขอ"}</th>
              <th className="px-3 py-2 text-right"></th>
            </tr>
          </thead>
          <tbody>
            {!loading && rows.length === 0 && (
              <tr><td colSpan={8}>
                <EmptyState
                  title={tab === "pending" ? "ไม่มีคำขอสร้างบัญชีที่รออนุมัติ" : "ยังไม่มีคำขอที่อนุมัติแล้ว"}
                  desc={tab === "pending" ? "เมื่อมีผู้ส่งคำขอเข้ามา รายการจะแสดงที่นี่" : "คำขอที่อนุมัติแล้วจะแสดงที่นี่"}
                />
              </td></tr>
            )}
            {rows.map((row) => {
              const edit = edits[row.id] || {};
              const busy = busyId === row.id;
              return (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-mono">{row.employee_id}</td>
                  <td className="px-3 py-2">{row.first_name} {row.last_name}</td>
                  <td className="px-3 py-2">{row.email}</td>
                  <td className="px-3 py-2">
                    {tab === "pending" ? (
                      <Dropdown
                        value={edit.role ?? row.role}
                        onChange={(role) => setEdit(row.id, "role", role)}
                        options={roles
                          .filter((r) => r.name !== "superadmin")
                          .filter((r) => isSuperadmin || r.name !== "admin" || r.name === row.role)
                          .map((r) => ({ value: r.name, label: r.name_th || r.name }))}
                        className="w-36 py-1.5"
                      />
                    ) : (
                      roleLabel(row.role)
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{formatDate(row.created_at)}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-2">
                      {tab === "pending" && (
                        <>
                          <button type="button" disabled={busy} onClick={() => approve(row)}
                            className="flex items-center gap-1 px-3 py-1.5 font-bold text-[#ffffff] bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
                            <Check className="w-3.5 h-3.5" /> อนุมัติ
                          </button>
                          <button type="button" disabled={busy} onClick={() => reject(row)}
                            className="flex items-center gap-1 px-3 py-1.5 font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 cursor-pointer">
                            <X className="w-3.5 h-3.5" /> ปฏิเสธ
                          </button>
                        </>
                      )}
                      {tab === "approved" && (
                        <button type="button" disabled={busy} onClick={() => reissue(row)}
                          className="flex items-center gap-1 px-3 py-1.5 font-bold text-[#0C5CA8] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 cursor-pointer">
                          <Link2 className="w-3.5 h-3.5" /> สร้างลิงก์ใหม่
                        </button>
                      )}
                      {tab === "approved" && (
                        <button type="button" disabled={busy} onClick={() => remove(row)}
                          className="flex items-center gap-1 px-3 py-1.5 font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" /> ยกเลิกบัญชี
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-footer">{loading ? "" : `แสดง ${rows.length} จาก ${rows.length} รายการ`}</div>
      </div>
      )}

      {confirmDel && (
        <ConfirmDialog
          open
          {...CONFIRM_TEXT[confirmDel.kind]}
          busy={busyId === confirmDel.row.id}
          onConfirm={submitDelete}
          onCancel={() => setConfirmDel(null)}
        >
          <div className="flex items-center justify-between px-4 py-3 text-sm border rounded-xl bg-slate-50 border-slate-200">
            <span className="font-semibold text-slate-800">{confirmDel.row.first_name} {confirmDel.row.last_name}</span>
            <span className="font-mono text-xs text-slate-500">{confirmDel.row.employee_id}</span>
          </div>
          {confirmDel.kind === "approve" && (
            <div className="flex items-center justify-between px-4 py-2.5 mt-2 text-sm border rounded-xl bg-slate-50 border-slate-200">
              <span className="text-slate-500">แผนก</span>
              <span className="font-semibold text-[#0C5CA8]">{roleLabel(edits[confirmDel.row.id]?.role ?? confirmDel.row.role)}</span>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
