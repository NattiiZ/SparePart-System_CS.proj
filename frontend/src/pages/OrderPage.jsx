import "../styles/OrderPage.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage, getFiles, getFilePreview } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";
import Dropdown from "./Dropdown";
import { Eye, X } from "lucide-react";

import { extractWeekNumber, findSheetForCategory, getMaxWeekFromOrders, orderState, parseOrdersFromPreview, sheetCache } from "../services/orders";

const BADGE_COLORS = {
  done: ["#ecfdf5", "#047857", "#a7f3d0"],
  cancel: ["#fef2f2", "#b91c1c", "#fecaca"],
  progress: ["#eff6ff", "#1d4ed8", "#bfdbfe"],
  pending: ["#fffbeb", "#b45309", "#fde68a"],
};

const AGING_COLORS = { overdue: "#dc2626", urgent: "#d97706", ok: "#059669" };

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" className="flex flex-col w-full max-w-2xl max-h-[85vh] bg-white shadow-2xl rounded-2xl">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-800">รายละเอียด Order #{order.item}</h2>
            <p className="mt-0.5 text-sm text-slate-500 truncate">PO: {order.poNo} · SO: {order.so}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50">
            {[
              ["Status Packed", <StatusBadge key="p" value={order.statusPacked} />],
              ["Status Sent", <StatusBadge key="s" value={order.statusSent} />],
              ["Target Delivery", order.targetDelivery],
              ["Aging", order.aging],
              ["Q'TY", order.qty?.toLocaleString()],
              ["Order Type", order.orderType],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-400">{label}</div>
                <div className="text-sm font-semibold text-slate-800 truncate">{value || "-"}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 text-sm font-medium text-slate-700">{order.partDescription}</div>
          <h3 className="mt-5 mb-2 text-xs font-bold tracking-wide uppercase text-slate-400">ข้อมูลทั้งหมดในไฟล์</h3>
          <dl className="divide-y divide-slate-100">
            {(order.details || []).map(([label, value], i) => (
              <div key={i} className="grid grid-cols-[160px_1fr] gap-3 py-1.5">
                <dt className="text-xs text-slate-400 truncate" title={label}>{label}</dt>
                <dd className="text-sm text-slate-700 break-words whitespace-pre-wrap">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ value }) {
  if (!value) return <span style={{ color: "#94a3b8" }}>-</span>;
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

function OrderPage() {
  const tableContainerRef = useRef(null);

  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchOrder, setSearchOrder] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("");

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
        setError("ยังไม่มีไฟล์ Excel ถูกบันทึกในระบบ กรุณาอัปโหลดไฟล์ที่หน้า Files ก่อน");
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
      setError(getErrorMessage(err, "ไม่สามารถโหลดข้อมูล Order ได้"));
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

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // 1. กรองตาม Week ที่เลือก
      if (selectedWeek && selectedWeek !== "all") {
        const orderWeekNum = extractWeekNumber(order.week);
        const selectedWeekNum = extractWeekNumber(selectedWeek);
        if (orderWeekNum !== selectedWeekNum) return false;
      }

      // 2. กรองตามคำค้นหา
      const q = searchOrder.toLowerCase().trim();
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
  }, [orders, selectedWeek, searchOrder]);

  return (
    <div className="app-container">
      <main className="main-content">
        <header className="topbar">
          <div>
            <h1 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
              <span>รายการ Order</span>
              <span
                className={`text-sm leading-5 font-bold px-2.5 py-0.5 rounded-full border ${
                  orderCategory === "job_door"
                    ? "bg-amber-100 text-amber-800 border-amber-300"
                    : "bg-emerald-100 text-emerald-800 border-emerald-300"
                }`}
              >
                {orderCategory === "job_door" ? "Door Foam" : "Spare Part"}
              </span>
            </h1>
            <p>
              ดู ค้นหา และกรองรายการ Order {orderCategory === "job_door" ? "Door Foam" : "Spare Part"} ตามสัปดาห์
              {activeSheetName ? ` • Sheet: ${activeSheetName}` : ""}
            </p>
          </div>
        </header>

        <section className="file-section">
          <div className="section-header">
            <div>
              <h1 style={{ display: "flex", alignItems: "center" }}>
                ตาราง Order
                {selectedWeek && selectedWeek !== "all" && (
                  <span
                    style={{
                      marginLeft: "8px",
                      display: "inline-block",
                      padding: "2px 8px",
                      backgroundColor: "#e0f2fe",
                      color: "#0369a1",
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: "600",
                    }}
                  >
                    สัปดาห์ {selectedWeek}
                  </span>
                )}
              </h1>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              {/* Dropdown ตัวกรองเลือก Week */}
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: "600",
                    color: "#334155",
                    whiteSpace: "nowrap",
                  }}
                >
                  สัปดาห์:
                </span>
                <Dropdown
                  value={selectedWeek}
                  onChange={setSelectedWeek}
                  title="เลือกสัปดาห์"
                  className="min-w-44"
                  options={[
                    { value: "all", label: <><span className="dropdown-mark" />ทุกสัปดาห์</> },
                    // จุดสีเขียวหน้าสุด = สัปดาห์ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
                    ...availableWeeks.map((item, idx) => ({
                      value: item.week,
                      label: <><span className={`dropdown-mark ${idx === 0 ? "dropdown-mark-on" : ""}`} title={idx === 0 ? "สัปดาห์ล่าสุด" : undefined} />{item.week} · {item.count.toLocaleString()} รายการ</>,
                    })),
                  ]}
                />
              </div>

              

              {/* ช่องค้นหา */}
              <div className="order-flex-row">
                <input
                  className="search-input"
                  type="text"
                  placeholder="ค้นหา (Part No, SO, etc.)"
                  value={searchOrder}
                  onChange={(e) => setSearchOrder(e.target.value)}
                />
              </div>
            </div>
          </div>

          <OrderDetailModal order={detailOrder} onClose={() => setDetailOrder(null)} />
          <div ref={tableContainerRef} className="order-table-container">
            <table className="order-table" style={{ width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th className="order-detail-col" aria-label="รายละเอียด" />
                  <th style={{ textAlign: "center" }}>Item</th>
                  <th style={{ minWidth: "130px" }}>PO. NO</th>
                  <th style={{ textAlign: "center" }}>Status Packed</th>
                  <th style={{ textAlign: "center" }}>Status Sent</th>
                  <th style={{ textAlign: "center" }}>Target Delivery</th>
                  <th style={{ textAlign: "center" }}>Aging</th>
                  <th style={{ width: "240px", maxWidth: "240px" }}>Part Description</th>
                  <th>Haier Part No.</th>
                  <th>Customer Part No.</th>
                  <th style={{ textAlign: "right" }}>Q'TY</th>
                  <th style={{ textAlign: "center" }}>SO</th>
                  {orderCategory === "job_door" && <th style={{ textAlign: "center" }}>Job no.</th>}
                  <th style={{ textAlign: "center" }}>Week</th>
                  <th style={{ textAlign: "center" }}>Start Date</th>
                  <th style={{ textAlign: "center" }}>Submit Date</th>
                  <th>Customer</th>
                  <th style={{ textAlign: "center" }}>Customer ID</th>
                  <th style={{ textAlign: "center" }}>Order Received / Type</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state" style={{ padding: "32px 12px" }}>
                      <span className="loading-center"><span className="spinner" />กำลังโหลดข้อมูลจากไฟล์...</span>
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state" style={{ color: "#ef4444" }}>
                      {error}
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state">
                      ไม่พบข้อมูล Order ตามเงื่อนไขที่ค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order, idx) => (
                    <tr key={`${order.item}-${idx}`} className={`order-row${order.orderType.toLowerCase().includes("urgent") ? " is-urgent" : ""}`} onDoubleClick={() => setDetailOrder(order)}>
                      <td className="order-detail-col">
                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          title="ดูรายละเอียด"
                          aria-label="ดูรายละเอียด"
                          className="order-detail-btn p-1 rounded-md text-[#0C5CA8] hover:bg-[#0C5CA8]/10 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                      <td style={{ textAlign: "center", color: "#94a3b8" }}>{order.item}</td>
                      <td style={{ fontWeight: 600 }}>
                        <span className="order-po">
                          <span>{order.poNo}</span>
                          {order.orderType.toLowerCase().includes("urgent") && <span className="order-urgent">Urgent</span>}
                        </span>
                      </td>
                      <td style={{ textAlign: "center" }}><StatusBadge value={order.statusPacked} /></td>
                      <td style={{ textAlign: "center" }}><StatusBadge value={order.statusSent} /></td>
                      <td style={{ textAlign: "center" }}>{order.targetDelivery}</td>
                      <td style={{ textAlign: "center" }}>
                        {order.agingLevel === "muted" || order.aging === "-" ? (
                          <span style={{ color: "#cbd5e1" }}>-</span>
                        ) : (
                          <span style={{ fontWeight: 600, color: AGING_COLORS[order.agingLevel] || "#334155" }}>{order.aging}</span>
                        )}
                      </td>
                      <td title={order.partDescription} style={{ maxWidth: "240px", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {order.partDescription}
                      </td>
                      <td style={{ fontFamily: "monospace", color: "#64748b" }}>{order.haierPartNo}</td>
                      <td style={{ fontFamily: "monospace", color: "#64748b" }}>{order.customerPartNo}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{order.qty?.toLocaleString()}</td>
                      <td style={{ textAlign: "center", fontFamily: "monospace" }}>{order.so}</td>
                      {orderCategory === "job_door" && (
                        <td style={{ textAlign: "center", fontFamily: "monospace" }}>{order.jobNo || "-"}</td>
                      )}
                      <td style={{ textAlign: "center", color: "#64748b" }}>{order.week}</td>
                      <td style={{ textAlign: "center", color: "#64748b" }}>{order.startDate}</td>
                      <td style={{ textAlign: "center", color: "#64748b" }}>{order.submitDate}</td>
                      <td style={{ color: "#64748b" }}>{order.customer}</td>
                      <td style={{ textAlign: "center", color: "#64748b" }}>{order.customerId}</td>
                      <td style={{ textAlign: "center", color: "#64748b" }}>{order.orderReceived}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}

export default OrderPage;
