// แท็บคำขอสมัคร / คำขอรีเซ็ตรหัสผ่าน ในหน้าจัดการผู้ใช้
import { useEffect, useState } from "react";
import { runAction } from "../../utils/action-status";
import { Check, CheckCircle2, ChevronDown, KeyRound, Link2, X, XCircle } from "lucide-react";
import EmptyState from "../../components/empty-state";
import TableCount from "../../components/table-count";
import ConfirmDialog from "../../components/confirm-dialog";
import TabIndicator from "../../components/tab-indicator";
import {
  approvePasswordResetRequest,
  getErrorMessage,
  getPasswordResetRequests,
  reissueSetupLink,
  rejectPasswordResetRequest,
} from "../../services/api";
import { getParam, setParams } from "../../utils/route";

import "../../styles/pages/users-requests.css";
// ข้อความในป็อปอัพยืนยันแต่ละแบบ
const CONFIRM_TEXT = {
  approve: { tone: "primary", title: "Approve password reset request", message: "A new password link will be generated", confirmLabel: "Approve" },
  approveMismatch: { tone: "danger", title: "Approve despite mismatched data", confirmLabel: "Approve" },
  reject: { tone: "danger", title: "Delete password reset request", message: "This request will be removed from the system", confirmLabel: "Delete request" },
  reissue: { tone: "primary", title: "Generate new password link", message: "The previous link will stop working", confirmLabel: "New link" },
};

const TABS = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
];

const FIELDS = [
  { key: "email", label: "Email" },
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
];

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

// initialPending = รายการรออนุมัติที่หน้าแม่โหลดไว้แล้ว (ตอนนับจำนวนบนแท็บ) เปิดแล้วขึ้นทันที
// แสดงลิงก์ที่ได้หลังอนุมัติ ใช้ตัวเดียวกับหน้าAccount requests
export default function UsersResetRequestsPanel({ onLink, initialPending = null }) {
  // แท็บอ่าน/เก็บใน URL (?tab=approved)
  const [tab, setTab] = useState(() => getParam("tab", TABS, "pending"));
  const [switched, setSwitched] = useState(false); // สลับแท็บย่อยแล้ว (เปิดหน้าครั้งแรกทั้งแผงเด้งอยู่แล้ว ไม่เล่นซ้อน)
  // โหลดทั้งสองแท็บไว้ล่วงหน้า สลับแท็บแล้วขึ้นทันที (null = ยังโหลดไม่เสร็จ)
  const [lists, setLists] = useState({ pending: initialPending, approved: null });
  const rows = lists[tab];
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

    for (const { id } of TABS) {
      getPasswordResetRequests(id)
        .then((data) => !cancelled && setLists((prev) => ({ ...prev, [id]: data })))
        .catch((err) => {
          if (cancelled) return;
          setError(getErrorMessage(err, "Couldn't load list"));
          setLists((prev) => ({ ...prev, [id]: prev[id] ?? [] }));
        });
    }

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const load = () => {
    setError("");
    setReloadKey((k) => k + 1);
  };

  const changeTab = (id) => {
    if (id === tab) return;
    setTab(id);
    setSwitched(true);
    setParams({ tab: id === "pending" ? null : id });
    load();
  };

  // ได้ลิงก์กลับมา (action คืนค่า) = โชว์ลิงก์ต่อหลังวงหมุนปิดแล้ว ไม่ขึ้น Success ซ้อน
  const run = async (id, action, { withLink = false } = {}) => {
    setBusyId(id);
    setError("");
    try {
      const data = await runAction("Saving...", action, withLink ? { success: null } : undefined);
      if (withLink) onLink(data);
      load();
    } catch (err) {
      setError(getErrorMessage(err, "Something went wrong. Please try again."));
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
    setConfirmDel(null); // ปิดกล่องยืนยันก่อน วงหมุนจะได้ไม่ซ้อนบนกล่อง
    if (kind === "reject") await run(row.id, () => rejectPasswordResetRequest(row.id));
    else if (kind === "reissue") await run(row.id, () => reissueSetupLink(row.submitted.employee_id), { withLink: true });
    else await run(row.id, () => approvePasswordResetRequest(row.id), { withLink: true });
  };

  // เปิดหน้า: รอข้อมูลชุดแรกก่อน แท็บย่อยกับเนื้อหาจะได้ค่อยๆ เข้าพร้อมกันทั้งแผง
  if (!rows && !switched) return null;

  // การ์ดละคำขอ กดที่ชื่อเพื่อกางดูผลเทียบข้อมูล (กรอบ ปุ่ม แท็บย่อย ใช้ class ร่วมใน users.css)
  return (
    <>
      <div className="users-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            data-tab-on={tab === t.id || undefined}
            onClick={() => changeTab(t.id)}
            className={`users-tab ${tab === t.id ? "users-tab-active" : "users-tab-idle"}`}
          >
            {t.label}
          </button>
        ))}
        <TabIndicator value={tab} variant="pill" />
      </div>

      {error && <div className="users-error">{error}</div>}

      {rows && (
      <div key={tab} className={`users-panel fit-grow ${switched ? "tab-swap" : ""}`}>
        {rows.length === 0 && (
          <div className="users-card">
            <EmptyState
              icon={KeyRound}
              title={tab === "pending" ? "No pending password reset requests" : "No approved requests yet"}
              desc={tab === "pending" ? "Password reset requests will appear here" : "Approved requests will appear here"}
            />
          </div>
        )}
        <div className="users-cards fit-list">
        {rows.length > 0 && (
          <div className={`users-head users-cols-reset ${tab === "pending" ? "users-requests-head-indent" : ""}`}>
            <span>Full name</span>
            <span>Employee ID</span>
            <span>Email</span>
            <span>Requested on</span>
            <span>Status</span>
          </div>
        )}
        {rows.map((row) => {
          const busy = busyId === row.id;
          const allMatch = row.matches && FIELDS.every((f) => row.matches[f.key]);
          // แท็บ Approved ไม่ต้องเทียบข้อมูลแล้ว
          const pending = tab === "pending";
          const open = pending && expanded.has(row.id);
          const badge = !row.account
            ? { label: "No account", cls: "users-status-missing" }
            : allMatch
              ? { label: "Match", cls: "users-status-match" }
              : { label: "Mismatch", cls: "users-status-mismatch" };
          return (
            <div key={row.id} className="users-card">
              {/* กดตรงไหนของแถวก็กางได้ (คีย์บอร์ดกดที่ปุ่มชื่อ) */}
              <div className={`users-row users-cols-reset ${pending ? "users-requests-clickable" : ""}`}
                onClick={pending ? () => toggle(row.id) : undefined}>
                <div className="users-name">
                  {pending ? (
                    <button type="button" aria-expanded={open} className="users-requests-toggle" title={open ? "Hide details" : "Compare with account data"}>
                      <ChevronDown className={`users-requests-chevron ${open ? "users-requests-chevron-open" : ""}`} />
                      {row.submitted.first_name} {row.submitted.last_name}
                    </button>
                  ) : (
                    <>{row.submitted.first_name} {row.submitted.last_name}</>
                  )}
                </div>
                <div data-label="Employee ID">{row.submitted.employee_id}</div>
                <div data-label="Email">{row.submitted.email}</div>
                <div data-label="Requested on">{formatDate(row.created_at)}</div>
                <div data-label="Status">
                  {pending
                    ? <span className={`users-status ${badge.cls}`}>{badge.label}</span>
                    : <span className="users-status users-status-link" title="Waiting for the user to set a password">Link created</span>}
                </div>
                <div className="users-actions" onClick={(e) => e.stopPropagation()}>
                  {pending ? (
                    <>
                      <button type="button" disabled={busy || !row.account} onClick={() => approve(row)}
                        className="users-approve-button">
                        <Check className="users-icon-sm" /> Approve
                      </button>
                      <button type="button" disabled={busy} onClick={() => reject(row)}
                        className="users-reject-button">
                        <X className="users-icon-sm" /> Reject
                      </button>
                    </>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => reissue(row)}
                      className="users-detail-button">
                      <Link2 className="users-icon-sm" /> New link
                    </button>
                  )}
                </div>
              </div>

              {open && (
                <div className="users-requests-compare">
                  {!row.account ? (
                    <p>No account found for employee ID {row.submitted.employee_id}</p>
                  ) : (
                    <table className="users-requests-compare-table">
                      <thead>
                        <tr>
                          <th className="users-requests-th-field">Field</th>
                          <th>User entered</th>
                          <th>In the system</th>
                          <th className="users-requests-th-result">Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {FIELDS.map((f) => {
                          const ok = row.matches?.[f.key];
                          return (
                            <tr key={f.key}>
                              <td className="users-requests-field-label">{f.label}</td>
                              <td className={ok ? "" : "users-requests-field-wrong"}>{row.submitted[f.key]}</td>
                              <td>{row.account[f.key]}</td>
                              <td>
                                <span className={`users-requests-result ${ok ? "users-requests-result-ok" : "users-requests-result-wrong"}`}>
                                  {ok ? <CheckCircle2 className="users-icon-sm" /> : <XCircle className="users-icon-sm" />}
                                  {ok ? "Same" : "Different"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          );
        })}
        </div>
        <div className="table-footer list-footer"><TableCount shown={rows.length} total={rows.length} /></div>
      </div>
      )}

      {confirmDel && (
        <ConfirmDialog
          open
          {...CONFIRM_TEXT[confirmDel.kind]}
          message={confirmDel.kind === "approveMismatch"
            ? `Data does not match the account: ${confirmDel.mismatched.join(", ")}`
            : CONFIRM_TEXT[confirmDel.kind].message}
          busy={busyId === confirmDel.row.id}
          onConfirm={submitDelete}
          onCancel={() => setConfirmDel(null)}
        >
          <div className="users-confirm-user">
            <span className="users-dialog-name">{confirmDel.row.submitted.first_name} {confirmDel.row.submitted.last_name}</span>
            <span className="users-dialog-id">{confirmDel.row.submitted.employee_id}</span>
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
