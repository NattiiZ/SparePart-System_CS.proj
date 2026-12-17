// แท็บคำขอสมัคร / คำขอรีเซ็ตรหัสผ่าน ในหน้าจัดการผู้ใช้
import { useEffect, useState } from "react";
import { runAction } from "../../utils/action-status";
import { Check, CheckCircle2, ChevronDown, KeyRound, Link2, X, XCircle } from "lucide-react";
import EmptyState from "../../components/empty-state";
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
  const [switched, setSwitched] = useState(false); // สลับแท็บย่อยแล้ว (เปิดหน้าครั้งแรกทั้งแผงเด้งอยู่แล้ว ไม่เด้งซ้อน)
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

  // เปิดหน้า: รอข้อมูลชุดแรกก่อน แท็บย่อยกับเนื้อหาจะได้ค่อยๆ เข้าพร้อมกันทั้งแผง
  if (!rows && !switched) return null;

  return (
    <div className="users-requests-panel fit-grow">
      <div className="users-requests-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            data-tab-on={tab === t.id || undefined}
            onClick={() => changeTab(t.id)}
            className={`users-requests-tab ${
              tab === t.id ? "users-requests-tab-active" : "users-requests-tab-idle"
            }`}
          >
            {t.label}
          </button>
        ))}
        <TabIndicator value={tab} variant="pill" />
      </div>

      {/* {tab === "approved" && (
        <p className="px-3 py-2 text-xs text-[#0C5CA8] bg-blue-50 border-l-4 border-[#0C5CA8] rounded-r-lg">Approved. Waiting for the user to set a new password</p>
      )} */}

      {error && <div className="users-requests-error">{error}</div>}

      {rows && (
      <div key={tab} className={`users-requests-panel fit-grow ${switched ? "tab-rise" : ""}`}>
      {rows.length === 0 && (
        <div className="users-requests-empty">
          <EmptyState
            icon={KeyRound}
            title={tab === "pending" ? "No pending password reset requests" : "No approved requests yet"}
            desc={tab === "pending" ? "Password reset requests will appear here" : "Approved requests will appear here"}
          />
        </div>
      )}

      <div className="users-requests-list fit-list">
      {rows.map((row) => {
        const busy = busyId === row.id;
        const allMatch = row.matches && FIELDS.every((f) => row.matches[f.key]);
        // แท็บApproved แสดงแบบย่ออย่างเดียว ไม่ต้องขยาย
        const expandable = tab === "pending";
        const open = expandable && expanded.has(row.id);
        const badge = !expandable
          ? null
          : !row.account
          ? { label: "Account not found", cls: "users-requests-badge-missing" }
          : allMatch
            ? { label: "All data matches", cls: "users-requests-badge-match" }
            : { label: "Some fields do not match", cls: "users-requests-badge-mismatch" };

        return (
          <div key={row.id} className="users-requests-card">
            <div className="users-requests-card-head">
              <button type="button" onClick={() => expandable && toggle(row.id)} aria-expanded={expandable ? open : undefined}
                className={`users-requests-card-toggle ${expandable ? "users-requests-clickable" : "users-requests-static"}`}>
                {expandable && <ChevronDown className={`users-requests-chevron ${open ? "users-requests-chevron-open" : ""}`} />}
                <div className="users-requests-shrink-box">
                  <p className="users-requests-card-title">
                    <span className="users-requests-mono-bold">{row.submitted.employee_id}</span>
                    <span className="users-requests-gap-left">{row.submitted.first_name} {row.submitted.last_name}</span>
                  </p>
                  <p className="users-requests-card-meta">Requested {formatDate(row.created_at)}</p>
                </div>
                {badge && <span className={`users-requests-badge ${badge.cls}`}>{badge.label}</span>}
              </button>

              <div className="users-requests-card-actions">
                {tab === "pending" && (
                  <>
                    <button type="button" disabled={busy || !row.account} onClick={() => approve(row)}
                      className="users-requests-approve-button">
                      <Check className="users-requests-icon-sm" /> Approve
                    </button>
                    <button type="button" disabled={busy} onClick={() => reject(row)}
                      className="users-requests-reject-button">
                      <X className="users-requests-icon-sm" /> Reject
                    </button>
                  </>
                )}
                {tab === "approved" && (
                  <button type="button" disabled={busy} onClick={() => reissue(row)}
                    className="users-requests-detail-button">
                    <Link2 className="users-requests-icon-sm" /> New link
                  </button>
                )}
              </div>
            </div>

            {open && (
              <div className="users-requests-card-body">
                <table className="users-requests-compare-table">
                  <thead className="users-requests-compare-head">
                    <tr>
                      <th className="users-requests-th-field">Field</th>
                      <th className="users-requests-th">Submitted</th>
                      <th className="users-requests-th">In account</th>
                      <th className="users-requests-th-status"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {FIELDS.map((f) => {
                      const ok = row.matches?.[f.key];
                      return (
                        <tr key={f.key} className="users-requests-compare-row">
                          <td className="users-requests-td-muted">{f.label}</td>
                          <td className="users-requests-td-ellipsis">{row.submitted[f.key]}</td>
                          <td className="users-requests-td-ellipsis">{row.account ? row.account[f.key] : "-"}</td>
                          <td className="users-requests-td">
                            {row.account &&
                              (ok ? <CheckCircle2 className="users-requests-match-icon" /> : <XCircle className="users-requests-mismatch-icon" />)}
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

      <div className="table-footer list-footer">Showing {rows.length} of {rows.length}</div>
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
          <div className="users-requests-dialog-user">
            <span className="users-requests-dialog-name">{confirmDel.row.submitted.first_name} {confirmDel.row.submitted.last_name}</span>
            <span className="users-requests-dialog-id">{confirmDel.row.submitted.employee_id}</span>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
