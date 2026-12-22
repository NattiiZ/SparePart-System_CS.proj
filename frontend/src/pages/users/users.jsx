// หน้าจัดการผู้ใช้ (แท็บ ผู้ใช้ / คำขอ)
import { useCallback, useEffect, useRef, useState } from "react";
import popupMotion from "../../utils/popup-motion";
import { createPortal } from "react-dom";
import useFilterFade from "../../hooks/use-filter-fade";
import { runAction } from "../../utils/action-status";
import { Check, Copy, Link2, RefreshCw, Trash2, X } from "lucide-react";
import Highlight from "../../components/highlight";
import Dropdown from "../../components/dropdown";
import TableCount from "../../components/table-count";
import EmptyState from "../../components/empty-state";
import ConfirmDialog from "../../components/confirm-dialog";
import UsersSwitch from "./users-switch";
import UsersIdentity from "./users-identity";
import UsersDate from "./users-date";
import UsersNoMatch from "./users-no-match";
import { SORTS, rowDate, searchCounts, searchRows, sortRows } from "./users-rows";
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

import "../../styles/pages/users.css";
const TABS = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
];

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

// จำนวนบนแท็บครั้งล่าสุด: รีเฟรชแล้วตัวเลขขึ้นพร้อมแท็บเลย แท็บกับเส้นใต้ไม่ขยับตอนข้อมูลมาถึง
const COUNTS_KEY = "usersPendingCounts";
const savedCounts = () => {
  try {
    return JSON.parse(sessionStorage.getItem(COUNTS_KEY)) || {};
  } catch {
    return {};
  }
};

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
  // โหลดทั้งสองแท็บย่อยไว้ล่วงหน้า กดสลับแล้วปุ่มกับตารางเปลี่ยนพร้อมกันทันที (null = ยังไม่เคยโหลดเสร็จ)
  const [lists, setLists] = useState({ pending: null, approved: null });
  const shownTab = lists[tab] ? tab : null;
  // ลำดับตามวันที่ ใช้ร่วมทั้ง 4 หน้าย่อย เก็บใน URL (?sort=oldest) ค่าเริ่มต้นใหม่สุดก่อน
  const [sort, setSort] = useState(() => getParam("sort", SORTS, "newest"));
  const bodyRef = useRef(null);
  useFilterFade(bodyRef, sort);
  const changeSort = (id) => {
    setSort(id);
    setParams({ sort: id === "newest" ? null : id });
  };
  // คำค้นใช้ร่วมทั้ง 4 หน้าย่อย สลับหน้าแล้วไม่ต้องพิมพ์ใหม่ (ไม่เก็บใน URL เพราะเป็นชื่อ/อีเมลคน)
  const [query, setQuery] = useState("");
  const counts = searchCounts(lists, query);
  const total = lists[tab]?.length ?? 0;
  const rows = sortRows(searchRows(lists[tab] ?? [], query), tab, sort);
  // สลับแท็บย่อยแล้ว: ตารางจางเข้าอยู่กับที่แบบหน้า Packing (เปิดแท็บใหญ่ครั้งแรกยังเลื่อนขึ้นตามปกติ)
  const [swapped, setSwapped] = useState(false);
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

    const fetchers = {
      pending: () => getRegisterRequests("pending"),
      // ทุกบัญชีที่ยังไม่ได้ตั้งรหัสผ่าน (ทั้งจากคำขอและที่แอดมินสร้างเอง)
      approved: () =>
        getUsers().then((users) =>
          users
            .filter((u) => u.is_active && !u.has_password)
            .map((u) => ({ ...u, employee_id: u.id }))
        ),
    };

    Promise.all(
      TABS.map(({ id }) =>
        fetchers[id]()
          .then((data) => !cancelled && setLists((prev) => ({ ...prev, [id]: data })))
          .catch((err) => {
            if (cancelled) return;
            setError(getErrorMessage(err, "Couldn't load list"));
            setLists((prev) => ({ ...prev, [id]: prev[id] ?? [] }));
          })
      )
    ).finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const load = () => {
    setLoading(true);
    setError("");
    setReloadKey((k) => k + 1);
  };

  const changeTab = (id) => {
    if (id === tab) return load(); // กดปุ่มเดิมซ้ำ = โหลดรายการใหม่
    setTab(id);
    setSwapped(true);
    setParams({ tab: id === "pending" ? null : id });
    load();
  };

  // จำนวนคำขอที่รออนุมัติ โชว์บนแท็บ (โหลดใหม่เมื่อสลับแท็บ / รายการเปลี่ยน)
  const [pendingCounts, setPendingCounts] = useState(savedCounts);
  const [resetPending, setResetPending] = useState(null); // ส่งให้แท็บ Password resets ใช้แสดงทันที
  const [countTick, setCountTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([getRegisterRequests("pending"), getPasswordResetRequests("pending")])
      .then(([reg, reset]) => {
        if (cancelled) return;
        const counts = { register: reg.length, reset: reset.length };
        setPendingCounts(counts);
        sessionStorage.setItem(COUNTS_KEY, JSON.stringify(counts));
        setResetPending(reset);
        // รายการ Pending ใช้ข้อมูลชุดเดียวกับตัวเลขบนแท็บ ตัวเลขกับรายการจึงตรงกันเสมอ
        setLists((prev) => ({ ...prev, pending: reg }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [section, countTick, loading]);

  const changeSection = (id) => {
    if (id !== section) setSwapped(false);
    // กดเมนูแล้วโหลดรายการใหม่ทุกครั้ง (Password resets โหลดเองตอนเปิด ยกเว้นกดซ้ำที่เมนูเดิม)
    else if (id === "reset") setPanelKey((k) => k + 1);
    setSection(id);
    setError("");
    if (id === "register") load();
    // แท็บของAccount requestsจำไว้ ส่วนคำขอรีเซ็ตเริ่มที่Pending
    setParams({ section: id === "users" ? null : id, tab: id === "register" && tab !== "pending" ? tab : null });
  };

  const showLink = (data) => {
    setCopied(false);
    setLink({ url: data.setup_url, userId: data.user.id, name: data.user.full_name });
  };

  // ได้ลิงก์กลับมา (action คืนค่า) = โชว์ลิงก์ต่อหลังวงหมุนปิดแล้ว ไม่ขึ้น Success ซ้อน
  const run = async (id, action, { withLink = false } = {}) => {
    setBusyId(id);
    setError("");
    try {
      const data = await runAction("Saving...", action, withLink ? { success: null } : undefined);
      if (withLink) showLink(data);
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
    setConfirmDel(null); // ปิดกล่องยืนยันก่อน วงหมุนจะได้ไม่ซ้อนบนกล่อง
    const role = edits[row.id]?.role;
    if (kind === "approve") {
      await run(row.id, () => approveRegisterRequest(row.id, { role: role && role !== row.role ? role : null }), { withLink: true });
    } else if (kind === "reissue") {
      await run(row.id, () => reissueSetupLink(row.employee_id), { withLink: true });
    } else {
      await run(row.id, () => (kind === "reject" ? rejectRegisterRequest(row.id) : deleteUser(row.employee_id)));
    }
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
    <div className="users-page page-fit quick-in">
      <div className="users-menu">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            data-tab-on={section === s.id || undefined}
            onClick={() => changeSection(s.id)}
            className={`users-menu-button ${
              section === s.id
                ? "users-menu-button-active"
                : "users-menu-button-idle"
            }`}
          >
            {s.label}
            {/* ไม่มีคำขอ = ไม่โชว์ป้าย (ป้ายลอยนอกความกว้างแท็บ เส้นใต้กับแท็บข้างๆ จึงไม่ขยับ) */}
            {pendingCounts[s.id] > 0 && (
              <span className="users-badge">{pendingCounts[s.id] > 999 ? "999+" : pendingCounts[s.id]}</span>
            )}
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
          className="users-push-right refresh-button"
          title="Refresh"
        >
          <RefreshCw className={`users-icon ${section === "register" && loading ? "users-spin" : ""}`} /> <span className="users-refresh-text">Refresh</span>
        </button>
      </div>

      {/* {section === "register" && tab === "approved" && (
        <p className="px-3 py-2 text-xs text-[#0C5CA8] bg-blue-50 border-l-4 border-[#0C5CA8] rounded-r-lg">Approved. The account activates once the user sets a password</p>
      )} */}

      {error && <div className="users-error">{error}</div>}

      {/* วาดที่ body: ฉากเบลอคลุมทั้งจอ ไม่ถูกกรอบของหน้าตัด */}
      {link && createPortal(
        <div ref={popupMotion} className="users-overlay" data-anim="" onClick={() => setLink(null)}>
        <div role="dialog" aria-modal="true" className="users-dialog" onClick={(e) => e.stopPropagation()}>
          <div className="users-dialog-icon">
            <Link2 className="users-icon-lg" />
          </div>
          <h2 className="users-dialog-title">Password link generated</h2>
          <p className="users-dialog-text">Copy this link and send it to the user. It works only once</p>
          <div className="users-dialog-user">
            <span className="users-dialog-name">{link.name}</span>
            <span className="users-dialog-id">{link.userId}</span>
          </div>
          <div className="users-password-row">
            <input readOnly value={link.url} onFocus={(e) => e.target.select()}
              className="users-password-box" />
            <button type="button" onClick={copyLink}
              className={`users-copy-button ${copied ? "users-copy-done" : "users-copy-idle"}`}>
              {copied ? <Check className="users-icon-sm" /> : <Copy className="users-icon-sm" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="users-dialog-note">This link is shown only once. If it's lost, generate a new one</p>
          <button type="button" onClick={() => setLink(null)}
            className="users-dialog-close">Close</button>
        </div>
        </div>,
        document.body
      )}

      {section === "users" ? (
        <UsersListPanel key={panelKey} roles={roles} currentUser={currentUser} onLink={showLink} onError={setErrorStable} />
      ) : section === "reset" ? (
        <UsersResetRequestsPanel key={panelKey} onLink={showLink} initialPending={resetPending} sort={sort} onSort={changeSort} query={query} onQuery={setQuery} />
      ) : (
      <div className="users-panel fit-grow">
        {/* ปุ่มสลับ รายการ และจำนวน อยู่ในกรอบเดียวกัน (key อยู่ที่รายการ ปุ่มสลับจึงเลื่อนได้) */}
        <div className="table-card fit-fill">
        <UsersSwitch
          tabs={TABS}
          value={tab}
          onChange={changeTab}
          sort={sort}
          onSort={changeSort}
          query={query}
          onQuery={setQuery}
          counts={counts}
        />
        <div key={tab} ref={bodyRef} className={`users-body ${swapped ? "tab-swap" : ""}`}>
        {total > 0 && rows.length === 0 && (
          <div className="users-empty">
            <UsersNoMatch tabs={TABS} value={tab} counts={counts} onChange={changeTab} />
          </div>
        )}
        {shownTab && total === 0 && (
          <div className="users-empty">
            <EmptyState
              title={shownTab === "pending" ? "No pending account requests" : "No approved requests yet"}
              desc={shownTab === "pending" ? "Incoming requests will appear here" : "Approved requests will appear here"}
            />
          </div>
        )}
        {rows.map((row) => {
          const edit = edits[row.id] || {};
          const busy = busyId === row.id;
          return (
            <div key={row.id} className="users-item users-row">
              <UsersIdentity firstName={row.first_name} lastName={row.last_name} employeeId={row.employee_id} query={query} />
              <div className="users-email"><Highlight text={row.email} q={query} words /></div>
              <div data-label={shownTab === "approved" ? "Department" : undefined}>
                {shownTab === "pending" ? (
                  <Dropdown
                    value={edit.role ?? row.role}
                    onChange={(role) => setEdit(row.id, "role", role)}
                    options={roles
                      .filter((r) => r.name !== "superadmin")
                      .filter((r) => isSuperadmin || r.name !== "admin" || r.name === row.role)
                      .map((r) => ({ value: r.name, label: r.name_th || r.name }))}
                    className="users-role-select"
                  />
                ) : (
                  roleLabel(row.role)
                )}
              </div>
              <UsersDate value={rowDate(row, tab)} label={shownTab === "pending" ? "Requested on" : "Link created on"} />
              <div className="users-actions">
                {shownTab === "pending" && (
                  <>
                    <button type="button" disabled={busy} onClick={() => approve(row)}
                      className="users-approve-button">
                      <Check className="users-icon-sm" /> Approve
                    </button>
                    <button type="button" disabled={busy} onClick={() => reject(row)}
                      className="users-reject-button">
                      <X className="users-icon-sm" /> Reject
                    </button>
                  </>
                )}
                {shownTab === "approved" && (
                  <button type="button" disabled={busy} onClick={() => reissue(row)}
                    className="users-detail-button">
                    <Link2 className="users-icon-sm" /> New link
                  </button>
                )}
                {shownTab === "approved" && (
                  <button type="button" disabled={busy} onClick={() => remove(row)} title="Cancel account"
                    className="users-reject-button">
                    <Trash2 className="users-icon-sm" /> Cancel
                  </button>
                )}
              </div>
            </div>
          );
        })}
        </div>
        <div className="table-footer">{shownTab && <TableCount shown={rows.length} total={total} />}</div>
        </div>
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
          <div className="users-confirm-user">
            <span className="users-dialog-name">{confirmDel.row.first_name} {confirmDel.row.last_name}</span>
            <span className="users-dialog-id">{confirmDel.row.employee_id}</span>
          </div>
          {confirmDel.kind === "approve" && (
            <div className="users-confirm-row">
              <span className="users-muted">Department</span>
              <span className="users-brand-strong">{roleLabel(edits[confirmDel.row.id]?.role ?? confirmDel.row.role)}</span>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
