import { useEffect, useState } from "react";
import { Check, CheckCircle2, ChevronDown, KeyRound, Link2, X, XCircle } from "lucide-react";
import EmptyState from "./EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import {
  approvePasswordResetRequest,
  getErrorMessage,
  getPasswordResetRequests,
  reissueSetupLink,
  rejectPasswordResetRequest,
} from "../services/api";
import { getParam, setParams } from "../services/route";

import styles from "../styles/ResetRequestsPanel.module.css";
// ข้อความในป็อปอัพยืนยันแต่ละแบบ
const CONFIRM_TEXT = {
  approve: { tone: "primary", title: "อนุมัติคำขอรีเซ็ตรหัสผ่าน", message: "ระบบจะสร้างลิงก์ตั้งรหัสผ่านใหม่", confirmLabel: "อนุมัติ" },
  approveMismatch: { tone: "danger", title: "อนุมัติทั้งที่ข้อมูลไม่ตรง", confirmLabel: "อนุมัติ" },
  reject: { tone: "danger", title: "ลบคำขอรีเซ็ตรหัสผ่าน", message: "คำขอนี้จะถูกลบออกจากระบบ", confirmLabel: "ลบคำขอ" },
  reissue: { tone: "primary", title: "สร้างลิงก์ตั้งรหัสผ่านใหม่", message: "ลิงก์เดิมจะใช้งานไม่ได้", confirmLabel: "สร้างลิงก์ใหม่" },
};

const TABS = [
  { id: "pending", label: "รออนุมัติ" },
  { id: "approved", label: "อนุมัติแล้ว" },
];

const FIELDS = [
  { key: "email", label: "อีเมล" },
  { key: "first_name", label: "ชื่อ" },
  { key: "last_name", label: "นามสกุล" },
];

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

// แสดงลิงก์ที่ได้หลังอนุมัติ ใช้ตัวเดียวกับหน้าคำขอสร้างบัญชี
export default function ResetRequestsPanel({ onLink }) {
  // แท็บอ่าน/เก็บใน URL (?tab=approved)
  const [tab, setTab] = useState(() => getParam("tab", TABS, "pending"));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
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

    getPasswordResetRequests(tab)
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
    setParams({ tab: id === "pending" ? null : id });
    load();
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

  return (
    <div className={`${styles.panel} fit-grow`}>
      <div className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => changeTab(t.id)}
            className={`${styles.tab} ${
              tab === t.id ? styles.tabActive : styles.tabIdle
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* {tab === "approved" && (
        <p className="px-3 py-2 text-xs text-[#0C5CA8] bg-blue-50 border-l-4 border-[#0C5CA8] rounded-r-lg">อนุมัติแล้ว รอผู้ใช้ตั้งรหัสผ่านใหม่ผ่านลิงก์</p>
      )} */}

      {error && <div className={styles.error}>{error}</div>}

      {!loading && rows.length === 0 && (
        <div className={styles.empty}>
          <EmptyState
            icon={KeyRound}
            title={tab === "pending" ? "ไม่มีคำขอรีเซ็ตรหัสผ่านที่รออนุมัติ" : "ยังไม่มีคำขอที่อนุมัติแล้ว"}
            desc={tab === "pending" ? "เมื่อมีผู้ขอรีเซ็ตรหัสผ่าน รายการจะแสดงที่นี่" : "คำขอที่อนุมัติแล้วจะแสดงที่นี่"}
          />
        </div>
      )}

      <div className={`${styles.list} fit-list`}>
      {rows.map((row) => {
        const busy = busyId === row.id;
        const allMatch = row.matches && FIELDS.every((f) => row.matches[f.key]);
        // แท็บอนุมัติแล้ว แสดงแบบย่ออย่างเดียว ไม่ต้องขยาย
        const expandable = tab === "pending";
        const open = expandable && expanded.has(row.id);
        const badge = !expandable
          ? null
          : !row.account
          ? { label: "ไม่พบบัญชี", cls: styles.badgeMissing }
          : allMatch
            ? { label: "ข้อมูลตรงทั้งหมด", cls: styles.badgeMatch }
            : { label: "ข้อมูลไม่ตรงบางช่อง", cls: styles.badgeMismatch };

        return (
          <div key={row.id} className={styles.card}>
            <div className={styles.cardHead}>
              <button type="button" onClick={() => expandable && toggle(row.id)} aria-expanded={expandable ? open : undefined}
                className={`${styles.cardToggle} ${expandable ? styles.clickable : styles.static}`}>
                {expandable && <ChevronDown className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`} />}
                <div className={styles.shrinkBox}>
                  <p className={styles.cardTitle}>
                    <span className={styles.monoBold}>{row.submitted.employee_id}</span>
                    <span className={styles.gapLeft}>{row.submitted.first_name} {row.submitted.last_name}</span>
                  </p>
                  <p className={styles.cardMeta}>ส่งคำขอ {formatDate(row.created_at)}</p>
                </div>
                {badge && <span className={`${styles.badge} ${badge.cls}`}>{badge.label}</span>}
              </button>

              <div className={styles.cardActions}>
                {tab === "pending" && (
                  <>
                    <button type="button" disabled={busy || !row.account} onClick={() => approve(row)}
                      className={styles.approveButton}>
                      <Check className={styles.iconSm} /> อนุมัติ
                    </button>
                    <button type="button" disabled={busy} onClick={() => reject(row)}
                      className={styles.rejectButton}>
                      <X className={styles.iconSm} /> ปฏิเสธ
                    </button>
                  </>
                )}
                {tab === "approved" && (
                  <button type="button" disabled={busy} onClick={() => reissue(row)}
                    className={styles.detailButton}>
                    <Link2 className={styles.iconSm} /> สร้างลิงก์ใหม่
                  </button>
                )}
              </div>
            </div>

            {open && (
              <div className={styles.cardBody}>
                <table className={styles.compareTable}>
                  <thead className={styles.compareHead}>
                    <tr>
                      <th className={styles.thField}>ข้อมูล</th>
                      <th className={styles.th}>ที่กรอกมา</th>
                      <th className={styles.th}>ในบัญชี</th>
                      <th className={styles.thStatus}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {FIELDS.map((f) => {
                      const ok = row.matches?.[f.key];
                      return (
                        <tr key={f.key} className={styles.compareRow}>
                          <td className={styles.tdMuted}>{f.label}</td>
                          <td className={styles.tdEllipsis}>{row.submitted[f.key]}</td>
                          <td className={styles.tdEllipsis}>{row.account ? row.account[f.key] : "-"}</td>
                          <td className={styles.td}>
                            {row.account &&
                              (ok ? <CheckCircle2 className={styles.matchIcon} /> : <XCircle className={styles.mismatchIcon} />)}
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

      {!loading && <div className="table-footer list-footer">แสดง {rows.length} จาก {rows.length} รายการ</div>}

      {confirmDel && (
        <ConfirmDialog
          open
          {...CONFIRM_TEXT[confirmDel.kind]}
          message={confirmDel.kind === "approveMismatch"
            ? `ข้อมูลไม่ตรงกับบัญชี: ${confirmDel.mismatched.join(", ")}`
            : CONFIRM_TEXT[confirmDel.kind].message}
          busy={busyId === confirmDel.row.id}
          onConfirm={submitDelete}
          onCancel={() => setConfirmDel(null)}
        >
          <div className={styles.dialogUser}>
            <span className={styles.dialogName}>{confirmDel.row.submitted.first_name} {confirmDel.row.submitted.last_name}</span>
            <span className={styles.dialogId}>{confirmDel.row.submitted.employee_id}</span>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
