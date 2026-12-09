import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileWarning,
  Inbox,
  PackageOpen,
  UserCheck,
} from "lucide-react";
import {
  getErrorMessage,
  getFilePreview,
  getFiles,
  getPasswordResetRequests,
  getRegisterRequests,
  isAdminRole,
} from "../services/api";
import { getIsoWeek, isOpen, loadAllOrders, summarize } from "../services/orders";
import LoadingCenter from "./LoadingCenter";

import styles from "../styles/OverviewPage.module.css";
const formatNumber = (n) => Number(n || 0).toLocaleString();

// ป้ายบอกวันกำหนดส่ง เทียบกับวันนี้
function DueBadge({ days }) {
  if (days === null) return <span className={`${styles.ovDue} ${styles.ovDueNone}`}>ไม่ระบุ</span>;
  if (days < 0) return <span className={`${styles.ovDue} ${styles.ovDueLate}`}>เลยกำหนด {-days} วัน</span>;
  if (days === 0) return <span className={`${styles.ovDue} ${styles.ovDueToday}`}>ส่งวันนี้</span>;
  return <span className={`${styles.ovDue} ${styles.ovDueSoon}`}>อีก {days} วัน</span>;
}

// ข้อความหัวงาน และการ์ดสรุปของแต่ละแผนก
function buildView(role, d) {
  const week = d.workWeek ? `W${d.workWeek}` : "-";

  if (isAdminRole(role)) {
    return {
      intro: "ภาพรวมงานค้างของทุกฝ่าย และคำขอที่รอคุณอนุมัติ",
      listTitle: "งานเร่งด่วนของทุกฝ่าย",
      cards: [
        { key: "req", title: "คำขอรออนุมัติ", value: d.requestCount, unit: "รายการ", sub: "สร้างบัญชี / รีเซ็ตรหัสผ่าน", icon: UserCheck, tone: "blue", go: ["accounts", d.counts.register === 0 && d.counts.reset > 0 ? "?section=reset" : "?section=register"] },
        { key: "open", title: "งานค้างทั้งหมด", value: d.open.length, unit: "งาน", sub: `กำลังดำเนินการ ${formatNumber(d.inProgress)} งาน`, icon: Inbox, tone: "slate", go: ["order"] },
        { key: "late", title: "เกินกำหนด", value: d.overdue.length, unit: "งาน", sub: "ยังไม่เสร็จ และเลยวันกำหนดส่งแล้ว", icon: AlertTriangle, tone: "red", go: ["order"] },
        { key: "today", title: "ต้องส่งวันนี้", value: d.dueToday.length, unit: "งาน", sub: "วันกำหนดส่งคือวันนี้", icon: CalendarClock, tone: "amber", go: ["order"] },
      ],
    };
  }

  if (role === "packer") {
    return {
      intro: "งานที่ต้องแพ็ควันนี้ เรียงจากงานที่ใกล้ถึงกำหนดส่งที่สุด",
      listTitle: "งานที่ต้องแพ็คก่อน",
      cards: [
        { key: "wait", title: "งานรอแพ็ค", value: d.waiting, unit: "งาน", sub: `กำลังแพ็คอยู่ ${formatNumber(d.inProgress)} งาน`, icon: PackageOpen, tone: "blue", go: ["packing"] },
        { key: "today", title: "ต้องส่งวันนี้", value: d.dueToday.length, unit: "งาน", sub: "แพ็คให้เสร็จภายในวันนี้", icon: CalendarClock, tone: "amber", go: ["packing"] },
        { key: "late", title: "เกินกำหนด", value: d.overdue.length, unit: "งาน", sub: "ควรแพ็คเป็นอันดับแรก", icon: AlertTriangle, tone: "red", go: ["packing"] },
        { key: "done", title: `แพ็คเสร็จสัปดาห์ ${week}`, value: d.week.done, unit: `/ ${formatNumber(d.week.active)} งาน`, sub: `คิดเป็น ${d.week.percent}%`, icon: CheckCircle2, tone: "green", go: ["dashboard"] },
      ],
    };
  }

  // ฝ่ายขาย และตำแหน่งอื่น ๆ
  return {
    intro: "Order ที่ต้องติดตาม งานใกล้ถึงกำหนดส่ง และงานที่เลยกำหนดแล้ว",
    listTitle: "Order ที่ต้องติดตาม",
    cards: [
      { key: "week", title: `Order สัปดาห์ ${week}`, value: d.week.total, unit: "งาน", sub: `รวม ${formatNumber(d.week.qty)} ชิ้น`, icon: Inbox, tone: "blue", go: ["order"] },
      { key: "soon", title: "ใกล้ถึงกำหนดส่ง", value: d.dueSoon.length + d.dueToday.length, unit: "งาน", sub: "ภายใน 3 วันนับจากวันนี้", icon: Clock, tone: "amber", go: ["order"] },
      { key: "late", title: "เกินกำหนด", value: d.overdue.length, unit: "งาน", sub: "ยังไม่เสร็จ และเลยวันกำหนดส่งแล้ว", icon: AlertTriangle, tone: "red", go: ["order"] },
      { key: "done", title: `เสร็จแล้วสัปดาห์ ${week}`, value: d.week.done, unit: `/ ${formatNumber(d.week.active)} งาน`, sub: `คิดเป็น ${d.week.percent}%`, icon: CheckCircle2, tone: "green", go: ["dashboard"] },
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadAllOrders(getFiles, getFilePreview)
      .then((res) => {
        if (cancelled) return;
        setFile(res.file);
        setOrders(res.orders);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err, "ไม่สามารถโหลดข้อมูล Order ได้")))
      .finally(() => !cancelled && setLoading(false));

    if (isAdmin) {
      Promise.all([getRegisterRequests("pending"), getPasswordResetRequests("pending")])
        .then(([reg, reset]) => !cancelled && setCounts({ register: reg.length, reset: reset.length }))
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
    requestCount: counts.register + counts.reset,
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

  const currentWeek = getIsoWeek(new Date());
  const missingUpload = isAdmin && !loading && (!file || (file.week_no || 0) < currentWeek);
  const show = (v) => (loading ? "…" : formatNumber(v));

  return (
    <div className="app-container">
      <main className={`main-content ${styles.ovPage}`}>
        <header className="topbar">
          <div>
            <h1>สวัสดี {currentUser?.name || ""}</h1>
            <p>
              {view.intro}
              {file ? ` • ข้อมูลจากไฟล์ ${file.original_filename}` : ""}
            </p>
          </div>
        </header>

        {error && <div className="error-message">{error}</div>}

        {/* แจ้งเตือนแอดมิน: ยังไม่มีไฟล์ของสัปดาห์นี้ */}
        {missingUpload && (
          <button type="button" className={styles.ovAlert} onClick={() => onNavigate("file")}>
            <FileWarning className={styles.ovAlertIcon} />
            <span className={styles.ovAlertText}>
              <strong>ยังไม่ได้อัปโหลดไฟล์ของสัปดาห์ W{currentWeek}</strong>
              <span>ไฟล์ล่าสุดในระบบเป็นของสัปดาห์ W{file?.week_no || "-"} กดเพื่อไปอัปโหลดไฟล์</span>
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
                  <span className={`${styles.ovStatValue} ${c.tone === "red" && c.value > 0 ? "text-red-600" : ""}`}>
                    {show(c.value)}
                  </span>
                  <span className={styles.ovStatUnit}>{c.unit}</span>
                </div>
                <p className={styles.ovStatSub}>{c.sub}</p>
              </button>
            );
          })}
        </div>

        <div className={styles.ovMainGrid}>
          {/* รายการงานเร่งด่วน */}
          <section className={`ov-card ${styles.ovListCard}`}>
            <div className={styles.ovRowBetween}>
              <div>
                <h2 className="ov-section-title">{view.listTitle}</h2>
                <p className={styles.ovSectionSub}>งานที่ยังไม่เสร็จ และต้องส่งภายใน 3 วัน รวมงานที่เลยกำหนดแล้ว</p>
              </div>
              <span className={styles.ovCountPill}>{show(urgent.length)} งาน</span>
            </div>

            <div className={`${styles.ovTableWrap} table-scroll`}>
              <table className="ov-table">
                <thead>
                  <tr>
                    <th>ประเภท</th>
                    <th>Part No. / รายละเอียด</th>
                    <th>SO</th>
                    <th className="text-right">จำนวน</th>
                    <th>Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td colSpan="5" className={styles.ovEmpty}><LoadingCenter>กำลังโหลดข้อมูล...</LoadingCenter></td>
                    </tr>
                  )}
                  {!loading && urgent.length === 0 && (
                    <tr>
                      <td colSpan="5" className={styles.ovEmpty}>
                        <CheckCircle2 className={styles.ovEmptyIcon} />
                        ไม่มีงานเร่งด่วนในตอนนี้
                      </td>
                    </tr>
                  )}
                  {urgent.slice(0, 8).map((o, idx) => (
                    <tr
                      key={`${o.category}-${o.item}-${idx}`}
                      onClick={() => onNavigate(role === "packer" ? "packing" : "order", role === "packer" ? "" : `?type=${o.category === "job_door" ? "door" : "spare"}`)}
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
                      <td className="text-right font-semibold">{formatNumber(o.qty)}</td>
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
              <span>{loading ? "" : `แสดง ${formatNumber(Math.min(urgent.length, 8))} จาก ${formatNumber(urgent.length)} งาน`}</span>
              {urgent.length > 8 && (
                <button type="button" className={styles.ovLink} onClick={() => onNavigate(role === "packer" ? "packing" : "order")}>
                  ดูอีก {formatNumber(urgent.length - 8)} งาน <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </section>

          {/* ด้านขวา: งานค้างตามประเภท + คำขอ (แอดมิน) */}
          <aside className={styles.ovSide}>
            <section className={`ov-card ${styles.ovSideCard}`}>
              <h2 className="ov-section-title">งานค้างตามประเภท</h2>
              {byCategory.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.ovSideRow} group`}
                  onClick={() => onNavigate("order", `?type=${c.type}`)}
                >
                  <span className={`${styles.ovTag} ${c.tag}`}>{c.label}</span>
                  <span className={styles.ovSideValue}>
                    <strong>{show(c.open)}</strong> งาน
                    {c.late > 0 && <span className={styles.ovSideLate}>เลยกำหนด {formatNumber(c.late)}</span>}
                  </span>
                  <ArrowRight className={styles.ovSideArrow} />
                </button>
              ))}
            </section>

            {isAdmin && (
              <section className={`ov-card ${styles.ovSideCard}`}>
                <h2 className="ov-section-title">คำขอรออนุมัติ</h2>
                {[
                  { section: "register", label: "คำขอสร้างบัญชี", count: counts.register },
                  { section: "reset", label: "คำขอรีเซ็ตรหัสผ่าน", count: counts.reset },
                ].map((r) => (
                  <button
                    key={r.section}
                    type="button"
                    className={`${styles.ovSideRow} group`}
                    onClick={() => onNavigate("accounts", `?section=${r.section}`)}
                  >
                    <span className={styles.ovSideLabel}>{r.label}</span>
                    <span className={styles.ovSideValue}>
                      <strong className={r.count > 0 ? "text-[#0C5CA8]" : ""}>{formatNumber(r.count)}</strong> รายการ
                    </span>
                    <ArrowRight className={styles.ovSideArrow} />
                  </button>
                ))}
              </section>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
