// หน้า Overview ของแอดมิน: เฉพาะเรื่องผู้ใช้ สรุปเป็นรายวัน (คำขอใหม่/อนุมัติวันนี้ + คำขอที่ยังรออยู่)
import { useEffect, useState } from "react";
import { ArrowRight, KeyRound, UserCheck, UserRoundCheck, UserRoundX } from "lucide-react";
import { getErrorMessage, getPasswordResetRequests, getRegisterRequests, getUsers } from "../../services/api";
import { NOTIFY_POLL_MS, ROLE_LABELS } from "../../config";
import { formatWhen } from "../packing/packing-groups";
import { isToday } from "./work-jobs";
import QueueBody, { QUEUE_LIMIT } from "./queue-body";
import StatCard from "./stat-card";

import "../../styles/pages/overview.css";

const formatNumber = (n) => Number(n || 0).toLocaleString();
const formatRole = (code) => ROLE_LABELS[String(code || "").toLowerCase()] || code || "-";
const fullName = (r) => r.full_name || [r.first_name, r.last_name].filter(Boolean).join(" ");

// รายการคำขอที่รออนุมัติ กดแล้วไปที่แท็บนั้นในหน้า Users
function RequestCard({ title, rows, loading, message, detail, onOpen }) {
  return (
    <section className="ov-card overview-ov-side-card">
      <div className="overview-queue-head">
        <h2 className="ov-section-title">{title}</h2>
        {rows?.length > 0 && <span className="overview-ov-count-pill">{formatNumber(rows.length)}</span>}
      </div>
      <QueueBody loading={loading} message={message}>
        {rows?.slice(0, QUEUE_LIMIT).map((r) => (
          <button key={r.id} type="button" className="overview-ov-side-row group" onClick={onOpen}>
            <span className="overview-queue-text">
              <span className="overview-ov-part-no">{fullName(r) || r.employee_id}</span>
              <span className="overview-ov-part-desc">{detail(r)}</span>
            </span>
            <ArrowRight className="overview-ov-side-arrow" />
          </button>
        ))}
        {rows?.length > QUEUE_LIMIT && (
          <button type="button" className="overview-ov-link" onClick={onOpen}>View all {formatNumber(rows.length)}</button>
        )}
      </QueueBody>
    </section>
  );
}

export default function AdminOverview({ onNavigate, currentUser }) {
  const [data, setData] = useState(null); // { register, reset, approved, users } / null = ยังไม่ได้ข้อมูล
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // silent = รีเฟรชเบื้องหลัง: พลาดก็เก็บข้อมูลเดิมไว้ รอบหน้าค่อยลองใหม่
    const load = (silent) =>
      Promise.all([getRegisterRequests(), getPasswordResetRequests(), getUsers()])
        .then(([register, reset, users]) => {
          if (cancelled) return;
          // คำขอรีเซ็ต: ชื่อ/รหัสที่ผู้ใช้กรอกอยู่ใน submitted
          const isPending = (r) => r.status === "pending";
          const approvedToday = (r) => r.status === "approved" && isToday(r.reviewed_at);
          setData({
            register: register.filter(isPending),
            reset: reset.filter(isPending).map((r) => ({ ...r, ...r.submitted })),
            approved: { register: register.filter(approvedToday).length, reset: reset.filter(approvedToday).length },
            users,
          });
          setError("");
        })
        .catch((err) => !cancelled && !silent && setError(getErrorMessage(err, "Couldn't load user data")));
    load(false);
    const timer = setInterval(() => load(true), NOTIFY_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const users = data?.users ?? [];
  const waiting = users.filter((u) => u.is_active && !u.has_password);

  const roleCounts = new Map();
  users.forEach((u) => roleCounts.set(formatRole(u.role), (roleCounts.get(formatRole(u.role)) || 0) + 1));
  const byRole = [...roleCounts].sort((a, b) => b[1] - a[1]);

  const loading = !data && !error;
  const show = (n) => (data ? formatNumber(n) : error ? "-" : "…");
  const status = data ? "" : error ? "Couldn't load user data" : "Loading data...";
  const newToday = (rows) => (data ? `${formatNumber(rows.filter((r) => isToday(r.created_at)).length)} new today` : status);
  const open = (search) => () => onNavigate("accounts", search);

  const cards = [
    { key: "reg", title: "Account Requests", value: show(data?.register.length), unit: "pending", sub: newToday(data?.register),
      icon: UserCheck, tone: "blue", onClick: open("?section=register") },
    { key: "reset", title: "Password Resets", value: show(data?.reset.length), unit: "pending", sub: newToday(data?.reset),
      icon: KeyRound, tone: "amber", onClick: open("?section=reset") },
    { key: "waiting", title: "Password Not Set", value: show(waiting.length), unit: "accounts", sub: "Approved, user hasn't set a password",
      icon: UserRoundX, tone: "red", onClick: open("?section=register&tab=approved") },
    { key: "approved", title: "Approved Today", value: show(data && data.approved.register + data.approved.reset), unit: "requests",
      sub: data ? `${formatNumber(data.approved.register)} accounts · ${formatNumber(data.approved.reset)} password resets` : status,
      icon: UserRoundCheck, tone: "green", onClick: open("?section=users") },
  ];

  return (
    <div className="app-container">
      <main className="main-content overview-ov-page">
        <header className="topbar">
          <div>
            <h1>Welcome{currentUser?.name ? `, ${currentUser.name}` : ""}</h1>
            <p>{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" })} · user requests and accounts</p>
          </div>
        </header>

        {error && <div className="error-message">{error}</div>}

        <div className="overview-ov-stats-grid">
          {cards.map(({ key, ...card }) => <StatCard key={key} {...card} />)}
        </div>

        <div className="overview-ov-main-grid">
          <RequestCard
            title="Account Requests"
            rows={data?.register}
            loading={loading}
            message={status || (data.register.length === 0 ? "No pending account requests" : "")}
            detail={(r) => [r.employee_id, formatRole(r.role), formatWhen(r.created_at)].filter(Boolean).join(" · ")}
            onOpen={open("?section=register")}
          />
          <RequestCard
            title="Password Resets"
            rows={data?.reset}
            loading={loading}
            message={status || (data.reset.length === 0 ? "No pending password resets" : "")}
            detail={(r) => [r.employee_id, formatWhen(r.created_at)].filter(Boolean).join(" · ")}
            onOpen={open("?section=reset")}
          />
          <section className="ov-card overview-ov-side-card">
            <div className="overview-queue-head">
              <h2 className="ov-section-title">Users by Role</h2>
            </div>
            <QueueBody loading={loading} message={status}>
              {byRole.map(([label, count]) => (
                <button key={label} type="button" className="overview-ov-side-row" onClick={open("?section=users")}>
                  <span className="overview-ov-side-label">{label}</span>
                  <span className="overview-ov-side-value"><strong>{formatNumber(count)}</strong> accounts</span>
                </button>
              ))}
            </QueueBody>
          </section>
        </div>
      </main>
    </div>
  );
}
