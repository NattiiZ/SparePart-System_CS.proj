import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Crown, Search, ShieldAlert, UserPlus, X } from "lucide-react";
import Dropdown from "./Dropdown";
import ConfirmDialog from "./ConfirmDialog";
import ResetFilterButton from "./ResetFilterButton";
import { MAX_NAME, createUser, getErrorMessage, getUsers, isAdminRole, isValidEmail, updateUser } from "../services/api";
import LoadingCenter from "./LoadingCenter";

import styles from "../styles/UsersPanel.module.css";
const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

const EMPTY_FORM = { employeeId: "", firstName: "", lastName: "", email: "", role: "" };

// สถานะบัญชี: ปิดใช้งาน > รอยืนยัน (ยังไม่ได้ตั้งรหัสผ่าน) > ใช้งาน
const STATUS = {
  active: { label: "ใช้งาน", cls: styles.statusActive },
  pending: { label: "รอยืนยัน", cls: styles.statusPending },
  suspended: { label: "ปิดใช้งาน", cls: styles.statusSuspended },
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
    if (!/^[0-9]{8}$/.test(form.employeeId.trim())) return onError("รหัสผู้ใช้งานต้องเป็นตัวเลข 8 หลัก");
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
    <div className={`${styles.panel} fit-grow`}>
      <div className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <Search className={styles.searchIcon} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหารหัส / ชื่อ / อีเมล"
            className={styles.searchInput}
          />
        </div>
        <Dropdown
          value={statusFilter}
          onChange={setStatusFilter}
          options={[{ value: "all", label: "ทุกสถานะ" }, ...Object.entries(STATUS).map(([id, s]) => ({ value: id, label: s.label }))]}
          className={styles.filterStatus}
        />
        <Dropdown
          value={roleFilter}
          onChange={setRoleFilter}
          options={[{ value: "all", label: "ทุกแผนก" }, ...roleOptions(roles)]}
          className={styles.filterRole}
        />
        <ResetFilterButton
          active={!!query || statusFilter !== "all" || roleFilter !== "all"}
          onClick={() => { setQuery(""); setStatusFilter("all"); setRoleFilter("all"); }}
          title="รีเซ็ตตัวกรอง"
        />
        <span className={styles.toolbarCount}>
          ใช้งาน {counts.active} บัญชี
        </span>
        <button type="button" onClick={toggleForm}
          className={styles.addButton}>
          <UserPlus className={styles.icon} /> สร้างผู้ใช้
        </button>
      </div>

      {formOpen && (
        <form onSubmit={submitCreate} className={styles.createCard}>
          <div className={styles.between}>
            <p className={styles.createTitle}>
              สร้างบัญชีผู้ใช้ (ได้ลิงก์ตั้งรหัสผ่านไปส่งให้ผู้ใช้)
            </p>
            <button type="button" onClick={() => setFormOpen(false)} className={styles.closeButton} aria-label="ปิด">
              <X className={styles.icon} />
            </button>
          </div>
          <div className={styles.createGrid}>
            <input value={form.employeeId} placeholder="รหัสผู้ใช้งาน (ตัวเลข 8 หลัก)" inputMode="numeric" maxLength={8}
              onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value.replace(/[^0-9]/g, "") }))}
              className={styles.field} />
            <input value={form.firstName} onChange={setField("firstName")} placeholder="ชื่อ" maxLength={MAX_NAME}
              className={styles.field} />
            <input value={form.lastName} onChange={setField("lastName")} placeholder="นามสกุล" maxLength={MAX_NAME}
              className={styles.field} />
            <input type="email" value={form.email} onChange={setField("email")} placeholder="อีเมล"
              className={styles.field} />
            <Dropdown
              value={form.role}
              onChange={(role) => setForm((f) => ({ ...f, role }))}
              options={roleOptions(creatableRoles)}
              placeholder="เลือกแผนก"
              highlight={creatingAdmin}
              className={styles.full}
            />
          </div>
          {creatingAdmin && (
            <p className={styles.adminNotice}>
              <ShieldAlert className={styles.iconFixed} />
              บัญชีแอดมินจัดการผู้ใช้และอนุมัติคำขอต่าง ๆ ได้ ตรวจสอบให้แน่ใจก่อนสร้าง
            </p>
          )}
          <div className={styles.end}>
            <button type="submit" disabled={saving}
              className={styles.submitButton}>
              {saving ? "กำลังสร้าง..." : creatingAdmin ? "สร้างแอดมิน" : "สร้างผู้ใช้"}
            </button>
          </div>
        </form>
      )}

      <div className="table-card">
      <div className="table-scroll">
        <table className={styles.table}>
          <thead className={styles.theadRow}>
            <tr>
              <th className={styles.cell}>รหัสผู้ใช้งาน</th>
              <th className={styles.cell}>ชื่อ - นามสกุล</th>
              <th className={styles.cell}>อีเมล</th>
              <th className={styles.cell}>แผนก</th>
              <th className={styles.cell}>สถานะ</th>
              <th className={styles.cell}>สร้างเมื่อ</th>
              <th className={styles.cellRight}></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={8} className={styles.cellEmpty}><LoadingCenter>กำลังโหลด...</LoadingCenter></td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={8} className={styles.cellEmpty}>ไม่พบผู้ใช้</td></tr>
            )}
            {filtered.map((u) => {
              const busy = busyId === u.id;
              const locked = lockReason(u);
              const pending = pendingRoles[u.id];
              return (
                <tr key={u.id} className={`${styles.row} ${u.is_active ? "" : styles.rowMuted}`}>
                  <td className={styles.cellMono}>{u.id}</td>
                  <td className={styles.cell}>
                    {u.full_name}
                    {u.is_superadmin && (
                      <span className={styles.adminBadge}>
                        <Crown className={styles.iconXs} />
                      </span>
                    )}
                  </td>
                  <td className={styles.cell}>{u.email}</td>
                  <td className={styles.cell}>
                    <div className={styles.roleEdit}>
                      <Dropdown
                        value={pending ?? u.role}
                        onChange={(role) => pickRole(u, role)}
                        options={roleOptions(selectableRoles(u.role))}
                        disabled={busy || !!locked}
                        title={locked}
                        highlight={!!pending}
                        className={styles.roleSelect}
                      />
                      {pending && (
                        <>
                          <button type="button" onClick={() => confirmRole(u)} disabled={busy}
                            title="ยืนยันเปลี่ยนแผนก"
                            className={styles.confirmButton}>
                            <Check className={styles.iconSm} /> {busy ? "กำลังบันทึก" : "ยืนยัน"}
                          </button>
                          <button type="button" onClick={() => cancelRole(u)} disabled={busy}
                            title="ยกเลิก" aria-label="ยกเลิก"
                            className={styles.cancelButton}>
                            <X className={styles.iconSm} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className={styles.cell}>
                    <span className={`${styles.statusBadge} ${STATUS[statusOf(u)].cls}`}>
                      {STATUS[statusOf(u)].label}
                    </span>
                  </td>
                  <td className={styles.cellMuted}>{formatDate(u.created_at)}</td>
                  <td className={styles.cell}>
                    <div className={styles.end}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={u.is_active}
                        disabled={busy || !!locked}
                        title={locked || (u.is_active ? "กดเพื่อปิดใช้งาน" : "กดเพื่อเปิดใช้งาน")}
                        onClick={() => toggleActive(u)}
                        className={styles.switchButton}
                      >
                        <span className={`${styles.switchTrack} ${
                          u.is_active ? styles.switchOn : styles.switchOff
                        }`}>
                          <span className={`${styles.switchThumb} ${
                            u.is_active ? styles.switchThumbOn : ""
                          }`} />
                        </span>
                        <span className={`${styles.switchLabel} ${u.is_active ? styles.switchLabelOn : styles.switchLabelOff}`}>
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
          <div className={styles.dialogUser}>
            <span className={styles.dialogName}>{dialog.user.full_name}</span>
            <span className={styles.dialogId}>{dialog.user.id}</span>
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
          <div className={styles.dialogCard}>
            <div className={styles.between}>
              <span className={styles.dialogName}>{dialog.user.full_name}</span>
              <span className={styles.dialogId}>{dialog.user.id}</span>
            </div>
            <div className={styles.roleChange}>
              <span className={styles.roleOld}>
                {roleLabel(dialog.user.role)}
              </span>
              <ArrowRight className={styles.roleArrow} />
              <span className={styles.roleNew}>
                {roleLabel(pendingRoles[dialog.user.id])}
              </span>
            </div>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
