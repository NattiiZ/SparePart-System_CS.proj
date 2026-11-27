import { useEffect, useMemo, useState } from "react";
import { Crown, Power, Search, ShieldPlus, UserPlus, X } from "lucide-react";
import { createUser, getErrorMessage, getUsers, updateUser } from "../services/api";

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

const EMPTY_FORM = { employeeId: "", firstName: "", lastName: "", email: "", role: "" };

// สถานะบัญชี: ระงับ > รอยืนยัน (ยังไม่ได้ตั้งรหัสผ่าน) > ใช้งาน
const STATUS = {
  active: { label: "ใช้งาน", cls: "text-emerald-700 bg-emerald-50" },
  pending: { label: "รอยืนยัน", cls: "text-amber-700 bg-amber-50" },
  suspended: { label: "ระงับ", cls: "text-red-700 bg-red-50" },
};
const statusOf = (u) => (!u.is_active ? "suspended" : u.has_password ? "active" : "pending");

// รายการผู้ใช้ทั้งหมด: ระงับ/ปลดระงับ เปลี่ยนแผนก สร้างบัญชี
// แอดมินหลัก: ปิด/เปลี่ยนแผนกไม่ได้ และเป็นคนเดียวที่สร้าง/จัดการแอดมินคนอื่นได้
export default function UsersPanel({ roles, currentUser, onLink, onError }) {
  const isMainAdmin = !!currentUser?.is_main_admin;
  // null = ปิดฟอร์ม, "user" = สร้างผู้ใช้ทั่วไป, "admin" = สร้างแอดมิน (เฉพาะแอดมินหลัก)
  const [formMode, setFormMode] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    getUsers()
      .then((data) => !cancelled && setUsers(data))
      .catch((err) => !cancelled && onError(getErrorMessage(err, "โหลดรายชื่อผู้ใช้ไม่สำเร็จ")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [onError]);

  const roleLabel = (code) => roles.find((r) => r.name === code)?.name_th || code;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== "all" && statusOf(u) !== statusFilter) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return [u.id, u.full_name, u.email].some((v) => v?.toLowerCase().includes(q));
    });
  }, [users, query, statusFilter, roleFilter]);

  const counts = useMemo(
    () => ({ all: users.length, active: users.filter((u) => statusOf(u) === "active").length }),
    [users]
  );

  const run = async (id, action) => {
    setBusyId(id);
    onError("");
    try {
      await action();
    } catch (err) {
      onError(getErrorMessage(err, "ดำเนินการไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  };

  // role ที่เลือกได้: แอดมินทั่วไปเลือก admin ไม่ได้
  const selectableRoles = (current) =>
    roles.filter((r) => isMainAdmin || r.name !== "admin" || r.name === current);

  // ห้ามแตะ: แอดมินหลัก, บัญชีตัวเอง, แอดมินคนอื่น (ถ้าไม่ใช่แอดมินหลัก)
  const lockReason = (u) => {
    if (u.is_main_admin) return "แอดมินหลักระงับหรือเปลี่ยนแผนกไม่ได้";
    if (u.id === currentUser?.id) return "จัดการบัญชีของตัวเองไม่ได้";
    if (u.role === "admin" && !isMainAdmin) return "เฉพาะแอดมินหลักเท่านั้นที่จัดการแอดมินได้";
    return "";
  };

  const submitCreate = async (e) => {
    e.preventDefault();
    onError("");
    if (!/^[0-9]{8,10}$/.test(form.employeeId.trim())) return onError("รหัสพนักงานต้องเป็นตัวเลข 8-10 หลัก");
    if (!form.firstName.trim() || !form.lastName.trim()) return onError("กรุณากรอกชื่อและนามสกุล");
    if (!form.email.trim()) return onError("กรุณากรอกอีเมล");
    const role = formMode === "admin" ? "admin" : form.role;
    if (!role) return onError("กรุณาเลือกแผนก");
    setSaving(true);
    try {
      const data = await createUser({ ...form, role });
      onLink(data);
      setForm(EMPTY_FORM);
      setFormMode(null);
      setUsers(await getUsers());
    } catch (err) {
      onError(getErrorMessage(err, "สร้างบัญชีไม่สำเร็จ"));
    } finally {
      setSaving(false);
    }
  };

  const openForm = (mode) => {
    setForm(EMPTY_FORM);
    setFormMode((m) => (m === mode ? null : mode));
  };

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const replace = (updated) => setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));

  const toggleActive = (u) => {
    const msg = u.is_active
      ? `ระงับบัญชี ${u.full_name}? ผู้ใช้จะถูกออกจากระบบทันทีและเข้าสู่ระบบไม่ได้`
      : `ปลดระงับบัญชี ${u.full_name}? ผู้ใช้จะกลับมาเข้าสู่ระบบได้`;
    if (!window.confirm(msg)) return;
    run(u.id, async () => replace(await updateUser(u.id, { is_active: !u.is_active })));
  };

  const changeRole = (u, role) => {
    if (role === u.role) return;
    if (!window.confirm(`เปลี่ยนแผนกของ ${u.full_name} เป็น ${roleLabel(role)}?`)) return;
    run(u.id, async () => replace(await updateUser(u.id, { role })));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute w-3.5 h-3.5 text-slate-400 left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหารหัส / ชื่อ / อีเมล"
            className="py-2 pr-3 text-xs bg-white border border-slate-200 rounded-xl pl-8 w-64"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl">
          <option value="all">ทุกสถานะ</option>
          {Object.entries(STATUS).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl">
          <option value="all">ทุกแผนก</option>
          {roles.map((r) => <option key={r.id} value={r.name}>{r.name_th}</option>)}
        </select>
        <span className="ml-auto text-xs text-slate-500">
          ใช้งาน {counts.active} / ทั้งหมด {counts.all} บัญชี
        </span>
        <button type="button" onClick={() => openForm("user")}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#0C5CA8] rounded-xl hover:bg-[#0a4d8c] cursor-pointer">
          <UserPlus className="w-3.5 h-3.5" /> สร้างผู้ใช้
        </button>
        {isMainAdmin && (
          <button type="button" onClick={() => openForm("admin")}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-amber-600 rounded-xl hover:bg-amber-700 cursor-pointer">
            <ShieldPlus className="w-3.5 h-3.5" /> สร้างแอดมิน
          </button>
        )}
      </div>

      {formMode && (
        <form onSubmit={submitCreate} className="p-4 space-y-3 bg-white border border-slate-200 rounded-xl">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-700">
              {formMode === "admin" ? "สร้างบัญชีแอดมิน" : "สร้างบัญชีผู้ใช้"} (ได้ลิงก์ตั้งรหัสผ่านไปส่งให้ผู้ใช้)
            </p>
            <button type="button" onClick={() => setFormMode(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="ปิด">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className={`grid grid-cols-1 gap-2 ${formMode === "admin" ? "sm:grid-cols-4" : "sm:grid-cols-5"}`}>
            <input value={form.employeeId} onChange={setField("employeeId")} placeholder="รหัสพนักงาน"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input value={form.firstName} onChange={setField("firstName")} placeholder="ชื่อ"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input value={form.lastName} onChange={setField("lastName")} placeholder="นามสกุล"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input type="email" value={form.email} onChange={setField("email")} placeholder="อีเมล"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            {formMode === "user" && (
              <select value={form.role} onChange={setField("role")} className="px-3 py-2 text-xs border border-slate-200 rounded-lg">
                <option value="">เลือกแผนก</option>
                {roles.filter((r) => r.name !== "admin").map((r) => <option key={r.id} value={r.name}>{r.name_th}</option>)}
              </select>
            )}
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={saving}
              className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
              {saving ? "กำลังสร้าง..." : formMode === "admin" ? "สร้างแอดมิน" : "สร้างผู้ใช้"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500 bg-slate-50">
            <tr>
              <th className="px-4 py-3">รหัสพนักงาน</th>
              <th className="px-4 py-3">ชื่อ - นามสกุล</th>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">แผนก</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3">สร้างเมื่อ</th>
              <th className="px-4 py-3 text-right"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">กำลังโหลด...</td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">ไม่พบผู้ใช้</td></tr>
            )}
            {filtered.map((u) => {
              const busy = busyId === u.id;
              const locked = lockReason(u);
              return (
                <tr key={u.id} className={`border-t border-slate-100 ${u.is_active ? "" : "bg-slate-50 text-slate-400"}`}>
                  <td className="px-4 py-3 font-mono">{u.id}</td>
                  <td className="px-4 py-3">
                    {u.full_name}
                    {u.is_main_admin && (
                      <span className="inline-flex items-center gap-0.5 ml-1.5 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 rounded-full">
                        <Crown className="w-3 h-3" />
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">
                    <select value={u.role} disabled={busy || !!locked} title={locked} onChange={(e) => changeRole(u, e.target.value)}
                      className="px-2 py-1 bg-white border border-slate-200 rounded-lg">
                      {selectableRoles(u.role).map((r) => <option key={r.id} value={r.name}>{r.name_th}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 font-bold rounded-full ${STATUS[statusOf(u)].cls}`}>
                      {STATUS[statusOf(u)].label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(u.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button type="button" disabled={busy || !!locked} title={locked} onClick={() => toggleActive(u)}
                        className={`flex items-center justify-center w-24 gap-1 px-3 py-1.5 font-bold rounded-lg border disabled:opacity-50 cursor-pointer ${
                          u.is_active
                            ? "text-red-600 bg-red-50 border-red-200 hover:bg-red-100"
                            : "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                        }`}>
                        <Power className="w-3.5 h-3.5" /> {u.is_active ? "ระงับ" : "ปลดระงับ"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
