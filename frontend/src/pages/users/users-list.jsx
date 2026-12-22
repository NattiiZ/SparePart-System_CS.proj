// แท็บรายชื่อผู้ใช้: เพิ่ม แก้ไข ปิดบัญชี
import { useEffect, useMemo, useRef, useState } from "react";
import useFilterFade from "../../hooks/use-filter-fade";
import { runAction } from "../../utils/action-status";
import { ArrowRight, Building2, Check, CircleDot, Crown, Search, ShieldAlert, UserPlus, X } from "lucide-react";
import Dropdown from "../../components/dropdown";
import TableCount from "../../components/table-count";
import ConfirmDialog from "../../components/confirm-dialog";
import ResetFilterButton from "../../components/reset-filter";
import { MAX_NAME, createUser, getErrorMessage, getUsers, isAdminRole, isValidEmail, updateUser } from "../../services/api";
import LoadingCenter from "../../components/loading-center";

import "../../styles/pages/users-list.css";
import Highlight from "../../components/highlight";
const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

const EMPTY_FORM = { employeeId: "", firstName: "", lastName: "", email: "", role: "" };

// Account status: Disabled > Unconfirmed (password not set yet) > Active
const STATUS = {
  active: { label: "Active", cls: "users-list-status-active" },
  pending: { label: "Unconfirmed", cls: "users-list-status-pending" },
  suspended: { label: "Disabled", cls: "users-list-status-suspended" },
};
const statusOf = (u) => (!u.is_active ? "suspended" : u.has_password ? "active" : "pending");

// Full user list: enable/disable, change department, create account
// superadmin: ปิด/เปลี่ยนDepartmentไม่ได้ และเป็นคนเดียวที่สร้าง/จัดการแอดมินคนอื่นได้
export default function UsersListPanel({ roles, currentUser, onLink, onError }) {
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
  const tbodyRef = useRef(null);
  useFilterFade(tbodyRef, `${statusFilter}|${roleFilter}`);
  // Departmentที่เลือกไว้แต่ยังไม่กดยืนยัน { [userId]: role }
  const [pendingRoles, setPendingRoles] = useState({});
  // ป็อปอัพยืนยัน { type: "toggle" | "role", user }
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getUsers()
      .then((data) => !cancelled && setUsers(data))
      .catch((err) => !cancelled && onError(getErrorMessage(err, "Couldn't load users")))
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
      await runAction("Saving...", async () => { await action(); });
    } catch (err) {
      onError(getErrorMessage(err, "Something went wrong. Please try again."));
    } finally {
      setBusyId(null);
    }
  };

  // role ที่เลือกได้: เลือก superadmin ไม่ได้ (สร้างจากเซิร์ฟเวอร์เท่านั้น) แอดมินทั่วไปเลือก admin ไม่ได้
  const selectableRoles = (current) =>
    roles.filter((r) => r.name === current || (r.name !== "superadmin" && (isSuperadmin || r.name !== "admin")));

  // ห้ามแตะ: บัญชีตัวเอง, superadmin, แอดมินคนอื่น (ถ้าไม่ใช่ superadmin)
  const lockReason = (u) => {
    if (u.id === currentUser?.id) return "You cannot manage your own account";
    if (u.is_superadmin) return "This account cannot be managed";
    if (u.role === "admin" && !isSuperadmin) return "You do not have permission to manage admin accounts";
    return "";
  };

  const submitCreate = async (e) => {
    e.preventDefault();
    onError("");
    if (!/^[0-9]{8}$/.test(form.employeeId.trim())) return onError("Employee ID must be 8 digits");
    if (!form.firstName.trim() || !form.lastName.trim()) return onError("Please enter first and last name");
    if (!form.email.trim()) return onError("Please enter an email");
    if (!isValidEmail(form.email.trim())) return onError("Invalid email format");
    const { role } = form;
    if (!role) return onError("Please select a department");
    setSaving(true);
    try {
      const data = await runAction("Creating account...", async () => {
        const created = await createUser({ ...form, role });
        // บัญชีสร้างแล้ว: โหลดรายชื่อใหม่พลาดก็ยังต้องได้ลิงก์
        await getUsers().then(setUsers).catch(() => {});
        return created;
      }, { success: null });
      setForm(EMPTY_FORM);
      setFormOpen(false);
      onLink(data); // ขึ้นหลังวงหมุนปิดแล้ว ไม่ทับกัน
    } catch (err) {
      onError(getErrorMessage(err, "Couldn't create account"));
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

  // เลือกDepartmentใหม่ก่อน แล้วกดยืนยันถึงจะบันทึก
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
    setDialog(null); // ปิดกล่องยืนยันก่อน วงหมุนจะได้ไม่ซ้อนบนกล่อง
    if (dialog.type === "toggle") {
      await run(u.id, async () => replace(await updateUser(u.id, { is_active: !u.is_active })));
    } else {
      const role = pendingRoles[u.id];
      await run(u.id, async () => {
        replace(await updateUser(u.id, { role }));
        cancelRole(u);
      });
    }
  };

  const roleOptions = (list) => list.map((r) => ({ value: r.name, label: r.name_th || r.name }));

  return (
    <div className="users-list-panel fit-grow">
      <div className="filter-bar filter-on-page users-list-toolbar">
        <div className="filter-search users-list-search-wrap">
          <Search className="users-list-search-icon" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID / name / email"
            className="users-list-search-input"
          />
        </div>
        <Dropdown
          filter="lg"
          prefix={statusFilter === "all" ? "Status:" : undefined}
          icon={CircleDot}
          title="Filter by status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[{ value: "all", label: "All" }, ...Object.entries(STATUS).map(([id, s]) => ({ value: id, label: s.label }))]}
        />
        <Dropdown
          filter="lg"
          prefix={roleFilter === "all" ? "Department:" : undefined}
          icon={Building2}
          title="Filter by department"
          value={roleFilter}
          onChange={setRoleFilter}
          options={[{ value: "all", label: "All" }, ...roleOptions(roles)]}
        />
        <ResetFilterButton
          active={!!query || statusFilter !== "all" || roleFilter !== "all"}
          onClick={() => { setQuery(""); setStatusFilter("all"); setRoleFilter("all"); }}
          title="Reset filters"
        />
        <button type="button" onClick={toggleForm} title="New user"
          className="filter-action users-list-add-button">
          <UserPlus className="users-list-icon" /> <span className="filter-text">New user</span>
        </button>
      </div>

      {formOpen && (
        <form onSubmit={submitCreate} className="users-list-create-card">
          <div className="users-list-between">
            <p className="users-list-create-title">
              Create an account. You'll get a password link to send to the user
            </p>
            <button type="button" onClick={() => setFormOpen(false)} className="users-list-close-button" aria-label="Close">
              <X className="users-list-icon" />
            </button>
          </div>
          <div className="users-list-create-grid">
            <input value={form.employeeId} placeholder="Employee ID (8 digits)" inputMode="numeric" maxLength={8}
              onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value.replace(/[^0-9]/g, "") }))}
              className="users-list-field" />
            <input value={form.firstName} onChange={setField("firstName")} placeholder="First name" maxLength={MAX_NAME}
              className="users-list-field" />
            <input value={form.lastName} onChange={setField("lastName")} placeholder="Last name" maxLength={MAX_NAME}
              className="users-list-field" />
            <input type="email" value={form.email} onChange={setField("email")} placeholder="Email"
              className="users-list-field" />
            <Dropdown
              value={form.role}
              onChange={(role) => setForm((f) => ({ ...f, role }))}
              options={roleOptions(creatableRoles)}
              placeholder="Select department"
              highlight={creatingAdmin}
              className="users-list-full"
            />
          </div>
          {creatingAdmin && (
            <p className="users-list-admin-notice">
              <ShieldAlert className="users-list-icon-fixed" />
              Admin accounts can manage users and approve requests. Double-check before creating
            </p>
          )}
          <div className="users-list-end">
            <button type="submit" disabled={saving}
              className="users-list-submit-button">
              {saving ? "Creating..." : creatingAdmin ? "Create admin" : "Create user"}
            </button>
          </div>
        </form>
      )}

      <div className="table-card">
      <div className="table-scroll">
        {/* ความกว้างคอลัมน์ตายตัว ค้นหา/กรองแล้วตารางไม่ขยับ */}
        <table className="users-list-table users-list-table-fixed">
          <colgroup>
            {["15.5%", "10%", "20%", "20%", "11%", "12%", "11.5%"].map((width, i) => <col key={i} style={{ width }} />)}
          </colgroup>
          <thead className="users-list-thead-row">
            <tr>
              <th className="users-list-cell">Full name</th>
              <th className="users-list-cell">Employee ID</th>
              <th className="users-list-cell-center"><span className="users-list-role-head">Department</span></th>
              <th className="users-list-cell">Email</th>
              <th className="users-list-cell-center">Status</th>
              <th className="users-list-cell-center">Created</th>
              <th className="users-list-cell-center">Access</th>
            </tr>
          </thead>
          <tbody ref={tbodyRef}>
            {loading && (
              <tr><td colSpan={8} className="users-list-cell-empty"><LoadingCenter>Loading...</LoadingCenter></td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={8} className="users-list-cell-empty">No users found</td></tr>
            )}
            {filtered.map((u) => {
              const busy = busyId === u.id;
              const locked = lockReason(u);
              const pending = pendingRoles[u.id];
              return (
                <tr key={u.id} className={`users-list-row ${u.is_active ? "" : "users-list-row-muted"}`}>
                  <td className="users-list-cell-name">
                    <Highlight text={u.full_name} q={query} />
                    {u.is_superadmin && (
                      <span className="users-list-admin-badge">
                        <Crown className="users-list-icon-xs" />
                      </span>
                    )}
                  </td>
                  <td className="users-list-cell-mono"><Highlight text={u.id} q={query} /></td>
                  <td className="users-list-cell">
                    <div className="users-list-role-edit">
                      <Dropdown
                        value={pending ?? u.role}
                        onChange={(role) => pickRole(u, role)}
                        options={roleOptions(selectableRoles(u.role))}
                        disabled={busy || !!locked}
                        title={locked}
                        highlight={!!pending}
                        className="users-list-role-select"
                      />
                      {pending && (
                        <>
                          <button type="button" onClick={() => confirmRole(u)} disabled={busy}
                            title="Confirm department change" aria-label="Confirm department change"
                            className="users-list-confirm-button">
                            <Check className="users-list-icon-sm" />
                          </button>
                          <button type="button" onClick={() => cancelRole(u)} disabled={busy}
                            title="Cancel" aria-label="Cancel"
                            className="users-list-cancel-button">
                            <X className="users-list-icon-sm" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="users-list-cell-email" title={u.email}><Highlight text={u.email} q={query} /></td>
                  <td className="users-list-cell-center">
                    <span className={`users-list-status-badge ${STATUS[statusOf(u)].cls}`}>
                      {STATUS[statusOf(u)].label}
                    </span>
                  </td>
                  <td className="users-list-cell-muted users-list-cell-center">{formatDate(u.created_at)}</td>
                  {/* เปิด/ปิดสิทธิ์เข้าสู่ระบบ: สวิตช์ + คำบอกสถานะ */}
                  <td className="users-list-cell">
                    <div className="users-list-access-wrap">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={u.is_active}
                        aria-label="Access"
                        disabled={busy || !!locked}
                        title={locked || (u.is_active ? "Click to turn this account off" : "Click to turn this account on")}
                        onClick={() => toggleActive(u)}
                        className="users-list-switch-button"
                      >
                        <span className={`users-list-switch-track ${
                          u.is_active ? "users-list-switch-on" : "users-list-switch-off"
                        }`}>
                          <span className={`users-list-switch-thumb ${
                            u.is_active ? "users-list-switch-thumb-on" : ""
                          }`} />
                        </span>
                        <span className={`users-list-switch-label ${u.is_active ? "users-list-switch-label-on" : "users-list-switch-label-off"}`}>
                          {u.is_active ? "On" : "Off"}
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
        {!loading && (
          <>
            <TableCount shown={filtered.length} total={counts.all} unit="accounts" />
            <span className="users-list-active-count">{counts.active} active</span>
          </>
        )}
      </div>
      </div>

      {dialog?.type === "toggle" && (
        <ConfirmDialog
          open
          tone={dialog.user.is_active ? "danger" : "primary"}
          title={dialog.user.is_active ? "Disable account" : "Enable account"}
          message={dialog.user.is_active
            ? "The user will no longer be able to access the system"
            : "The user will be able to access the system again"}
          confirmLabel={dialog.user.is_active ? "Disable" : "Enable"}
          busy={busyId === dialog.user.id}
          onConfirm={submitDialog}
          onCancel={() => setDialog(null)}
        >
          <div className="users-list-dialog-user">
            <span className="users-list-dialog-name">{dialog.user.full_name}</span>
            <span className="users-list-dialog-id">{dialog.user.id}</span>
          </div>
        </ConfirmDialog>
      )}

      {dialog?.type === "role" && (
        <ConfirmDialog
          open
          title="Confirm department change"
          message="Permissions will change to match the new department"
          confirmLabel="Change department"
          busy={busyId === dialog.user.id}
          onConfirm={submitDialog}
          onCancel={() => setDialog(null)}
        >
          <div className="users-list-dialog-card">
            <div className="users-list-between">
              <span className="users-list-dialog-name">{dialog.user.full_name}</span>
              <span className="users-list-dialog-id">{dialog.user.id}</span>
            </div>
            <div className="users-list-role-change">
              <span className="users-list-role-old">
                {roleLabel(dialog.user.role)}
              </span>
              <ArrowRight className="users-list-role-arrow" />
              <span className="users-list-role-new">
                {roleLabel(pendingRoles[dialog.user.id])}
              </span>
            </div>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
