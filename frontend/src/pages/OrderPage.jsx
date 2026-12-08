import "../styles/OrderPage.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage, getFiles, getFilePreview } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";
import Dropdown from "./Dropdown";

import { extractWeekNumber, findSheetForCategory, getMaxWeekFromOrders, orderState, parseOrdersFromPreview, sheetCache } from "../services/orders";

const BADGE_COLORS = {
  done: ["#ecfdf5", "#047857", "#a7f3d0"],
  cancel: ["#fef2f2", "#b91c1c", "#fecaca"],
  progress: ["#eff6ff", "#1d4ed8", "#bfdbfe"],
  pending: ["#fffbeb", "#b45309", "#fde68a"],
};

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

          <div ref={tableContainerRef} className="order-table-container">
            <table style={{ width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "center", minWidth: "65px", padding: "8px 12px" }}>Item</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "8px 12px" }}>Order Type</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "8px 12px" }}>Status Packed</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "8px 12px" }}>Status Sent</th>
                  <th style={{ textAlign: "center", minWidth: "130px", padding: "8px 12px" }}>Target Delivery</th>
                  <th style={{ textAlign: "center", minWidth: "80px", padding: "8px 12px" }}>Aging</th>
                  <th style={{ minWidth: "260px", padding: "8px 12px" }}>Part Description</th>
                  <th style={{ minWidth: "140px", padding: "8px 12px" }}>Haier Part No.</th>
                  <th style={{ minWidth: "140px", padding: "8px 12px" }}>Customer Part No.</th>
                  <th style={{ textAlign: "right", minWidth: "90px", padding: "8px 12px" }}>Q'TY</th>
                  <th style={{ textAlign: "center", minWidth: "130px", padding: "8px 12px" }}>SO</th>
                  {orderCategory === "job_door" && (
                    <th style={{ textAlign: "center", minWidth: "130px", padding: "8px 12px" }}>Job no.</th>
                  )}
                  <th style={{ textAlign: "center", minWidth: "90px", padding: "8px 12px" }}>Week</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "8px 12px" }}>Start Date</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "8px 12px" }}>Submit Date</th>
                  <th style={{ minWidth: "200px", padding: "8px 12px" }}>PO. NO</th>
                  <th style={{ minWidth: "200px", padding: "8px 12px" }}>Customer</th>
                  <th style={{ textAlign: "center", minWidth: "110px", padding: "8px 12px" }}>Customer ID</th>
                  <th style={{ textAlign: "center", minWidth: "160px", padding: "8px 12px" }}>Order Received / Type</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={orderCategory === "job_door" ? 20 : 19} className="empty-state" style={{ padding: "32px 12px" }}>
                      <span className="loading-center"><span className="spinner" />กำลังโหลดข้อมูลจากไฟล์...</span>
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={orderCategory === "job_door" ? 20 : 19} className="empty-state" style={{ color: "#ef4444" }}>
                      {error}
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={orderCategory === "job_door" ? 20 : 19} className="empty-state">
                      ไม่พบข้อมูล Order ตามเงื่อนไขที่ค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order, idx) => (
                    <tr key={`${order.item}-${idx}`} className="order-row">
                      <td style={{ textAlign: "center", fontWeight: "600", color: "#64748b", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.item}
                      </td>
                      <td style={{ textAlign: "center", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            ...(order.orderType.toLowerCase().includes("urgent")
                              ? { background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" }
                              : { background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" }),
                            padding: "3px 8px",
                            borderRadius: "6px",
                            fontSize: "11px",
                            fontWeight: "600",
                            display: "inline-block",
                          }}
                        >
                          {order.orderType}
                        </span>
                      </td>
                      <td style={{ textAlign: "center", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        <StatusBadge value={order.statusPacked} />
                      </td>
                      <td style={{ textAlign: "center", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        <StatusBadge value={order.statusSent} />
                      </td>
                      <td style={{ textAlign: "center", color: "#dc2626", fontWeight: "600", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.targetDelivery}
                      </td>
                      <td style={{ textAlign: "center", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.agingLevel === "muted" || order.aging === "-" ? (
                          <span style={{ color: "#94a3b8" }}>-</span>
                        ) : (
                          <span
                            style={{
                              background:
                                order.agingLevel === "overdue"
                                  ? "#fef2f2"
                                  : order.agingLevel === "urgent"
                                  ? "#fffbeb"
                                  : "#ecfdf5",
                              color:
                                order.agingLevel === "overdue"
                                  ? "#b91c1c"
                                  : order.agingLevel === "urgent"
                                  ? "#b45309"
                                  : "#047857",
                              border: `1px solid ${
                                order.agingLevel === "overdue"
                                  ? "#fecaca"
                                  : order.agingLevel === "urgent"
                                  ? "#fde68a"
                                  : "#a7f3d0"
                              }`,
                              padding: "3px 8px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: "600",
                              display: "inline-block",
                            }}
                          >
                            {order.aging}
                          </span>
                        )}
                      </td>
                      <td style={{ fontWeight: "500", color: "#0f172a", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.partDescription}
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "12px", color: "#475569", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.haierPartNo}
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "12px", color: "#1e293b", fontWeight: "600", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.customerPartNo}
                      </td>
                      <td style={{ textAlign: "right", color: "#1d4ed8", fontWeight: "700", fontSize: "13px", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.qty?.toLocaleString()}
                      </td>
                      <td style={{ textAlign: "center", color: "#7030a0", fontWeight: "700", fontFamily: "monospace", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.so}
                      </td>
                      {orderCategory === "job_door" && (
                        <td style={{ textAlign: "center", color: "#0369a1", fontWeight: "700", fontFamily: "monospace", padding: "8px 12px", whiteSpace: "nowrap" }}>
                          {order.jobNo || "-"}
                        </td>
                      )}
                      <td style={{ textAlign: "center", fontWeight: "600", color: "#0C5CA8", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.week}
                      </td>
                      <td style={{ textAlign: "center", color: "#dc2626", fontWeight: "600", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.startDate}
                      </td>
                      <td style={{ textAlign: "center", color: "#64748b", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.submitDate}
                      </td>
                      <td style={{ color: "#334155", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.poNo}
                      </td>
                      <td style={{ fontWeight: "500", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.customer}
                      </td>
                      <td style={{ textAlign: "center", color: "#334155", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.customerId}
                      </td>
                      <td style={{ textAlign: "center", color: "#334155", padding: "8px 12px", whiteSpace: "nowrap" }}>
                        {order.orderReceived}
                      </td>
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
