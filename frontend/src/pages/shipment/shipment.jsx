// หน้า Shipment (สำหรับ Sales / Admin): ติดตามรายการที่แพ็คเสร็จแล้วแยกตามวิธีส่ง (Loading)
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  FileText,
  FileX,
  FolderUp,
  PackageCheck,
  Plane,
  SearchX,
  Ship,
  TriangleAlert,
  Truck,
} from "lucide-react";
import {
  getErrorMessage,
  getLatestOrderSheet,
  getOrderSheets,
  getPackingSummaries,
  peekPackingSummaries,
  watchOrderVersion,
} from "../../services/api";
import {
  CATEGORIES,
  extractWeekNumber,
  loadAllOrders,
  orderState,
} from "../../services/orders";
import { subKeyOf } from "../packing/packing-groups";
import { openPackingList } from "../packing/open-packing-list";
import Dropdown from "../../components/dropdown";
import EmptyState from "../../components/empty-state";
import Highlight from "../../components/highlight";
import LoadingCenter from "../../components/loading-center";
import Pager from "../../components/pager";
import ResetFilterButton from "../../components/reset-filter";
import { TABLE_PAGE_SIZE as PAGE } from "../../config";

import orderPageStyles from "../../styles/pages/orders.module.css";
import styles from "../../styles/pages/shipment.module.css";

// ลำดับมาตรฐานของคอลัมน์ Loading ตามไฟล์ Excel จริง
const LOADING_PRESETS = ["BY AIR", "By HTC", "FCL", "FGL", "LCL", "-"];

function normalizeLoading(raw) {
  const s = String(raw ?? "").trim();
  if (!s || s === "-" || s === "—") return "-";
  const match = LOADING_PRESETS.find((p) => p.toLowerCase() === s.toLowerCase());
  return match || s;
}

function loadingFromRow(row) {
  const hit = (row.details || []).find(([h]) => /^loading$/i.test(String(h || "").trim()));
  return normalizeLoading(hit ? hit[1] : "");
}

function loadingBadgeMeta(value) {
  const key = String(value || "-").toUpperCase();
  if (key === "BY AIR") return { cls: styles.loadAir, Icon: Plane };
  if (key === "BY HTC") return { cls: styles.loadHtc, Icon: Truck };
  if (key === "FCL") return { cls: styles.loadFcl, Icon: Ship };
  if (key === "FGL") return { cls: styles.loadFgl, Icon: Box };
  if (key === "LCL") return { cls: styles.loadLcl, Icon: Ship };
  return { cls: styles.loadOther, Icon: null };
}

// รวมรายการที่แพ็คเสร็จแล้ว (Status Packed = Finish) เป็น 1 แถวต่อ PO/SO/Week/Customer
function buildShipmentGroups(orders) {
  const map = new Map();

  orders.forEach((row) => {
    const packedSt = orderState(row.statusPacked);
    const sentSt = orderState(row.statusSent);
    // หน้า Shipment แสดงเฉพาะงานที่แพ็คเสร็จแล้ว และไม่ถูกยกเลิก
    if (packedSt !== "done" || sentSt === "cancel") return;

    const key = subKeyOf(row);
    const weekNum = extractWeekNumber(row.week);
    const weekLabel = weekNum > 0 ? `W${String(weekNum).padStart(2, "0")}` : String(row.week || "-").trim();

    if (!map.has(key)) {
      map.set(key, {
        key,
        customer: String(row.customer || "-").trim() || "-",
        poNo: String(row.poNo || "-").trim() || "-",
        so: String(row.so || "-").trim() || "-",
        week: weekLabel,
        weekNum,
        category: row.category || "normal",
        categoryLabel: row.categoryLabel || "Spare Part",
        items: [],
      });
    }
    map.get(key).items.push(row);
  });

  return Array.from(map.values()).map((g) => {
    let totalQty = 0;
    let sentDone = 0;
    let urgent = false;
    let urgentItem = null;
    const loadingsSet = new Set();

    g.items.forEach((it) => {
      totalQty += Number(it.qty) || 0;
      const sentSt = orderState(it.statusSent);
      if (sentSt === "done") sentDone += 1;
      if (String(it.orderType || "").toLowerCase().includes("urgent")) urgent = true;

      loadingsSet.add(loadingFromRow(it));

      if (sentSt !== "done" && it.daysLeft !== null && it.daysLeft !== undefined) {
        if (!urgentItem || it.daysLeft < urgentItem.daysLeft) urgentItem = it;
      }
    });

    const isSent = g.items.length > 0 && sentDone === g.items.length;
    const loadings = Array.from(loadingsSet).sort((a, b) => {
      const ia = LOADING_PRESETS.indexOf(a);
      const ib = LOADING_PRESETS.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });

    return {
      ...g,
      itemCount: g.items.length,
      totalQty,
      isSent,
      shipStatus: isSent ? "sent" : "ready",
      urgent,
      loadings,
      primaryLoading: loadings[0] || "-",
      targetDelivery: urgentItem?.targetDelivery || g.items[0]?.targetDelivery || "-",
      daysLeft: urgentItem ? urgentItem.daysLeft : null,
      aging: urgentItem ? urgentItem.aging : "-",
      agingLevel: urgentItem ? urgentItem.agingLevel : "muted",
    };
  });
}

const STATUS_OPTIONS = [
  { value: "ready", label: "Ready to Ship" },
  { value: "sent", label: "Shipped" },
  { value: "all", label: "All Priced" },
];

export default function ShipmentPage({ onNavigate }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [noFile, setNoFile] = useState(false);

  const [packingMap, setPackingMap] = useState(() =>
    Object.fromEntries((peekPackingSummaries() ?? []).map((r) => [r.key, r]))
  );

  // ตัวกรอง: ค่าเริ่มต้น = Ready to Ship (แพ็คเสร็จแล้ว รอส่ง)
  const [statusFilter, setStatusFilter] = useState("ready");
  const [loadingFilter, setLoadingFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [weekFilter, setWeekFilter] = useState("all");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);

  const loadData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setError("");
      setNoFile(false);

      const [res, summaries] = await Promise.all([
        loadAllOrders(getOrderSheets, getLatestOrderSheet),
        getPackingSummaries().catch(() => null),
      ]);

      if (!res.file && res.orders.length === 0) {
        setNoFile(true);
        setOrders([]);
      } else {
        setOrders(res.orders);
      }
      if (Array.isArray(summaries)) {
        setPackingMap(Object.fromEntries(summaries.map((r) => [r.key, r])));
      }
    } catch (err) {
      if (!silent) {
        setError(getErrorMessage(err, "Couldn't load shipment data"));
        setOrders([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
    return watchOrderVersion(() => loadData(true));
  }, []);

  // จับคู่ใบแพ็ครวม (combined PL) ด้วย เพื่อให้ปุ่ม PL และจำนวนกล่องตรงกับหน้า Packing
  const memberOf = useMemo(() => {
    const m = new Map();
    Object.values(packingMap).forEach((rec) => (rec.members || []).forEach((k) => m.set(k, rec)));
    return m;
  }, [packingMap]);
  const recFor = (g) => packingMap[g.key] || memberOf.get(g.key);

  const groups = useMemo(
  () =>
    buildShipmentGroups(orders).filter(
      (g) => (packingMap[g.key] || memberOf.get(g.key))?.priceStatus === "confirmed"
    ),
  [orders, packingMap, memberOf]
);

  // สรุปการ์ดด้านบน
    const stats = useMemo(() => {
    const ready = groups.filter((g) => g.shipStatus === "ready");
    const sent = groups.filter((g) => g.shipStatus === "sent");
    const urgentOrOverdue = ready.filter((g) => g.urgent || (g.daysLeft !== null && g.daysLeft < 0));
    const loadingCounts = new Map();

    // นับยอดแยกตามวิธีส่ง (อิงตามแท็บสถานะที่เลือกอยู่)
    const scope = statusFilter === "all" ? groups : groups.filter((g) => g.shipStatus === statusFilter);
    scope.forEach((g) => {
      g.loadings.forEach((ld) => {
        loadingCounts.set(ld, (loadingCounts.get(ld) || 0) + 1);
      });
    });

    return {
      readyCount: ready.length,
      readyQty: ready.reduce((s, g) => s + g.totalQty, 0),
      sentCount: sent.length,
      sentQty: sent.reduce((s, g) => s + g.totalQty, 0),
      urgentCount: urgentOrOverdue.length,
      loadingCounts,
    };
  }, [groups, statusFilter]);

  // รายการตัวเลือก Loading (คง 6 ค่าหลักตาม Excel + ค่าอื่นถ้ามี)
  const loadingOptions = useMemo(() => {
    const found = new Set([...LOADING_PRESETS, ...stats.loadingCounts.keys()]);
    const ordered = Array.from(found).sort((a, b) => {
      const ia = LOADING_PRESETS.indexOf(a);
      const ib = LOADING_PRESETS.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
    return [
      { value: "all", label: "All Loading" },
      ...ordered.map((v) => ({
        value: v,
        label: `${v === "-" ? "Unassigned (-)" : v} · ${(stats.loadingCounts.get(v) || 0).toLocaleString()}`,
      })),
    ];
  }, [stats.loadingCounts]);

  const weekOptions = useMemo(() => {
    const counts = new Map();
    groups.forEach((g) => {
      if (g.weekNum > 0) counts.set(g.week, (counts.get(g.week) || 0) + 1);
    });
    const sorted = Array.from(counts.entries()).sort((a, b) => extractWeekNumber(b[0]) - extractWeekNumber(a[0]));
    return [
      { value: "all", label: "All Weeks" },
      ...sorted.map(([w, c]) => ({ value: w, label: `${w} · ${c.toLocaleString()}` })),
    ];
  }, [groups]);

  // กรอง + เรียงงานด่วน / เลยกำหนดส่งขึ้นก่อน
  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return groups
      .filter((g) => {
        if (statusFilter !== "all" && g.shipStatus !== statusFilter) return false;
        if (loadingFilter !== "all" && !g.loadings.includes(loadingFilter)) return false;
        if (categoryFilter !== "all" && g.category !== categoryFilter) return false;
        if (weekFilter !== "all" && g.week !== weekFilter) return false;
        if (urgentOnly && !(g.urgent || (g.daysLeft !== null && g.daysLeft < 0))) return false;
        if (!q) return true;
        return [g.poNo, g.so, g.customer, g.week, g.categoryLabel, ...g.loadings]
          .some((v) => String(v || "").toLowerCase().includes(q));
      })
      .sort((a, b) => {
        // งานยังไม่ส่งมาก่อน -> ด่วน/เลยกำหนดขึ้นบนสุด -> สัปดาห์ล่าสุด
        if (a.isSent !== b.isSent) return a.isSent ? 1 : -1;
        const da = a.daysLeft ?? 9999;
        const db = b.daysLeft ?? 9999;
        if (da !== db) return da - db;
        return (b.weekNum || 0) - (a.weekNum || 0);
      });
  }, [groups, statusFilter, loadingFilter, categoryFilter, weekFilter, urgentOnly, searchText]);

  // รีเซ็ตกลับหน้า 1 เมื่อเปลี่ยนตัวกรอง
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE;
  const pageRows = filtered.slice(pageStart, pageStart + PAGE);

  const hasCustomFilter =
    statusFilter !== "ready" ||
    loadingFilter !== "all" ||
    categoryFilter !== "all" ||
    weekFilter !== "all" ||
    urgentOnly ||
    searchText.trim() !== "";

  const resetFilters = () => {
    setStatusFilter("ready");
    setLoadingFilter("all");
    setCategoryFilter("all");
    setWeekFilter("all");
    setUrgentOnly(false);
    setSearchText("");
    setPage(1);
  };

  const searchQ = searchText.trim();

  return (
    <div className="app-container page-fit">
      <main className={`main-content fit-grow ${styles.page}`}>
        {/* 1. การ์ดสรุปด้านบน 4 ใบ */}
        <section className={styles.statsGrid}>
          <button
            type="button"
            className={`${styles.statCard} ${statusFilter === "ready" && !urgentOnly ? styles.statCardActive : ""}`}
            onClick={() => { setStatusFilter("ready"); setUrgentOnly(false); setPage(1); }}
          >
            <div className={styles.statTop}>
              <span className={styles.statLabel}>Ready to Ship</span>
              <span className={`${styles.statIconBox} ${styles.toneBlue}`}>
                <PackageCheck className={styles.statIcon} />
              </span>
            </div>
            <div className={styles.statValRow}>
              <span className={styles.statVal}>{loading ? "…" : stats.readyCount.toLocaleString()}</span>
              <span className={styles.statUnit}>orders</span>
            </div>
            <p className={styles.statSub}>
              {loading ? "Loading..." : `${stats.readyQty.toLocaleString()} pcs packed & awaiting shipment`}
            </p>
          </button>

          <button
            type="button"
            className={`${styles.statCard} ${statusFilter === "sent" ? styles.statCardActive : ""}`}
            onClick={() => { setStatusFilter("sent"); setUrgentOnly(false); setPage(1); }}
          >
            <div className={styles.statTop}>
              <span className={styles.statLabel}>Shipped</span>
              <span className={`${styles.statIconBox} ${styles.toneGreen}`}>
                <CheckCircle2 className={styles.statIcon} />
              </span>
            </div>
            <div className={styles.statValRow}>
              <span className={styles.statVal}>{loading ? "…" : stats.sentCount.toLocaleString()}</span>
              <span className={styles.statUnit}>orders</span>
            </div>
            <p className={styles.statSub}>
              {loading ? "Loading..." : `${stats.sentQty.toLocaleString()} pcs marked as sent`}
            </p>
          </button>

          <button
            type="button"
            className={`${styles.statCard} ${urgentOnly ? styles.statCardActive : ""}`}
            onClick={() => {
              setStatusFilter("ready");
              setUrgentOnly((v) => !v);
              setPage(1);
            }}
          >
            <div className={styles.statTop}>
              <span className={styles.statLabel}>Urgent / Overdue</span>
              <span className={`${styles.statIconBox} ${styles.toneRed}`}>
                <AlertTriangle className={styles.statIcon} />
              </span>
            </div>
            <div className={styles.statValRow}>
              <span className={`${styles.statVal} ${stats.urgentCount > 0 ? styles.statValRed : ""}`}>
                {loading ? "…" : stats.urgentCount.toLocaleString()}
              </span>
              <span className={styles.statUnit}>orders</span>
            </div>
            <p className={styles.statSub}>Ready orders needing priority dispatch</p>
          </button>

          <div className={`${styles.statCard} ${styles.statCardStatic}`}>
            <div className={styles.statTop}>
              <span className={styles.statLabel}>By Loading Method</span>
              <span className={`${styles.statIconBox} ${styles.toneAmber}`}>
                <Truck className={styles.statIcon} />
              </span>
            </div>
            <div className={styles.loadingPills}>
              {LOADING_PRESETS.map((ld) => {
                const count = stats.loadingCounts.get(ld) || 0;
                const active = loadingFilter === ld;
                return (
                  <button
                    key={ld}
                    type="button"
                    className={`${styles.loadingChip} ${active ? styles.loadingChipOn : ""}`}
                    onClick={() => { setLoadingFilter(active ? "all" : ld); setPage(1); }}
                    title={`Filter by ${ld}`}
                  >
                    <span>{ld}</span>
                    <strong>{loading ? "…" : count}</strong>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. ตาราง Shipment พร้อมตัวกรอง */}
        <section className="file-section fit-grow">
          <div className="section-header">
            <div>
              <h1 className={orderPageStyles.pageTitle}>
                Shipment List
                {loadingFilter !== "all" && (
                  <span className={orderPageStyles.weekBadge}>
                    {loadingFilter === "-" ? "Unassigned" : loadingFilter}
                  </span>
                )}
              </h1>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.searchWrap}>
                <input
                  className="search-input"
                  type="text"
                  placeholder="Search PO, SO, customer..."
                  value={searchText}
                  onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
                />
              </div>

              <Dropdown
                value={loadingFilter}
                onChange={(v) => { setLoadingFilter(v); setPage(1); }}
                title="Filter by Loading method"
                className={styles.filterLoading}
                options={loadingOptions}
              />

              <Dropdown
                value={statusFilter}
                onChange={(v) => { setStatusFilter(v); setPage(1); }}
                title="Filter by shipment status"
                className={styles.filterStatus}
                options={STATUS_OPTIONS}
              />

              <Dropdown
                value={categoryFilter}
                onChange={(v) => { setCategoryFilter(v); setPage(1); }}
                title="Filter by category"
                className={styles.filterCat}
                options={[{ value: "all", label: "All Categories" }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.label }))]}
              />

              <Dropdown
                value={weekFilter}
                onChange={(v) => { setWeekFilter(v); setPage(1); }}
                title="Filter by week"
                className={styles.filterWeek}
                options={weekOptions}
              />

              <ResetFilterButton active={hasCustomFilter} onClick={resetFilters} />
            </div>
          </div>

          <div className="table-card">
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>PO / Customer</th>
                    <th className={styles.colCenter}>SO</th>
                    <th className={styles.colCenter}>Category</th>
                    <th className={styles.colCenter}>Q&apos;TY / Boxes</th>
                    <th className={styles.colCenter}>Week</th>
                    <th className={styles.colCenter}>Target Delivery</th>
                    <th className={styles.colCenter}>Loading</th>
                    <th className={styles.colCenter}>Status Sent</th>
                    <th className={styles.colCenter}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="empty-state" style={{ padding: "36px 12px" }}>
                        <LoadingCenter>Loading shipment orders...</LoadingCenter>
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((g) => {
                      const rec = recFor(g);
                      const hasPl = Boolean(rec && rec.boxCount > 0);
                      const agingCls =
                        g.agingLevel === "overdue"
                          ? styles.agingOverdue
                          : g.agingLevel === "urgent"
                          ? styles.agingUrgent
                          : styles.agingOk;

                      return (
                        <tr key={g.key} className={styles.row}>
                          <td className={styles.colPo}>
                            <div className={styles.poLine}>
                              {g.urgent && <TriangleAlert className={styles.urgentIcon} title="Urgent order" />}
                              <span><Highlight text={g.poNo} q={searchQ} /></span>
                            </div>
                            <div className={styles.customerLine} title={g.customer}>
                              <Highlight text={g.customer} q={searchQ} />
                            </div>
                          </td>

                          <td className={styles.colSo}>
                            <Highlight text={g.so} q={searchQ} />
                          </td>

                          <td className={styles.colCenter}>
                            <span className={`${styles.catTag} ${g.category === "job_door" ? styles.catTagDoor : ""}`}>
                              {g.categoryLabel}
                            </span>
                          </td>

                          <td className={styles.colNum}>
                            <span>{g.totalQty.toLocaleString()} pcs</span>
                            <span className={styles.qtySub}>
                              {g.itemCount} {g.itemCount === 1 ? "part" : "parts"}
                              {hasPl ? ` · ${rec.boxCount} ${rec.boxCount === 1 ? "box" : "boxes"}` : ""}
                            </span>
                          </td>

                          <td className={`${styles.colCenter} ${styles.weekText}`}>{g.week}</td>

                          <td className={styles.colCenter}>
                            <div className={styles.dueWrap}>
                              <span className={styles.dueDate}>{g.targetDelivery}</span>
                              {!g.isSent && g.aging && g.aging !== "-" && (
                                <span className={`${styles.agingPill} ${agingCls}`}>{g.aging}</span>
                              )}
                            </div>
                          </td>

                          <td className={styles.colCenter}>
                            <div className={styles.loadingGroup}>
                              {g.loadings.map((ld) => {
                                const { cls, Icon } = loadingBadgeMeta(ld);
                                return (
                                  <span key={ld} className={`${styles.loadBadge} ${cls}`}>
                                    {Icon && <Icon className={styles.loadIcon} />}
                                    <span>{ld}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          <td className={styles.colCenter}>
                            {g.isSent ? (
                              <span className={styles.statusSent}>Shipped</span>
                            ) : (
                              <span className={styles.statusReady}>Ready to Ship</span>
                            )}
                          </td>

                          <td className={styles.colCenter}>
                            <button
                              type="button"
                              className={styles.plBtn}
                              disabled={!hasPl}
                              onClick={() => openPackingList(g.key)}
                              title={hasPl ? "View Packing List" : "No packing list saved in system"}
                            >
                              <FileText className={styles.btnIcon} />
                              <span>PL</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              {!loading && (noFile || error || filtered.length === 0) && (
                <div className={`${orderPageStyles.emptyOverlay} ${error ? orderPageStyles.emptyOverlayError : ""}`}>
                  {noFile ? (
                    <EmptyState
                      icon={FileX}
                      title="No file uploaded yet"
                      desc="Upload an Excel file on the Files page first."
                      action={onNavigate && { label: "Go to Files", icon: FolderUp, onClick: () => onNavigate("file") }}
                    />
                  ) : error ? (
                    <EmptyState icon={TriangleAlert} title="Couldn't load shipment data" desc={error} />
                  ) : (
                    <EmptyState
                      icon={SearchX}
                      title="No shipment orders found"
                      desc={statusFilter === "ready" ? "No priced orders are waiting to be shipped for this filter." : "Try a different search or filter."}
                    />
                  )}
                </div>
              )}
            </div>

            <div className={`table-footer ${styles.footerRow}`}>
              <span>
                {loading || error || noFile
                  ? ""
                  : `Showing ${filtered.length.toLocaleString()} of ${groups.length.toLocaleString()} packed orders`}
              </span>
              {!loading && filtered.length > PAGE && (
                <Pager
                  from={pageStart + 1}
                  to={Math.min(pageStart + PAGE, filtered.length)}
                  total={filtered.length}
                  prevDisabled={safePage <= 1}
                  nextDisabled={safePage >= totalPages}
                  onPrev={() => setPage((p) => Math.max(1, p - 1))}
                  onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
                />
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
