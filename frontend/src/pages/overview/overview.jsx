// หน้า Overview: การ์ดสรุปงานตามแผนกของผู้ใช้
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  CircleDollarSign,
  FileWarning,
  Inbox,
  PackageOpen,
  UserCheck,
  Users,
  KeyRound,
} from "lucide-react";
import {
  getErrorMessage,
  getLatestOrderSheet,
  getOrderSheets,
  getPackingSummaries,
  getPasswordResetRequests,
  getRegisterRequests,
  getUsers,
  isAdminRole,
} from "../../services/api";
import { getIsoWeek, isOpen, loadAllOrders, summarize, weekText } from "../../services/orders";
import LoadingCenter from "../../components/loading-center";

import styles from "../../styles/pages/overview.module.css";
import { ROLE_LABELS } from "../../config";
const formatNumber = (n) => Number(n || 0).toLocaleString();

// ป้ายบอกวันกำหนดส่ง เทียบกับวันนี้
function DueBadge({ days }) {
  if (days === null) return <span className={`${styles.ovDue} ${styles.ovDueNone}`}>No due date</span>;
  if (days < 0) return <span className={`${styles.ovDue} ${styles.ovDueLate}`}>{-days}d overdue</span>;
  if (days === 0) return <span className={`${styles.ovDue} ${styles.ovDueToday}`}>Due today</span>;
  return <span className={`${styles.ovDue} ${styles.ovDueSoon}`}>In {days}d</span>;
}

const formatRole = (code) => ROLE_LABELS[String(code || "").toLowerCase()] || code || "-";

// ข้อความหัวงาน และการ์ดสรุปของแต่ละแผนก
function buildView(role, d) {
  const week = d.workWeek ? `W${d.workWeek}` : "-";

  if (isAdminRole(role)) {
    const u = d.users;
    return {
      intro: "Manage user accounts, approve access requests, and handle password resets",
      cards: [
        { key: "reg", title: "Account Requests", value: d.counts.register, unit: "pending", sub: "Waiting for your approval", icon: UserCheck, tone: "blue", go: ["accounts", "?section=register"] },
        { key: "reset", title: "Password Reset Requests", value: d.counts.reset, unit: "pending", sub: "Users requesting a password reset", icon: KeyRound, tone: "amber", go: ["accounts", "?section=reset"] },
        { key: "active", title: "Active Users", value: u.active, unit: `/ ${formatNumber(u.total)} accounts`, sub: "Accounts in use", icon: Users, tone: "green", go: ["accounts", "?section=users"] },
        { key: "pending", title: "Pending / Suspended", value: u.pending + u.suspended, unit: "accounts", sub: `Pending ${formatNumber(u.pending)} · Suspended ${formatNumber(u.suspended)}`, icon: Clock, tone: "slate", go: ["accounts", "?section=users"] },
      ],
    };
  }

  if (role === "packer") {
    return {
      intro: "Review open and pending packing jobs, prioritizing orders closest to their due dates",
      listTitle: "Priority Packing Jobs",
      cards: [
        { key: "wait", title: "Pending Packing", value: d.waiting, unit: "orders", sub: `${formatNumber(d.inProgress)} orders in progress`, icon: PackageOpen, tone: "blue", go: ["packing"] },
        { key: "today", title: "Due Today", value: d.dueToday.length, unit: "orders", sub: "Must be packed today", icon: CalendarClock, tone: "amber", go: ["packing"] },
        { key: "late", title: "Overdue", value: d.overdue.length, unit: "orders", sub: "Pack these first", icon: AlertTriangle, tone: "red", go: ["packing"] },
        { key: "done", title: `Packed in ${week}`, value: d.week.done, unit: `/ ${formatNumber(d.week.active)} orders`, sub: `${d.week.percent}% completed`, icon: CheckCircle2, tone: "green", go: ["dashboard"] },
      ],
    };
  }

  // ฝ่ายขาย และตำแหน่งอื่น ๆ
  return {
    intro: "Track pending shipments, upcoming deadlines, and overdue orders",
    listTitle: "Orders Requiring Follow-Up",
    cards: [
      { key: "week", title: `${week} Orders`, value: d.week.total, unit: "orders", sub: `${formatNumber(d.week.qty)} pcs total`, icon: Inbox, tone: "blue", go: ["order"] },
      { key: "soon", title: "Due Soon", value: d.dueSoon.length + d.dueToday.length, unit: "orders", sub: "Within the next 3 days", icon: Clock, tone: "amber", go: ["order"] },
      { key: "late", title: "Overdue", value: d.overdue.length, unit: "orders", sub: "Not packed and past due", icon: AlertTriangle, tone: "red", go: ["order"] },
      { key: "done", title: `Completed in ${week}`, value: d.week.done, unit: `/ ${formatNumber(d.week.active)} orders`, sub: `${d.week.percent}% completed`, icon: CheckCircle2, tone: "green", go: ["dashboard"] },
    ],
  };
}

// สีของไอคอนการ์ดสรุป ตาม tone ที่ส่งมา (ชื่อ class ประกอบจากข้อความไม่ได้เพราะ CSS Modules เปลี่ยนชื่อ)
const TONE = { blue: styles.ovToneBlue, green: styles.ovToneGreen, amber: styles.ovToneAmber, red: styles.ovToneRed, slate: styles.ovToneSlate };

export default function OverviewPage({ onNavigate, currentUser }) {
  const role = currentUser?.role;
  const isAdmin = isAdminRole(role);

  const [orders, setOrders] = useState([]);
  const [file, setFile] = useState(null);
  const [counts, setCounts] = useState({ register: 0, reset: 0 });
  const [regRows, setRegRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [packing, setPacking] = useState([]); // สรุปใบแพ็ค ใช้ทำแจ้งเตือน
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadAllOrders(getOrderSheets, getLatestOrderSheet)
      .then((res) => {
        if (cancelled) return;
        setFile(res.file);
        setOrders(res.orders);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err, "Couldn't load order data")))
      .finally(() => !cancelled && setLoading(false));

    getPackingSummaries()
      .then((list) => !cancelled && setPacking(list))
      .catch(() => {});

    if (isAdmin) {
      Promise.all([getRegisterRequests("pending"), getPasswordResetRequests("pending"), getUsers()])
        .then(([reg, reset, all]) => {
          if (cancelled) return;
          setCounts({ register: reg.length, reset: reset.length });
          setRegRows(reg);
          setUsers(all);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // ----- คำนวณงาน -----
  const open = orders.filter(isOpen);
  const overdue = open.filter((o) => o.daysLeft !== null && o.daysLeft < 0);
  const dueToday = open.filter((o) => o.daysLeft === 0);
  const dueSoon = open.filter((o) => o.daysLeft > 0 && o.daysLeft <= 3);
  // สัปดาห์งานล่าสุด เทียบปีด้วย (ข้ามปีได้ เช่น W01 ปีใหม่ ใหม่กว่า W52 ปีเก่า)
  const latestYw = orders.reduce((max, o) => (o.weekNo ? Math.max(max, o.yw) : max), 0);
  const workWeek = latestYw % 100;
  const data = {
    open,
    overdue,
    dueToday,
    dueSoon,
    workWeek,
    counts,
    users: {
      total: users.length,
      active: users.filter((u) => u.is_active && u.has_password).length,
      pending: users.filter((u) => u.is_active && !u.has_password).length,
      suspended: users.filter((u) => !u.is_active).length,
    },
    waiting: open.filter((o) => o.state === "pending").length,
    inProgress: open.filter((o) => o.state === "progress").length,
    week: summarize(orders.filter((o) => o.yw === latestYw)),
  };
  const view = buildView(role, data);

  // งานเร่งด่วน: ยังไม่เสร็จ และส่งภายใน 3 วัน (รวมที่เลยกำหนด) เรียงจากใกล้กำหนดที่สุด
  const urgent = open
    .filter((o) => o.daysLeft !== null && o.daysLeft <= 3)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const byCategory = [
    { id: "normal", type: "spare", label: "Spare Part", tag: styles.ovTagBlue },
    { id: "job_door", type: "door", label: "Door Foam", tag: styles.ovTagBlue },
  ].map((c) => {
    const rows = open.filter((o) => o.category === c.id);
    return { ...c, open: rows.length, late: rows.filter((o) => o.daysLeft !== null && o.daysLeft < 0).length };
  });

  const byRole = Object.values(
    users.reduce((acc, u) => {
      const k = formatRole(u.role);
      acc[k] = acc[k] || { label: k, count: 0 };
      acc[k].count += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b.count - a.count);

  const currentWeek = getIsoWeek(new Date());
  // ยังไม่มีไฟล์ Excel ในระบบเลย = ยังไม่มีข้อมูลออเดอร์ให้สรุป
  const noFile = !loading && !error && !file;
  const missingUpload = isAdmin && !loading && file && (file.week_no || 0) < currentWeek;
  // ตัวเลขที่มาจากออเดอร์: ยังไม่มีไฟล์ให้แสดง "-" แทน 0
  const showOrders = (v) => (loading ? "…" : noFile ? "-" : formatNumber(v));
  const show = (v) => (loading ? "…" : formatNumber(v));

  // Sales/Admin: แพ็คเสร็จแล้วแต่ยังไม่ยืนยันราคา / Packer: ใบที่ยังแพ็คค้าง
  const toPrice = packing.filter((r) => r.status === "confirmed" && r.priceStatus !== "confirmed").length;
  const drafts = packing.filter((r) => r.status === "draft").length;
  const alert = (key, count, label, tone, icon, go) => ({ key, count, label, tone, icon, go });
  const alerts = (
    role === "packer"
      ? [
          alert("late", overdue.length, "overdue", "ovNoticeBad", AlertTriangle, ["packing"]),
          alert("today", dueToday.length, "due today", "ovNoticeWarn", CalendarClock, ["packing"]),
          alert("draft", drafts, "unfinished packing", "ovNoticeInfo", PackageOpen, ["packing"]),
        ]
      : isAdmin
        ? [
            alert("reg", counts.register, "account requests", "ovNoticeWarn", UserCheck, ["accounts", "?section=register"]),
            alert("reset", counts.reset, "password resets", "ovNoticeWarn", KeyRound, ["accounts", "?section=reset"]),
            alert("price", toPrice, "waiting for price", "ovNoticeInfo", CircleDollarSign, ["packing"]),
          ]
        : [
            alert("price", toPrice, "waiting for price", "ovNoticeInfo", CircleDollarSign, ["packing"]),
            alert("late", overdue.length, "overdue", "ovNoticeBad", AlertTriangle, ["order"]),
            alert("soon", dueToday.length + dueSoon.length, "due within 3 days", "ovNoticeWarn", Clock, ["order"]),
          ]
  ).filter((a) => a.count > 0);

  return (
    <div className="app-container">
      <main className={`main-content ${styles.ovPage}`}>
        <header className="topbar">
          <div>
            <h1>Welcome{currentUser?.name ? `, ${currentUser.name}` : ""}</h1>
            <p>{view.intro}</p>
          </div>
          {/* มุมขวา: เรื่องที่ฝ่ายนี้ต้องจัดการ กดไปหน้านั้นได้ */}
          {!loading && !error && (
            <div className={styles.ovHeadSide}>
              {alerts.length === 0 ? (
                <span className={`${styles.ovNotice} ${styles.ovNoticeOk}`}><CheckCircle2 className={styles.iconSm} /> Nothing needs attention</span>
              ) : (
                alerts.map((a) => (
                  <button key={a.key} type="button" className={`${styles.ovNotice} ${styles[a.tone]}`} onClick={() => onNavigate(...a.go)}>
                    <a.icon className={styles.iconSm} />
                    <strong>{formatNumber(a.count)}</strong> {a.label}
                  </button>
                ))
              )}
            </div>
          )}
        </header>

        {error && <div className="error-message">{error}</div>}

        {/* ยังไม่มีไฟล์ในระบบ: แจ้งทุกตำแหน่ง กดไปหน้า Files เพื่ออัปโหลด */}
        {noFile && (
          <button type="button" className={styles.ovAlert} onClick={() => onNavigate("file")}>
            <FileWarning className={styles.ovAlertIcon} />
            <span className={styles.ovAlertText}>
              <strong>No order data yet</strong>
              <span>No Excel file yet. Click to upload one on the Files page.</span>
            </span>
            <ArrowRight className={styles.ovAlertArrow} />
          </button>
        )}

        {/* แจ้งเตือนแอดมิน: ยังไม่มีไฟล์ของสัปดาห์นี้ */}
        {missingUpload && (
          <button type="button" className={styles.ovAlert} onClick={() => onNavigate("file")}>
            <FileWarning className={styles.ovAlertIcon} />
            <span className={styles.ovAlertText}>
              <strong>Week W{currentWeek} file has not been uploaded yet</strong>
              <span>The latest file in the system is from Week W{file?.week_no || "-"}. Click to upload a file.</span>
            </span>
            <ArrowRight className={styles.ovAlertArrow} />
          </button>
        )}

        {/* การ์ดสรุปตามแผนก */}
        <div className={styles.ovStatsGrid}>
          {view.cards.map((c) => {
            const Icon = c.icon;
            return (
              <button key={c.key} type="button" onClick={() => onNavigate(...c.go)} className={`ov-card ${styles.ovStat} group`}>
                <div className={styles.ovRowBetween}>
                  <span className="ov-stat-title">{c.title}</span>
                  <span className={`${styles.ovIconBox} ${TONE[c.tone]}`}>
                    <Icon className={styles.ovIcon} />
                  </span>
                </div>
                <div className={styles.ovStatValueRow}>
                  <span className={`${styles.ovStatValue} ${c.tone === "red" && c.value > 0 ? styles.statRed : ""}`}>
                    {isAdmin ? show(c.value) : showOrders(c.value)}
                  </span>
                  <span className={styles.ovStatUnit}>{c.unit}</span>
                </div>
                <p className={styles.ovStatSub}>{!isAdmin && noFile ? "No data yet" : c.sub}</p>
              </button>
            );
          })}
        </div>

        {/* แอดมิน: การ์ดด้านบนเป็นเรื่องบัญชี เพิ่มสถานะงานของระบบให้ด้วย */}
        {isAdmin && !noFile && (
          <>
            <h2 className="ov-section-title">Order Status</h2>
            <div className={styles.ovStatsGrid}>
              {[
                { key: "open", title: "Open Orders", value: open.length, sub: `${formatNumber(data.inProgress)} in progress`, icon: Inbox, tone: "blue", go: ["order"] },
                { key: "today", title: "Due Today", value: dueToday.length, sub: `${formatNumber(dueSoon.length)} more within 3 days`, icon: CalendarClock, tone: "amber", go: ["packing"] },
                { key: "late", title: "Overdue", value: overdue.length, sub: "Not packed and past due", icon: AlertTriangle, tone: "red", go: ["packing"] },
                { key: "done", title: `Completed in ${weekText(workWeek)}`, value: data.week.done, sub: `${data.week.percent}% of ${formatNumber(data.week.active)} orders`, icon: CheckCircle2, tone: "green", go: ["dashboard"] },
              ].map((c) => (
                <button key={c.key} type="button" onClick={() => onNavigate(...c.go)} className={`ov-card ${styles.ovStat} group`}>
                  <div className={styles.ovRowBetween}>
                    <span className="ov-stat-title">{c.title}</span>
                    <span className={`${styles.ovIconBox} ${TONE[c.tone]}`}>
                      <c.icon className={styles.ovIcon} />
                    </span>
                  </div>
                  <div className={styles.ovStatValueRow}>
                    <span className={`${styles.ovStatValue} ${c.tone === "red" && c.value > 0 ? styles.statRed : ""}`}>{showOrders(c.value)}</span>
                    <span className={styles.ovStatUnit}>orders</span>
                  </div>
                  <p className={styles.ovStatSub}>{c.sub}</p>
                </button>
              ))}
            </div>
            {overdue.length > 0 && (
              <section className={`ov-card ${styles.ovSideCard}`}>
                <h2 className="ov-section-title">Most Overdue</h2>
                {[...overdue].sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 5).map((o, i) => (
                  <button
                    key={`${o.category}-${o.item}-${i}`}
                    type="button"
                    className={`${styles.ovSideRow} group`}
                    onClick={() => onNavigate("order", `?type=${o.category === "job_door" ? "door" : "spare"}`)}
                  >
                    <span className={`${styles.ovTag} ${styles.ovTagBlue}`}>{o.categoryLabel}</span>
                    <span className={styles.ovSideLabel}>{o.haierPartNo}</span>
                    <span className={styles.ovSideValue}>SO {o.so} · {formatNumber(o.qty)} pcs</span>
                    <span className={styles.ovSideLate}>{-o.daysLeft}d late</span>
                  </button>
                ))}
              </section>
            )}
          </>
        )}

        {isAdmin ? (
          <div className={styles.ovMainGrid}>
            <section className={`ov-card ${styles.ovListCard}`}>
              <div className={styles.ovRowBetween}>
                <div>
                  <h2 className="ov-section-title">Recent Account Requests</h2>
                  <p className={styles.ovSectionSub}>Click a request to approve or reject</p>
                </div>
                <span className={styles.ovCountPill}>{formatNumber(counts.register)} requests</span>
              </div>
              <div className={`${styles.ovTableWrap} table-scroll`}>
                <table className="ov-table">
                  <thead>
                    <tr><th>Employee ID</th><th>Name</th><th>Role</th><th>Requested</th></tr>
                  </thead>
                  <tbody>
                    {regRows.length === 0 && (
                      <tr>
                        <td colSpan="4" className={styles.ovEmpty}>
                          <CheckCircle2 className={styles.ovEmptyIcon} />
                          No pending requests
                        </td>
                      </tr>
                    )}
                    {regRows.slice(0, 6).map((r) => (
                      <tr key={r.id} className={styles.ovRow} onClick={() => onNavigate("accounts", "?section=register")}>
                        <td className={styles.ovPartNo}>{r.employee_id}</td>
                        <td>{r.first_name} {r.last_name}</td>
                        <td className={styles.ovMuted}>{formatRole(r.role)}</td>
                        <td className={styles.ovMuted}>{r.created_at ? new Date(r.created_at).toLocaleDateString("en-GB") : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <aside className={styles.ovSide}>
              <section className={`ov-card ${styles.ovSideCard}`}>
                <h2 className="ov-section-title">Users by Role</h2>
                {byRole.map((r) => (
                  <div key={r.label} className={styles.ovSideRow}>
                    <span className={styles.ovSideLabel}>{r.label}</span>
                    <span className={styles.ovSideValue}><strong>{formatNumber(r.count)}</strong> accounts</span>
                  </div>
                ))}
              </section>
            </aside>
          </div>
        ) : (
        <div className={styles.ovMainGrid}>
          {/* รายการงานเร่งด่วน */}
          <section className={`ov-card ${styles.ovListCard}`}>
            <div className={styles.ovRowBetween}>
              <div>
                <h2 className="ov-section-title">{view.listTitle}</h2>
                <p className={styles.ovSectionSub}>Open orders due in the next 3 days, including overdue</p>
              </div>
              <span className={styles.ovCountPill}>{showOrders(urgent.length)} orders</span>
            </div>

            <div className={`${styles.ovTableWrap} table-scroll`}>
              <table className="ov-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Part No. / Description</th>
                    <th>SO</th>
                    <th className={styles.right}>Qty</th>
                    <th>Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td colSpan="5" className={styles.ovEmpty}><LoadingCenter>Loading data...</LoadingCenter></td>
                    </tr>
                  )}
                  {!loading && urgent.length === 0 && (
                    <tr>
                      <td colSpan="5" className={styles.ovEmpty}>
                        {noFile ? (
                          <>
                            <FileWarning className={styles.ovEmptyIcon} />
                            No order data yet. Upload a file first.
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className={styles.ovEmptyIcon} />
                            No urgent orders at this time
                          </>
                        )}
                      </td>
                    </tr>
                  )}
                  {urgent.slice(0, 8).map((o, idx) => (
                    <tr
                      key={`${o.category}-${o.item}-${idx}`}
                      onClick={() => onNavigate(role === "packer" ? "packing" : "order", `?type=${o.category === "job_door" ? "door" : "spare"}`)}
                      className={styles.ovRow}
                    >
                      <td>
                        <span className={`${styles.ovTag} ${styles.ovTagBlue}`}>
                          {o.categoryLabel}
                        </span>
                      </td>
                      <td className={styles.ovPart}>
                        <span className={styles.ovPartNo}>{o.haierPartNo}</span>
                        <span className={styles.ovPartDesc} title={o.partDescription}>{o.partDescription}</span>
                      </td>
                      <td className={styles.ovMuted}>{o.so}</td>
                      <td className={styles.rightBold}>{formatNumber(o.qty)}</td>
                      <td>
                        <div className={styles.ovDueCell}>
                          <span className={styles.ovMuted}>{o.targetDelivery}</span>
                          <DueBadge days={o.daysLeft} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="table-footer">
              <span>{loading || noFile ? "" : `Showing ${formatNumber(Math.min(urgent.length, 8))} of ${formatNumber(urgent.length)} orders`}</span>
              {urgent.length > 8 && (
                <button type="button" className={styles.ovLink} onClick={() => onNavigate(role === "packer" ? "packing" : "order")}>
                  View {formatNumber(urgent.length - 8)} more <ArrowRight className={styles.iconSm} />
                </button>
              )}
            </div>
          </section>

          {/* ด้านขวา: งานค้างตามประเภท + คำขอ (แอดมิน) */}
          <aside className={styles.ovSide}>
            <section className={`ov-card ${styles.ovSideCard}`}>
              <h2 className="ov-section-title">Open Orders by Category</h2>
              {byCategory.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.ovSideRow} group`}
                  onClick={() => onNavigate(role === "packer" ? "packing" : "order", `?type=${c.type}`)}
                >
                  <span className={`${styles.ovTag} ${c.tag}`}>{c.label}</span>
                  <span className={styles.ovSideValue}>
                    <strong>{showOrders(c.open)}</strong> orders
                    {c.late > 0 && <span className={styles.ovSideLate}>{formatNumber(c.late)} overdue</span>}
                  </span>
                  <ArrowRight className={styles.ovSideArrow} />
                </button>
              ))}
            </section>

          </aside>
        </div>
        )}
      </main>
    </div>
  );
}
