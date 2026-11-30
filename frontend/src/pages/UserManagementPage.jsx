import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, RefreshCw, Trash2, X } from "lucide-react";
import Dropdown from "./Dropdown";
import EmptyState from "./EmptyState";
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
import ResetRequestsPanel from "./ResetRequestsPanel";
import UsersPanel from "./UsersPanel";

const TABS = [
  { id: "pending", label: "รออนุมัติ" },
  { id: "approved", label: "อนุมัติแล้ว" },
];

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

const SECTIONS = [
  { id: "users", label: "รายชื่อผู้ใช้", title: "จัดการผู้ใช้", desc: "จัดการบัญชีและสิทธิ์การเข้าใช้งานของผู้ใช้" },
  { id: "register", label: "คำขอสร้างบัญชี", title: "คำขอสร้างบัญชี", desc: "ตรวจสอบและอนุมัติคำขอเปิดบัญชีผู้ใช้ใหม่" },
  { id: "reset", label: "คำขอรีเซ็ตรหัสผ่าน", title: "คำขอรีเซ็ตรหัสผ่าน", desc: "ตรวจสอบและอนุมัติคำขอรีเซ็ตรหัสผ่าน" },
];

export default function UserManagementPage({ currentUser }) {
  const isMainAdmin = !!currentUser?.is_main_admin;
  // users = รายชื่อผู้ใช้, register = คำขอสร้างบัญชี, reset = คำขอรีเซ็ตรหัสผ่าน
  const [section, setSection] = useState("users");
  const current = SECTIONS.find((s) => s.id === section);
  // ชื่อ role ดึงจาก user_roles (name_th)
  const [roles, setRoles] = useState([]);

  useEffect(() => {
    getAllRoles().then(setRoles).catch(() => {});
  }, []);

  const roleLabel = (code) => roles.find((r) => r.name === code)?.name_th || code;
  const [panelKey, setPanelKey] = useState(0);
  const [tab, setTab] = useState("pending");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const setErrorStable = useCallback((msg) => setError(msg), []);
  // ลิงก์ล่าสุดที่สร้าง ให้แอดมินคัดลอกไปส่งให้ผู้ใช้
  const [link, setLink] = useState(null);
  const [copied, setCopied] = useState(false);
  // แอดมินแก้ตำแหน่งก่อนอนุมัติได้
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
    load();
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

  const approve = (row) =>
    run(row.id, async () => {
      const edit = edits[row.id] || {};
      showLink(await approveRegisterRequest(row.id, {
        role: edit.role && edit.role !== row.role ? edit.role : null,
      }));
    });

  const reject = (row) => {
    if (!window.confirm(`ปฏิเสธคำขอของ ${row.first_name} ${row.last_name}? คำขอจะถูกลบทิ้ง`)) return;
    run(row.id, () => rejectRegisterRequest(row.id));
  };

  const reissue = (row) => {
    if (!window.confirm("สร้างลิงก์ใหม่? ลิงก์เดิมจะใช้ไม่ได้")) return;
    run(row.id, async () => showLink(await reissueSetupLink(row.employee_id)));
  };

  // ลบบัญชีที่ยังไม่ได้ตั้งรหัสผ่าน (เช่น สร้างผิด) ลบแล้วกู้คืนไม่ได้
  const remove = (row) => {
    if (!window.confirm(`ยกเลิกบัญชีที่ยังไม่ยืนยันของ ${row.first_name} ${row.last_name} (${row.employee_id})?\nบัญชีจะถูกลบถาวร และลิงก์ตั้งรหัสผ่านจะใช้ไม่ได้`)) return;
    run(row.id, () => deleteUser(row.employee_id));
  };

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
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-800">{current.title}</h1>
          <p className="text-xs text-slate-500">{current.desc}</p>
        </div>
        <button
          type="button"
          onClick={() => (section === "register" ? load() : setPanelKey((k) => k + 1))}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${section === "register" && loading ? "animate-spin" : ""}`} /> รีเฟรช
        </button>
      </div>

      <div className="flex gap-2">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setSection(s.id);
              setError("");
            }}
            className={`px-4 py-2 text-xs font-bold rounded-xl border cursor-pointer ${
              section === s.id
                ? "bg-[#0C5CA8] text-white border-[#0C5CA8]"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {s.label}
          </button>
        ))}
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
        <p className="px-3 py-2 text-xs text-sky-800 bg-sky-50 border-l-4 border-sky-400 rounded-r-lg">อนุมัติแล้ว รอผู้ใช้ตั้งรหัสผ่านผ่านลิงก์เพื่อเปิดใช้งานบัญชี</p>
      )}

      {error && <div className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">{error}</div>}

      {link && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setLink(null)}>
        <div className="w-full max-w-xl p-5 space-y-3 bg-white shadow-xl rounded-2xl" onClick={(e) => e.stopPropagation()}>
          <p className="text-xs font-bold text-slate-700">
            <Link2 className="inline w-4 h-4 mr-1" />
            ลิงก์ตั้งรหัสผ่านของ {link.name} (รหัสพนักงาน: {link.userId}) ส่งให้ผู้ใช้ทางช่องทางที่ปลอดภัย
          </p>
          <div className="flex gap-2">
            <input readOnly value={link.url} onFocus={(e) => e.target.select()}
              className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono" />
            <button type="button" onClick={copyLink}
              className="flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-[#0C5CA8] rounded-lg hover:bg-[#0a4d8c] cursor-pointer">
              <Copy className="w-3.5 h-3.5" /> {copied ? "คัดลอกแล้ว" : "คัดลอก"}
            </button>
            <button type="button" onClick={() => setLink(null)}
              className="px-2 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="ปิด">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-slate-500">ลิงก์นี้แสดงครั้งเดียว ถ้าทำหายให้กด "สร้างลิงก์ใหม่"</p>
          <div className="flex justify-end">
            <button type="button" onClick={() => setLink(null)}
              className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer">ปิด</button>
          </div>
        </div>
        </div>
      )}

      {section === "users" ? (
        <UsersPanel key={panelKey} roles={roles} currentUser={currentUser} onLink={showLink} onError={setErrorStable} />
      ) : section === "reset" ? (
        <ResetRequestsPanel key={panelKey} onLink={showLink} />
      ) : (
      <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500 bg-slate-50">
            <tr>
              <th className="px-4 py-3">รหัสพนักงาน</th>
              <th className="px-4 py-3">ชื่อ - นามสกุล</th>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">ตำแหน่ง</th>
              <th className="px-4 py-3">{tab === "approved" ? "สร้างบัญชีเมื่อ" : "วันที่ขอ"}</th>
              <th className="px-4 py-3 text-right"></th>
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
                  <td className="px-4 py-3 font-mono">{row.employee_id}</td>
                  <td className="px-4 py-3">{row.first_name} {row.last_name}</td>
                  <td className="px-4 py-3">{row.email}</td>
                  <td className="px-4 py-3">
                    {tab === "pending" ? (
                      <Dropdown
                        value={edit.role ?? row.role}
                        onChange={(role) => setEdit(row.id, "role", role)}
                        options={roles
                          .filter((r) => isMainAdmin || r.name !== "admin" || r.name === row.role)
                          .map((r) => ({ value: r.name, label: r.name_th || r.name }))}
                        className="w-36 py-1.5"
                      />
                    ) : (
                      roleLabel(row.role)
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(row.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {tab === "pending" && (
                        <>
                          <button type="button" disabled={busy} onClick={() => approve(row)}
                            className="flex items-center gap-1 px-3 py-1.5 font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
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
                          className="flex items-center gap-1 px-3 py-1.5 font-bold text-[#0C5CA8] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 disabled:opacity-50 cursor-pointer">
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
      )}
    </div>
  );
}
