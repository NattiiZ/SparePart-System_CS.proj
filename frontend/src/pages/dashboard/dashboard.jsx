// หน้า Dashboard: ภาพรวมทั้งปีเป็นค่าเริ่มต้น เจาะดูสัปดาห์ / ประเภทได้จากตัวกรอง เจาะดูเดือนได้โดยกดที่กราฟ
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Calendar, CalendarRange, CheckCircle2, Layers, Table2 } from "lucide-react";
import { getErrorMessage, getLatestOrderSheet, getOrderSheets, getPackingSummaries, watchOrderVersion } from "../../services/api";
import { CATEGORIES, MONTHS_TH as MONTHS, isOpen, loadAllOrders, monthOfWeek, orderState, weekText } from "../../services/orders";
import { subKeyOf } from "../packing/packing-groups";
import Dropdown from "../../components/dropdown";
import LoadingCenter from "../../components/loading-center";
import ResetFilterButton from "../../components/reset-filter";

import "../../styles/pages/dashboard.css";

const formatNumber = (n) => Number(n || 0).toLocaleString("en-US");
// ปกติเป็นจำนวนเต็ม / ใกล้ 0 หรือ 100 (ต่ำกว่า 1% / เกิน 99%) แสดงทศนิยม 1 ตำแหน่ง
// มีอยู่จริงไม่ปัดเป็น 0 / ยังไม่ครบไม่ปัดเป็น 100 (ต่ำสุด 0.1 / สูงสุด 99.9)
const percent = (n, total) => {
  if (!total) return 0;
  const raw = (n / total) * 100;
  if (n > 0 && raw < 1) return Math.max(0.1, Math.round(raw * 10) / 10).toFixed(1);
  if (n < total && raw > 99) return Math.min(99.9, Math.round(raw * 10) / 10).toFixed(1);
  return Math.round(raw);
};
const orderWord = (n) => (n === 1 ? "order" : "orders");

// สถานะ 4 ขั้น เรียงตามลำดับงานจริง (แท่งกราฟซ้อนจากบนลงล่างตามลำดับนี้ Shipped อยู่ติดฐาน)
const STAGES = [
  { key: "waitPack", label: "Pending", hint: "Not packed yet", tone: "dashboard-tone-pending" },
  { key: "waitPrice", label: "Packed", hint: "Packed, waiting for price", tone: "dashboard-tone-packed" },
  { key: "waitShip", label: "Waiting Ship", hint: "Priced, ready to ship", tone: "dashboard-tone-wait-ship" },
  { key: "shipped", label: "Shipped", hint: "Sent to customer", tone: "dashboard-tone-shipped" },
];

// การ์ดสรุปด้านบน: เรียงจากส่งแล้วไปยังไม่แพ็ค
const SUMMARY_STAGES = [...STAGES].reverse();

// ช่วงความช้าของงานเลยกำหนดส่ง (วัน)
const LATE_RANGES = [
  { label: "1-7 days", from: 1, to: 7 },
  { label: "8-30 days", from: 8, to: 30 },
  { label: "Over 30 days", from: 31, to: Infinity },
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

// ความคืบหน้าในการ์ดแยกประเภท: แพ็คแล้ว = ทุกรายการที่แพ็คเสร็จ รวมที่ส่งไปแล้ว
const PROGRESS = [
  { key: "packed", label: "Packed", tone: "dashboard-tone-progress", of: (c) => c.total - c.waitPack },
  { key: "shipped", label: "Shipped", tone: "dashboard-tone-shipped", of: (c) => c.shipped },
];

// กราฟแท่งซ้อนรายเดือน / รายสัปดาห์ กดแท่งเพื่อเจาะดูช่วงนั้น
function StageChart({ items, selected, onSelect }) {
  const [hover, setHover] = useState(null);
  const top = niceMax(Math.max(0, ...items.map((i) => i.counts.total)));

  return (
    <div className="dashboard-chart">
      <div className="dashboard-y-axis" aria-hidden="true">
        {[4, 3, 2, 1, 0].map((i) => <span key={i} style={{ bottom: `${i * 25}%` }}>{formatNumber((top / 4) * i)}</span>)}
      </div>
      <div className="dashboard-plot">
        {[4, 3, 2, 1, 0].map((i) => <span key={i} className="dashboard-grid-line" style={{ bottom: `${i * 25}%` }} />)}
        {items.map((item, index) => {
          const { counts } = item;
          const isSelected = selected === item.value;
          // แท่งฝั่งขวาเปิดกล่องข้อมูลไปทางซ้าย ไม่ให้ล้นการ์ด
          const side = index >= items.length / 2 ? "dashboard-tooltip-left" : "dashboard-tooltip-right";
          return (
            <button
              key={item.value}
              type="button"
              disabled={counts.total === 0}
              className={`dashboard-column ${isSelected ? "dashboard-column-selected" : ""} ${selected !== "all" && !isSelected ? "dashboard-column-dim" : ""}`}
              onClick={() => onSelect(item.value)}
              onMouseEnter={() => setHover(item.value)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(item.value)}
              onBlur={() => setHover(null)}
              aria-pressed={isSelected}
              aria-label={`${item.title}: ${counts.total} ${orderWord(counts.total)}, ${STAGES.map((s) => `${s.label} ${counts[s.key]}`).join(", ")}`}
            >
              <span className="dashboard-stack" style={{ height: `${(counts.total / top) * 100}%` }}>
                {counts.total > 0 && <span className="dashboard-stack-total">{formatNumber(counts.total)}</span>}
                {STAGES.map((s) => counts[s.key] > 0 && <span key={s.key} className={`dashboard-segment ${s.tone}`} style={{ flexGrow: counts[s.key] }} />)}
              </span>
              <span className="dashboard-x-label">{item.label}</span>
              {hover === item.value && counts.total > 0 && (
                <span className={`dashboard-tooltip ${side}`} role="tooltip">
                  <strong>{item.title}</strong>
                  {STAGES.map((s) => (
                    <span key={s.key} className="dashboard-tooltip-row">
                      <i className={`dashboard-dot ${s.tone}`} />{s.label}<b>{formatNumber(counts[s.key])}</b>
                    </span>
                  ))}
                  <span className="dashboard-tooltip-row dashboard-tooltip-total">Total<b>{formatNumber(counts.total)}</b></span>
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
    <div className="dashboard-table-wrap">
      <table className="dashboard-table">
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
            <tr key={value} className={selected === value ? "dashboard-row-selected" : ""}>
              <th scope="row">
                <button type="button" className="dashboard-row-button" disabled={counts.total === 0} onClick={() => onSelect(value)}>{title}</button>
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

export default function DashboardPage() {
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

  // สัปดาห์ที่มีข้อมูลทั้งปี (ตัวกรอง) และเฉพาะเดือนที่กำลังดู (กราฟ)
  const yearWeeks = useMemo(() => [...new Set(inYear.map((o) => o.weekNo).filter(Boolean))].sort((a, b) => a - b), [inYear]);
  const weeks = useMemo(() => yearWeeks.filter((n) => month === "all" || monthOfWeek(selectedYear, n) === month), [yearWeeks, month, selectedYear]);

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

  // งานเลยกำหนดส่งที่ยังไม่เสร็จ แยกตามช่วงความช้า
  const overdue = useMemo(() => {
    const days = inRange.filter((o) => isOpen(o) && o.daysLeft !== null && o.daysLeft < 0).map((o) => -o.daysLeft);
    return { total: days.length, ranges: LATE_RANGES.map((r) => ({ label: r.label, count: days.filter((d) => d >= r.from && d <= r.to).length })) };
  }, [inRange]);

  // สัปดาห์ก่อนหน้า (ที่มีข้อมูล) ใช้เทียบอัตราส่งแล้ว
  const prevWeek = useMemo(() => {
    const before = yearWeeks.filter((n) => week !== "all" && n < week);
    if (!before.length) return null;
    const n = before[before.length - 1];
    const counts = countStages(inYear.filter((o) => o.weekNo === n && (category === "all" || o.category === category)));
    return counts.total ? { week: n, counts } : null;
  }, [yearWeeks, inYear, week, category]);

  const pickMonth = (m) => { setMonth(m); setWeek("all"); };
  // ตัวกรองสัปดาห์: กราฟแสดงสัปดาห์ในเดือนเดียวกันไว้เทียบ / All = กลับไปทั้งปี
  const pickWeek = (w) => {
    setWeek(w);
    setMonth(w === "all" ? "all" : monthOfWeek(selectedYear, w));
  };
  // กดแท่ง: เดือน = เจาะเข้าเดือน / สัปดาห์ = เลือก กดซ้ำ = ยกเลิก
  const pickItem = (value) => (month === "all" ? pickMonth(value) : setWeek(week === value ? "all" : value));
  const resetFilters = () => { setCategory("all"); setYear(0); pickMonth("all"); };

  const periodLabel =
    week !== "all" ? `${weekText(week)}, ${selectedYear}` : month !== "all" ? `${MONTHS[month - 1]} ${selectedYear}` : `Full year ${selectedYear}`;
  // หัวหน้า: บอกว่ากำลังดูช่วงไหน ประเภทไหน
  const categoryLabel = CATEGORIES.find((c) => c.id === category)?.label || "All categories";
  const viewingLabel = week !== "all" ? `Week ${week}, ${selectedYear}` : periodLabel;
  const show = (n) => (loading ? "-" : formatNumber(n));
  const showPercent = (n, total) => (loading || !total ? "-" : `${percent(n, total)}%`);
  const hasData = chartItems.some((i) => i.counts.total > 0);

  return (
    <div className="app-container dashboard-fit">
      <main className="main-content dashboard-page">
        <header className="topbar">
          <div className="dashboard-heading">
            {/* ชื่อหน้ามีบนแถบบนแล้ว หัวข้อตรงนี้จึงบอกช่วงที่กำลังดูแทน */}
            <h1 aria-live="polite">{viewingLabel}</h1>
            <span className={`dashboard-tag ${category !== "all" ? "dashboard-tag-active" : ""}`}>{categoryLabel}</span>
          </div>
          <div className="filter-bar filter-on-page dashboard-filters">
            <Dropdown
              filter prefix="Year:" icon={Calendar} title="Select year"
              value={selectedYear}
              onChange={(y) => { setYear(y); pickMonth("all"); }}
              options={(years.length ? years : [selectedYear]).map((y) => ({ value: y, label: String(y) }))}
            />
            <Dropdown
              filter prefix="Week:" icon={CalendarRange} title="Select week"
              value={week}
              onChange={pickWeek}
              options={[{ value: "all", label: "All" }, ...[...yearWeeks].reverse().map((n) => ({ value: n, label: weekText(n) }))]}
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

        {/* สรุปช่วงที่เลือก: ส่งแล้วกี่เปอร์เซ็นต์ + จำนวนที่ค้างอยู่แต่ละขั้น (จุดสีใช้เป็นคำอธิบายสีของกราฟด้วย) */}
        <section className="dashboard-summary" aria-label={`Summary, ${periodLabel}`}>
          {SUMMARY_STAGES.map((s) => {
            const shipped = s.key === "shipped";
            const share = showPercent(counts[s.key], counts.total);
            return (
              <div key={s.key} className="dashboard-card dashboard-stat" title={shipped && cancelled > 0 ? `${formatNumber(cancelled)} cancelled excluded` : s.hint}>
                <p className="dashboard-label"><i className={`dashboard-dot ${s.tone}`} />{s.label}</p>
                <p className="dashboard-stat-value">{shipped ? share : show(counts[s.key])}</p>
                <p className="dashboard-sub">{shipped ? `${show(counts.shipped)} of ${show(counts.total)} orders` : `${share} of orders`}</p>
              </div>
            );
          })}
        </section>

        <div className="dashboard-body">
          <section className="dashboard-card dashboard-chart-card">
            <div className="dashboard-card-head">
              <div>
                <h2 className="dashboard-title">{week !== "all" ? `Progress, ${weekText(week)}` : month === "all" ? "Orders by month" : "Orders by week"}</h2>
                {week !== "all" && (
                  <p className="dashboard-sub">
                    {prevWeek ? `Shipped ${showPercent(counts.shipped, counts.total)}, ${weekText(prevWeek.week)} was ${percent(prevWeek.counts.shipped, prevWeek.counts.total)}%` : `${formatNumber(counts.total)} ${orderWord(counts.total)}`}
                  </p>
                )}
                {week === "all" && noWeek > 0 && <p className="dashboard-sub">{formatNumber(noWeek)} without a week, not shown</p>}
              </div>
              <div className="dashboard-card-tools">
                {week === "all" && <div className="dashboard-toggle" role="group" aria-label="View as">
                  <button type="button" aria-pressed={view === "chart"} aria-label="Chart" title="Chart" onClick={() => setView("chart")}><BarChart3 /></button>
                  <button type="button" aria-pressed={view === "table"} aria-label="Table" title="Table" onClick={() => setView("table")}><Table2 /></button>
                </div>}
              </div>
            </div>
            {!loading && !(week !== "all" ? counts.total > 0 : hasData) && <p className="dashboard-empty">No orders match these filters</p>}
            {/* สัปดาห์ที่เลือก: เว้นที่ไว้ใส่กราฟเวลาของแต่ละขั้น (แพ็ค / ราคา / ส่ง) เมื่อ API ส่งวันที่มา */}
            {week === "all" && hasData && view === "chart" && <StageChart key={month} items={chartItems} selected={week} onSelect={pickItem} />}
            {week === "all" && hasData && view === "table" && <StageTable items={chartItems} selected={week} onSelect={pickItem} firstColumn={month === "all" ? "Month" : "Week"} />}
          </section>

          <div className="dashboard-side">
            <section className="dashboard-card dashboard-category-card">
              <h2 className="dashboard-title">By category</h2>
              {categoryRows.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`dashboard-category ${category !== "all" && category !== c.id ? "dashboard-category-dim" : ""}`}
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(category === c.id ? "all" : c.id)}
                  title={category === c.id ? "Show all categories" : `Show only ${c.label}`}
                >
                  <span className="dashboard-category-name">{c.label}</span>
                  <span className="dashboard-sub">{show(c.counts.total)} {orderWord(c.counts.total)}</span>
                  {PROGRESS.map((p) => {
                    const done = p.of(c.counts);
                    return (
                      <span key={p.key} className="dashboard-progress">
                        <span>{p.label}</span>
                        <span className="dashboard-progress-track" aria-hidden="true">
                          <span className={p.tone} style={{ width: `${c.counts.total ? (done / c.counts.total) * 100 : 0}%` }} />
                        </span>
                        <strong>{showPercent(done, c.counts.total)}</strong>
                      </span>
                    );
                  })}
                  <span className="dashboard-sub dashboard-category-counts">
                    {PROGRESS.map((p) => `${show(p.of(c.counts))} ${p.label.toLowerCase()}`).join(" · ")}
                  </span>
                </button>
              ))}
            </section>

            <section className="dashboard-card dashboard-overdue-card">
              <h2 className="dashboard-title">Overdue</h2>
              {!loading && !error && overdue.total === 0 && <p className="dashboard-empty"><CheckCircle2 />Nothing overdue</p>}
              {overdue.total > 0 && (
                <>
                  <p className="dashboard-overdue-count">{formatNumber(overdue.total)}<span>{orderWord(overdue.total)}</span></p>
                  <dl className="dashboard-overdue-ranges">
                    {overdue.ranges.map((r) => (
                      <div key={r.label}><dt>{r.label}</dt><dd>{formatNumber(r.count)}</dd></div>
                    ))}
                  </dl>
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
