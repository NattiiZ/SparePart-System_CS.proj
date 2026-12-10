import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronDown, CircleDollarSign, Info, ChevronUp, ChevronsUpDown, FileText, FileX, FolderUp, PackageCheck, SearchX, TriangleAlert, X } from "lucide-react";
import { getErrorMessage, getOrderSheet, getOrderSheets, getPackingRecord, getPackingSummaries } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";
import {
  extractWeekNumber,
  findSheetForCategory,
  orderState,
  parseOrdersFromPreview,
} from "../services/orders";
import { formatEditorLabel } from "../services/packingStorage";
import Dropdown from "./Dropdown";
import LoadingCenter from "./LoadingCenter";
import EmptyState from "./EmptyState";
import ResetFilterButton from "./ResetFilterButton";
import PackingListModal from "./PackingListModal";
import PackingWorkstation from "./PackingWorkstation";

import dropdownStyles from "../styles/Dropdown.module.css";
import packingPageStyles from "../styles/PackingPage.module.css";
import orderPageStyles from "../styles/OrderPage.module.css";
import wsStyles from "../styles/PackingWorkstation.module.css";
// รวมรายการอะไหล่เป็นกลุ่มตามใบสั่งซื้อ (1 แถว = 1 ลูกค้า / 1 SO / 1 PO ในสัปดาห์นั้น)
function groupOrdersForPacking(ordersList) {
  const map = new Map();
  
  ordersList.forEach((row) => {
    const weekNum = extractWeekNumber(row.week);
    const weekLabel = weekNum > 0 ? `W${String(weekNum).padStart(2, "0")}` : String(row.week || "-").trim();
    const customer = String(row.customer || "-").trim() || "-";
    const poNo = String(row.poNo || "-").trim() || "-";
    const so = String(row.so || "-").trim() || "-";
    const key = `${weekLabel}__${poNo}__${so}__${customer}`;
    

    if (!map.has(key)) {
      map.set(key, {
        key,
        customer,
        poNo,
        so,
        week: weekLabel,
        weekNum,
        items: [],
      });
    }
    map.get(key).items.push(row);
  });

  return Array.from(map.values()).map((group) => {
    let done = 0;
    let cancel = 0;
    let totalQty = 0;
    let urgentItem = null;
    let urgent = false;

    group.items.forEach((item) => {
      const st = orderState(item.statusPacked || item.status);
      if (st === "done") done += 1;
      else if (st === "cancel") cancel += 1;

      if (st !== "cancel") {
        totalQty += Number(item.qty) || 0;
        if (String(item.orderType || "").toLowerCase().includes("urgent")) urgent = true;
      }

      // หา Aging ที่เร่งด่วนที่สุดในใบสั่งซื้อนี้ (เฉพาะงานที่ยังไม่เสร็จ/ไม่ยกเลิก)
      if (st !== "done" && st !== "cancel" && item.agingDays !== null && item.agingDays !== undefined) {
        if (!urgentItem || item.agingDays < urgentItem.agingDays) {
          urgentItem = item;
        }
      }
    });

    const total = group.items.length;
    const active = total - cancel;

    // สถานะมีแค่ Pending / Finish / Cancel (เหมือนหน้า Orders) งานที่แพ็คไปบางส่วนยังเป็น Pending
    // แต่แสดงความคืบหน้าแยกใต้ป้ายสถานะ
    let statusLabel = "Pending";
    let statusTone = "pending";
    if (active === 0) {
      statusLabel = "Cancel";
      statusTone = "cancel";
    } else if (done === active) {
      statusLabel = "Finish";
      statusTone = "done";
    }

    return {
      ...group,
      itemCount: total,
      activeCount: active,
      doneCount: done,
      totalQty,
      aging: urgentItem ? urgentItem.aging : "-",
      agingLevel: urgentItem ? urgentItem.agingLevel : "muted",
      agingDays: urgentItem ? urgentItem.agingDays : null,
      statusLabel,
      statusTone,
      urgent,
    };
  });
}

function formatWhen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// จำนวนชิ้นที่ลงกล่องแล้ว / ทั้งหมด จากใบ Packing ที่บันทึกไว้ (null = ยังไม่มีใบ)
function packedProgress(rec) {
  if (!rec || rec.boxCount <= 0) return null;
  const total = Number(rec.totalQty) || 0;
  return { packed: Math.min(Number(rec.packedQty) || 0, total), total };
}

// ปุ่ม i เล็กข้างป้ายสถานะ กดดูว่าใครแพ็ค/ออกใบ เวลาไหน (กล่องวาดที่ body ไม่ถูกขอบตารางตัด)
function PackingInfo({ rec }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const prog = packedProgress(rec);
  // ไม่มีใบ: เว้นช่องไว้เท่าปุ่ม i ป้ายสถานะทุกแถวจะได้ตรงแนวกัน
  if (!prog) return <span className={packingPageStyles.infoSlot} aria-hidden="true" />;
  const issued = rec.status === "confirmed";
  const by = formatEditorLabel(issued ? rec.confirmedBy : rec.updatedBy);
  const at = formatWhen(issued ? rec.confirmedAt : rec.savedAt);

  const toggle = () => {
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left + r.width / 2 });
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`${packingPageStyles.infoBtn} ${open ? packingPageStyles.infoBtnOn : ""}`}
        onClick={toggle}
        aria-expanded={open}
        aria-label="Packing details"
        title="Packing details"
      >
        <Info />
      </button>
      {open && pos && createPortal(
        <div ref={popRef} className={packingPageStyles.progressPop} style={{ top: pos.top, left: pos.left }} role="dialog">
          <strong>{issued ? "Packing list issued" : "Packing in progress"}</strong>
          <span>{prog.packed.toLocaleString()}/{prog.total.toLocaleString()} pcs packed</span>
          <dl>
            <dt>{issued ? "Issued by" : "Last edit"}</dt>
            <dd>{by || "-"}</dd>
            <dt>Time</dt>
            <dd>{at || "-"}</dd>
          </dl>
        </div>,
        document.body
      )}
    </>
  );
}

// ตัวเลือกกรองสถานะแพ็ค (ตาม statusTone ของแต่ละใบสั่งซื้อ)
const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "done", label: "Finish" },
  { value: "cancel", label: "Cancel" },
];

// คอลัมน์ที่เรียงได้ (เฉพาะที่หน้า Orders เรียงได้เหมือนกัน)
const SORT_VALUE = {
  week: (g) => g.weekNum || null,
  aging: (g) => g.agingDays ?? null,
};

export default function PackingPage({ currentUser, onNavigate }) {
  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchText, setSearchText] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("all");
  const defaultWeek = "all"; // เริ่มต้น/รีเซ็ต = ทุกสัปดาห์
  const [statusFilter, setStatusFilter] = useState("all");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [sort, setSort] = useState({ key: null, dir: "asc" });
  // กดหัวคอลัมน์: น้อย→มาก, มาก→น้อย, ยกเลิก (เหมือนหน้า Orders)
  const toggleSort = (key) =>
    setSort((cur) => (cur.key !== key ? { key, dir: "asc" } : cur.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" }));

  // ข้อมูลจริงจาก Backend (เหมือนหน้า Orders)
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // ยังไม่มีไฟล์ Excel ในระบบ
  const [noFile, setNoFile] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [previewPacking, setPreviewPacking] = useState(null); // { group, boxes, savedAt, updatedBy }
  const [fileInfo, setFileInfo] = useState({ id: null, sheet: "" });
  const [packingMap, setPackingMap] = useState({}); // key -> สรุปสถานะ (draft/confirmed) จากฐานข้อมูล
  const [packingError, setPackingError] = useState("");
  const [toast, setToast] = useState(null); // { text, sub } แจ้งเตือนหลังออกใบ Packing List

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  

  const refreshPacking = async () => {
    try {
      const list = await getPackingSummaries();
      setPackingMap(Object.fromEntries(list.map((r) => [r.key, r])));
      setPackingError("");
    } catch (err) {
      setPackingError(getErrorMessage(err, "Couldn't load packing status"));
    }
  };

  const handleOpenSavedPackingList = async (group) => {
    let rec = null;
    try {
      rec = await getPackingRecord(group.key);
    } catch (err) {
      setPackingError(getErrorMessage(err, "Couldn't open the packing list"));
    }
    if (!rec) return;
    setPreviewPacking({
      group,
      boxes: rec.boxes,
      savedAt: rec.confirmedAt || rec.savedAt,
      updatedBy: rec.updatedBy || null,
    });
  };

  const fetchRealOrders = async (category) => {
    try {
      setLoading(true);
      setError("");
      setNoFile(false);

      // 1. ชีตที่มีข้อมูลในระบบ (DB) ว่าง = ยังไม่เคยนำเข้าไฟล์
      const { sheets, file } = await getOrderSheets();
      if (!Array.isArray(sheets) || sheets.length === 0) {
        setNoFile(true);
        setOrders([]);
        return;
      }

      // 2. เลือกชีตของหมวดนี้ (ชื่อชีตใช้ตอนยืนยันใบ packing เพื่ออัปเดต Finshed ใน DB)
      const targetSheet = findSheetForCategory(sheets, category);
      setFileInfo({ id: file?.id ?? null, sheet: targetSheet || "" });

      // 3. ดึงข้อมูลปัจจุบันทั้งหมดของชีตนั้น
      const sheetData = await getOrderSheet(targetSheet, 0, 10000);
      const parsed = parseOrdersFromPreview(sheetData);
      setOrders(parsed);

    } catch (err) {
      console.error("Error fetching packing orders:", err);
      setError(getErrorMessage(err, "Couldn't load packing data"));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRealOrders(orderCategory);
    refreshPacking();
  }, [orderCategory]);

  // รวมรายการเป็น 1 แถวต่อ 1 ใบสั่งซื้อ (ลูกค้า + PO)
  const groupedOrders = useMemo(() => groupOrdersForPacking(orders), [orders]);

  const canPack = currentUser?.role !== "sales";
  const canPrice = ["superadmin", "admin", "sales"].includes(currentUser?.role);

  // รายการ Week ทั้งหมดที่มีในไฟล์ เรียงจากสัปดาห์ล่าสุด (มากไปน้อย)
  const availableWeeks = useMemo(() => {
    const weekMap = new Map();
    groupedOrders.forEach((group) => {
      if (group.weekNum > 0) {
        weekMap.set(group.week, (weekMap.get(group.week) || 0) + 1);
      }
    });

    return Array.from(weekMap.entries())
      .sort((a, b) => extractWeekNumber(b[0]) - extractWeekNumber(a[0]))
      .map(([week, count]) => ({ week, count }));
  }, [groupedOrders]);

  // กรองตาม Week และคำค้นหา
  const matchedGroups = useMemo(() => {
    return groupedOrders.filter((group) => {
      if (selectedWeek && selectedWeek !== "all") {
        if (group.weekNum !== extractWeekNumber(selectedWeek)) return false;
      }
      if (statusFilter !== "all" && group.statusTone !== statusFilter) return false;

      const q = searchText.toLowerCase().trim();
      if (!q) return true;

      return (
        String(group.customer || "").toLowerCase().includes(q) ||
        String(group.poNo || "").toLowerCase().includes(q) ||
        String(group.so || "").toLowerCase().includes(q) ||
        String(group.week || "").toLowerCase().includes(q) ||
        String(group.statusLabel || "").toLowerCase().includes(q) ||
        String(group.aging || "").toLowerCase().includes(q)
      );
    });
  }, [groupedOrders, selectedWeek, searchText, statusFilter]);

  // ปุ่ม Urgent: นับใบสั่งซื้อด่วนตามตัวกรองที่เลือกอยู่
  const urgentCount = useMemo(() => matchedGroups.filter((g) => g.urgent).length, [matchedGroups]);

  const filteredGroups = useMemo(() => {
    const base = urgentOnly ? matchedGroups.filter((g) => g.urgent) : matchedGroups;
    if (!sort.key) return base;
    const m = sort.dir === "asc" ? 1 : -1;
    const val = SORT_VALUE[sort.key];
    return [...base].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return m * (x - y);
    });
  }, [matchedGroups, urgentOnly, sort]);

  const filtersDirty = !!searchText || selectedWeek !== defaultWeek || statusFilter !== "all" || urgentOnly || !!sort.key;
  const resetFilters = () => {
    setSearchText("");
    setSelectedWeek(defaultWeek);
    setStatusFilter("all");
    setUrgentOnly(false);
    setSort({ key: null, dir: "asc" });
  };

  const sortTh = (key, label, minWidth) => {
    const active = sort.key === key;
    const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
    return (
      <th
        style={{ textAlign: "center", minWidth, padding: "12px 16px" }}
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          className={`${orderPageStyles.sortBtn} ${active ? orderPageStyles.sortBtnOn : ""}`}
          onClick={() => toggleSort(key)}
          title="Sort"
        >
          {label}
          <Icon className={orderPageStyles.sortIcon} />
        </button>
      </th>
    );
  };

  const categoryBadge = (
    <span
      className={packingPageStyles.badge}
    >
      {orderCategory === "job_door" ? "Door Foam" : "Spare Part"}
    </span>
  );

  return (
    <div className="app-container page-fit">
      <main className="main-content fit-grow">
        {!selectedGroup ? (
          /* ============================================================== */
          /* 1. หน้ารายการ Packing (รูปทรงเหมือนหน้า Order — รวมตามใบสั่งซื้อ) */
          /* ============================================================== */
          <>
            <header className="topbar">
              <div>
                <h1 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                  <span>Packing</span>
                  {categoryBadge}
                </h1>
                {/* <p>
                  Select {orderCategory === "job_door" ? "Door Foam" : "Spare Part"} purchase order to open the packing screen
                  {activeSheetName ? ` • Sheet: ${activeSheetName}` : ""}
                </p> */}
              </div>
            </header>

            <section className="file-section fit-grow">
              <div className="section-header">
                <div>
                  <h1 style={{ display: "flex", alignItems: "center" }}>
                    Packing Table
                    {selectedWeek && selectedWeek !== "all" && (
                      <span
                        style={{
                          marginLeft: "8px",
                          display: "inline-block",
                          padding: "2px 8px",
                          backgroundColor: "var(--t-eff6ff, #eff6ff)",
                          color: "var(--t-0c5ca8, #0C5CA8)",
                          borderRadius: "4px",
                          fontSize: "12px",
                          fontWeight: "600",
                        }}
                      >
                        Week {selectedWeek}
                      </span>
                    )}
                  </h1>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  {/* ช่องค้นหา */}
                  <div className={packingPageStyles.packingFileSearch}>
                    <input
                      className="search-input"
                      type="text"
                      placeholder="Search customer, PO, SO..."
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                  </div>

                  {/* Dropdown ตัวกรองเลือก Week (เหมือนหน้า Orders) */}
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <Dropdown
                      value={selectedWeek}
                      onChange={setSelectedWeek}
                      title="Select week"
                      className={packingPageStyles.filterMin}
                      options={[
                        { value: "all", label: <><span className={dropdownStyles.dropdownMark} />All Weeks</> },
                        ...availableWeeks.map((item, idx) => ({
                          value: item.week,
                          label: (
                            <>
                              <span
                                className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`}
                                title={idx === 0 ? "Latest week" : undefined}
                              />
                              {item.week} · {item.count.toLocaleString()} orders
                            </>
                          ),
                        })),
                      ]}
                    />
                  </div>

                  <Dropdown
                    value={statusFilter}
                    onChange={setStatusFilter}
                    title="Filter by packing status"
                    className={orderPageStyles.filterStatus}
                    menuMinWidth={120}
                    options={STATUS_FILTER_OPTIONS.map((o) => ({
                      ...o,
                      label: o.value === "all" ? "All statuses" : o.label,
                    }))}
                  />

                  <button
                    type="button"
                    className={`order-urgent-filter ${urgentOnly ? orderPageStyles.orderUrgentFilterOn : ""}`}
                    aria-pressed={urgentOnly}
                    disabled={loading || noFile || !!error || groupedOrders.length === 0}
                    title={urgentOnly ? "Show all" : "Show urgent only"}
                    onClick={() => setUrgentOnly((v) => !v)}
                  >
                    <TriangleAlert className={orderPageStyles.orderUrgentIcon} />
                    Urgent
                    <strong className={orderPageStyles.urgentCount}>{urgentCount.toLocaleString()}</strong>
                  </button>

                  <ResetFilterButton active={filtersDirty} onClick={resetFilters} title="Reset filters" />
                </div>
              </div>

              <div className="table-card" style={{ position: "relative" }}>
              <div className={`table-scroll ${packingPageStyles.packingScroll}`}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ minWidth: "220px", padding: "12px 16px" }}>
                        <span className={orderPageStyles.orderDotSlot} />Customer
                      </th>
                      <th style={{ textAlign: "center", minWidth: "110px", padding: "12px 16px" }}>SO</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Part</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Q'TY</th>
                      {sortTh("week", "Week", "90px")}
                      {sortTh("aging", "Aging", "110px")}
                      <th style={{ textAlign: "center", minWidth: "140px", padding: "12px 16px" }}>Status Packed</th>
                      <th style={{ textAlign: "right", minWidth: "150px", padding: "12px 22px" }}>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="empty-state" style={{ padding: "32px 12px" }}>
                          <LoadingCenter>Loading orders...</LoadingCenter>
                        </td>
                      </tr>
                    ) : noFile || error || filteredGroups.length === 0 ? (
                      // ข้อความจริงอยู่ใน overlay ด้านล่าง (เหมือนหน้า Orders) แถวนี้แค่กันความสูง
                      <tr className={orderPageStyles.emptyRow}>
                        <td colSpan={8} />
                      </tr>
                    ) : (
                      filteredGroups.map((group) => (
                        <tr key={group.key} className={packingPageStyles.packingRow}>
                          {/* ชื่อผู้สั่ง + รายละเอียดใบสั่งซื้อย่อย (SO + PO) */}
                          <td style={{ padding: "12px 16px" }}>
                            {/* ช่องหน้าเลข PO กว้างตายตัว (มี/ไม่มีไอคอนด่วน เลข PO ก็ตรงแนว) เหมือนหน้า Orders */}
                            <span className={orderPageStyles.orderPo} style={{ fontWeight: "600", color: "var(--t-0f172a, #0f172a)" }}>
                              <span className={orderPageStyles.orderDotSlot}>
                                {group.urgent && (
                                  <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Urgent" title="Urgent" />
                                )}
                              </span>
                              <span>{group.poNo}</span>
                            </span>
                            <div
                              title={group.customer}
                              style={{ fontSize: "11px", color: "var(--t-64748b, #64748b)", marginTop: "2px", marginLeft: "22px", maxWidth: "280px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                            >
                              <span style={{ color: "var(--t-0c5ca8, #0C5CA8)", fontWeight: "700", fontFamily: "monospace" }}>
                               {group.customer}
                              </span>
                            </div>
                          </td>

                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 16px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {group.so}
                          </td>

                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {group.itemCount.toLocaleString()}
                          </td>
                          {/* ระหว่างแพ็ค: แสดง ชิ้นที่ลงกล่องแล้ว/ทั้งหมด */}
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-64748b, #64748b)", padding: "12px 16px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {(() => {
                              const rec = packingMap[group.key];
                              const prog = packedProgress(rec);
                              if (!prog || rec.status === "confirmed" || group.statusTone !== "pending") return group.totalQty.toLocaleString();
                              return (
                                <span className={packingPageStyles.qtyProgress} title={`${prog.packed} of ${prog.total} pcs packed`}>
                                  <span className={packingPageStyles.qtyNums}>
                                    <span className={packingPageStyles.qtyPacked}>{prog.packed.toLocaleString()}</span>
                                    <span className={packingPageStyles.qtyTotal}>/ {prog.total.toLocaleString()}</span>
                                  </span>
                                  <span className={packingPageStyles.qtyBar}>
                                    <span style={{ width: `${prog.total > 0 ? Math.round((prog.packed / prog.total) * 100) : 0}%` }} />
                                  </span>
                                </span>
                              );
                            })()}
                          </td>
                          {/* Week */}
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-brand, #0C5CA8)", whiteSpace: "nowrap" }}>
                            {group.week}
                          </td>

                          {/* Aging */}
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            {group.agingLevel === "muted" || group.aging === "-" ? (
                              <span style={{ color: "var(--color-slate-400)" }}>-</span>
                            ) : (
                              <span
                                style={{
                                  background:
                                    group.agingLevel === "overdue"
                                      ? "var(--t-fef2f2, #fef2f2)"
                                      : group.agingLevel === "urgent"
                                      ? "var(--t-fffbeb, #fffbeb)"
                                      : "var(--t-ecfdf5, #ecfdf5)",
                                  color:
                                    group.agingLevel === "overdue"
                                      ? "var(--t-b91c1c, #b91c1c)"
                                      : group.agingLevel === "urgent"
                                      ? "var(--t-b45309, #b45309)"
                                      : "var(--t-047857, #047857)",
                                  border: `1px solid ${
                                    group.agingLevel === "overdue"
                                      ? "var(--t-fecaca, #fecaca)"
                                      : group.agingLevel === "urgent"
                                      ? "var(--t-fde68a, #fde68a)"
                                      : "var(--t-a7f3d0, #a7f3d0)"
                                  }`,
                                  padding: "3px 8px",
                                  borderRadius: "4px",
                                  fontSize: "11px",
                                  fontWeight: "600",
                                  display: "inline-block",
                                }}
                              >
                                {group.aging}
                              </span>
                            )}
                          </td>

                          {/* สถานะ + ความคืบหน้าการแพ็ค */}
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            <div className={packingPageStyles.statusInline}>
                              <span className={`${packingPageStyles.statusTag} ${{ pending: packingPageStyles.statusTagPending, done: packingPageStyles.statusTagDone, cancel: packingPageStyles.statusTagCancel }[group.statusTone] || ""}`}>
                                {group.statusLabel}
                              </span>
                              <PackingInfo rec={packingMap[group.key]} />
                            </div>
                          </td>

                          {/* ชิดขวา: ปุ่มหลักอยู่ตำแหน่งเดียวกันทุกแถว ปุ่มไอคอนเพิ่มทางซ้ายเมื่อมี */}
                          <td style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {(() => {
                              const savedRec = packingMap[group.key];
                              const hasSaved = Boolean(savedRec && savedRec.boxCount > 0);
                              const confirmed = savedRec?.status === "confirmed";
                              const showPrice = canPrice && group.statusTone === "done";
                              return (
                                <div className={packingPageStyles.actionGroup}>
                                  {/* admin (ทำได้ทั้งแพ็คและราคา): ปุ่มราคาเล็กเพิ่มเมื่อแพ็คเสร็จ */}
                                  {canPack && showPrice && (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionIcon} ${packingPageStyles.actionIconPrice}`}
                                      onClick={() => {
                                        /* ใส่การทำงานของปุ่มนี้ตรงนี้ */
                                      }}
                                      title="Price"
                                      aria-label="Price"
                                    >
                                      <CircleDollarSign className={packingPageStyles.iconSm} />
                                    </button>
                                  )}
                                  {/* ปุ่มเล็ก: ดู Packing List (ทุก role) */}
                                  {hasSaved && (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionIcon} ${packingPageStyles.actionIconPl}`}
                                      onClick={() => handleOpenSavedPackingList(group)}
                                      title="Packing list"
                                      aria-label="Open packing list"
                                    >
                                      <FileText className={packingPageStyles.iconSm} />
                                    </button>
                                  )}
                                  {/* ปุ่มหลัก = งานของ role: ฝ่ายแพ็ค → Pack/View, ฝ่ายขาย → Price */}
                                  {canPack ? (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionMain} ${confirmed ? packingPageStyles.actionMainView : ""}`}
                                      onClick={() => setSelectedGroup(group)}
                                    >
                                      <PackageCheck className={packingPageStyles.iconSm} />
                                      <span>{confirmed ? "View" : "Pack"}</span>
                                    </button>
                                  ) : canPrice ? (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionMain} ${packingPageStyles.actionMainPrice}`}
                                      disabled={!showPrice}
                                      title={showPrice ? "Set price" : "Available once packing is finished"}
                                      onClick={() => {
                                        /* ใส่การทำงานของปุ่มนี้ตรงนี้ */
                                      }}
                                    >
                                      <CircleDollarSign className={packingPageStyles.iconSm} />
                                      <span>Price</span>
                                    </button>
                                  ) : null}
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {!loading && (noFile || error || filteredGroups.length === 0) && (
                <div className={`${orderPageStyles.emptyOverlay} ${error ? orderPageStyles.emptyOverlayError : ""}`}>
                  {noFile ? (
                    <EmptyState
                      icon={FileX}
                      title="No file uploaded yet"
                      desc="Upload an Excel file on the Files page first."
                      action={onNavigate && { label: "Go to Files", icon: FolderUp, onClick: () => onNavigate("file") }}
                    />
                  ) : error ? (
                    <EmptyState icon={TriangleAlert} title="Couldn't load packing data" desc={error} />
                  ) : (
                    <EmptyState icon={SearchX} title="No orders found" desc="Try a different search or filter" />
                  )}
                </div>
              )}
              <div className="table-footer">
                {packingError && <span style={{ color: "var(--t-ef4444, #ef4444)" }}>{packingError}</span>}
                <span>{loading || error || noFile ? "" : `Showing ${filteredGroups.length.toLocaleString()} of ${groupedOrders.length.toLocaleString()} orders`}</span>
              </div>
              </div>
            </section>
          </>
        ) : (
          /* ============================================================== */
          /* 2. โต๊ะแพ็คสินค้า (Pending Items ฝั่งซ้าย | Carton Manager ฝั่งขวา) */
          /* ============================================================== */
          <PackingWorkstation
            group={selectedGroup}
            categoryBadge={categoryBadge}
            currentUser={currentUser}
            fileId={fileInfo.id}
            sheet={fileInfo.sheet}
            onBack={() => {
              setSelectedGroup(null);
              // หลังยืนยันค่า Finshed ในไฟล์เปลี่ยน ต้องโหลดสถานะใหม่
              fetchRealOrders(orderCategory);
              refreshPacking();
            }}
            onDone={(msg) => {
              // ออกใบเสร็จแล้ว กลับหน้ารายการรอแพ็คพร้อมแจ้งเตือน
              setSelectedGroup(null);
              setToast(msg);
              fetchRealOrders(orderCategory);
              refreshPacking();
            }}
            onSaved={refreshPacking}
          />
        )}

        {/* Modal เปิดดูใบ Packing List ที่บันทึกไว้จากหน้าหลัก Packing */}
        <PackingListModal
          open={Boolean(previewPacking)}
          group={previewPacking?.group}
          boxes={previewPacking?.boxes}
          savedAt={previewPacking?.savedAt}
          updatedBy={previewPacking?.updatedBy}
          onClose={() => setPreviewPacking(null)}
        />

        {/* วาดที่ body: ไม่ถูกแอนิเมชันของหน้า (transform) ดึงไปอยู่กลางจอระหว่างโหลด */}
        {toast && createPortal(
          <div className={wsStyles.toast} role="status">
            <CheckCircle2 className={wsStyles.toastIcon} />
            <div className={wsStyles.toastBody}>
              <strong>{toast.text}</strong>
              {toast.sub && <span>{toast.sub}</span>}
            </div>
            <button type="button" className={wsStyles.alertClose} onClick={() => setToast(null)} title="Dismiss">
              <X className={wsStyles.iconXs} />
            </button>
          </div>,
          document.body
        )}
      </main>
    </div>
  );
}
