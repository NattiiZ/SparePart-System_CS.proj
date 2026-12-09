import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Crown, Search, ShieldAlert, UserPlus, X } from "lucide-react";
import Dropdown from "./Dropdown";
import ConfirmDialog from "./ConfirmDialog";
import { MAX_NAME, createUser, getErrorMessage, getUsers, isAdminRole, isValidEmail, updateUser } from "../services/api";
import LoadingCenter from "./LoadingCenter";

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

const EMPTY_FORM = { employeeId: "", firstName: "", lastName: "", email: "", role: "" };

// สถานะบัญชี: ปิดใช้งาน > รอยืนยัน (ยังไม่ได้ตั้งรหัสผ่าน) > ใช้งาน
const STATUS = {
  active: { label: "ใช้งาน", cls: "text-emerald-700 bg-emerald-50" },
  pending: { label: "รอยืนยัน", cls: "text-amber-700 bg-amber-50" },
  suspended: { label: "ปิดใช้งาน", cls: "text-red-700 bg-red-50" },
};
const statusOf = (u) => (!u.is_active ? "suspended" : u.has_password ? "active" : "pending");

// รายการผู้ใช้ทั้งหมด: เปิด/ปิดใช้งาน เปลี่ยนแผนก สร้างบัญชี
// superadmin: ปิด/เปลี่ยนแผนกไม่ได้ และเป็นคนเดียวที่สร้าง/จัดการแอดมินคนอื่นได้
export default function UsersPanel({ roles, currentUser, onLink, onError }) {
  const isSuperadmin = !!currentUser?.is_superadmin;
  // เปิด/ปิดฟอร์มสร้างบัญชี (ตำแหน่งแอดมินเลือกได้เฉพาะ superadmin)
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  // แผนกที่เลือกไว้แต่ยังไม่กดยืนยัน { [userId]: role }
  const [pendingRoles, setPendingRoles] = useState({});
  // ป็อปอัพยืนยัน { type: "toggle" | "role", user }
  const [dialog, setDialog] = useState(null);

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

  // role ที่เลือกได้: เลือก superadmin ไม่ได้ (สร้างจากเซิร์ฟเวอร์เท่านั้น) แอดมินทั่วไปเลือก admin ไม่ได้
  const selectableRoles = (current) =>
    roles.filter((r) => r.name === current || (r.name !== "superadmin" && (isSuperadmin || r.name !== "admin")));

  // ห้ามแตะ: บัญชีตัวเอง, superadmin, แอดมินคนอื่น (ถ้าไม่ใช่ superadmin)
  const lockReason = (u) => {
    if (u.id === currentUser?.id) return "จัดการบัญชีของตัวเองไม่ได้";
    if (u.is_superadmin) return "ไม่สามารถจัดการบัญชีนี้ได้";
    if (u.role === "admin" && !isSuperadmin) return "คุณไม่มีสิทธิ์จัดการบัญชีแอดมิน";
    return "";
  };

  const submitCreate = async (e) => {
    e.preventDefault();
    onError("");
    if (!/^[0-9]{8}$/.test(form.employeeId.trim())) return onError("รหัสพนักงานต้องเป็นตัวเลข 8 หลัก");
    if (!form.firstName.trim() || !form.lastName.trim()) return onError("กรุณาระบุชื่อและนามสกุล");
    if (!form.email.trim()) return onError("กรุณาระบุอีเมล");
    if (!isValidEmail(form.email.trim())) return onError("รูปแบบอีเมลไม่ถูกต้อง");
    const { role } = form;
    if (!role) return onError("กรุณาเลือกแผนก");
    setSaving(true);
    try {
      const data = await createUser({ ...form, role });
      onLink(data);
      setForm(EMPTY_FORM);
      setFormOpen(false);
      setUsers(await getUsers());
    } catch (err) {
      onError(getErrorMessage(err, "สร้างบัญชีไม่สำเร็จ"));
    } finally {
      setSaving(false);
    }
  };

  const toggleForm = () => {
    setForm(EMPTY_FORM);
    setFormOpen((o) => !o);
  };

  // ตำแหน่งที่สร้างได้: ตำแหน่งทั่วไปทั้งหมด และแอดมิน (เฉพาะ superadmin) ไว้ท้ายสุด
  const creatableRoles = [
    ...roles.filter((r) => !isAdminRole(r.name)),
    ...(isSuperadmin ? roles.filter((r) => r.name === "admin") : []),
  ];
  const creatingAdmin = form.role === "admin";

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const replace = (updated) => setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));

  const toggleActive = (u) => setDialog({ type: "toggle", user: u });

  // เลือกแผนกใหม่ก่อน แล้วกดยืนยันถึงจะบันทึก
  const pickRole = (u, role) =>
    setPendingRoles((p) => {
      const next = { ...p };
      if (role === u.role) delete next[u.id];
      else next[u.id] = role;
      return next;
    });

  const cancelRole = (u) => pickRole(u, u.role);

  const confirmRole = (u) => pendingRoles[u.id] && setDialog({ type: "role", user: u });

  // กดยืนยันในป็อปอัพ
  const submitDialog = async () => {
    const u = dialog.user;
    if (dialog.type === "toggle") {
      await run(u.id, async () => replace(await updateUser(u.id, { is_active: !u.is_active })));
    } else {
      const role = pendingRoles[u.id];
      await run(u.id, async () => {
        replace(await updateUser(u.id, { role }));
        cancelRole(u);
      });
    }
    setDialog(null);
  };

  const roleOptions = (list) => list.map((r) => ({ value: r.name, label: r.name_th || r.name }));

  return (
    <div className="space-y-3 fit-grow">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto">
          <Search className="absolute w-3.5 h-3.5 text-slate-400 left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหารหัส / ชื่อ / อีเมล"
            className="py-2 pr-3 text-xs bg-white border border-slate-200 rounded-xl pl-8 w-full sm:w-64"
          />
        </div>
        <Dropdown
          value={statusFilter}
          onChange={setStatusFilter}
          options={[{ value: "all", label: "ทุกสถานะ" }, ...Object.entries(STATUS).map(([id, s]) => ({ value: id, label: s.label }))]}
          className="w-32"
        />
        <Dropdown
          value={roleFilter}
          onChange={setRoleFilter}
          options={[{ value: "all", label: "ทุกแผนก" }, ...roleOptions(roles)]}
          className="w-40"
        />
        <span className="ml-auto text-xs text-slate-500">
          ใช้งาน {counts.active} บัญชี
        </span>
        <button type="button" onClick={toggleForm}
          className="flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold text-[#ffffff] bg-[#0C5CA8] rounded-xl hover:bg-[#0a4d8c] cursor-pointer">
          <UserPlus className="w-4 h-4" /> สร้างผู้ใช้
        </button>
      </div>

      {formOpen && (
        <form onSubmit={submitCreate} className="p-4 space-y-3 bg-white border border-slate-200 rounded-xl">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-700">
              สร้างบัญชีผู้ใช้ (ได้ลิงก์ตั้งรหัสผ่านไปส่งให้ผู้ใช้)
            </p>
            <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="ปิด">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className={"grid grid-cols-1 gap-2 sm:grid-cols-5"}>
            <input value={form.employeeId} placeholder="รหัสพนักงาน (ตัวเลข 8 หลัก)" inputMode="numeric" maxLength={8}
              onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value.replace(/[^0-9]/g, "") }))}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input value={form.firstName} onChange={setField("firstName")} placeholder="ชื่อ" maxLength={MAX_NAME}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input value={form.lastName} onChange={setField("lastName")} placeholder="นามสกุล" maxLength={MAX_NAME}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input type="email" value={form.email} onChange={setField("email")} placeholder="อีเมล"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <Dropdown
              value={form.role}
              onChange={(role) => setForm((f) => ({ ...f, role }))}
              options={roleOptions(creatableRoles)}
              placeholder="เลือกแผนก"
              highlight={creatingAdmin}
              className="w-full"
            />
          </div>
          {creatingAdmin && (
            <p className="flex items-center gap-1.5 px-3 py-2 text-xs text-amber-800 border border-amber-200 rounded-lg bg-amber-50">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              บัญชีแอดมินจัดการผู้ใช้และอนุมัติคำขอต่าง ๆ ได้ ตรวจสอบให้แน่ใจก่อนสร้าง
            </p>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={saving}
              className="px-4 py-2 text-xs font-bold text-[#ffffff] bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
              {saving ? "กำลังสร้าง..." : creatingAdmin ? "สร้างแอดมิน" : "สร้างผู้ใช้"}
            </button>
          </div>
        </form>
      )}

      <div className="table-card">
      <div className="table-scroll">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500 bg-slate-50">
            <tr>
              <th className="px-3 py-2">รหัสพนักงาน</th>
              <th className="px-3 py-2">ชื่อ - นามสกุล</th>
              <th className="px-3 py-2">อีเมล</th>
              <th className="px-3 py-2">แผนก</th>
              <th className="px-3 py-2">สถานะ</th>
              <th className="px-3 py-2">สร้างเมื่อ</th>
              <th className="px-3 py-2 text-right"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400"><LoadingCenter>กำลังโหลด...</LoadingCenter></td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">ไม่พบผู้ใช้</td></tr>
            )}
            {filtered.map((u) => {
              const busy = busyId === u.id;
              const locked = lockReason(u);
              const pending = pendingRoles[u.id];
              return (
                <tr key={u.id} className={`border-t border-slate-100 ${u.is_active ? "" : "bg-slate-50 text-slate-400"}`}>
                  <td className="px-3 py-2 font-mono">{u.id}</td>
                  <td className="px-3 py-2">
                    {u.full_name}
                    {u.is_superadmin && (
                      <span className="inline-flex items-center gap-0.5 ml-1.5 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 rounded-full">
                        <Crown className="w-3 h-3" />
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{u.email}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <Dropdown
                        value={pending ?? u.role}
                        onChange={(role) => pickRole(u, role)}
                        options={roleOptions(selectableRoles(u.role))}
                        disabled={busy || !!locked}
                        title={locked}
                        highlight={!!pending}
                        className="w-36 py-1.5"
                      />
                      {pending && (
                        <>
                          <button type="button" onClick={() => confirmRole(u)} disabled={busy}
                            title="ยืนยันเปลี่ยนแผนก"
                            className="flex items-center gap-1 px-2.5 py-1.5 font-bold text-[#ffffff] bg-[#0C5CA8] rounded-lg hover:bg-[#0a4d8c] disabled:opacity-50 cursor-pointer">
                            <Check className="w-3.5 h-3.5" /> {busy ? "กำลังบันทึก" : "ยืนยัน"}
                          </button>
                          <button type="button" onClick={() => cancelRole(u)} disabled={busy}
                            title="ยกเลิก" aria-label="ยกเลิก"
                            className="p-1.5 text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 font-bold rounded-full ${STATUS[statusOf(u)].cls}`}>
                      {STATUS[statusOf(u)].label}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-500">{formatDate(u.created_at)}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={u.is_active}
                        disabled={busy || !!locked}
                        title={locked || (u.is_active ? "กดเพื่อปิดใช้งาน" : "กดเพื่อเปิดใช้งาน")}
                        onClick={() => toggleActive(u)}
                        className="flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 group"
                      >
                        <span className={`relative inline-flex w-10 h-[22px] rounded-full transition-colors duration-200 ${
                          u.is_active ? "bg-emerald-500 group-hover:bg-emerald-600" : "bg-red-500 group-hover:bg-red-600"
                        }`}>
                          <span className={`absolute top-[3px] left-[3px] w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${
                            u.is_active ? "translate-x-[18px]" : ""
                          }`} />
                        </span>
                        <span className={`w-16 text-left font-semibold ${u.is_active ? "text-emerald-700" : "text-red-600"}`}>
                          {u.is_active ? "เปิดใช้งาน" : "ปิดใช้งาน"}
                        </span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        {loading ? "" : `แสดง ${filtered.length} จาก ${counts.all} บัญชี`}
      </div>
      </div>

      {dialog?.type === "toggle" && (
        <ConfirmDialog
          open
          tone={dialog.user.is_active ? "danger" : "primary"}
          title={dialog.user.is_active ? "ปิดการใช้งานบัญชี" : "เปิดการใช้งานบัญชี"}
          message={dialog.user.is_active
            ? "ผู้ใช้จะไม่สามารถเข้าใช้งานระบบได้"
            : "ผู้ใช้จะสามารถเข้าใช้งานระบบได้อีกครั้ง"}
          confirmLabel={dialog.user.is_active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
          busy={busyId === dialog.user.id}
          onConfirm={submitDialog}
          onCancel={() => setDialog(null)}
        >
          <div className="flex items-center justify-between px-4 py-3 text-sm border rounded-xl bg-slate-50 border-slate-200">
            <span className="font-semibold text-slate-800">{dialog.user.full_name}</span>
            <span className="font-mono text-xs text-slate-500">{dialog.user.id}</span>
          </div>
        </ConfirmDialog>
      )}

      {dialog?.type === "role" && (
        <ConfirmDialog
          open
          title="ยืนยันการเปลี่ยนแผนก"
          message="สิทธิ์การใช้งานจะเปลี่ยนตามแผนกใหม่"
          confirmLabel="เปลี่ยนแผนก"
          busy={busyId === dialog.user.id}
          onConfirm={submitDialog}
          onCancel={() => setDialog(null)}
        >
          <div className="p-4 space-y-3 text-sm border rounded-xl bg-slate-50 border-slate-200">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">{dialog.user.full_name}</span>
              <span className="font-mono text-xs text-slate-500">{dialog.user.id}</span>
            </div>
            <div className="flex items-center justify-center gap-3">
              <span className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-200 text-slate-500 line-through">
                {roleLabel(dialog.user.role)}
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
              <span className="px-3 py-1.5 text-xs font-bold rounded-lg bg-[#0C5CA8] text-[#ffffff]">
                {roleLabel(pendingRoles[dialog.user.id])}
              </span>
            </div>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
