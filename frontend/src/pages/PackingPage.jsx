import "../styles/PackingPage.css";
import { useEffect, useState } from "react";
import { getErrorMessage, getFiles } from "../services/api";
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
      setFiles(Array.isArray(data) ? data : []);
    } catch (err) {
      setFiles([]);
      setError(getErrorMessage(err, "ไม่สามารถโหลดรายการไฟล์ได้"));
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
              <div className="packing-topbar-left">
                <div>
                  <div className="packing-title-row">
                    <h1>Packing</h1>

                    {/* ดรอปดาวน์เลือก: Normal กับ Job door */}
                    <div className="packing-category-wrap">
                      <select
                        value={orderCategory}
                        onChange={(e) => setOrderCategory(e.target.value)}
                        className="packing-category-select"
                      >
                        <option value="normal">Normal</option>
                        <option value="job_door">Job door</option>
                        <option value="all">All</option>
                      </select>
                      {/* ไอคอนลูกศรชี้ลงสำหรับดรอปดาวน์ */}
                      <div className="packing-category-arrow">
                        <svg className="packing-category-arrow-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                      ? "ไฟล์ Excel - Door"
                      : orderCategory === "normal"
                      ? "ไฟล์ Excel - Parts"
                      : "ไฟล์ Excel ทั้งหมด"}
                  </h1>
                  <p>รายการไฟล์ที่บันทึกอยู่ในระบบ คลิก "Open" เพื่อเปิดดูตารางข้อมูล</p>
                </div>
                <div className="packing-file-search">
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
                                <span className="packing-file-name">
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
                                  className="packing-open-button action-button preview"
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
                className="packing-back-button"
                onClick={() => setSelectedFile(null)}
              >
                ← Back
              </button>
            </header>

            <section className="file-section">
              <div className="packing-loading-box">
                <Boxes className="packing-loading-icon" />
                <h3 className="packing-loading-title">
                  กำลังเตรียมสถานีแพ็คสินค้าสำหรับไฟล์นี้
                </h3>
                <p className="packing-loading-file">
                  ไฟล์: {selectedFile.original_filename || selectedFile.filename}
                </p>
                <div className="packing-loading-actions">
                  <button
                    onClick={() => setSelectedFile(null)}
                    className="packing-back-to-list-button"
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
