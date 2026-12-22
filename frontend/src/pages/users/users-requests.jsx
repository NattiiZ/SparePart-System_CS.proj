// แท็บคำขอสมัคร / คำขอรีเซ็ตรหัสผ่าน ในหน้าจัดการผู้ใช้
import { useEffect, useRef, useState } from "react";
import useFilterFade from "../../hooks/use-filter-fade";
import { runAction } from "../../utils/action-status";
import { Check, CheckCircle2, ChevronDown, KeyRound, Link2, X, XCircle } from "lucide-react";
import Highlight from "../../components/highlight";
import EmptyState from "../../components/empty-state";
import TableCount from "../../components/table-count";
import ConfirmDialog from "../../components/confirm-dialog";
import UsersSwitch from "./users-switch";
import UsersIdentity from "./users-identity";
import UsersDate from "./users-date";
import UsersNoMatch from "./users-no-match";
import { rowDate, searchCounts, searchRows, sortRows } from "./users-rows";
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

// ชื่อและอีเมลที่โชว์ในแถว = ข้อมูลในระบบ (ไม่พบบัญชี = ใช้ค่าที่กรอกมา) ค่าที่กรอกดูได้ในช่องตรวจสอบ
const personOf = (row) => row.account ?? row.submitted;

// initialPending = รายการรออนุมัติที่หน้าแม่โหลดไว้แล้ว (ตอนนับจำนวนบนแท็บ) เปิดแล้วขึ้นทันที
// แสดงลิงก์ที่ได้หลังอนุมัติ ใช้ตัวเดียวกับหน้าAccount requests
export default function UsersResetRequestsPanel({ onLink, initialPending = null, sort, onSort, query, onQuery }) {
  // แท็บอ่าน/เก็บใน URL (?tab=approved)
  const [tab, setTab] = useState(() => getParam("tab", TABS, "pending"));
  const [switched, setSwitched] = useState(false); // สลับแท็บย่อยแล้ว (เปิดหน้าครั้งแรกทั้งแผงเด้งอยู่แล้ว ไม่เล่นซ้อน)
  // โหลดทั้งสองแท็บไว้ล่วงหน้า สลับแท็บแล้วขึ้นทันที (null = ยังโหลดไม่เสร็จ)
  const [lists, setLists] = useState({ pending: initialPending, approved: null });
  const counts = searchCounts(lists, query);
  const total = lists[tab]?.length ?? 0;
  const rows = lists[tab] && sortRows(searchRows(lists[tab], query), tab, sort);
  const bodyRef = useRef(null);
  useFilterFade(bodyRef, sort);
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
    if (id === tab) return load(); // กดปุ่มเดิมซ้ำ = โหลดรายการใหม่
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

  // กรอบเดียว: ปุ่มสลับ รายการ จำนวน กดที่แถวเพื่อกางดูผลเทียบข้อมูล (class ร่วมอยู่ใน users.css)
  return (
    <>
      {error && <div className="users-error">{error}</div>}

      <div className="users-panel fit-grow">
        <div className="table-card fit-fill">
        <UsersSwitch
          tabs={TABS}
          value={tab}
          onChange={changeTab}
          sort={sort}
          onSort={onSort}
          query={query}
          onQuery={onQuery}
          counts={counts}
        />
        <div key={tab} ref={bodyRef} className={`users-body ${switched ? "tab-swap" : ""}`}>
        {total > 0 && rows.length === 0 && (
          <div className="users-empty">
            <UsersNoMatch tabs={TABS} value={tab} counts={counts} onChange={changeTab} />
          </div>
        )}
        {rows && total === 0 && (
          <div className="users-empty">
            <EmptyState
              icon={KeyRound}
              title={tab === "pending" ? "No pending password reset requests" : "No approved requests yet"}
              desc={tab === "pending" ? "Password reset requests will appear here" : "Approved requests will appear here"}
            />
          </div>
        )}
        {rows?.map((row) => {
          const busy = busyId === row.id;
          const person = personOf(row);
          const allMatch = row.matches && FIELDS.every((f) => row.matches[f.key]);
          // แท็บ Approved ไม่ต้องเทียบข้อมูลแล้ว
          const pending = tab === "pending";
          const open = pending && expanded.has(row.id);
          const badge = !row.account
            ? { label: "Not found", cls: "users-status-missing" }
            : allMatch
              ? { label: "Matched", cls: "users-status-match" }
              : { label: "Mismatch", cls: "users-status-mismatch" };
          return (
            <div key={row.id} className={`users-item ${open ? "users-requests-open" : ""}`}>
              {/* กดตรงไหนของแถวก็กางได้ (คีย์บอร์ดกดที่ปุ่มชื่อ) */}
              <div className={`users-row ${pending ? "users-requests-clickable" : ""}`}
                onClick={pending ? () => toggle(row.id) : undefined}>
                {pending ? (
                  <button type="button" aria-expanded={open} className="users-requests-toggle" title={open ? "Hide details" : "Compare with account data"}>
                    <UsersIdentity firstName={person.first_name} lastName={person.last_name} employeeId={row.submitted.employee_id} query={query}>
                      <ChevronDown className={`users-requests-chevron ${open ? "users-requests-chevron-open" : ""}`} />
                    </UsersIdentity>
                  </button>
                ) : (
                  <UsersIdentity firstName={person.first_name} lastName={person.last_name} employeeId={row.submitted.employee_id} query={query} />
                )}
                <div className="users-email"><Highlight text={person.email} q={query} words /></div>
                {/* แท็บ Approved เว้นช่องนี้ว่างไว้ ช่องอื่นจึงตรงกับแท็บ Pending */}
                <div>{pending && <span className={`users-status ${badge.cls}`}>{badge.label}</span>}</div>
                <UsersDate value={rowDate(row, tab)} label={pending ? "Requested on" : "Link created on"} />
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
                    // ค่าที่ผู้ใช้กรอกมา พร้อมไอคอนบอกว่าตรงกับในระบบ (ในแถวด้านบน) ไหม
                    <>
                      <div className="users-requests-caption">Entered by user</div>
                      <div className="users-requests-fields">
                        {FIELDS.map((f) => {
                          const ok = row.matches?.[f.key];
                          return (
                            <div key={f.key} className={`users-requests-tile ${ok ? "" : "users-requests-tile-wrong"}`}>
                              {ok
                                ? <CheckCircle2 className="users-requests-tile-icon" aria-label="Matches the account" />
                                : <XCircle className="users-requests-tile-icon" aria-label="Does not match the account" />}
                              <span className="users-requests-field-label">{f.label}</span>
                              <span className="users-requests-field-entered"><Highlight text={row.submitted[f.key] || "-"} q={query} words /></span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        </div>
        <div className="table-footer">{rows && <TableCount shown={rows.length} total={total} />}</div>
        </div>
      </div>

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
            <span className="users-dialog-name">{personOf(confirmDel.row).first_name} {personOf(confirmDel.row).last_name}</span>
            <span className="users-dialog-id">{confirmDel.row.submitted.employee_id}</span>
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
