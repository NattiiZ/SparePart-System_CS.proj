import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage, getFiles, getFilePreview } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";
import Dropdown from "./Dropdown";
import { CheckSquare, Eye, TriangleAlert, X } from "lucide-react";

import { STATE_LABELS, extractWeekNumber, findSheetForCategory, getMaxWeekFromOrders, orderState, parseOrdersFromPreview, sheetCache } from "../services/orders";
import LoadingCenter from "./LoadingCenter";

import dropdownStyles from "../styles/Dropdown.module.css";
import orderPageStyles from "../styles/OrderPage.module.css";
// [พื้น, ตัวอักษร, ขอบ] ผ่านตัวแปรสี เพื่อให้ธีมมืดใช้โทนที่ไม่จ้า (ดู dark.css)
const BADGE_COLORS = {
  done: ["var(--badge-done-bg, #ecfdf5)", "var(--badge-done-fg, #047857)", "var(--badge-done-bd, #a7f3d0)"],
  cancel: ["var(--badge-cancel-bg, #fef2f2)", "var(--badge-cancel-fg, #b91c1c)", "var(--badge-cancel-bd, #fecaca)"],
  progress: ["var(--badge-progress-bg, #eff6ff)", "var(--badge-progress-fg, #1d4ed8)", "var(--badge-progress-bd, #bfdbfe)"],
  pending: ["var(--badge-pending-bg, #fffbeb)", "var(--badge-pending-fg, #b45309)", "var(--badge-pending-bd, #fde68a)"],
};

const AGING_COLORS = { overdue: "var(--aging-overdue, #dc2626)", urgent: "var(--aging-urgent, #d97706)", ok: "var(--aging-ok, #059669)" };

function OrderDetailModal({ order, onClose }) {
  useEffect(() => {
    if (!order) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [order, onClose]);

  if (!order) return null;

  return (
    <div
      className={orderPageStyles.detailOverlay}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" className={orderPageStyles.detailDialog}>
        <div className={orderPageStyles.detailHeader}>
          <div className={orderPageStyles.shrinkBox}>
            <div className={orderPageStyles.detailEyebrow}>Order #{order.item}</div>
            <h2 className={orderPageStyles.detailTitle}>
              <span className={orderPageStyles.ellipsis}>PO {order.poNo}</span>
              {isUrgent(order) && (
                <span className={orderPageStyles.detailUrgent}>
                  <TriangleAlert className={orderPageStyles.iconSm} /> Urgent
                </span>
              )}
            </h2>
            <p className={orderPageStyles.detailSub}>SO {order.so}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={orderPageStyles.detailClose}>
            <X className={orderPageStyles.iconLg} />
          </button>
        </div>
        <div className={orderPageStyles.detailBody}>
          <p className={orderPageStyles.detailName}>{order.partDescription}</p>
          <dl className={orderPageStyles.detailSummary}>
            {[
              ["Status Packed", <StatusBadge key="p" value={order.statusPacked} />],
              ["Status Sent", <StatusBadge key="s" value={order.statusSent} />],
              ["Aging", <span key="a" style={{ color: AGING_COLORS[order.agingLevel] }}>{order.aging}</span>],
              ["Q'TY", order.qty?.toLocaleString()],
              ["Target Delivery", order.targetDelivery],
              ["Order Type", order.orderType],
            ].map(([label, value]) => (
              <div key={label} className={orderPageStyles.shrinkBox}>
                <dt className={orderPageStyles.summaryLabel}>{label}</dt>
                <dd className={orderPageStyles.summaryValue}>{value || "-"}</dd>
              </div>
            ))}
          </dl>
          <h3 className={orderPageStyles.detailSectionTitle}>All File Details</h3>
          <dl className={orderPageStyles.detailFields}>
            {(order.details || []).map(([label, value], i) => (
              <div key={i} className={orderPageStyles.detailRow}>
                <dt className={orderPageStyles.detailKey}>{label}</dt>
                <dd className={orderPageStyles.detailValue}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

const isUrgent = (order) => order.orderType.toLowerCase().includes("urgent");

function StatusBadge({ value }) {
  if (!value) return <span style={{ color: "var(--color-slate-300)" }}>-</span>;
  const [background, color, border] = BADGE_COLORS[orderState(value)];
  return (
    <span
      style={{
        background,
        color,
        border: `1px solid ${border}`,
        padding: "3px 8px",
        borderRadius: "6px",
        fontSize: "11px",
        fontWeight: "600",
        display: "inline-block",
      }}
    >
      {value}
    </span>
  );
}

// ลำดับการเรียงสถานะ: finish → cancel → pending (อื่น ๆ/ว่างไว้ท้าย)
const STATE_RANK = { done: 0, cancel: 1, pending: 2, progress: 3 };
const statusRank = (v) => (v ? (STATE_RANK[orderState(v)] ?? 3) : 4);

// ตัวเลือกของ Dropdown กรองสถานะ เช่น "Packed: All", "Packed: Completed"
const statusFilterOptions = (name) => [
  { value: "all", label: `${name}: All` },
  ...["done", "progress", "pending", "cancel"].map((state) => ({ value: state, label: `${name}: ${STATE_LABELS[state]}` })),
];

function OrderPage() {
  const tableContainerRef = useRef(null);

  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchOrder, setSearchOrder] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("");
  const [urgentOnly, setUrgentOnly] = useState(false);
  // ตัวกรองสถานะ: "all" หรือ done | progress | pending | cancel
  const [packedFilter, setPackedFilter] = useState("all");
  const [sentFilter, setSentFilter] = useState("all");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [sort, setSort] = useState({ key: null, dir: "asc" });
  const toggleSort = (key) => 
    setSort((s) => (s.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" }));
  const toggleSelect = (order) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(order) ? next.delete(order) : next.add(order);
      return next;
    });

  // ข้อมูลจริงจาก Backend
  const [orders, setOrders] = useState([]);
  const [detailOrder, setDetailOrder] = useState(null);
  const COLS = orderCategory === "job_door" ? 20 : 19;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeSheetName, setActiveSheetName] = useState("");

  const fetchRealOrders = async (category) => {
    try {
      setLoading(true);
      setError("");

      // 1. ดึงรายการไฟล์ทั้งหมดจาก Backend
      const fileList = await getFiles();
      if (!Array.isArray(fileList) || fileList.length === 0) {
        setError("No Excel file found in the system. Please upload a file on the Files page first.");
        setOrders([]);
        return;
      }

      // 2. ระบุไฟล์ล่าสุดในระบบ
      const latestFile = fileList[0];

      // 3. ขอรายชื่อ Sheet ทั้งหมดของไฟล์ล่าสุด
      // จำรายชื่อ Sheet ของไฟล์ไว้ สลับหมวดครั้งถัดไปไม่ต้องถาม Backend ซ้ำ
      let sheets = sheetCache.get(latestFile.id);
      if (!sheets) {
        const info = await getFilePreview(latestFile.id, null, 0, 1);
        sheets = info.sheets;
        sheetCache.set(latestFile.id, sheets);
      }
      const targetSheet = findSheetForCategory(sheets, category);
      setActiveSheetName(targetSheet || "");

      // 4. ดึงข้อมูลจริงทั้งหมดจากไฟล์ล่าสุด (สูงสุด 10,000 แถว เพื่อให้ครอบคลุมทุก Week)
      const sheetData = await getFilePreview(latestFile.id, targetSheet, 0, 10000);

      // 5. แปลงข้อมูลแถวลงตาราง
      const parsed = parseOrdersFromPreview(sheetData);
      setOrders(parsed);

      // 6. ตั้งค่าเริ่มต้นตัวกรองให้เป็นสัปดาห์ล่าสุด (Max Week) โดยอัตโนมัติ
      const maxWeek = getMaxWeekFromOrders(parsed);
      if (maxWeek > 0) {
        setSelectedWeek(`W${String(maxWeek).padStart(2, "0")}`);
      } else {
        setSelectedWeek("all");
      }
    } catch (err) {
      console.error("Error fetching real orders:", err);
      setError(getErrorMessage(err, "Unable to load order data"));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRealOrders(orderCategory);
  }, [orderCategory]);

  // รายการ Week ทั้งหมดที่มีในไฟล์ เรียงจากสัปดาห์ล่าสุด (มากไปน้อย เช่น W46, W45, ...)
  const availableWeeks = useMemo(() => {
    const weekMap = new Map();
    orders.forEach((row) => {
      const w = extractWeekNumber(row.week);
      if (w > 0) {
        const key = `W${String(w).padStart(2, "0")}`;
        weekMap.set(key, (weekMap.get(key) || 0) + 1);
      }
    });

    return Array.from(weekMap.entries())
      .sort((a, b) => extractWeekNumber(b[0]) - extractWeekNumber(a[0]))
      .map(([week, count]) => ({ week, count }));
  }, [orders]);

  const matchedOrders = useMemo(() => {
    return orders.filter((order) => {
      // 1. กรองตาม Week ที่เลือก
      if (selectedWeek && selectedWeek !== "all") {
        const orderWeekNum = extractWeekNumber(order.week);
        const selectedWeekNum = extractWeekNumber(selectedWeek);
        if (orderWeekNum !== selectedWeekNum) return false;
      }

      // 2. กรองตามสถานะ Packed / Sent
      if (packedFilter !== "all" && orderState(order.statusPacked) !== packedFilter) return false;
      if (sentFilter !== "all" && orderState(order.statusSent) !== sentFilter) return false;

      // 3. กรองตามคำค้นหา
      const q =searchOrder.toLowerCase().trim();
      if (!q) return true;

      return (
        String(order.item || "").toLowerCase().includes(q) ||
        String(order.statusSent || "").toLowerCase().includes(q) ||
        String(order.statusPacked || "").toLowerCase().includes(q) ||
        String(order.customerId || "").toLowerCase().includes(q) ||
        String(order.customer || "").toLowerCase().includes(q) ||
        String(order.poNo || "").toLowerCase().includes(q) ||
        String(order.orderType || "").toLowerCase().includes(q) ||
        String(order.orderReceived || "").toLowerCase().includes(q) ||
        String(order.so || "").toLowerCase().includes(q) ||
        String(order.customerPartNo || "").toLowerCase().includes(q) ||
        String(order.haierPartNo || "").toLowerCase().includes(q) ||
        String(order.partDescription || "").toLowerCase().includes(q) ||
        String(order.week || "").toLowerCase().includes(q) ||
        String(order.submitDate || "").toLowerCase().includes(q) ||
        String(order.startDate || "").toLowerCase().includes(q) ||
        String(order.targetDelivery || "").toLowerCase().includes(q) ||
        String(order.jobNo || "").toLowerCase().includes(q) ||
        String(order.qty || "").toLowerCase().includes(q)
      );
    });
  }, [orders, selectedWeek, searchOrder, packedFilter, sentFilter]);

  // ปุ่ม Urgent: นับงานด่วนตามสัปดาห์/คำค้นที่เลือก กดเพื่อดูเฉพาะงานด่วน
  const urgentOrders = matchedOrders.filter(isUrgent);
  const baseOrders = urgentOnly ? urgentOrders : matchedOrders;
  const filteredOrders = useMemo(() => {
    if (!sort.key) return baseOrders;
    const m = sort.dir === "asc" ? 1 : -1;
    return [...baseOrders].sort((a, b) => m * (statusRank(a[sort.key]) - statusRank(b[sort.key])));
  }, [baseOrders, sort]);
  const sortMark = (key) => (sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : "");
  const sortTh = (key, label) => (
    <th
      style={{ textAlign: "center", cursor: "pointer", userSelect: "none" }}
      onClick={() => toggleSort(key)}
      title="Sort by status: Finish → Cancel → Pending"
      aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      {label}{sortMark(key)}
    </th>
  );
  const allSelected = filteredOrders.length > 0 && filteredOrders.every((o) => selected.has(o));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(filteredOrders));

  return (
    <div className="app-container page-fit">
      <main className="main-content fit-grow">
        <header className="topbar">
          <div>
            <h1 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
              <span>Orders</span>
              <span
                className={orderPageStyles.badge}
              >
                {orderCategory === "job_door" ? "Door Foam" : "Spare Part"}
              </span>
            </h1>
            {/* <p>
              ดู ค้นหา และกรองรายการ Order {orderCategory === "job_door" ? "Door Foam" : "Spare Part"} ตามสัปดาห์
              {activeSheetName ? ` • Sheet: ${activeSheetName}` : ""}
            </p> */}
          </div>
        </header>

        <section className="file-section fit-grow">
          <div className="section-header">
            <div>
              <h1 style={{ display: "flex", alignItems: "center" }}>
                Order Table
                {selectedWeek && selectedWeek !== "all" && (
                  <span
                    style={{
                      marginLeft: "8px",
                      display: "inline-block",
                      padding: "2px 8px",
                      backgroundColor: "var(--t-eff6ff, #eff6ff)",
                      color: "var(--t-0c5ca8, #0C5CA8)",
                      borderRadius: "6px",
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
              <div className={orderPageStyles.orderFlexRow}>
                <input
                  className="search-input"
                  type="text"
                  placeholder="Search (Part No, SO, etc.)"
                  value={searchOrder}
                  onChange={(e) => setSearchOrder(e.target.value)}
                />
              </div>

              {/* Dropdown ตัวกรองเลือก Week */}
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Dropdown
                  value={selectedWeek}
                  onChange={setSelectedWeek}
                  title="Select week"
                  className={orderPageStyles.filterMin}
                  options={[
                    { value: "all", label: <><span className={dropdownStyles.dropdownMark} />All Weeks</> },
                    // จุดสีเขียวหน้าสุด = สัปดาห์ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
                    ...availableWeeks.map((item, idx) => ({
                      value: item.week,
                      label: <><span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? "Latest week" : undefined} />{item.week} · {item.count.toLocaleString()} items</>,
                    })),
                  ]}
                />
              </div>

              {/* ตัวกรองสถานะ Packed / Sent */}
              <Dropdown
                value={packedFilter}
                onChange={setPackedFilter}
                title="Filter by Status Packed"
                className={orderPageStyles.filterStatus}
                options={statusFilterOptions("Packed")}
              />
              <Dropdown
                value={sentFilter}
                onChange={setSentFilter}
                title="Filter by Status Sent"
                className={orderPageStyles.filterStatus}
                options={statusFilterOptions("Sent")}
              />

              <button
                type="button"
                className={`${orderPageStyles.orderSelectButton} ${selectMode ? orderPageStyles.orderSelectButtonOn : ""}`}
                aria-pressed={selectMode}
                onClick={() => { setSelectMode((v) => !v); setSelected(new Set()); }}
              >
                <CheckSquare className={orderPageStyles.orderSelectIcon} />
                {selectMode ? `${selected.size} selected` : "Select"}
              </button>

              <button
                type="button"
                className={`order-urgent-filter ${urgentOnly ? orderPageStyles.orderUrgentFilterOn : ""}`}
                aria-pressed={urgentOnly}
                title={urgentOnly ? "Click to show all orders" : "Click to show urgent orders only"}
                onClick={() => setUrgentOnly((v) => !v)}
              >
                <TriangleAlert className={orderPageStyles.orderUrgentIcon} />
                Urgent
                <strong>{urgentOrders.length.toLocaleString()}</strong>
              </button>
            </div>
          </div>

          <OrderDetailModal order={detailOrder} onClose={() => setDetailOrder(null)} />
          <div className="table-card">
          <div ref={tableContainerRef} className="order-table-container">
            <table className="order-table" style={{ width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th className={orderPageStyles.orderDetailCol} aria-label="Details">
                    {selectMode && <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" />}
                  </th>
                  <th style={{ textAlign: "center" }}>Item</th>
                  <th className="col-key" style={{ minWidth: "130px" }}>
                    <span className={orderPageStyles.orderDotSlot} />PO. NO
                  </th>
                  <th className="col-key" style={{ textAlign: "center" }}>SO</th>
                  {sortTh("statusPacked", "Status Packed")}
                  {sortTh("statusSent", "Status Sent")}
                  <th style={{ textAlign: "center" }}>Aging</th>
                  <th style={{ width: "300px", maxWidth: "300px" }}>Part Description</th>
                  <th className="col-key" style={{ textAlign: "right" }}>Q'TY</th>
                  <th>Haier Part No.</th>
                  <th>Customer Part No.</th>
                  {orderCategory === "job_door" && <th style={{ textAlign: "center" }}>Job no.</th>}
                  <th style={{ textAlign: "center" }}>Week</th>
                  <th style={{ textAlign: "center" }}>Submit Date</th>
                  <th style={{ textAlign: "center" }}>Start Date</th>
                  <th className="col-key" style={{ textAlign: "center" }}>Target Delivery</th>
                  <th>Customer</th>
                  <th style={{ textAlign: "center" }}>Customer ID</th>
                  <th style={{ textAlign: "center" }}>Order Received / Type</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state" style={{ padding: "32px 12px" }}>
                      <LoadingCenter>Loading data from file...</LoadingCenter>
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state" style={{ color: "var(--t-ef4444, #ef4444)" }}>
                      {error}
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state">
                      No orders match your search criteria
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order, idx) => (
                    <tr key={`${order.item}-${idx}`} className={orderPageStyles.orderRow} onDoubleClick={() => setDetailOrder(order)}>
                      <td className={orderPageStyles.orderDetailCol}>
                        {selectMode ? (
                          <input type="checkbox" checked={selected.has(order)} onChange={() => toggleSelect(order)} aria-label="Select row" />
                        ) : (
                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          title="View details"
                          aria-label="View details"
                          className={`${orderPageStyles.orderDetailBtn} ${orderPageStyles.rowDetailIcon}`}
                        >
                          <Eye className={orderPageStyles.icon} />
                        </button>
                        )}
                      </td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-400)" }}>{order.item}</td>
                      <td className={`col-key ${orderPageStyles.colPo}`} style={{ fontWeight: 600 }}>
                        <span className={orderPageStyles.orderPo}>
                          <span className={orderPageStyles.orderDotSlot}>
                            {isUrgent(order) && <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Urgent" title="Urgent" />}
                          </span>
                          <span>{order.poNo}</span>
                        </span>
                      </td>
                      <td className={`col-key ${orderPageStyles.colSo}`} style={{ textAlign: "center", fontFamily: "monospace" }}>{order.so}</td>
                      <td style={{ textAlign: "center" }}><StatusBadge value={order.statusPacked} /></td>
                      <td style={{ textAlign: "center" }}><StatusBadge value={order.statusSent} /></td>
                      <td style={{ textAlign: "center" }}>
                        {order.agingLevel === "muted" || order.aging === "-" ? (
                          <span style={{ color: "var(--color-slate-300)" }}>-</span>
                        ) : (
                          <span style={{ fontWeight: 600, color: AGING_COLORS[order.agingLevel] || "var(--color-slate-700)" }}>{order.aging}</span>
                        )}
                      </td>
                      <td title={order.partDescription} style={{ maxWidth: "300px", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {order.partDescription}
                      </td>
                      <td className={`col-key ${orderPageStyles.colQty}`} style={{ textAlign: "right", fontWeight: 600 }}>{order.qty?.toLocaleString()}</td>
                      <td style={{ fontFamily: "monospace", color: "var(--color-slate-500)" }}>{order.haierPartNo}</td>
                      <td style={{ fontFamily: "monospace", color: "var(--color-slate-500)" }}>{order.customerPartNo}</td>
                      {orderCategory === "job_door" && (
                        <td style={{ textAlign: "center", fontFamily: "monospace" }}>{order.jobNo || "-"}</td>
                      )}
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)", fontWeight: 600 }}>{order.week}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{order.submitDate}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{order.startDate}</td>
                      <td className={`col-key ${orderPageStyles.colTarget}`} style={{ textAlign: "center", fontWeight: 600 }}>{order.targetDelivery}</td>
                      <td style={{ color: "var(--color-slate-500)" }}>{order.customer}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{order.customerId}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{order.orderReceived}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>{loading || error ? "" : `Showing ${filteredOrders.length.toLocaleString()} of ${orders.length.toLocaleString()} items`}</span>
          </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default OrderPage;
