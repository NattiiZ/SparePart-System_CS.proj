// หน้าจัดการผู้ใช้ (แท็บ ผู้ใช้ / คำขอ)
import { useCallback, useEffect, useState } from "react";
import { runAction } from "../../utils/action-status";
import { Check, Copy, Link2, RefreshCw, Trash2, X } from "lucide-react";
import Dropdown from "../../components/dropdown";
import EmptyState from "../../components/empty-state";
import ConfirmDialog from "../../components/confirm-dialog";
import TabIndicator from "../../components/tab-indicator";
import {
  approveRegisterRequest,
  deleteUser,
  getAllRoles,
  getErrorMessage,
  getPasswordResetRequests,
  getRegisterRequests,
  getUsers,
  reissueSetupLink,
  rejectRegisterRequest,
} from "../../services/api";
import { getParam, setParams } from "../../utils/route";
import UsersResetRequestsPanel from "./users-requests";
import UsersListPanel from "./users-list";

import styles from "../../styles/pages/users.module.css";
const TABS = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
];

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

// ข้อความในป็อปอัพยืนยันแต่ละแบบ
const CONFIRM_TEXT = {
  approve: { tone: "primary", title: "Approve account request", message: "An account and a password link will be created", confirmLabel: "Approve" },
  reject: { tone: "danger", title: "Delete account request", message: "This request will be removed from the system", confirmLabel: "Delete request" },
  remove: { tone: "danger", title: "Cancel unconfirmed account", message: "The account will be permanently deleted and the old link will stop working", confirmLabel: "Cancel account" },
  reissue: { tone: "primary", title: "Generate new password link", message: "The previous link will stop working", confirmLabel: "New link" },
};

const SECTIONS = [
  { id: "users", label: "User list", title: "User management", desc: "Manage user accounts and their access" },
  { id: "register", label: "Account requests", title: "Account requests", desc: "Approve or reject new account requests" },
  { id: "reset", label: "Password resets", title: "Password reset requests", desc: "Approve requests and send users a new password link" },
];

export default function UsersPage({ currentUser }) {
  const isSuperadmin = !!currentUser?.is_superadmin;
  // users = User list, register = Account requests, reset = Password reset requests
  // แท็บย่อยอ่าน/เก็บใน URL (?section=...&tab=...) ค่าเริ่มต้นไม่ใส่ใน URL
  const [section, setSection] = useState(() => getParam("section", SECTIONS, "users"));
  // ชื่อ role ดึงจาก user_roles (name_th)
  const [roles, setRoles] = useState([]);

  useEffect(() => {
    getAllRoles().then(setRoles).catch(() => {});
  }, []);

  const roleLabel = (code) => roles.find((r) => r.name === code)?.name_th || code;
  const [panelKey, setPanelKey] = useState(0);
  const [tab, setTab] = useState(() => (section === "register" ? getParam("tab", TABS, "pending") : "pending"));
  // ชุดที่แสดงอยู่: แท็บกับแถวเปลี่ยนพร้อมกันตอนข้อมูลใหม่มาครบ (ระหว่างโหลดโชว์ชุดเดิม) เนื้อหาจึงค่อยๆ เข้าพร้อมข้อมูล ไม่โผล่ทีหลัง
  const [shown, setShown] = useState({ tab: null, rows: [] }); // tab: null = ยังไม่เคยโหลดเสร็จ
  const { tab: shownTab, rows } = shown;
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const setErrorStable = useCallback((msg) => setError(msg), []);
  // ลิงก์ล่าสุดที่สร้าง ให้แอดมินคัดลอกไปส่งให้ผู้ใช้
  const [link, setLink] = useState(null);
  const [copied, setCopied] = useState(false);
  // แอดมินแก้Departmentก่อนอนุมัติได้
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
      .then((data) => !cancelled && setShown({ tab, rows: data }))
      .catch((err) => {
        if (cancelled) return;
        setError(getErrorMessage(err, "Couldn't load list"));
        setShown((prev) => (prev.tab === tab ? prev : { tab, rows: [] })); // ไม่ค้างแถวของแท็บอื่นไว้
      })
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
    setTab(id);
    setParams({ tab: id === "pending" ? null : id });
    load();
  };

  // จำนวนคำขอที่รออนุมัติ โชว์บนแท็บ (โหลดใหม่เมื่อสลับแท็บ / รายการเปลี่ยน)
  const [pendingCounts, setPendingCounts] = useState({});
  const [resetPending, setResetPending] = useState(null); // ส่งให้แท็บ Password resets ใช้แสดงทันที
  const [countTick, setCountTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([getRegisterRequests("pending"), getPasswordResetRequests("pending")])
      .then(([reg, reset]) => {
        if (cancelled) return;
        setPendingCounts({ register: reg.length, reset: reset.length });
        setResetPending(reset);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [section, countTick, loading]);

  const changeSection = (id) => {
    setSection(id);
    setError("");
    // แท็บของAccount requestsจำไว้ ส่วนคำขอรีเซ็ตเริ่มที่Pending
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
      await runAction("Saving...", async () => { await action(); });
      load();
    } catch (err) {
      setError(getErrorMessage(err, "Something went wrong. Please try again."));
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
      window.prompt("Copy this link", link.url);
    }
  };

  const setEdit = (id, key, value) =>
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));

  return (
    <div className={`${styles.page} page-fit quick-in`}>
      <div className={styles.menu}>
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            data-tab-on={section === s.id || undefined}
            onClick={() => changeSection(s.id)}
            className={`${styles.menuButton} ${
              section === s.id
                ? styles.menuButtonActive
                : styles.menuButtonIdle
            }`}
          >
            {s.label}
            {pendingCounts[s.id] > 0 && <span className={styles.badge}>{pendingCounts[s.id]}</span>}
          </button>
        ))}
        <TabIndicator value={section} />
        {/* ปุ่มRefreshอยู่แถวเดียวกับแท็บ ชิดขวา */}
        <button
          type="button"
          onClick={() => {
            setCountTick((k) => k + 1);
            if (section === "register") load();
            else setPanelKey((k) => k + 1);
          }}
          className={`${styles.pushRight} refresh-button`}
          title="Refresh"
        >
          <RefreshCw className={`${styles.icon} ${section === "register" && loading ? styles.spin : ""}`} /> <span className={styles.refreshText}>Refresh</span>
        </button>
      </div>

      {section === "register" && (
      <div className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            data-tab-on={tab === t.id || undefined}
            onClick={() => changeTab(t.id)}
            className={`${styles.tab} ${
              tab === t.id ? styles.tabActive : styles.tabIdle
            }`}
          >
            {t.label}
          </button>
        ))}
        <TabIndicator value={tab} variant="pill" />
      </div>
      )}

      {/* {section === "register" && tab === "approved" && (
        <p className="px-3 py-2 text-xs text-[#0C5CA8] bg-blue-50 border-l-4 border-[#0C5CA8] rounded-r-lg">Approved. The account activates once the user sets a password</p>
      )} */}

      {error && <div className={styles.error}>{error}</div>}

      {link && (
        <div className={styles.overlay} onClick={() => setLink(null)}>
        <div role="dialog" aria-modal="true" className={styles.dialog} onClick={(e) => e.stopPropagation()}>
          <div className={styles.dialogIcon}>
            <Link2 className={styles.iconLg} />
          </div>
          <h2 className={styles.dialogTitle}>Password link generated</h2>
          <p className={styles.dialogText}>Copy this link and send it to the user. It works only once</p>
          <div className={styles.dialogUser}>
            <span className={styles.dialogName}>{link.name}</span>
            <span className={styles.dialogId}>{link.userId}</span>
          </div>
          <div className={styles.passwordRow}>
            <input readOnly value={link.url} onFocus={(e) => e.target.select()}
              className={styles.passwordBox} />
            <button type="button" onClick={copyLink}
              className={`${styles.copyButton} ${copied ? styles.copyDone : styles.copyIdle}`}>
              {copied ? <Check className={styles.iconSm} /> : <Copy className={styles.iconSm} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className={styles.dialogNote}>This link is shown only once. If it's lost, generate a new one</p>
          <button type="button" onClick={() => setLink(null)}
            className={styles.dialogClose}>Close</button>
        </div>
        </div>
      )}

      {section === "users" ? (
        <UsersListPanel key={panelKey} roles={roles} currentUser={currentUser} onLink={showLink} onError={setErrorStable} />
      ) : section === "reset" ? (
        <UsersResetRequestsPanel key={panelKey} onLink={showLink} initialPending={resetPending} />
      ) : (
      <div key={shownTab ?? tab} className="table-card">
      <div className="table-scroll">
        <table className={`${styles.table} ${styles.tableFixed}`}>
          <colgroup>
            {["13%", "9.5%", "16.5%", "23%", "12%", "26%"].map((width, i) => <col key={i} style={{ width }} />)}
          </colgroup>
          <thead className={styles.theadRow}>
            <tr>
              <th className={styles.cell}>Full name</th>
              <th className={styles.cell}>Employee ID</th>
              <th className={styles.cell}>Department</th>
              <th className={styles.cell}>Email</th>
              <th className={styles.cellCenter}>{shownTab === "approved" ? "Account created" : "Requested on"}</th>
              <th className={styles.cellCenter}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {shownTab && rows.length === 0 && (
              <tr><td colSpan={8}>
                <EmptyState
                  title={shownTab === "pending" ? "No pending account requests" : "No approved requests yet"}
                  desc={shownTab === "pending" ? "Incoming requests will appear here" : "Approved requests will appear here"}
                />
              </td></tr>
            )}
            {rows.map((row) => {
              const edit = edits[row.id] || {};
              const busy = busyId === row.id;
              return (
                <tr key={row.id} className={styles.row}>
                  <td className={styles.cellName}>{row.first_name} {row.last_name}</td>
                  <td className={styles.cellMono}>{row.employee_id}</td>
                  <td className={styles.cell}>
                    {shownTab === "pending" ? (
                      <Dropdown
                        value={edit.role ?? row.role}
                        onChange={(role) => setEdit(row.id, "role", role)}
                        options={roles
                          .filter((r) => r.name !== "superadmin")
                          .filter((r) => isSuperadmin || r.name !== "admin" || r.name === row.role)
                          .map((r) => ({ value: r.name, label: r.name_th || r.name }))}
                        className={styles.roleSelect}
                      />
                    ) : (
                      roleLabel(row.role)
                    )}
                  </td>
                  <td className={styles.cellEmail} title={row.email}>{row.email}</td>
                  <td className={`${styles.cellMuted} ${styles.cellCenter}`}>{formatDate(row.created_at)}</td>
                  <td className={styles.cell}>
                    <div className={styles.actions}>
                      {shownTab === "pending" && (
                        <>
                          <button type="button" disabled={busy} onClick={() => approve(row)}
                            className={styles.approveButton}>
                            <Check className={styles.iconSm} /> Approve
                          </button>
                          <button type="button" disabled={busy} onClick={() => reject(row)}
                            className={styles.rejectButton}>
                            <X className={styles.iconSm} /> Reject
                          </button>
                        </>
                      )}
                      {shownTab === "approved" && (
                        <button type="button" disabled={busy} onClick={() => reissue(row)}
                          className={styles.detailButton}>
                          <Link2 className={styles.iconSm} /> New link
                        </button>
                      )}
                      {shownTab === "approved" && (
                        <button type="button" disabled={busy} onClick={() => remove(row)}
                          className={styles.rejectButton}>
                          <Trash2 className={styles.iconSm} /> Cancel account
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
      <div className="table-footer">{!shownTab ? "" : `Showing ${rows.length} of ${rows.length}`}</div>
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
          <div className={styles.confirmUser}>
            <span className={styles.dialogName}>{confirmDel.row.first_name} {confirmDel.row.last_name}</span>
            <span className={styles.dialogId}>{confirmDel.row.employee_id}</span>
          </div>
          {confirmDel.kind === "approve" && (
            <div className={styles.confirmRow}>
              <span className={styles.muted}>Department</span>
              <span className={styles.brandStrong}>{roleLabel(edits[confirmDel.row.id]?.role ?? confirmDel.row.role)}</span>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
