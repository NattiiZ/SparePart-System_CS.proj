// หน้า Dashboard: สรุปงานรายสัปดาห์ + กราฟ
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, Calendar, CalendarRange, CheckCircle2, Clock, Layers, Loader } from "lucide-react";
import { getErrorMessage, getLatestOrderSheet, getOrderSheets } from "../../services/api";
import { CATEGORIES, MONTHS_TH, loadAllOrders, monthOfWeek, summarize, weekKey, weekText } from "../../services/orders";
import Dropdown from "../../components/dropdown";
import ResetFilterButton from "../../components/reset-filter";

import dashboardPageStyles from "../../styles/pages/dashboard.module.css";
import overviewPageStyles from "../../styles/pages/overview.module.css";
import { DASHBOARD_CHART_WEEKS as CHART_WEEKS } from "../../config";
const formatNumber = (n) => Number(n || 0).toLocaleString();



// สีกราฟ (ผ่านตัวตรวจสีแล้ว: แยกออกชัดทั้งคนตาปกติและตาบอดสี) ส้มตัดกับพื้นขาวน้อย จึงมีตัวเลขกำกับใต้แท่งทุกแท่ง

// สีแท่งความคืบหน้า และสีไอคอนการ์ดสรุป ตาม tone (CSS Modules ประกอบชื่อ class จากข้อความไม่ได้)
const BAR = { blue: dashboardPageStyles.dbBarBlue, green: dashboardPageStyles.dbBarGreen, amber: dashboardPageStyles.dbBarAmber };
const TONE = { blue: overviewPageStyles.ovToneBlue, green: overviewPageStyles.ovToneGreen, amber: overviewPageStyles.ovToneAmber, red: overviewPageStyles.ovToneRed, slate: overviewPageStyles.ovToneSlate };

function ProgressBar({ percent, tone = "blue" }) {
  return (
    <div className={dashboardPageStyles.dbBar}>
      <div className={`${dashboardPageStyles.dbBarFill} ${BAR[tone]}`} style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  );
}

// กราฟแท่งซ้อน: เสร็จแล้ว (ล่าง) + ยังไม่เสร็จ (บน) ต่อสัปดาห์หรือต่อเดือน กดแท่งเพื่อดูช่วงนั้น
// weeks: [{ key, label, sub?, title, done, active, percent }]
function WeeklyChart({ weeks, selected, onSelect }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...weeks.map((w) => w.active));

  if (weeks.length === 0) return <p className={overviewPageStyles.ovEmpty}>No data available</p>;

  return (
    <div className={dashboardPageStyles.dbChart}>
      <div className={dashboardPageStyles.dbLegend}>
        <span><i className={dashboardPageStyles.swatchDone} /> Completed</span>
        <span><i className={dashboardPageStyles.swatchOpen} /> Open</span>
      </div>

      <div className={dashboardPageStyles.dbPlot}>
        {/* เส้นตารางจาง ๆ */}
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <div key={t} className={dashboardPageStyles.dbGrid} style={{ bottom: `${t * 100}%` }} />
        ))}

        {weeks.map((w) => {
          const open = w.active - w.done;
          const isSel = selected === w.key;
          return (
            <button
              key={w.key}
              type="button"
              className={`${dashboardPageStyles.dbCol} ${isSel ? dashboardPageStyles.dbColSelected : ""}`}
              onClick={() => onSelect?.(w)}
              onMouseEnter={() => setHover(w.key)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(w.key)}
              onBlur={() => setHover(null)}
              aria-label={`${w.title}: ${w.done} of ${w.active} orders completed`}
            >
              <span className={dashboardPageStyles.dbStack} style={{ height: `${(w.active / max) * 100}%` }}>
                {open > 0 && <span className={`${dashboardPageStyles.dbSeg} db-seg-top ${dashboardPageStyles.swatchOpen}`} style={{ flexGrow: open }} />}
                {w.done > 0 && <span className={`${dashboardPageStyles.dbSeg} ${dashboardPageStyles.swatchDone}`} style={{ flexGrow: w.done }} />}
              </span>

              {hover === w.key && (
                <span className={dashboardPageStyles.dbTooltip} role="tooltip">
                  <strong>{w.title}</strong>
                  <span><i className={dashboardPageStyles.swatchDone} />Completed: {formatNumber(w.done)} orders</span>
                  <span><i className={dashboardPageStyles.swatchOpen} />Open: {formatNumber(open)} orders</span>
                  <span className={dashboardPageStyles.dbTooltipMuted}>Progress: {w.percent}%</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className={dashboardPageStyles.dbAxis}>
        {weeks.map((w) => (
          <div key={w.key} className={`${dashboardPageStyles.dbAxisLabel} ${selected === w.key ? dashboardPageStyles.dbAxisSelected : ""}`}>
            <span>{w.label}</span>
            <span className={dashboardPageStyles.dbAxisSub}>{w.active ? `${formatNumber(w.done)}/${formatNumber(w.active)}` : "-"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage({ onNavigate }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [year, setYear] = useState(0); // 0 = ปีล่าสุดที่มีข้อมูล
  const [week, setWeek] = useState(""); // "" = สัปดาห์ล่าสุดของปีนั้น, "all" = ทั้งปี
  const [category, setCategory] = useState("all");

  // โหลดข้อมูล (ครั้งแรกแสดง "…")
  useEffect(() => {
    loadAllOrders(getOrderSheets, getLatestOrderSheet)
      .then((res) => {
        setOrders(res.orders);
        setError("");
      })
      .catch((err) => setError(getErrorMessage(err, "Couldn't load order data")))
      .finally(() => setLoading(false));
  }, []);

  const scoped = useMemo(() => (category === "all" ? orders : orders.filter((o) => o.category === category)), [orders, category]);

  // ปีที่มีข้อมูล (ใหม่ไปเก่า) ค่าเริ่มต้น = ปีล่าสุด
  const years = useMemo(() => [...new Set(orders.map((o) => o.year).filter(Boolean))].sort((a, b) => b - a), [orders]);
  const selectedYear = year || years[0] || new Date().getFullYear();

  // สรุปรายสัปดาห์ทุกปี เรียงจากเก่าไปใหม่ (ใช้ทั้งตัวเลือกสัปดาห์และกราฟ)
  const weekly = useMemo(() => {
    const map = new Map();
    for (const o of scoped) {
      if (!o.weekNo || !o.year) continue;
      if (!map.has(o.yw)) map.set(o.yw, []);
      map.get(o.yw).push(o);
    }
    return [...map.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([yw, rows]) => {
        const y = Math.floor(yw / 100);
        const n = yw % 100;
        return { yw, year: y, n, key: weekKey(y, n), label: weekText(n), title: `Week ${weekText(n)}, ${y}`, ...summarize(rows) };
      });
  }, [scoped]);

  const yearWeeks = weekly.filter((w) => w.year === selectedYear);
  const isYearView = week === "all";
  const selectedWeek = isYearView ? null : yearWeeks.find((w) => w.key === week) || yearWeeks[yearWeeks.length - 1] || null;
  const selectedKey = isYearView ? "all" : selectedWeek?.key || "all";

  const inYear = useMemo(() => scoped.filter((o) => o.year === selectedYear), [scoped, selectedYear]);
  const inRange = isYearView || !selectedWeek ? inYear : inYear.filter((o) => o.yw === selectedWeek.yw);
  const sum = summarize(inRange);
  const overdue = inRange.filter((o) => (o.state === "pending" || o.state === "progress") && o.daysLeft !== null && o.daysLeft < 0).length;

  const weekLabel = isYearView || !selectedWeek ? `Full Year ${selectedYear}` : `Week ${selectedWeek.label}, ${selectedYear}`;

  // กราฟ: ดูทั้งปี = รายเดือน 12 เดือน, ดูรายสัปดาห์ = 8 สัปดาห์ล่าสุดจนถึงสัปดาห์ที่เลือก (ข้ามปีได้)
  const chartItems = (() => {
    if (isYearView) {
      return MONTHS_TH.map((m, i) => {
        const rows = inYear.filter((o) => o.weekNo && monthOfWeek(o.year, o.weekNo) === i + 1);
        return { key: `M${i + 1}`, label: m, title: `${m} ${selectedYear}`, ...summarize(rows) };
      });
    }
    const end = selectedWeek ? selectedWeek.yw : Infinity;
    return weekly
      .filter((w) => w.yw <= end)
      .slice(-CHART_WEEKS)
      .map((w) => (w.year === selectedYear ? w : { ...w, label: `${w.label}/${String(w.year).slice(-2)}` }));
  })();

  const pickChartItem = (item) => {
    if (isYearView || !item.year) return;
    setYear(item.year);
    setWeek(item.key);
  };

  const show = (v) => (loading ? "…" : formatNumber(v));

  const statusTiles = [
    { key: "pending", label: "Pending", value: sum.pending, icon: Clock, tone: "slate" },
    { key: "progress", label: "In Progress", value: sum.progress, icon: Loader, tone: "blue" },
    { key: "done", label: "Completed", value: sum.done, icon: CheckCircle2, tone: "green" },
    { key: "cancel", label: "Cancelled", value: sum.cancel, icon: Ban, tone: "slate" },
  ];

  const filters = (
    <>
            <Dropdown
              filter
              prefix={category === "all" ? "Category:" : undefined}
              value={category}
              onChange={setCategory}
              icon={Layers}
              title="Select category"
              options={[{ value: "all", label: "All" }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.label }))]}
            />
            <Dropdown
              filter
              prefix="Year:"
              icon={Calendar}
              value={selectedYear}
              onChange={(y) => {
                setYear(y);
                setWeek("");
              }}
              title="Select year"
              options={(years.length ? years : [selectedYear]).map((y) => ({ value: y, label: String(y) }))}
            />
            <Dropdown
              filter
              prefix="Week:"
              icon={CalendarRange}
              value={selectedKey}
              onChange={setWeek}
              title="Select week or full year"
              options={[
                { value: "all", label: "All" },
                ...[...yearWeeks].reverse().map((w) => ({ value: w.key, label: w.label })),
              ]}
            />
            <ResetFilterButton
              active={category !== "all" || year !== 0 || week !== ""}
              onClick={() => { setCategory("all"); setYear(0); setWeek(""); }}
              title="Reset filters"
            />
    </>
  );

  const content = (
    <>
        {error && <div className="error-message">{error}</div>}

        <div className={dashboardPageStyles.dbTopGrid}>
          {/* ความคืบหน้าหลัก */}
          <section className={`ov-card ${dashboardPageStyles.dbHero}`}>
            <span className="ov-stat-title">Progress — {weekLabel}</span>
            <div className={dashboardPageStyles.dbHeroRow}>
              <span className={dashboardPageStyles.dbHeroPercent}>{loading ? "…" : `${sum.percent}%`}</span>
              <span className={dashboardPageStyles.dbHeroText}>
                Completed <strong>{show(sum.done)}</strong> of {show(sum.active)} orders
              </span>
            </div>
            <ProgressBar percent={sum.percent} />
            <div className={dashboardPageStyles.dbHeroFoot}>
              <span>Packed {show(sum.qtyDone)} / {show(sum.qty)} pcs</span>
              {overdue > 0 && (
                <button type="button" className={dashboardPageStyles.dbOverdue} onClick={() => onNavigate?.("overview")}>
                  <AlertTriangle className={dashboardPageStyles.iconSm} /> Overdue {formatNumber(overdue)} orders
                </button>
              )}
            </div>
          </section>

          {/* จำนวนตามสถานะ */}
          <section className={dashboardPageStyles.dbStatusGrid}>
            {statusTiles.map((t) => {
              const Icon = t.icon;
              return (
                <div key={t.key} className={`ov-card ${dashboardPageStyles.dbStatus}`}>
                  <span className={`${overviewPageStyles.ovIconBox} ${TONE[t.tone]}`}>
                    <Icon className={overviewPageStyles.ovIcon} />
                  </span>
                  <div>
                    <p className="ov-stat-title">{t.label}</p>
                    <p className={dashboardPageStyles.dbStatusValue}>{show(t.value)} <span className={overviewPageStyles.ovStatUnit}>orders</span></p>
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        {/* แยกตามประเภท */}
        {category === "all" && (
          <section className={dashboardPageStyles.dbCatGrid}>
            {CATEGORIES.map((c) => {
              const s = summarize(inRange.filter((o) => o.category === c.id));
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`ov-card ${dashboardPageStyles.dbCat} group`}
                  onClick={() => setCategory(c.id)}
                  title={`Filter by ${c.label}`}
                >
                  <div className={overviewPageStyles.ovRowBetween}>
                    <span className={`${overviewPageStyles.ovTag} ${overviewPageStyles.ovTagBlue}`}>{c.label}</span>
                    <span className={dashboardPageStyles.dbCatPercent}>{loading ? "…" : `${s.percent}%`}</span>
                  </div>
                  <ProgressBar percent={s.percent} tone="blue" />
                  <p className={overviewPageStyles.ovStatSub}>
                    Completed {show(s.done)} / {show(s.active)} orders • Open {show(s.pending + s.progress)} orders
                  </p>
                </button>
              );
            })}
          </section>
        )}

        {/* กราฟรายสัปดาห์ */}
        <section className={`ov-card ${dashboardPageStyles.dbChartCard}`}>
          <div>
            <h2 className="ov-section-title">
              {isYearView ? `Completed vs. Open Orders — Monthly (${selectedYear})` : "Completed vs. Open Orders — Weekly"}
            </h2>
            <p className={overviewPageStyles.ovSectionSub}>
              {isYearView ? "All 12 months of the selected year" : `Last ${CHART_WEEKS} weeks up to the selected week • Click a bar to view that week`}
              {category === "all" ? "" : ` • ${CATEGORIES.find((c) => c.id === category)?.label} only`} • Excludes cancelled orders
            </p>
          </div>
          {loading ? (
            <p className={overviewPageStyles.ovEmpty}><span className="spinner" />Loading data...</p>
          ) : (
            <WeeklyChart weeks={chartItems} selected={selectedKey} onSelect={isYearView ? null : pickChartItem} />
          )}
        </section>
    </>
  );

  return (
    <div className={`app-container ${dashboardPageStyles.dbFit}`}>
      <main className={`main-content ${overviewPageStyles.ovPage} ${dashboardPageStyles.dbFitMain}`}>
        <header className="topbar">
          <div>
            <h1>Performance Dashboard</h1>
          </div>
          <div className={`filter-bar filter-on-page ${dashboardPageStyles.dbFilters}`}>
            {filters}
          </div>
        </header>
        {content}
      </main>
    </div>
  );
}
