import "../styles/OrderPage.css";
import { useEffect, useState } from "react";
import { getFiles } from "../services/api";

function formatFileSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("th-TH");
}

// 1. ข้อมูลคำสั่งซื้อ Haier แบบ "ไฟล์ปกติ"
const HAIER_DEFAULT_ORDERS = [
  {
    item: 1,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060857224BN",
    haierPartNo: "0060857224BN",
    partDescription: "EVAPORATOR ASSY-/6.3Q_Out_source",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 25,
  },
  {
    item: 2,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060246226BN",
    haierPartNo: "0060246226BN",
    partDescription: "DECORATE-/KNOB_BLUE_NO_PAINT_G3_595",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 25,
  },
  {
    item: 3,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "2MK24207010000N",
    haierPartNo: "2MK24207010000N",
    partDescription: "DRIER FILTER/8qrs(16X100)OD15.55_1INLET",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 100,
  },
  {
    item: 4,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060503411A",
    haierPartNo: "0060503411A",
    partDescription: "CONDENSER ASSY-/B-TUBE_OUTLET_6.3Q",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 50,
  },
  {
    item: 5,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060124982B",
    haierPartNo: "0060124982B",
    partDescription: "FAN MOTOR BRACKET-/ABS_BLACK_G3",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 80,
  },
  {
    item: 6,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / Normal",
    so: "2300007753",
    customerPartNo: "0060418903C",
    haierPartNo: "0060418903C",
    partDescription: "COMPRESSOR WIRE HARNESS ASSY",
    week: "W02",
    submitDate: "18/Dec/25",
    startDate: "18-Dec-25",
    targetDelivery: "20-Jan-26",
    aging: "2",
    qty: 120,
  },
  {
    item: 7,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / Urgent",
    so: "2300007754",
    customerPartNo: "0060334812E",
    haierPartNo: "0060334812E",
    partDescription: "THERMOSTAT SENSOR DEFROST",
    week: "W02",
    submitDate: "19/Dec/25",
    startDate: "19-Dec-25",
    targetDelivery: "22-Jan-26",
    aging: "3",
    qty: 40,
  },
];

// 2. ข้อมูลคำสั่งซื้อสำหรับ "Job door"
const JOB_DOOR_ORDERS = [
  {
    item: 1,
    status: "Preparing",
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060991204D",
    haierPartNo: "0060991204D",
    partDescription: "DOOR GASKET MAGNET-/GREY_595",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 50,
  },
  {
    item: 2,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060851122BN",
    haierPartNo: "0060851122BN",
    partDescription: "DOOR FOAM ASSY-/REFRIGERATOR_DOOR_6.3Q",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 30,
  },
  {
    item: 3,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / FOC",
    so: "2300007752",
    customerPartNo: "0060342911C",
    haierPartNo: "0060342911C",
    partDescription: "DOOR HANDLE BAR-/METALLIC_SILVER_G3",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "15-Jan-26",
    aging: "-",
    qty: 45,
  },
  {
    item: 4,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / Normal",
    so: "2300007753",
    customerPartNo: "0060127843A",
    haierPartNo: "0060127843A",
    partDescription: "DOOR HINGE UPPER ASSY-/STEEL_ZINC",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "18-Jan-26",
    aging: "-",
    qty: 60,
  },
  {
    item: 5,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / Normal",
    so: "2300007753",
    customerPartNo: "0060127844A",
    haierPartNo: "0060127844A",
    partDescription: "DOOR HINGE LOWER ASSY-/STEEL_ZINC",
    week: "W01",
    submitDate: "16/Dec/25",
    startDate: "16-Dec-25",
    targetDelivery: "18-Jan-26",
    aging: "-",
    qty: 60,
  },
  {
    item: 6,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / Normal",
    so: "2300007753",
    customerPartNo: "0060441902D",
    haierPartNo: "0060441902D",
    partDescription: "DOOR SWITCH SENSOR-/MAGNETIC_BLACK",
    week: "W02",
    submitDate: "18/Dec/25",
    startDate: "18-Dec-25",
    targetDelivery: "20-Jan-26",
    aging: "2",
    qty: 100,
  },
  {
    item: 7,
    customerId: "6560",
    customer: "Haier Electrical Appliances (Thailand)",
    poNo: "0.8% HATPO1215202525SREF-HTC",
    orderType: "Email / Urgent",
    so: "2300007754",
    customerPartNo: "0060773821E",
    haierPartNo: "0060773821E",
    partDescription: "DOOR SEAL LINER PVC-/WHITE_CUSTOM",
    week: "W02",
    submitDate: "19/Dec/25",
    startDate: "19-Dec-25",
    targetDelivery: "22-Jan-26",
    aging: "3",
    qty: 80,
  },
];

// ข้อมูลจำลองไฟล์คำสั่งซื้อ แยกประเภท "ไฟล์ปกติ" และ "Job door"
const DEFAULT_FILES = [
  {
    id: "f-1",
    original_filename: "HATPO1215202525SREF-HTC_Haier_W01.xlsx",
    category: "normal",
    file_size: 1548291,
    uploaded_at: "2026-11-25T08:30:00.000Z",
    orders: HAIER_DEFAULT_ORDERS,
  },
  {
    id: "f-2",
    original_filename: "Haier_Electrical_Parts_PO_W02.xlsx",
    category: "normal",
    file_size: 2116582,
    uploaded_at: "2026-11-24T14:20:00.000Z",
    orders: HAIER_DEFAULT_ORDERS,
  },
  {
    id: "f-3",
    original_filename: "Job_Door_Haier_PO_W01.xlsx",
    category: "job_door",
    file_size: 1827436,
    uploaded_at: "2026-11-25T09:15:00.000Z",
    orders: JOB_DOOR_ORDERS,
  },
  {
    id: "f-4",
    original_filename: "Job_Door_Assembly_Batch_2026.xlsx",
    category: "job_door",
    file_size: 1395900,
    uploaded_at: "2026-11-24T16:45:00.000Z",
    orders: JOB_DOOR_ORDERS,
  },
  {
    id: "f-5",
    original_filename: "Haier_FOC_SpareParts_Daily.xlsx",
    category: "normal",
    file_size: 987436,
    uploaded_at: "2026-11-23T11:15:00.000Z",
    orders: HAIER_DEFAULT_ORDERS,
  },
];

function OrderPage() {
  const [files, setFiles] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);

  // ดรอปดาวน์เลือกประเภทคำสั่งซื้อ: "normal" (ไฟล์ปกติ) | "job_door" (Job door) | "all" (ทั้งหมด)
  const [orderCategory, setOrderCategory] = useState("normal");

  // ค้นหาภายในตารางคำสั่งซื้อ
  const [searchOrder, setSearchOrder] = useState("");

  const fetchFiles = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await getFiles();
      if (Array.isArray(data) && data.length > 0) {
        setFiles(data);
      } else {
        setFiles(DEFAULT_FILES);
      }
    } catch (err) {
      setFiles(DEFAULT_FILES);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, []);

  // กรองไฟล์ตามคำค้นหาและดรอปดาวน์ประเภทไฟล์
  const filteredFiles = files.filter((file) => {
    const filename = (file.original_filename || file.filename || "").toLowerCase();
    const matchesSearch = filename.includes(search.toLowerCase());
    if (!matchesSearch) return false;

    if (orderCategory === "all") return true;
    if (orderCategory === "job_door") {
      return file.category === "job_door" || filename.includes("door");
    }
    if (orderCategory === "normal") {
      return file.category === "normal" || (!filename.includes("door") && file.category !== "job_door");
    }
    return true;
  });

  const getOrdersForFile = (file) => {
    if (file && file.orders && file.orders.length > 0) {
      return file.orders;
    }
    const filename = (file?.original_filename || file?.filename || "").toLowerCase();
    if (file?.category === "job_door" || filename.includes("door")) {
      return JOB_DOOR_ORDERS;
    }
    return HAIER_DEFAULT_ORDERS;
  };

  const currentOrders = selectedFile ? getOrdersForFile(selectedFile) : [];

  const filteredOrders = currentOrders.filter((order) => {
    const q = searchOrder.toLowerCase();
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
      String(order.qty || "").toLowerCase().includes(q)
    );
  });

  const totalQty = filteredOrders.reduce((sum, o) => sum + (Number(o.qty) || 0), 0);
  const focCount = filteredOrders.filter((o) => (o.orderType || "").includes("FOC")).length;

  return (
    <div className="app-container">
      <main className="main-content">
        {!selectedFile ? (
          /* ============================================================== */
          /* 1. หน้ารายการไฟล์ พร้อมดรอปดาวน์: ไฟล์ปกติ vs Job door         */
          /* ============================================================== */
          <>
            <header className="topbar">
              <div className="order-topbar-left">
                <div>
                  <div className="order-title-row">
                    <h1>Order Manager</h1>

                    {/* ดรอปดาวน์เลือก: ไฟล์ปกติ กับ Job door */}
                    <div className="order-category-wrap">
                      <select
                        value={orderCategory}
                        onChange={(e) => setOrderCategory(e.target.value)}
                        className="order-category-select"
                      >
                        <option value="normal">Normal</option>
                        <option value="job_door">Job door</option>
                        <option value="all">All</option>
                      </select>
                      {/* ไอคอนลูกศรชี้ลงสำหรับดรอปดาวน์ */}
                      <div className="order-category-arrow">
                        <svg className="order-category-arrow-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <p>
                    {orderCategory === "job_door"
                      ? "แสดงรายการไฟล์คำสั่งซื้อสำหรับสายงาน Job Door"
                      : orderCategory === "normal"
                      ? "แสดงรายการไฟล์คำสั่งซื้อทั่วไป (ไฟล์ปกติ)"
                      : "แสดงรายการไฟล์คำสั่งซื้อทั้งหมดในระบบ"}
                  </p>
                </div>
              </div>
            </header>

            {error && (
              <div className="error-message">
                {error}
                <button onClick={() => setError("")}>×</button>
              </div>
            )}

            <section className="file-section">
              <div className="section-header">
                <div>
                  <h1>
                    {orderCategory === "job_door"
                      ? "ไฟล์ Excel: Job door"
                      : orderCategory === "normal"
                      ? "ไฟล์ Excel: ไฟล์ปกติ"
                      : "ไฟล์ Excel ทั้งหมด"}
                  </h1>
                  <p>รายการไฟล์ที่บันทึกอยู่ในระบบ คลิก "Open" เพื่อเปิดดูตารางข้อมูล</p>
                </div>
                <div className="order-flex-row">
                  <input
                    className="search-input"
                    type="text"
                    placeholder="ค้นหาชื่อไฟล์..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>ชื่อไฟล์</th>
                      <th style={{ textAlign: "center", width: "120px" }}>ประเภท</th>
                      <th>ขนาด</th>
                      <th>วันที่อัปโหลด</th>
                      <th>การจัดการ</th>
                    </tr>
                  </thead>

                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan="5" className="empty-state">
                          กำลังโหลดข้อมูล...
                        </td>
                      </tr>
                    ) : filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="empty-state">
                          {orderCategory === "job_door"
                            ? "ยังไม่มีไฟล์ Excel ในหมวด Job door"
                            : "ยังไม่มีไฟล์ Excel ในหมวดนี้"}
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((file) => {
                        const isJobDoor = file.category === "job_door" || (file.original_filename || file.filename || "").toLowerCase().includes("door");
                        return (
                          <tr key={file.id}>
                            <td>
                              <div className="file-name">
                                <div className={`excel-icon ${isJobDoor ? "!bg-amber-100 !text-amber-800" : ""}`}>
                                  {isJobDoor ? "DOOR" : "XLS"}
                                </div>
                                <span className="order-file-name">{file.original_filename || file.filename}</span>
                              </div>
                            </td>

                            <td style={{ textAlign: "center" }}>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                                  isJobDoor
                                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                                    : "bg-blue-50 text-[#0C5CA8] border border-blue-200"
                                }`}
                              >
                                {isJobDoor ? " Job door" : " Normal"}
                              </span>
                            </td>

                            <td>{formatFileSize(file.file_size || file.size)}</td>
                            <td>{formatDate(file.uploaded_at || file.uploadDate)}</td>

                            <td>
                              <div className="action-buttons">
                                <button
                                  className="order-open-button action-button preview"
                                  onClick={() => setSelectedFile(file)}
                                >
                                  Open
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="table-footer">
                แสดง {filteredFiles.length} จาก {files.length} ไฟล์
                <button onClick={fetchFiles} className="refresh-button">
                  ↻ Refresh
                </button>
              </div>
            </section>
          </>
        ) : (
          /* ============================================================== */
          /* 2. หน้าตารางข้อมูลคำสั่งซื้อแบบมาตรฐาน (Clean Web Table)       */
          /* ============================================================== */
          <>
            <header className="topbar">
              <div>
                <h1 style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span
                    style={{
                      background: selectedFile.category === "job_door" || (selectedFile.original_filename || "").toLowerCase().includes("door") ? "#b45309" : "#16a34a",
                      color: "white",
                      fontSize: "12px",
                      fontWeight: "bold",
                      padding: "4px 8px",
                      borderRadius: "6px",
                      letterSpacing: "0.5px",
                    }}
                  >
                    {selectedFile.category === "job_door" || (selectedFile.original_filename || "").toLowerCase().includes("door") ? "DOOR" : "XLSX"}
                  </span>
                  <span>{selectedFile.original_filename || selectedFile.filename}</span>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                      selectedFile.category === "job_door" || (selectedFile.original_filename || "").toLowerCase().includes("door")
                        ? "bg-amber-100 text-amber-800 border-amber-300"
                        : "bg-blue-100 text-[#0C5CA8] border-blue-300"
                    }`}
                  >
                    {selectedFile.category === "job_door" || (selectedFile.original_filename || "").toLowerCase().includes("door") ? " Job door" : " Normal"}
                  </span>
                </h1>
                <p>
                  รายการคำสั่งซื้อ {selectedFile.category === "job_door" || (selectedFile.original_filename || "").toLowerCase().includes("door") ? "Haier Job Door" : "Haier Parts"} • อัปโหลดเมื่อ: {formatDate(selectedFile.uploaded_at || selectedFile.uploadDate)}
                </p>
              </div>

              <button
                className="order-back-button"
                onClick={() => setSelectedFile(null)}
              >
                ← Back
              </button>
            </header>


            <section className="file-section">
              <div className="section-header">
                <div>
                  <h1>ตารางรายการคำสั่งซื้อ</h1>
                  <p>รายละเอียดรหัสพาร์ท วันที่ส่งมอบ และจำนวนสินค้าทั้งหมด</p>
                </div>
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

              <div className="order-flex-row table-wrapper">
                <table style={{ width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "center", minWidth: "65px", padding: "12px 16px" }}>Item</th>
                      <th style={{ textAlign: "center", minWidth: "110px", padding: "12px 16px" }}>Status Packed</th>
                      <th style={{ textAlign: "center", minWidth: "110px", padding: "12px 16px" }}>Customer ID</th>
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
                      <th style={{ textAlign: "center", minWidth: "80px", padding: "12px 16px" }}>Aging</th>
                      <th style={{ textAlign: "right", minWidth: "90px", padding: "12px 16px" }}>Q'TY</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan="15" className="empty-state">
                          ไม่พบข้อมูลคำสั่งซื้อตามเงื่อนไขที่ค้นหา
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((order) => (
                        <tr key={order.item} className="order-row">
                          <td style={{ textAlign: "center", fontWeight: "600", color: "#64748b", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {order.item}
                          </td>
                          <td style={{ textAlign: "center", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            <span style={{ background: "#f1f5f9", padding: "3px 8px", borderRadius: "4px", fontSize: "12px", fontFamily: "monospace", display: "inline-block" }}>
                              {order.status}
                            </span>
                          </td>
                          <td style={{ textAlign: "center", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            <span style={{ background: "#f1f5f9", padding: "3px 8px", borderRadius: "4px", fontSize: "12px", fontFamily: "monospace", display: "inline-block" }}>
                              {order.customerId}
                            </span>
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
                                background: order.orderType.includes("FOC") ? "#ecfdf5" : order.orderType.includes("Urgent") ? "#fef2f2" : "#eff6ff",
                                color: order.orderType.includes("FOC") ? "#047857" : order.orderType.includes("Urgent") ? "#b91c1c" : "#1d4ed8",
                                border: `1px solid ${order.orderType.includes("FOC") ? "#a7f3d0" : order.orderType.includes("Urgent") ? "#fecaca" : "#bfdbfe"}`,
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

              <div className="table-footer">
                <span>
                  แสดง {filteredOrders.length} รายการ • รวมทั้งหมด <strong>{totalQty.toLocaleString()}</strong> ชิ้น
                </span>
                <button
                  onClick={() => setSelectedFile(null)}
                  className="refresh-button"
                  style={{ cursor: "pointer" }}
                >
                  ← กลับหน้ารายการไฟล์
                </button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default OrderPage;
