import "../styles/OrderPage.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { getFiles, getFilePreview } from "../services/api";
import { ChevronLeft, ChevronRight } from "lucide-react";

function cleanHeader(v) {
  return String(v || "").replace(/\r?\n/g, " ").trim().toLowerCase();
}

function findCol(headers, pattern) {
  return headers.findIndex((h) => pattern.test(cleanHeader(h)));
}

// ฟังก์ชันค้นหาชีตตามหมวดหมู่แบบรองรับการเปลี่ยนปีอัตโนมัติ
// รายชื่อชีตต่อ file id (ไฟล์ที่อัปโหลดแล้วไม่เพิ่ม/ลบชีต)
const sheetCache = new Map();

function findSheetForCategory(sheets, category) {
  if (!Array.isArray(sheets) || sheets.length === 0) return null;

  if (category === "job_door") {
    
    return sheets.find((s) => /door/i.test(s)) || sheets[0];
  } else {
    
    return sheets.find((s) => /planning/i.test(s)) || sheets[0];
  }
}

// ฟังก์ชันแปลงแถวข้อมูลดิบจาก Excel ให้เป็น Object สำหรับแสดงในตาราง
function parseOrdersFromPreview(previewData) {
  if (!previewData || !previewData.rows || previewData.rows.length === 0) {
    return [];
  }

  const headerRowIndex = (previewData.header_row || 1) - 1;
  const rawHeaders = previewData.rows[headerRowIndex] || [];

  const statusCol = findCol(rawHeaders, /status.*packed|status_packed|^status$/);
  const itemCol = findCol(rawHeaders, /^item$|^no\.?$|so item/);
  const lineCol = findCol(rawHeaders, /^line$/);
  const custCol = findCol(rawHeaders, /^name$|^customer$|^customer name$/);
  const poCol = findCol(rawHeaders, /customer.*purchase.*order|^po\.?\s*no|^po_number|^order\s*no/);
  const typeCol = findCol(rawHeaders, /order\s*type|^type$/);
  const soCol = findCol(rawHeaders, /sales\s*document|^so\s*no\.?|^so$/);
  const cPartCol = findCol(rawHeaders, /customer\s*part\s*no/);
  const hPartCol = findCol(rawHeaders, /material\s*code|^haier\s*part\s*no|^material\s*no/);
  const descCol = findCol(rawHeaders, /material\s*desc|^part\s*desc|^material\s*desp/);
  const weekCol = findCol(rawHeaders, /^week$/);
  const createCol = findCol(rawHeaders, /create\s*date|submit\s*date/);
  const startCol = findCol(rawHeaders, /start\s*date/);
  const reqDelCol = findCol(rawHeaders, /req\.?\s*delivery|cf\.?\s*delivery|delivery\s*date/);
  const agingCol = findCol(rawHeaders, /^aging$/);
  const jobCol = findCol(rawHeaders, /^job$|^job\s*no\.?/);
  const qtyCol = findCol(rawHeaders, /^pending$|^q'?ty$|^order$|^job\s*qty$/);

  const dataRows = previewData.rows.slice(previewData.header_row || 1);

  return dataRows
    .filter((row) => row && row.some((cell) => cell !== null && cell !== ""))
    .map((row, idx) => {
      const itemVal = itemCol !== -1 ? row[itemCol] : null;
      const lineVal = lineCol !== -1 ? row[lineCol] : "";
      const customerVal = custCol !== -1 ? row[custCol] : "";
      const poNoVal = poCol !== -1 ? row[poCol] : "";
      const typeVal = typeCol !== -1 ? row[typeCol] : "";
      const soVal = soCol !== -1 ? row[soCol] : "";
      const cPartVal = cPartCol !== -1 ? row[cPartCol] : "";
      const hPartVal = hPartCol !== -1 ? row[hPartCol] : "";
      const descVal = descCol !== -1 ? row[descCol] : "";
      const weekVal = weekCol !== -1 ? row[weekCol] : "";
      const createVal = createCol !== -1 ? row[createCol] : "";
      const startVal = startCol !== -1 ? row[startCol] : "";
      const reqDelVal = reqDelCol !== -1 ? row[reqDelCol] : "";
      const agingVal = agingCol !== -1 ? row[agingCol] : "";
      const jobVal = jobCol !== -1 ? row[jobCol] : "";
      const qtyVal = qtyCol !== -1 ? row[qtyCol] : 0;
      const statusPackedVal = statusCol !== -1 ? row[statusCol] : "";

      return {
        item: itemVal !== null && itemVal !== undefined && itemVal !== "" ? itemVal : idx + 1,
        status: statusPackedVal || "",
        line: lineVal || "",
        customerId: lineVal || "6560",
        customer: customerVal || "Haier Electrical Appliances (Thailand)",
        poNo: poNoVal || "-",
        orderType: typeVal || "Normal",
        so: soVal || "-",
        customerPartNo: cPartVal || "-",
        haierPartNo: hPartVal || "-",
        partDescription: descVal || "-",
        week: weekVal || "-",
        submitDate: createVal || "-",
        startDate: startVal || createVal || "-",
        targetDelivery: reqDelVal || "-",
        aging: agingVal || "-",
        jobNo: jobVal || "",
        qty: typeof qtyVal === "number" ? qtyVal : parseInt(String(qtyVal).replace(/,/g, ""), 10) || 0,
      };
    });
}

function extractWeekNumber(weekStr) {
  if (!weekStr) return 0;
  const match = String(weekStr).match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

// หาว่าในชุดข้อมูลมี Week สูงสุดคือ Week ที่เท่าไหร่
function getMaxWeekFromOrders(ordersList) {
  let maxWeek = 0;
  if (!Array.isArray(ordersList)) return 0;
  ordersList.forEach((row) => {
    const w = extractWeekNumber(row.week);
    if (w > maxWeek) maxWeek = w;
  });
  return maxWeek;
}

function OrderPage() {
  const tableContainerRef = useRef(null);

  const scrollTable = (direction) => {
    if (tableContainerRef.current) {
      const scrollAmount = direction === "left" ? -450 : 450;
      tableContainerRef.current.scrollBy({ left: scrollAmount, behavior: "smooth" });
    }
  };

  // สลับหมวดหมู่: "normal" (ทั่วไป - Planning) | "job_door" (ประตู - Door Foam)
  const [orderCategory, setOrderCategory] = useState("normal");
  const [searchOrder, setSearchOrder] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("");

  // ข้อมูลจริงจาก Backend
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeSheetName, setActiveSheetName] = useState("");
  const [totalRows, setTotalRows] = useState(0);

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

      // 3. ขอรายชื่อชีตทั้งหมดของไฟล์ล่าสุด
      // จำรายชื่อชีตของไฟล์ไว้ สลับหมวดครั้งถัดไปไม่ต้องถาม Backend ซ้ำ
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
      setTotalRows(sheetData.total_rows || 0);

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
      setError("ไม่สามารถดึงข้อมูลจริงจากตารางได้ กรุณาตรวจสอบว่า Backend รันอยู่");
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
        String(order.status || "").toLowerCase().includes(q) ||
        String(order.customerId || "").toLowerCase().includes(q) ||
        String(order.customer || "").toLowerCase().includes(q) ||
        String(order.poNo || "").toLowerCase().includes(q) ||
        String(order.orderType || "").toLowerCase().includes(q) ||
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

  const totalQty = useMemo(() => {
    return filteredOrders.reduce((sum, o) => sum + (Number(o.qty) || 0), 0);
  }, [filteredOrders]);

  return (
    <div className="app-container">
      <main className="main-content">
        <header className="topbar">
          <div>
            <h1 style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  background: orderCategory === "job_door" ? "#b45309" : "#16a34a",
                  color: "white",
                  fontSize: "12px",
                  fontWeight: "bold",
                  padding: "4px 8px",
                  borderRadius: "6px",
                  letterSpacing: "0.5px",
                }}
              >
                {orderCategory === "job_door" ? "DOOR" : "XLSX"}
              </span>
              <span>รายการคำสั่งซื้อ </span>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                  orderCategory === "job_door"
                    ? "bg-amber-100 text-amber-800 border-amber-300"
                    : "bg-blue-100 text-[#0C5CA8] border-blue-300"
                }`}
              >
                {orderCategory === "job_door" ? " Job door" : " Normal"}
              </span>
            </h1>
            <p>
              รายการคำสั่งซื้อ {orderCategory === "job_door" ? "Door" : "Parts"}
              {activeSheetName ? ` • กำลังแสดงข้อมูลจากชีต: ${activeSheetName}` : ""}
            </p>
          </div>

          {/* ปุ่มกดสลับฝั่ง Normal (ทั่วไป) vs Job Door (ประตู) */}
          <div style={{ display: "flex", background: "#f1f5f9", padding: "4px", borderRadius: "10px", gap: "4px" }}>
            <button
              type="button"
              onClick={() => setOrderCategory("normal")}
              style={{
                padding: "6px 14px",
                borderRadius: "8px",
                fontSize: "13px",
                fontWeight: "600",
                border: "none",
                cursor: "pointer",
                transition: "all 0.2s",
                background: orderCategory === "normal" ? "#0C5CA8" : "transparent",
                color: orderCategory === "normal" ? "white" : "#64748b",
                boxShadow: orderCategory === "normal" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              }}
            >
              Normal 
            </button>
            <button
              type="button"
              onClick={() => setOrderCategory("job_door")}
              style={{
                padding: "6px 14px",
                borderRadius: "8px",
                fontSize: "13px",
                fontWeight: "600",
                border: "none",
                cursor: "pointer",
                transition: "all 0.2s",
                background: orderCategory === "job_door" ? "#b45309" : "transparent",
                color: orderCategory === "job_door" ? "white" : "#64748b",
                boxShadow: orderCategory === "job_door" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              }}
            >
              Job Door
            </button>
          </div>
        </header>

        <section className="file-section">
          <div className="section-header">
            <div>
              <h1>ตารางรายการคำสั่งซื้อ</h1>
              <p>
                {activeSheetName ? `ข้อมูลจริงจากชีต ${activeSheetName}` : "รายละเอียดรหัสพาร์ท วันที่ส่งมอบ และจำนวนสินค้า"}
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
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              {/* Dropdown ตัวกรองเลือก Week */}
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <label
                  htmlFor="week-select"
                  style={{
                    fontSize: "13px",
                    fontWeight: "600",
                    color: "#334155",
                    whiteSpace: "nowrap",
                  }}
                >
                  สัปดาห์:
                </label>
                <select
                  id="week-select"
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(e.target.value)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "8px",
                    border: "1.5px solid #0C5CA8",
                    backgroundColor: "#ffffff",
                    color: "#083b6f",
                    fontWeight: "600",
                    fontSize: "13px",
                    cursor: "pointer",
                    outline: "none",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                  }}
                >
                  <option value="all">ทั้งหมด (ทุก Week)</option>
                  {availableWeeks.map((item, idx) => (
                    <option key={item.week} value={item.week}>
                      {item.week} {idx === 0 ? "★ ล่าสุด" : ""} ({item.count.toLocaleString()} รายการ)
                    </option>
                  ))}
                </select>
              </div>

              

              {/* ช่องค้นหา */}
              <div className="order-flex-row">
                <input
                  className="search-input"
                  type="text"
                  placeholder="ค้นหา (Part No, SO, Description)..."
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
                  <th style={{ textAlign: "center", minWidth: "65px", padding: "12px 16px" }}>Item</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "12px 16px" }}>Status Packed</th>
                  <th style={{ minWidth: "260px", padding: "12px 16px" }}>Customer</th>
                  <th style={{ minWidth: "260px", padding: "12px 16px" }}>PO. NO</th>
                  <th style={{ textAlign: "center", minWidth: "140px", padding: "12px 16px" }}>Order Type</th>
                  <th style={{ textAlign: "center", minWidth: "130px", padding: "12px 16px" }}>SO</th>
                  <th style={{ minWidth: "180px", padding: "12px 16px" }}>Customer Part No.</th>
                  <th style={{ minWidth: "180px", padding: "12px 16px" }}>Haier Part No.</th>
                  <th style={{ minWidth: "350px", padding: "12px 16px" }}>Part Description</th>
                  <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Week</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "12px 16px" }}>Submit Date</th>
                  <th style={{ textAlign: "center", minWidth: "120px", padding: "12px 16px" }}>Start Date</th>
                  <th style={{ textAlign: "center", minWidth: "130px", padding: "12px 16px" }}>Target Delivery</th>
                  {orderCategory === "job_door" && (
                    <th style={{ textAlign: "center", minWidth: "130px", padding: "12px 16px" }}>Job no.</th>
                  )}
                  <th style={{ textAlign: "center", minWidth: "80px", padding: "12px 16px" }}>Aging</th>
                  <th style={{ textAlign: "right", minWidth: "90px", padding: "12px 16px" }}>Q'TY</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={orderCategory === "job_door" ? 17 : 16} className="empty-state" style={{ padding: "40px 16px" }}>
                      กำลังโหลดข้อมูลจริงจากไฟล์ Excel...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={orderCategory === "job_door" ? 17 : 16} className="empty-state" style={{ color: "#ef4444" }}>
                      {error}
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={orderCategory === "job_door" ? 17 : 16} className="empty-state">
                      ไม่พบข้อมูลคำสั่งซื้อตามเงื่อนไขที่ค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order, idx) => (
                    <tr key={`${order.item}-${idx}`} className="order-row">
                      <td style={{ textAlign: "center", fontWeight: "600", color: "#64748b", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.item}
                      </td>

                      <td style={{ textAlign: "center", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.status ? (
                          <span
                            style={{
                              background:
                                order.status.toLowerCase().includes("finish") || order.status.toLowerCase().includes("prepared")
                                  ? "#ecfdf5"
                                  : order.status.toLowerCase().includes("cancel")
                                  ? "#fef2f2"
                                  : "#fffbeb",
                              color:
                                order.status.toLowerCase().includes("finish") || order.status.toLowerCase().includes("prepared")
                                  ? "#047857"
                                  : order.status.toLowerCase().includes("cancel")
                                  ? "#b91c1c"
                                  : "#b45309",
                              border: `1px solid ${
                                order.status.toLowerCase().includes("finish") || order.status.toLowerCase().includes("prepared")
                                  ? "#a7f3d0"
                                  : order.status.toLowerCase().includes("cancel")
                                  ? "#fecaca"
                                  : "#fde68a"
                              }`,
                              padding: "3px 8px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: "600",
                              display: "inline-block",
                            }}
                          >
                            {order.status}
                          </span>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td style={{ fontWeight: "500", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.customer}
                      </td>
                      <td style={{ color: "#334155", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.poNo}
                      </td>
                      <td style={{ textAlign: "center", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            background: order.orderType.toLowerCase().includes("foc")
                              ? "#ecfdf5"
                              : order.orderType.toLowerCase().includes("urgent")
                              ? "#fef2f2"
                              : "#eff6ff",
                            color: order.orderType.toLowerCase().includes("foc")
                              ? "#047857"
                              : order.orderType.toLowerCase().includes("urgent")
                              ? "#b91c1c"
                              : "#1d4ed8",
                            border: `1px solid ${
                              order.orderType.toLowerCase().includes("foc")
                                ? "#a7f3d0"
                                : order.orderType.toLowerCase().includes("urgent")
                                ? "#fecaca"
                                : "#bfdbfe"
                            }`,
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
                      <td style={{ textAlign: "center", color: "#7030a0", fontWeight: "700", fontFamily: "monospace", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.so}
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "12px", color: "#1e293b", fontWeight: "600", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.customerPartNo}
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "12px", color: "#475569", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.haierPartNo}
                      </td>
                      <td style={{ fontWeight: "500", color: "#0f172a", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.partDescription}
                      </td>
                      <td style={{ textAlign: "center", fontWeight: "600", color: "#0C5CA8", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.week}
                      </td>
                      <td style={{ textAlign: "center", color: "#64748b", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.submitDate}
                      </td>
                      <td style={{ textAlign: "center", color: "#dc2626", fontWeight: "600", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.startDate}
                      </td>
                      <td style={{ textAlign: "center", color: "#dc2626", fontWeight: "600", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.targetDelivery}
                      </td>

                      {orderCategory === "job_door" && (
                        <td style={{ textAlign: "center", color: "#0369a1", fontWeight: "700", fontFamily: "monospace", padding: "12px 16px", whiteSpace: "nowrap" }}>
                          {order.jobNo || "-"}
                        </td>
                      )}

                      <td style={{ textAlign: "center", color: "#94a3b8", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.aging}
                      </td>
                      <td style={{ textAlign: "right", color: "#1d4ed8", fontWeight: "700", fontSize: "13px", padding: "12px 16px", whiteSpace: "nowrap" }}>
                        {order.qty?.toLocaleString()}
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
