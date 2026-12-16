// หน้า Shipment (สำหรับ Sales / Admin): ติดตามรายการที่ทำราคาแล้ว รอส่ง / ส่งแล้ว และกรอกข้อมูลจัดส่ง
import { useEffect, useMemo, useState } from "react";
import { runAction } from "../../utils/action-status";
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  FileText,
  FileX,
  FolderUp,
  PackageCheck,
  SearchX,
  TriangleAlert,
  Truck,
} from "lucide-react";
import {
  getErrorMessage,
  getLatestOrderSheet,
  getOrderSheets,
  getPackingSummaries,
  saveShipment,
  peekPackingSummaries,
  watchOrderVersion,
} from "../../services/api";
import {
  extractWeekNumber,
  loadAllOrders,
  orderState,
  parseDate,
} from "../../services/orders";
import { subKeyOf } from "../packing/packing-groups";
import { openPackingList } from "../packing/open-packing-list";
import ConfirmDialog from "../../components/confirm-dialog";
import EmptyState from "../../components/empty-state";
import Highlight from "../../components/highlight";
import LoadingCenter from "../../components/loading-center";
import Pager from "../../components/pager";
import ResetFilterButton from "../../components/reset-filter";
import Dropdown from "../../components/dropdown";
import { TABLE_PAGE_SIZE as PAGE } from "../../config";
import { SHIPMENT_TYPES, getParam, getSearchParam, setParams } from "../../utils/route";
import { AGING_CLASS } from "../orders/orders-display";

import StatusTabs from "../../components/status-tabs";
import packingPageStyles from "../../styles/pages/packing.module.css";
import orderPageStyles from "../../styles/pages/orders.module.css";
import dropdownStyles from "../../styles/components/dropdown.module.css";
import styles from "../../styles/pages/shipment.module.css";

// ลำดับมาตรฐานของคอลัมน์ Loading ตามไฟล์ Excel จริง
// รูปแบบการจัดส่งที่เลือกได้ตอนกรอกข้อมูลจัดส่ง
const SHIP_METHODS = ["BY AIR", "By HTC", "FCL", "FGL", "LCL"];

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

function formatDate(iso) {
  if (!iso) return "-";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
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

// ค่าที่ใช้เรียงของแต่ละคอลัมน์ (null = ไม่มีค่า ไว้ท้ายเสมอ)
const SORT_VALUE = {
  aging: (g) => g.daysLeft ?? null,
  week: (g) => g.weekNum || null,
  targetDelivery: (g) => parseDate(g.targetDelivery)?.getTime() ?? null,
  shipDate: (g, rec) => (rec?.shipDate ? Date.parse(rec.shipDate) : null),
};

export default function ShipmentPage({ onNavigate }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [noFile, setNoFile] = useState(false);

  const [packingMap, setPackingMap] = useState(() =>
    Object.fromEntries((peekPackingSummaries() ?? []).map((r) => [r.key, r]))
  );

  // แท็บด้านบน: ยังไม่ส่ง / ส่งแล้ว (เก็บใน URL ?type=sent)
  const [statusFilter, setStatusFilter] = useState(() =>
    getParam("type", SHIPMENT_TYPES, SHIPMENT_TYPES[0].id) === "sent" ? "sent" : "ready"
  );
  const [sort, setSort] = useState({ key: null, dir: "asc" });
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState("all");
  const [shipType, setShipType] = useState("all");
  const [searchText, setSearchText] = useState(getSearchParam);
  const [page, setPage] = useState(1);

  // ฟอร์มกรอกข้อมูลจัดส่ง (invoice / วันที่ / รูปแบบ)
  const [shipTarget, setShipTarget] = useState(null);
  const [shipForm, setShipForm] = useState({ invoiceNo: "", shipDate: "", shipMethod: "" });
  const [shipBusy, setShipBusy] = useState(false);
  const [shipError, setShipError] = useState("");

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

  const isUrgent = (g) => g.urgent;

  // Week ที่มีในรายการ เรียงล่าสุดก่อน
  const availableWeeks = useMemo(() => {
    const weeks = new Set(groups.filter((g) => g.weekNum > 0).map((g) => g.week));
    return [...weeks].sort((a, b) => extractWeekNumber(b) - extractWeekNumber(a));
  }, [groups]);

  // กรองด้วย Week / Ship type / คำค้นหา (ยังไม่แยกแท็บ) ใช้นับจำนวนบนแท็บและปุ่ม Urgent
  const matched = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return groups.filter((g) => {
      if (selectedWeek !== "all" && g.weekNum !== extractWeekNumber(selectedWeek)) return false;
      if (shipType !== "all" && g.shipStatus === "sent" && recFor(g)?.shipMethod !== shipType) return false;
      if (!q) return true;
      const rec = recFor(g);
      return [g.poNo, g.so, g.customer, g.week, g.categoryLabel, rec?.invoiceNo]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, selectedWeek, shipType, searchText, packingMap, memberOf]);

  // จำนวนบนแท็บ (ตามตัวกรองปัจจุบัน) / ปุ่ม Urgent นับเฉพาะรายการในแท็บ Not Shipped
  const stats = useMemo(() => {
    const ready = matched.filter((g) => g.shipStatus === "ready");
    return {
      readyCount: ready.length,
      sentCount: matched.length - ready.length,
      urgentCount: ready.filter(isUrgent).length,
    };
  }, [matched]);

  // เรียงงานด่วน / เลยกำหนดส่งขึ้นก่อน
  const filtered = useMemo(() => {
    return matched
      .filter((g) => {
        if (g.shipStatus !== statusFilter) return false;
        return !(urgentOnly && !isUrgent(g));
      })
      .sort((a, b) => {
        if (sort.key) {
          const m = sort.dir === "asc" ? 1 : -1;
          const val = SORT_VALUE[sort.key];
          const x = val(a, recFor(a)), y = val(b, recFor(b));
          if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
          return m * (x - y);
        }
        // ไม่ได้เรียง: ด่วน/เลยกำหนดขึ้นบนสุด -> สัปดาห์ล่าสุด
        const da = a.daysLeft ?? 9999;
        const db = b.daysLeft ?? 9999;
        if (da !== db) return da - db;
        return (b.weekNum || 0) - (a.weekNum || 0);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matched, statusFilter, urgentOnly, sort, packingMap, memberOf]);

  // รีเซ็ตกลับหน้า 1 เมื่อเปลี่ยนตัวกรอง
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE;
  const pageRows = filtered.slice(pageStart, pageStart + PAGE);

  const hasCustomFilter =
    urgentOnly ||
    selectedWeek !== "all" ||
    shipType !== "all" ||
    sort.key !== null ||
    searchText.trim() !== "";

  const resetFilters = () => {
    setSort({ key: null, dir: "asc" });
    setUrgentOnly(false);
    setSelectedWeek("all");
    setShipType("all");
    setSearchText("");
    setPage(1);
  };

  const searchQ = searchText.trim();

  const toggleSort = (key) => {
    setSort((cur) => (cur.key !== key ? { key, dir: "asc" } : cur.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" }));
    setPage(1);
  };
  // หัวคอลัมน์ที่กดเรียงได้ (น้อย→มาก, มาก→น้อย, ยกเลิก) เหมือนหน้า Packing
  const sortTh = (key, label, widthClass = "") => {
    const active = sort.key === key;
    const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
    return (
      <th className={`${packingPageStyles.thSort} ${widthClass}`} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" className={`${orderPageStyles.sortBtn} ${active ? orderPageStyles.sortBtnOn : ""}`} onClick={() => toggleSort(key)} title="Sort">
          {label}
          <Icon className={orderPageStyles.sortIcon} />
        </button>
      </th>
    );
  };

  const changeTab = (id) => {
    if (id === statusFilter) return;
    setStatusFilter(id);
    setUrgentOnly(false);
    setShipType("all");
    setSort({ key: null, dir: "asc" });
    setPage(1);
    setParams({ type: id === "sent" ? "sent" : null });
  };

  const openShipForm = (g, rec) => {
    setShipTarget({ key: rec.key, label: `${g.poNo} / ${g.so}` });
    setShipForm({
      invoiceNo: rec.invoiceNo || "",
      shipDate: rec.shipDate || new Date().toISOString().slice(0, 10),
      shipMethod: rec.shipMethod || (SHIP_METHODS.includes(g.primaryLoading) ? g.primaryLoading : ""),
    });
    setShipError("");
  };

  const submitShipment = async () => {
    const invoiceNo = shipForm.invoiceNo.trim();
    if (!invoiceNo || !shipForm.shipDate || !shipForm.shipMethod) {
      setShipError("Please fill in invoice, ship date and ship type");
      return;
    }
    try {
      setShipBusy(true);
      await runAction("Saving shipment...", async () => {
        await saveShipment({ key: shipTarget.key, invoiceNo, shipDate: shipForm.shipDate, shipMethod: shipForm.shipMethod });
        setShipTarget(null);
        await loadData(true);
      });
    } catch (err) {
      setShipError(getErrorMessage(err, "Couldn't save the shipment details"));
    } finally {
      setShipBusy(false);
    }
  };

  return (
    <div className="app-container page-fit">
      <main className="main-content fit-grow">
        <section className="file-section fit-grow fit-fill">
          <div className="section-header">
            <div>
              <h1 className={orderPageStyles.pageTitle}>
                Shipment Table
              </h1>
            </div>

            <div className={`filter-bar ${packingPageStyles.toolbar}`}>
              <div className={`filter-search ${packingPageStyles.packingFileSearch}`}>
                <input
                  className="search-input"
                  type="text"
                  placeholder="Search PO, SO, customer, invoice..."
                  value={searchText}
                  onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
                />
              </div>

              <div className={`filter-group ${packingPageStyles.weekFilter}`}>
                <Dropdown
                  filter="sm"
                  prefix="Week:"
                  icon={CalendarRange}
                  value={selectedWeek}
                  onChange={(v) => { setSelectedWeek(v); setPage(1); }}
                  title="Select week"
                  options={[
                    { value: "all", valueLabel: "All", label: <><span className={dropdownStyles.dropdownMark} />All</> },
                    ...availableWeeks.map((week, idx) => ({
                      value: week,
                      valueLabel: week,
                      label: (
                        <>
                          <span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? "Latest week" : undefined} />
                          {week}
                        </>
                      ),
                    })),
                  ]}
                />
              </div>

              {statusFilter === "sent" && (
                <div className={`filter-group ${packingPageStyles.weekFilter}`}>
                  <Dropdown
                    filter="sm"
                    prefix="Ship type:"
                    icon={Truck}
                    value={shipType}
                    onChange={(v) => { setShipType(v); setPage(1); }}
                    title="Select ship type"
                    options={[
                      { value: "all", valueLabel: "All", label: <><span className={dropdownStyles.dropdownMark} />All</> },
                      ...SHIP_METHODS.map((m) => ({
                        value: m,
                        valueLabel: m,
                        label: <><span className={dropdownStyles.dropdownMark} />{m}</>,
                      })),
                    ]}
                  />
                </div>
              )}

              {statusFilter === "ready" && (
                <button
                  type="button"
                  className={`order-urgent-filter ${urgentOnly ? orderPageStyles.orderUrgentFilterOn : ""}`}
                  aria-pressed={urgentOnly}
                  title={urgentOnly ? "Show all" : "Show urgent only"}
                  onClick={() => { setUrgentOnly((v) => !v); setPage(1); }}
                >
                  <TriangleAlert className={orderPageStyles.orderUrgentIcon} />
                  <span className="filter-text">Urgent</span>
                  <strong className={orderPageStyles.urgentCount}>{stats.urgentCount.toLocaleString()}</strong>
                </button>
              )}

              <ResetFilterButton active={hasCustomFilter} onClick={resetFilters} title="Reset filters" />
            </div>
          </div>

          <StatusTabs
            tabs={[
              { id: "ready", label: "Not Shipped", count: stats.readyCount },
              { id: "sent", label: "Shipped", count: stats.sentCount },
            ]}
            value={statusFilter}
            onChange={changeTab}
            loading={loading}
          />

          <div className={`table-card fit-fill ${orderPageStyles.tableCard}`}>
            <div className={`table-scroll ${packingPageStyles.packingScroll}`}>
              <table className={`${packingPageStyles.packingTable} ${statusFilter === "sent" ? styles.shipSent : ""}`}>
                <colgroup>
                  <col className={packingPageStyles.colCustomer} />
                  <col className={packingPageStyles.colSo} />
                  <col className={packingPageStyles.colItems} />
                  <col className={packingPageStyles.colQty} />
                  <col className={packingPageStyles.colWeek} />
                  {statusFilter === "sent" ? (
                    <>
                      <col className={styles.cInvoice} />
                      <col className={styles.cDate} />
                      <col className={styles.cMethod} />
                    </>
                  ) : (
                    <>
                      <col className={packingPageStyles.colAging} />
                      <col className={packingPageStyles.colStatus} />
                    </>
                  )}
                  <col className={statusFilter === "sent" ? styles.cActions : packingPageStyles.colActions} />
                </colgroup>
                <thead>
                  <tr>
                    <th className={packingPageStyles.thCustomer}>
                      <span className={orderPageStyles.orderDotSlot} />Customer
                    </th>
                    <th className={packingPageStyles.thSo}>SO</th>
                    <th className={`${packingPageStyles.thSort} ${packingPageStyles.thMin90}`} title="Number of different parts in this order">Items</th>
                    <th className={`${packingPageStyles.thSort} ${packingPageStyles.thMin90}`}>Q'TY</th>
                    {sortTh("week", "Week", packingPageStyles.thMin90)}
                    {statusFilter === "sent" ? (
                      <>
                        <th className={packingPageStyles.thSort}>Invoice No.</th>
                        {sortTh("shipDate", "Ship Date", packingPageStyles.thMin110)}
                        <th className={packingPageStyles.thSort}>Ship type</th>
                      </>
                    ) : (
                      <>
                        {sortTh("aging", "Aging (days)", packingPageStyles.thMin110)}
                        <th className={`${packingPageStyles.thSort} ${packingPageStyles.thMin140}`}>Status Sent</th>
                      </>
                    )}
                    <th className={`${packingPageStyles.thSort} ${packingPageStyles.thMin180}`}>Actions</th>
                  </tr>
                </thead>
                <tbody key={statusFilter} className="tab-swap">
                  {loading ? (
                    <tr className={orderPageStyles.emptyRow}>
                      <td colSpan={statusFilter === "sent" ? 9 : 8} className="empty-state">
                        <LoadingCenter>Loading shipment orders...</LoadingCenter>
                      </td>
                    </tr>
                  ) : filtered.length === 0 || noFile || error ? (
                    <tr className={orderPageStyles.emptyRow}>
                      <td colSpan={statusFilter === "sent" ? 9 : 8} />
                    </tr>
                  ) : (
                    pageRows.map((g) => {
                      const rec = recFor(g);
                      const hasPl = Boolean(rec && rec.boxCount > 0);
                      return (
                        <tr key={g.key} className={packingPageStyles.packingRow}>
                          <td className={packingPageStyles.cellCustomer}>
                            <span className={`${orderPageStyles.orderPo} ${packingPageStyles.poNumber}`}>
                              <span className={orderPageStyles.orderDotSlot}>
                                {statusFilter !== "sent" && g.urgent && <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Urgent" title="Urgent" />}
                              </span>
                              <span className={packingPageStyles.poText} title={g.poNo}><Highlight text={g.poNo} q={searchQ} /></span>
                            </span>
                            <div title={g.customer} className={`${packingPageStyles.customerLine} ${packingPageStyles.customerLineMuted}`}>
                              <span className={packingPageStyles.customerName}><Highlight text={g.customer} q={searchQ} /></span>
                            </div>
                          </td>
                          <td className={packingPageStyles.cellSo}><Highlight text={g.so} q={searchQ} /></td>
                          <td className={packingPageStyles.cellItems}>{g.itemCount.toLocaleString()}</td>
                          <td className={packingPageStyles.cellQty} title={hasPl ? `${rec.boxCount} ${rec.boxCount === 1 ? "box" : "boxes"}` : undefined}>
                            {g.totalQty.toLocaleString()}
                          </td>
                          <td className={packingPageStyles.cellWeek}><Highlight text={g.week} q={searchQ} /></td>
                          {statusFilter === "sent" ? (
                            <>
                              <td className={packingPageStyles.cellCenter}><Highlight text={rec?.invoiceNo || "-"} q={searchQ} /></td>
                              <td className={packingPageStyles.cellCenter}>{formatDate(rec?.shipDate)}</td>
                              <td className={packingPageStyles.cellCenter}>
                                {rec?.shipMethod ? <span className={`${packingPageStyles.statusTag} ${packingPageStyles.statusTagDone}`}>{rec.shipMethod}</span> : <span className={orderPageStyles.dash}>-</span>}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className={packingPageStyles.cellCenter}>
                                {g.agingLevel === "muted" || g.daysLeft == null ? (
                                  <span className={orderPageStyles.dash}>-</span>
                                ) : (
                                  <span className={`${orderPageStyles.agingValue} ${AGING_CLASS[g.agingLevel] || ""}`} title="Most overdue item (days from the delivery date)">{g.daysLeft}</span>
                                )}
                              </td>
                              <td className={packingPageStyles.cellCenter}>
                                <div className={packingPageStyles.statusInline}>
                                  <span className={`${packingPageStyles.statusTag} ${packingPageStyles.statusTagPending}`}>Pending</span>
                                </div>
                              </td>
                            </>
                          )}
                          <td className={packingPageStyles.cellActions}>
                            <div className={packingPageStyles.actionGroup}>
                              <span className={packingPageStyles.actionAnchor}>
                                {rec && (
                                  <button
                                    type="button"
                                    className={`${packingPageStyles.actionMain} ${rec.invoiceNo ? packingPageStyles.actionMainView : ""}`}
                                    onClick={() => openShipForm(g, rec)}
                                    title="Enter invoice, ship date and ship type"
                                  >
                                    <PackageCheck className={packingPageStyles.iconSm} />
                                    <span>{rec.invoiceNo ? "Edit" : "Ship"}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className={packingPageStyles.actionMore}
                                  disabled={!hasPl}
                                  onClick={() => openPackingList(g.key)}
                                  title={hasPl ? "View Packing List" : "No packing list saved in system"}
                                  aria-label="View Packing List"
                                >
                                  <FileText className={packingPageStyles.iconSm} />
                                </button>
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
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

      <ConfirmDialog
        open={Boolean(shipTarget)}
        title="Shipment details"
        message={shipTarget?.label}
        confirmLabel="Save"
        busy={shipBusy}
        onConfirm={submitShipment}
        onCancel={() => setShipTarget(null)}
      >
        <div className={styles.shipForm}>
          <div className={styles.field}>
            <label htmlFor="ship-invoice">Invoice No.</label>
            <input
              id="ship-invoice"
              className={styles.fieldInput}
              type="text"
              maxLength={100}
              placeholder="e.g. INV-2026-0001"
              autoFocus
              value={shipForm.invoiceNo}
              onChange={(e) => setShipForm((f) => ({ ...f, invoiceNo: e.target.value }))}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="ship-date">Ship date</label>
            <input
              id="ship-date"
              className={styles.fieldInput}
              type="date"
              value={shipForm.shipDate}
              onChange={(e) => setShipForm((f) => ({ ...f, shipDate: e.target.value }))}
            />
          </div>
          <div className={styles.field}>
            <label>Ship type</label>
            <div className={styles.methodGroup}>
              {SHIP_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`${styles.methodChip} ${shipForm.shipMethod === m ? styles.methodChipOn : ""}`}
                  onClick={() => setShipForm((f) => ({ ...f, shipMethod: m }))}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          {shipError && <p className={styles.shipError}>{shipError}</p>}
        </div>
      </ConfirmDialog>
    </div>
  );
}
