// หน้า Overview: งานประจำสัปดาห์ (จันทร์-อาทิตย์) ของแต่ละฝ่าย นับเป็น SO
//   ฝ่ายแพ็ค = รอแพ็ค / กำลังแพ็ค / แพ็คแล้ว + ความคืบหน้าของสัปดาห์
//   ฝ่ายขาย = รอราคา / รอจัดส่ง / ส่งแล้ว + จำนวนที่ยังไม่แพ็ค
//   งานที่เริ่มแล้วแต่ยังไม่จบ (กำลังแพ็ค / รอราคา / รอจัดส่ง) นับทั้งหมดแม้ค้างมาจากสัปดาห์ก่อน
//   แอดมิน = เรื่องผู้ใช้รายวัน (overview-admin.jsx)
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BellRing,
  ChartNoAxesColumn,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  PackageCheck,
  PackageOpen,
  Truck,
} from "lucide-react";
import {
  getErrorMessage,
  getLatestOrderSheet,
  getOrderSheets,
  getPackingSummaries,
  isAdminRole,
  watchOrderVersion,
} from "../../services/api";
import { getIsoWeek, isWeekFileMissing, loadAllOrders, weekText } from "../../services/orders";
import { formatWhen } from "../packing/packing-groups";
import { buildStages, isThisWeek, jobSearch, thisWeek } from "./work-jobs";
import AdminOverview from "./overview-admin";
import StatCard from "./stat-card";

import styles from "../../styles/pages/overview.module.css";
import { canOpenMenu } from "../../config";

const QUEUE_LIMIT = 6;
const formatNumber = (n) => Number(n || 0).toLocaleString();
const scrollToId = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

const INTRO = {
  packer: "packing work for this week",
  sales: "pricing and shipping work for this week",
};

// รายการ SO ที่ค้างอยู่ในขั้นนั้น กดแล้วเปิด SO นั้นในตาราง / View all = เปิดทั้งตาราง
function QueueCard({ id, title, rows, empty, loading, failed, detail, onOpen, onMore }) {
  const ready = !loading && !failed;
  return (
    <section className={`ov-card ${styles.ovSideCard}`} id={id}>
      <div className={styles.ovRowBetween}>
        <h2 className="ov-section-title">{title}</h2>
        {ready && rows.length > 0 && <span className={styles.ovCountPill}>{formatNumber(rows.length)}</span>}
      </div>
      {!ready || rows.length === 0 ? (
        <p className={styles.queueEmpty}>{loading ? "Loading data..." : failed ? "Couldn't load data" : empty}</p>
      ) : (
        rows.slice(0, QUEUE_LIMIT).map((r) => (
          <button key={r.key} type="button" className={`${styles.ovSideRow} group`} onClick={() => onOpen(r)}>
            <span className={styles.queueText}>
              <span className={styles.ovPartNo}>SO {r.so}</span>
              <span className={styles.ovPartDesc}>{detail(r)}</span>
            </span>
            <ArrowRight className={styles.ovSideArrow} />
          </button>
        ))
      )}
      {ready && rows.length > QUEUE_LIMIT && (
        <button type="button" className={styles.ovLink} onClick={onMore}>View all {formatNumber(rows.length)}</button>
      )}
    </section>
  );
}

// "14–20 Dec" / ข้ามเดือน "28 Dec – 3 Jan"
const weekRange = () => {
  const { start, last } = thisWeek();
  const text = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return start.getMonth() === last.getMonth() ? `${start.getDate()}–${text(last)}` : `${text(start)} – ${text(last)}`;
};

const dueText = (r) => {
  if (r.days === null) return "No due date";
  if (r.days === 0) return "Due today";
  return r.days < 0 ? `${formatNumber(-r.days)} days overdue` : `Due ${r.due}`;
};

// แจ้งเตือนมุมขวาบน: ยังไม่มีข้อมูลของสัปดาห์นี้
// ฝ่ายที่อัปโหลดได้ = กดไปหน้า Files / ฝ่ายแพ็ค = แค่บอกว่าข้อมูลยังไม่อัปเดต
function WeekNotice({ week, latest, onUpload }) {
  const text = (
    <span className={styles.ovAlertText}>
      <strong>{onUpload ? `${week} file not uploaded yet` : `No ${week} update yet`}</strong>
      <span>
        {latest ? `Latest data is ${latest}` : "No order data yet"}
        {onUpload ? " · Click to upload" : " · Waiting for Sales to upload"}
      </span>
    </span>
  );
  return onUpload ? (
    <button type="button" className={styles.ovAlert} onClick={onUpload}>
      <BellRing className={styles.ovAlertIcon} />
      {text}
      <ArrowRight className={styles.ovAlertArrow} />
    </button>
  ) : (
    <div role="status" className={`${styles.ovAlert} ${styles.ovAlertStatic}`}>
      <BellRing className={styles.ovAlertIcon} />
      {text}
    </div>
  );
}

export default function OverviewPage(props) {
  return isAdminRole(props.currentUser?.role) ? <AdminOverview {...props} /> : <WorkOverview {...props} />;
}

function WorkOverview({ onNavigate, currentUser }) {
  const role = currentUser?.role;
  const isPacker = role === "packer";
  const canUpload = canOpenMenu(role, "file");

  const [orders, setOrders] = useState([]);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [packing, setPacking] = useState(null); // null = ยังไม่ได้ข้อมูล
  const [packingFailed, setPackingFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // silent = รีเฟรชเบื้องหลัง: พลาดก็เก็บข้อมูลเดิมไว้ รอบหน้าค่อยลองใหม่
    const load = (silent) => {
      loadAllOrders(getOrderSheets, getLatestOrderSheet)
        .then((res) => {
          if (cancelled) return;
          setFile(res.file);
          setOrders(res.orders);
          setError("");
        })
        .catch((err) => !cancelled && !silent && setError(getErrorMessage(err, "Couldn't load order data")))
        .finally(() => !cancelled && setLoading(false));

      getPackingSummaries()
        .then((list) => {
          if (cancelled) return;
          setPacking(list);
          setPackingFailed(false);
        })
        .catch(() => !cancelled && !silent && setPackingFailed(true));
    };
    load(false);
    // มีคนนำเข้า/แพ็ค/ใส่ราคา (version เปลี่ยน) = ตัวเลขงานของวันอัปเดตเอง
    const stop = watchOrderVersion(() => load(true));
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  // ----- งานแต่ละขั้น -----
  const stages = useMemo(() => buildStages(orders, packing ?? []), [orders, packing]);
  const { pack, packing: inPacking, price, ship, sent } = stages;
  const packed = [...price, ...ship, ...sent];
  const packThisWeek = pack.filter((r) => r.openThisWeek);
  const packedThisWeek = packed.filter((r) => isThisWeek(r.confirmedAt));
  // ยังไม่มีวันที่ส่งจริงในระบบ: ส่งแล้ว + ครบกำหนดหรือแพ็คในสัปดาห์นี้
  const sentThisWeek = sent.filter((r) => r.dueThisWeek || isThisWeek(r.confirmedAt));
  const unpacked = [...pack, ...inPacking];
  const unpackedThisWeek = unpacked.filter((r) => r.openThisWeek);
  const carriedText = (rows) => `${formatNumber(rows.filter((r) => r.carriedOver).length)} more overdue from earlier weeks`;
  // ความคืบหน้า = SO ที่ครบกำหนดสัปดาห์นี้ แพ็คเสร็จแล้วกี่อัน
  const weekDone = packed.filter((r) => r.dueThisWeek).length;
  const weekTotal = weekDone + unpacked.filter((r) => r.dueThisWeek).length;

  const currentWeek = getIsoWeek(new Date());
  // ยังไม่มีไฟล์ Excel ในระบบเลย = ยังไม่มีข้อมูลออเดอร์ให้สรุป
  const noFile = !loading && !error && !file;
  const missingWeek = !loading && !!file && isWeekFileMissing(file.week_no, currentWeek);

  // โหลดไม่ได้ / ยังไม่มีไฟล์ แสดง "-" แทน 0 (0 = ไม่มีงานจริงๆ)
  const noOrders = noFile || !!error;
  const failed = !!error || packingFailed;
  const waiting = !failed && (loading || packing === null);
  const show = (n) => (waiting ? "…" : failed || noOrders ? "-" : formatNumber(n));
  const sub = (text) => (waiting ? "Loading data..." : failed || noOrders ? "No data yet" : text);

  // งานแพ็ค/ราคาเปิดที่หน้า Packing ส่วนงานจัดส่งเปิดที่หน้า Orders
  const openIn = (menu) => ({
    onOpen: (r) => onNavigate(menu, jobSearch(r.type, r.so, r.poNo)),
    onMore: () => onNavigate(menu),
  });

  // แต่ละขั้น: การ์ดตัวเลขด้านบน + รายการด้านล่าง (กดการ์ด = เลื่อนไปที่รายการ)
  const stagePack = {
    id: "pack", title: "Waiting to Pack", rows: packThisWeek, sub: carriedText(pack.filter((r) => !r.openThisWeek)),
    icon: Clock, tone: "amber", empty: "Nothing left to pack this week",
    detail: (r) => `${formatNumber(r.qty)} pcs · ${dueText(r)}${r.urgent ? " · Urgent" : ""}`, ...openIn("packing"),
  };
  const stagePacking = {
    id: "packing", title: "Being Packed", rows: inPacking, sub: "Started but not confirmed",
    icon: PackageOpen, tone: "blue", empty: "No unfinished packing",
    detail: (r) => `${r.percent}% packed · ${r.by || "-"} · ${formatWhen(r.at)}`, ...openIn("packing"),
  };
  const stagePrice = {
    id: "price", title: "Waiting for Price", rows: price, sub: "Packed, price not confirmed",
    icon: CircleDollarSign, tone: "amber", empty: "Nothing waiting for a price",
    detail: (r) => `${formatNumber(r.qty)} pcs · packed ${formatWhen(r.at)}${r.priceStarted ? " · price draft" : ""}`, ...openIn("packing"),
  };
  const stageShip = {
    id: "ship", title: "Waiting to Ship", rows: ship, sub: "Packed and priced, not sent yet",
    icon: Truck, tone: "blue", empty: "Nothing waiting to ship",
    detail: (r) => `${formatNumber(r.qty)} pcs · ${dueText(r)}`, ...openIn("order"),
  };
  const stagePacked = {
    id: "packed", title: "Packed This Week", rows: packedThisWeek, sub: "Packing confirmed", icon: PackageCheck, tone: "green",
    empty: "Nothing packed yet this week",
    detail: (r) => `${formatNumber(r.qty)} pcs · ${formatWhen(r.confirmedAt)}`, ...openIn("packing"),
  };
  const stageSent = {
    id: "sent", title: "Shipped This Week", rows: sentThisWeek, sub: "Status Sent is finished", icon: CheckCircle2, tone: "green",
    empty: "Nothing shipped yet this week",
    detail: (r) => `${formatNumber(r.qty)} pcs · due ${r.due || "-"}`, ...openIn("order"),
  };

  const lists = isPacker ? [stagePack, stagePacking, stagePacked] : [stagePrice, stageShip, stageSent];
  // การ์ดสุดท้าย = ตัวเลขภาพรวมของสัปดาห์ ไม่มีรายการด้านล่าง
  const summary = isPacker
    ? { title: "Week Progress", value: show(weekTotal ? Math.floor((weekDone / weekTotal) * 100) : 0), unit: "%",
        sub: `${formatNumber(weekDone)} of ${formatNumber(weekTotal)} SOs due this week packed`,
        icon: ChartNoAxesColumn, tone: "blue", onClick: () => onNavigate("packing") }
    : { title: "Not Packed, Due This Week", value: show(unpackedThisWeek.length), unit: "SOs", sub: carriedText(unpacked.filter((r) => !r.openThisWeek)),
        icon: Clock, tone: "amber", onClick: () => onNavigate("order") };

  return (
    <div className="app-container">
      <main className={`main-content ${styles.ovPage}`}>
        <header className="topbar">
          <div>
            <h1>Welcome{currentUser?.name ? `, ${currentUser.name}` : ""}</h1>
            <p>{weekText(currentWeek)} ({weekRange()}) · {INTRO[isPacker ? "packer" : "sales"]}</p>
          </div>
          {(noFile || missingWeek) && (
            <WeekNotice week={weekText(currentWeek)} latest={file?.week_no ? weekText(file.week_no) : ""} onUpload={canUpload ? () => onNavigate("file") : null} />
          )}
        </header>

        {error && <div className="error-message">{error}</div>}

        <div className={styles.ovStatsGrid}>
          {lists.map((c) => (
            <StatCard key={c.id} title={c.title} value={show(c.rows.length)} unit="SOs" sub={sub(c.sub)} icon={c.icon} tone={c.tone}
              onClick={() => scrollToId(`overview-${c.id}`)} />
          ))}
          <StatCard title={summary.title} value={summary.value} unit={summary.unit} sub={sub(summary.sub)} icon={summary.icon} tone={summary.tone} onClick={summary.onClick} />
        </div>

        <div className={styles.ovMainGrid}>
          {lists.map((l) => (
            <QueueCard key={l.id} id={`overview-${l.id}`} title={l.title} rows={l.rows} loading={waiting} failed={failed}
              empty={noFile ? "No order data yet" : l.empty} detail={l.detail} onOpen={l.onOpen} onMore={l.onMore} />
          ))}
        </div>
      </main>
    </div>
  );
}
