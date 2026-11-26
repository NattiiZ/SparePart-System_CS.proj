import { useEffect, useState } from "react";
import { getFiles } from "../services/api";
import { Boxes } from "lucide-react";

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

// ข้อมูลจำลองไฟล์คำสั่งซื้อ สำหรับหน้า Packing (เหมือนหน้า Orders)
const DEFAULT_FILES = [
  {
    id: "f-1",
    original_filename: "HATPO1215202525SREF-HTC_Haier_W01.xlsx",
    category: "normal",
    file_size: 1548291,
    uploaded_at: "2026-11-25T08:30:00.000Z",
  },
  {
    id: "f-2",
    original_filename: "Haier_Electrical_Parts_PO_W02.xlsx",
    category: "normal",
    file_size: 2116582,
    uploaded_at: "2026-11-24T14:20:00.000Z",
  },
  {
    id: "f-3",
    original_filename: "Job_Door_Haier_PO_W01.xlsx",
    category: "job_door",
    file_size: 1827436,
    uploaded_at: "2026-11-25T09:15:00.000Z",
  },
  {
    id: "f-4",
    original_filename: "Job_Door_Assembly_Batch_2026.xlsx",
    category: "job_door",
    file_size: 1395900,
    uploaded_at: "2026-11-24T16:45:00.000Z",
  },
  {
    id: "f-5",
    original_filename: "Haier_FOC_SpareParts_Daily.xlsx",
    category: "normal",
    file_size: 987436,
    uploaded_at: "2026-11-23T11:15:00.000Z",
  },
];

export default function PackingPage() {
  const [files, setFiles] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);

  // ดรอปดาวน์เลือกประเภท: "normal" (Normal) | "job_door" (Job door) | "all" (All)
  const [orderCategory, setOrderCategory] = useState("normal");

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

  return (
    <div className="app-container">
      <main className="main-content">
        {!selectedFile ? (
          /* ============================================================== */
          /* 1. หน้ารายการไฟล์ พร้อมดรอปดาวน์: Normal vs Job door (เหมือน Orders) */
          /* ============================================================== */
          <>
            <header className="topbar">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
                <div>
                  <div className="flex items-center gap-3">
                    <h1>Packing Station</h1>

                    {/* ดรอปดาวน์เลือก: Normal กับ Job door */}
                    <div className="relative inline-flex items-center">
                      <select
                        value={orderCategory}
                        onChange={(e) => setOrderCategory(e.target.value)}
                        className="appearance-none bg-white border-2 border-[#0C5CA8] hover:border-[#0a4d8c] font-bold text-[#083b6f] text-sm rounded-xl pl-3.5 pr-9 py-1.5 shadow-sm outline-none cursor-pointer focus:ring-2 focus:ring-[#0C5CA8]/20 transition-all"
                      >
                        <option value="normal">Normal</option>
                        <option value="job_door">Job door</option>
                        <option value="all">All</option>
                      </select>
                      {/* ไอคอนลูกศรชี้ลงสำหรับดรอปดาวน์ */}
                      <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#0C5CA8]">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <p>
                    {orderCategory === "job_door"
                      ? "แสดงรายการไฟล์สำหรับสายงาน Job Door"
                      : orderCategory === "normal"
                      ? "แสดงรายการไฟล์ทั่วไป (ไฟล์ปกติ)"
                      : "แสดงรายการไฟล์ทั้งหมดในระบบ"}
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
                <div className="text-xs">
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
                        const isJobDoor =
                          file.category === "job_door" ||
                          (file.original_filename || file.filename || "").toLowerCase().includes("door");
                        return (
                          <tr key={file.id}>
                            <td>
                              <div className="file-name">
                                <div className={`excel-icon ${isJobDoor ? "!bg-amber-100 !text-amber-800" : ""}`}>
                                  {isJobDoor ? "DOOR" : "XLS"}
                                </div>
                                <span className="font-semibold text-slate-800">
                                  {file.original_filename || file.filename}
                                </span>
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
                                  className="action-button preview !bg-blue-50 hover:!bg-blue-100 !text-[#0C5CA8] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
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
          /* 2. เมื่อคลิก Open (ด้านในยังไม่ต้องทำ ตามที่ผู้ใช้สั่ง)         */
          /* ============================================================== */
          <>
            <header className="topbar">
              <div>
                <h1 style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span
                    style={{
                      background:
                        selectedFile.category === "job_door" ||
                        (selectedFile.original_filename || "").toLowerCase().includes("door")
                          ? "#b45309"
                          : "#16a34a",
                      color: "white",
                      fontSize: "12px",
                      fontWeight: "bold",
                      padding: "4px 8px",
                      borderRadius: "6px",
                      letterSpacing: "0.5px",
                    }}
                  >
                    {selectedFile.category === "job_door" ||
                    (selectedFile.original_filename || "").toLowerCase().includes("door")
                      ? "DOOR"
                      : "XLSX"}
                  </span>
                  <span>{selectedFile.original_filename || selectedFile.filename}</span>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                      selectedFile.category === "job_door" ||
                      (selectedFile.original_filename || "").toLowerCase().includes("door")
                        ? "bg-amber-100 text-amber-800 border-amber-300"
                        : "bg-blue-100 text-[#0C5CA8] border-blue-300"
                    }`}
                  >
                    {selectedFile.category === "job_door" ||
                    (selectedFile.original_filename || "").toLowerCase().includes("door")
                      ? " Job door"
                      : " Normal"}
                  </span>
                </h1>
                <p>
                  สถานีแพ็คสินค้า • อัปโหลดเมื่อ:{" "}
                  {formatDate(selectedFile.uploaded_at || selectedFile.uploadDate)}
                </p>
              </div>

              <button
                className="bg-[#0C5CA8] hover:bg-[#0a4d8c] text-white px-4 py-2 rounded-lg transition-colors cursor-pointer text-sm font-semibold flex items-center gap-1.5 shadow-sm"
                onClick={() => setSelectedFile(null)}
              >
                ← Back
              </button>
            </header>

            <section className="file-section">
              <div className="p-16 text-center text-slate-500 space-y-3">
                <Boxes className="w-14 h-14 mx-auto text-[#0C5CA8]/40" />
                <h3 className="text-base font-bold text-slate-800">
                  กำลังเตรียมสถานีแพ็คสินค้าสำหรับไฟล์นี้
                </h3>
                <p className="text-xs text-slate-400">
                  ไฟล์: {selectedFile.original_filename || selectedFile.filename}
                </p>
                <div className="pt-2">
                  <button
                    onClick={() => setSelectedFile(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
                  >
                    ← กลับหน้ารายการไฟล์
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
