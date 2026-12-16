// หน้า Dashboard: ภาพรวมทั้งปีเป็นค่าเริ่มต้น เจาะดูเดือน / สัปดาห์ / ประเภทได้จากตัวกรองหรือกดที่กราฟ
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Calendar, CalendarDays, CalendarRange, CheckCircle2, ChevronRight, Layers, Table2 } from "lucide-react";
import { getErrorMessage, getLatestOrderSheet, getOrderSheets, getPackingSummaries, watchOrderVersion } from "../../services/api";
import { CATEGORIES, MONTHS_TH as MONTHS, isOpen, loadAllOrders, monthOfWeek, orderState, weekText } from "../../services/orders";
import { subKeyOf } from "../packing/packing-groups";
import Dropdown from "../../components/dropdown";
import LoadingCenter from "../../components/loading-center";
import ResetFilterButton from "../../components/reset-filter";
import { DASHBOARD_OVERDUE_ROWS } from "../../config";

import styles from "../../styles/pages/dashboard.module.css";

const formatNumber = (n) => Number(n || 0).toLocaleString("en-US");
const percent = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const orderWord = (n) => (n === 1 ? "order" : "orders");

// สถานะ 4 ขั้น เรียงตามลำดับงานจริง (แท่งกราฟซ้อนจากบนลงล่างตามลำดับนี้ Shipped อยู่ติดฐาน)
const STAGES = [
  { key: "waitPack", label: "Pending", hint: "Not packed yet", tone: styles.tonePending },
  { key: "waitPrice", label: "Packed", hint: "Waiting for price", tone: styles.tonePacked },
  { key: "waitShip", label: "Waiting Ship", hint: "Priced, ready to ship", tone: styles.toneWaitShip },
  { key: "shipped", label: "Shipped", hint: "Sent to customer", tone: styles.toneShipped },
];

// นับจำนวนตามสถานะ (ไม่นับรายการยกเลิก)
function countStages(rows) {
  const c = { waitPack: 0, waitPrice: 0, waitShip: 0, shipped: 0, total: 0 };
  for (const o of rows) {
    if (!o.stage) continue;
    c[o.stage] += 1;
    c.total += 1;
  }
  return c;
}

// เพดานแกนตั้งเป็นเลขกลม ๆ แบ่ง 4 ช่อง เช่น 137 -> 160 (0 / 40 / 80 / 120 / 160)
function niceMax(max) {
  const rough = Math.max(max, 4) / 4;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map((m) => m * base).find((s) => s >= rough && Number.isInteger(s));
  return (step || Math.ceil(rough)) * 4;
}

// แถบสัดส่วนสถานะ (ซ้าย = ส่งแล้ว ให้ความยาวเทียบกับเปอร์เซ็นต์ได้)
function StageBar({ counts }) {
  return (
    <span className={styles.stageBar} aria-hidden="true">
      {[...STAGES].reverse().map((s) => counts[s.key] > 0 && <span key={s.key} className={s.tone} style={{ flexGrow: counts[s.key] }} />)}
    </span>
  );
}

// กราฟแท่งซ้อนรายเดือน / รายสัปดาห์ กดแท่งเพื่อเจาะดูช่วงนั้น
function StageChart({ items, selected, onSelect }) {
  const [hover, setHover] = useState(null);
  const top = niceMax(Math.max(0, ...items.map((i) => i.counts.total)));

  return (
    <div className={styles.chart}>
      <div className={styles.yAxis} aria-hidden="true">
        {[4, 3, 2, 1, 0].map((i) => <span key={i} style={{ bottom: `${i * 25}%` }}>{formatNumber((top / 4) * i)}</span>)}
      </div>
      <div className={styles.plot}>
        {[4, 3, 2, 1, 0].map((i) => <span key={i} className={styles.gridLine} style={{ bottom: `${i * 25}%` }} />)}
        {items.map((item, index) => {
          const { counts } = item;
          const isSelected = selected === item.value;
          // แท่งฝั่งขวาเปิดกล่องข้อมูลไปทางซ้าย ไม่ให้ล้นการ์ด
          const side = index >= items.length / 2 ? styles.tooltipLeft : styles.tooltipRight;
          return (
            <button
              key={item.value}
              type="button"
              disabled={counts.total === 0}
              className={`${styles.column} ${isSelected ? styles.columnSelected : ""} ${selected !== "all" && !isSelected ? styles.columnDim : ""}`}
              onClick={() => onSelect(item.value)}
              onMouseEnter={() => setHover(item.value)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(item.value)}
              onBlur={() => setHover(null)}
              aria-pressed={isSelected}
              aria-label={`${item.title}: ${counts.total} ${orderWord(counts.total)}, ${STAGES.map((s) => `${s.label} ${counts[s.key]}`).join(", ")}`}
            >
              <span className={styles.stack} style={{ height: `${(counts.total / top) * 100}%` }}>
                {counts.total > 0 && <span className={styles.stackTotal}>{formatNumber(counts.total)}</span>}
                {STAGES.map((s) => counts[s.key] > 0 && <span key={s.key} className={`${styles.segment} ${s.tone}`} style={{ flexGrow: counts[s.key] }} />)}
              </span>
              <span className={styles.xLabel}>{item.label}</span>
              {hover === item.value && counts.total > 0 && (
                <span className={`${styles.tooltip} ${side}`} role="tooltip">
                  <strong>{item.title}</strong>
                  {STAGES.map((s) => (
                    <span key={s.key} className={styles.tooltipRow}>
                      <i className={`${styles.dot} ${s.tone}`} />{s.label}<b>{formatNumber(counts[s.key])}</b>
                    </span>
                  ))}
                  <span className={`${styles.tooltipRow} ${styles.tooltipTotal}`}>Total<b>{formatNumber(counts.total)}</b></span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ข้อมูลชุดเดียวกับกราฟในรูปแบบตาราง
function StageTable({ items, selected, onSelect, firstColumn }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{firstColumn}</th>
            {STAGES.map((s) => <th key={s.key} scope="col">{s.label}</th>)}
            <th scope="col">Total</th>
            <th scope="col">Shipped %</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ value, title, counts }) => (
            <tr key={value} className={selected === value ? styles.rowSelected : ""}>
              <th scope="row">
                <button type="button" className={styles.rowButton} disabled={counts.total === 0} onClick={() => onSelect(value)}>{title}</button>
              </th>
              {STAGES.map((s) => <td key={s.key}>{counts[s.key] ? formatNumber(counts[s.key]) : "-"}</td>)}
              <td><strong>{counts.total ? formatNumber(counts.total) : "-"}</strong></td>
              <td>{counts.total ? `${percent(counts.shipped, counts.total)}%` : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DashboardPage({ onNavigate }) {
  const [orders, setOrders] = useState([]);
  const [packings, setPackings] = useState([]); // ใบ Packing List / ราคา ใช้แยกสถานะรอทำราคา รอส่ง
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState("chart"); // chart | table

  // ตัวกรอง: ค่าเริ่มต้น = ทั้งปีของปีล่าสุดที่มีข้อมูล ทุกประเภท
  const [year, setYear] = useState(0); // 0 = ปีล่าสุด
  const [month, setMonth] = useState("all"); // "all" หรือ 1-12
  const [week, setWeek] = useState("all"); // "all" หรือเลขสัปดาห์
  const [category, setCategory] = useState("all");

  const load = useCallback(
    () =>
      Promise.all([loadAllOrders(getOrderSheets, getLatestOrderSheet), getPackingSummaries()])
        .then(([res, summaries]) => {
          setOrders(res.orders);
          setPackings(Array.isArray(summaries) ? summaries : []);
          setError("");
        })
        .catch((err) => setError(getErrorMessage(err, "Couldn't load dashboard data")))
        .finally(() => setLoading(false)),
    []
  );

  // โหลดครั้งแรก แล้วโหลดใหม่เองเมื่อข้อมูลในระบบเปลี่ยน
  useEffect(() => {
    load();
    return watchOrderVersion(load);
  }, [load]);

  // ใส่ขั้นงานและเดือนให้ทุกรายการครั้งเดียว: ยังไม่แพ็ค -> แพ็คแล้วรอทำราคา -> ทำราคาแล้วรอส่ง -> ส่งแล้ว (ยกเลิก = null)
  const rows = useMemo(() => {
    const recordOf = new Map();
    packings.forEach((rec) => (rec.members || []).forEach((k) => recordOf.set(k, rec)));
    packings.forEach((rec) => recordOf.set(rec.key, rec));
    const stageOf = (o) => {
      if (o.state === "cancel") return null;
      if (o.state !== "done") return "waitPack";
      if (orderState(o.statusSent) === "done") return "shipped";
      return recordOf.get(subKeyOf(o))?.priceStatus === "confirmed" ? "waitShip" : "waitPrice";
    };
    return orders.map((o) => ({ ...o, stage: stageOf(o), month: o.year && o.weekNo ? monthOfWeek(o.year, o.weekNo) : 0 }));
  }, [orders, packings]);

  const years = useMemo(() => [...new Set(rows.map((o) => o.year).filter(Boolean))].sort((a, b) => b - a), [rows]);
  const selectedYear = year || years[0] || new Date().getFullYear();

  const inYear = useMemo(() => rows.filter((o) => o.year === selectedYear), [rows, selectedYear]);
  // ช่วงเวลาที่เลือก (ทุกประเภท) ใช้เทียบ Spare Part / Door Foam
  const inPeriod = useMemo(
    () => inYear.filter((o) => (month === "all" || o.month === month) && (week === "all" || o.weekNo === week)),
    [inYear, month, week]
  );
  const inRange = useMemo(() => inPeriod.filter((o) => category === "all" || o.category === category), [inPeriod, category]);

  const counts = useMemo(() => countStages(inRange), [inRange]);
  const cancelled = inRange.length - counts.total;

  const categoryRows = useMemo(
    () => CATEGORIES.map((c) => ({ ...c, counts: countStages(inPeriod.filter((o) => o.category === c.id)) })),
    [inPeriod]
  );

  // สัปดาห์ที่มีข้อมูลในเดือนที่เลือก (ไม่เลือกเดือน = ทั้งปี)
  const weeks = useMemo(
    () => [...new Set(inYear.filter((o) => o.weekNo && (month === "all" || o.month === month)).map((o) => o.weekNo))].sort((a, b) => a - b),
    [inYear, month]
  );

  // กราฟ: ทั้งปี = 12 เดือน, เลือกเดือน = ทุกสัปดาห์ของเดือนนั้น
  const chartItems = useMemo(() => {
    const scoped = inYear.filter((o) => category === "all" || o.category === category);
    if (month === "all") {
      return MONTHS.map((label, i) => ({
        value: i + 1, label, title: `${label} ${selectedYear}`, counts: countStages(scoped.filter((o) => o.month === i + 1)),
      }));
    }
    return weeks.map((n) => ({
      value: n, label: weekText(n), title: `${weekText(n)}, ${selectedYear}`, counts: countStages(scoped.filter((o) => o.weekNo === n)),
    }));
  }, [inYear, category, month, weeks, selectedYear]);
  const noWeek = month === "all" ? inRange.filter((o) => o.stage && !o.weekNo).length : 0;

  // งานเลยกำหนดส่งที่ยังไม่เสร็จ รวมตาม PO + SO เรียงจากช้าที่สุด
  const overdue = useMemo(() => {
    const late = inRange.filter((o) => isOpen(o) && o.daysLeft !== null && o.daysLeft < 0);
    const groups = new Map();
    for (const o of late) {
      const key = `${o.category}|${o.poNo}|${o.so}`;
      const g = groups.get(key) || { key, category: o.category, poNo: String(o.poNo), so: String(o.so), count: 0, days: 0 };
      g.count += 1;
      g.days = Math.max(g.days, -o.daysLeft);
      groups.set(key, g);
    }
    return { total: late.length, groups: [...groups.values()].sort((a, b) => b.days - a.days || b.count - a.count) };
  }, [inRange]);

  const pickMonth = (m) => { setMonth(m); setWeek("all"); };
  const pickWeek = (w) => {
    setWeek(w);
    if (w !== "all") setMonth(monthOfWeek(selectedYear, w)); // กราฟแสดงสัปดาห์ในเดือนเดียวกันไว้เทียบ
  };
  // กดแท่ง: เดือน = เจาะเข้าเดือน / สัปดาห์ = เลือก กดซ้ำ = ยกเลิก
  const pickItem = (value) => (month === "all" ? pickMonth(value) : setWeek(week === value ? "all" : value));
  const resetFilters = () => { setCategory("all"); setYear(0); pickMonth("all"); };

  const openOverdue = (g) => {
    const type = CATEGORIES.find((c) => c.id === g.category)?.type;
    const search = g.so !== "-" ? g.so : g.poNo;
    onNavigate?.("order", `?type=${type}${search !== "-" ? `&q=${encodeURIComponent(search)}` : ""}`);
  };

  const periodLabel =
    week !== "all" ? `${weekText(week)}, ${selectedYear}` : month !== "all" ? `${MONTHS[month - 1]} ${selectedYear}` : `Full year ${selectedYear}`;
  const show = (n) => (loading ? "-" : formatNumber(n));
  const showPercent = (n, total) => (loading || !total ? "-" : `${percent(n, total)}%`);
  const hasData = chartItems.some((i) => i.counts.total > 0);

  return (
    <div className={`app-container ${styles.fit}`}>
      <main className={`main-content ${styles.page}`}>
        <header className="topbar">
          <div>
            <h1>Dashboard</h1>
          </div>
          <div className={`filter-bar filter-on-page ${styles.filters}`}>
            <Dropdown
              filter prefix="Year:" icon={Calendar} title="Select year"
              value={selectedYear}
              onChange={(y) => { setYear(y); pickMonth("all"); }}
              options={(years.length ? years : [selectedYear]).map((y) => ({ value: y, label: String(y) }))}
            />
            <Dropdown
              filter prefix="Month:" icon={CalendarDays} title="Select month"
              value={month}
              onChange={pickMonth}
              options={[{ value: "all", label: "All" }, ...MONTHS.map((label, i) => ({ value: i + 1, label }))]}
            />
            <Dropdown
              filter prefix="Week:" icon={CalendarRange} title="Select week"
              value={week}
              onChange={pickWeek}
              options={[{ value: "all", label: "All" }, ...[...weeks].reverse().map((n) => ({ value: n, label: weekText(n) }))]}
            />
            <Dropdown
              filter prefix={category === "all" ? "Category:" : undefined} icon={Layers} title="Select category"
              value={category}
              onChange={setCategory}
              options={[{ value: "all", label: "All" }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.label }))]}
            />
            <ResetFilterButton
              active={category !== "all" || selectedYear !== (years[0] || selectedYear) || month !== "all" || week !== "all"}
              onClick={resetFilters}
              title="Reset to full year"
            />
          </div>
        </header>

        {error && <div className="error-message">{error}</div>}
        {loading && <LoadingCenter />}

        {/* สรุปช่วงที่เลือก: ส่งแล้วกี่เปอร์เซ็นต์ + จำนวนแต่ละขั้น (จุดสีใช้เป็นคำอธิบายสีของกราฟด้วย) */}
        <section className={`${styles.card} ${styles.summary}`} aria-label={`Summary, ${periodLabel}`}>
          <div>
            <p className={styles.label}>Shipped, {periodLabel}</p>
            <p className={styles.heroValue}>{showPercent(counts.shipped, counts.total)}</p>
            <p className={styles.sub}>
              {show(counts.shipped)} of {show(counts.total)} orders
              {cancelled > 0 && ` (${formatNumber(cancelled)} cancelled excluded)`}
            </p>
          </div>
          <dl className={styles.stages}>
            {STAGES.map((s) => (
              <div key={s.key}>
                <dt className={styles.label}><i className={`${styles.dot} ${s.tone}`} />{s.label}</dt>
                <dd className={styles.stageValue}>{show(counts[s.key])}<span>{showPercent(counts[s.key], counts.total)}</span></dd>
                <dd className={styles.sub}>{s.hint}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className={styles.body}>
          <section className={`${styles.card} ${styles.chartCard}`}>
            <div className={styles.cardHead}>
              <div>
                <h2 className={styles.title}>{month === "all" ? `Orders by month, ${selectedYear}` : `Orders by week, ${MONTHS[month - 1]} ${selectedYear}`}</h2>
                <p className={styles.sub}>
                  {month === "all" ? "Select a month to see its weeks." : "Select a week to focus on it."}
                  {noWeek > 0 && ` ${formatNumber(noWeek)} ${orderWord(noWeek)} without a week not shown.`}
                </p>
              </div>
              <div className={styles.cardTools}>
                {month !== "all" && <button type="button" className={styles.linkButton} onClick={() => pickMonth("all")}>Back to full year</button>}
                <div className={styles.toggle} role="group" aria-label="View as">
                  <button type="button" aria-pressed={view === "chart"} aria-label="Chart" title="Chart" onClick={() => setView("chart")}><BarChart3 /></button>
                  <button type="button" aria-pressed={view === "table"} aria-label="Table" title="Table" onClick={() => setView("table")}><Table2 /></button>
                </div>
              </div>
            </div>
            {!loading && !hasData && <p className={styles.empty}>No orders match these filters</p>}
            {hasData && view === "chart" && <StageChart key={month} items={chartItems} selected={week} onSelect={pickItem} />}
            {hasData && view === "table" && <StageTable items={chartItems} selected={week} onSelect={pickItem} firstColumn={month === "all" ? "Month" : "Week"} />}
          </section>

          <div className={styles.side}>
            <section className={`${styles.card} ${styles.categoryCard}`}>
              <h2 className={styles.title}>Shipped by category</h2>
              {categoryRows.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.category} ${category !== "all" && category !== c.id ? styles.categoryDim : ""}`}
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(category === c.id ? "all" : c.id)}
                  title={category === c.id ? "Show all categories" : `Show only ${c.label}`}
                >
                  <span className={styles.categoryName}>{c.label}</span>
                  <span className={styles.categoryValue}>{showPercent(c.counts.shipped, c.counts.total)}</span>
                  <StageBar counts={c.counts} />
                  <span className={styles.sub}>{show(c.counts.shipped)} of {show(c.counts.total)} orders</span>
                </button>
              ))}
            </section>

            <section className={`${styles.card} ${styles.overdueCard}`}>
              <div className={styles.cardHead}>
                <h2 className={styles.title}>Overdue</h2>
                {overdue.total > 0 && <span className={styles.overdueCount}>{formatNumber(overdue.total)} {orderWord(overdue.total)}</span>}
              </div>
              {!loading && !error && overdue.total === 0 && <p className={styles.empty}><CheckCircle2 />Nothing overdue</p>}
              {overdue.total > 0 && (
                <ul className={styles.overdueList}>
                  {overdue.groups.slice(0, DASHBOARD_OVERDUE_ROWS).map((g) => (
                    <li key={g.key}>
                      <button type="button" className={styles.overdueRow} onClick={() => openOverdue(g)} title="Open in Orders">
                        <span className={styles.overdueName}>
                          <strong>{g.poNo !== "-" ? g.poNo : `SO ${g.so}`}</strong>
                          <span className={styles.sub}>SO {g.so}, {formatNumber(g.count)} {orderWord(g.count)}</span>
                        </span>
                        <span className={styles.overdueDays}>{formatNumber(g.days)}d late</span>
                        <ChevronRight />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {overdue.groups.length > DASHBOARD_OVERDUE_ROWS && (
                <p className={styles.sub}>Showing the {DASHBOARD_OVERDUE_ROWS} most overdue of {formatNumber(overdue.groups.length)} PO / SO</p>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
