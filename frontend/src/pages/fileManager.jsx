import { useEffect, useRef, useState } from "react";
import { getFiles, uploadFile, getFilePreview, deleteFile } from "../services/api";


function formatFileSize(bytes) 
{
    if (bytes < 1024) 
        return `${bytes} B`;
    if (bytes < 1024 * 1024) 
        return `${(bytes / 1024).toFixed(1)} KB`;

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(value) 
{
    return new Date(value).toLocaleString("th-TH");
}

function columnLetter(index) 
{
    let n = index + 1;
    let result = "";

    while (n > 0) 
    {
        const rem = (n - 1) % 26;
        result = String.fromCharCode(65 + rem) + result;
        n = Math.floor((n - 1) / 26);
    }

    return result;
}

function FileManager()
{
    const [files, setFiles] = useState([]);
    const [search, setSearch] = useState("");
    const [selectedFile, setSelectedFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [sheetLoading, setSheetLoading] = useState(false);
    const [error, setError] = useState("");
    const fileInputRef = useRef(null);

    const fetchFiles = async () => {
        try {
            setLoading(true);
            setError("");
            const data = await getFiles();
            setFiles(data);
        } 
        catch (err) {
            setError(err.response?.data?.detail || "ไม่สามารถโหลดรายการไฟล์ได้");
        } 
        finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchFiles();
    }, []);

    const handleUpload = async (event) => {
        const file = event.target.files?.[0];

        if (!file) 
            return;

        if (!file.name.toLowerCase().endsWith(".xlsx")) 
        {
            setError("รองรับเฉพาะไฟล์ .xlsx เท่านั้น");
            event.target.value = "";
            
            return;
        }

        try {
            setUploading(true);
            setError("");
            await uploadFile(file);
            await fetchFiles();
        } 
        catch (err) {
            setError(err.response?.data?.detail || "อัปโหลดไฟล์ไม่สำเร็จ");
        } 
        finally {
            setUploading(false);
            event.target.value = "";
        }
    };

    const handlePreview = async (file) => {
        try {
            setError("");
            setSelectedFile(file);
            setPreview(null);

            const data = await getFilePreview(file.id);
            
            setPreview(data);
        } 
        catch (err) {
            setSelectedFile(null);
            setError(err.response?.data?.detail || "ไม่สามารถเปิดตัวอย่างไฟล์ได้");
        }
    };

    const handleSheetChange = async (sheetName) => {
        if (!selectedFile || sheetName === preview?.active_sheet) 
            return;

        try {
            setSheetLoading(true);
            setError("");
            const data = await getFilePreview(selectedFile.id, sheetName);
            setPreview(data);
        } 
        catch (err) {
            setError(err.response?.data?.detail || "ไม่สามารถเปิด Sheet นี้ได้");
        } 
        finally {
            setSheetLoading(false);
        }
    };

    const handleDelete = async (file) => {
        const confirmed = window.confirm(`ต้องการลบไฟล์ "${file.original_filename}" ใช่หรือไม่?`);

        if (!confirmed) 
            return;

        try {
            setError("");
            await deleteFile(file.id);

            if (selectedFile?.id === file.id) {
                setSelectedFile(null);
                setPreview(null);
            }

            await fetchFiles();
        } 
        catch (err) {
            setError(err.response?.data?.detail || "ลบไฟล์ไม่สำเร็จ");
        }
    };

    const filteredFiles = files.filter((file) =>
        file.original_filename.toLowerCase().includes(search.toLowerCase()),
    );

    const closePreview = () => {
        setSelectedFile(null);
        setPreview(null);
    };


    return (
        <div className="app-container">
            <aside className="sidebar">
                <div className="brand">
                <div className="brand-icon">X</div>
                <div>
                    <h2>Excel Manager</h2>
                    <span>File Management System</span>
                </div>
                </div>

                <div className="sidebar-menu">
                <p className="menu-label">MENU</p>
                <div className="menu-item active">
                    <span>▦</span>
                    File Manager
                </div>
                </div>

                <div className="sidebar-footer">
                    Excel Management System
                    <br />
                    Version 1.0
                </div>
            </aside>

            <main className="main-content">
                <header className="topbar">
                    <div>
                        <h1>File Manager</h1>
                        <p>จัดการและเรียกดูไฟล์ Excel ประจำสัปดาห์</p>
                    </div>

                    <button
                        className="upload-button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                    >
                        {uploading ? "Uploading..." : "+ Upload Excel"}
                    </button>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx"
                        hidden
                        onChange={handleUpload}
                    />
                </header>

                {error && (
                    <div className="error-message">
                        {error}
                        <button onClick={() => setError("")}>×</button>
                    </div>
                )}

                <section className="stats-grid">
                    <div className="stat-card">
                        <span className="stat-label">ไฟล์ทั้งหมด</span>
                        <strong>{files.length}</strong>
                        <span className="stat-description">Total files</span>
                    </div>

                    <div className="stat-card">
                        <span className="stat-label">ไฟล์ย้อนหลัง</span>
                        <strong>{filteredFiles.length}</strong>
                        <span className="stat-description">Week</span>
                    </div>

                    <div className="stat-card">
                        <span className="stat-label">ยังค้างงาน</span>
                        <strong>{filteredFiles.length}</strong>
                        <span className="stat-description">Pending files</span>
                    </div>
                </section>

                <section className="file-section">
                    <div className="section-header">
                        <div>
                        <h2>ไฟล์ Excel ทั้งหมด</h2>
                        <p>รายการไฟล์ที่บันทึกอยู่ในระบบ</p>
                        </div>

                        <input
                        className="search-input"
                        type="text"
                        placeholder="ค้นหาชื่อไฟล์..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <div className="table-wrapper">
                        <table>
                        <thead>
                            <tr>
                            <th>ชื่อไฟล์</th>
                            <th>ขนาด</th>
                            <th>วันที่อัปโหลด</th>
                            <th>การจัดการ</th>
                            </tr>
                        </thead>

                        <tbody>
                            {loading ? (
                            <tr>
                                <td colSpan="4" className="empty-state">
                                กำลังโหลดข้อมูล...
                                </td>
                            </tr>
                            ) : filteredFiles.length === 0 ? (
                            <tr>
                                <td colSpan="4" className="empty-state">
                                ยังไม่มีไฟล์ Excel
                                </td>
                            </tr>
                            ) : (
                            filteredFiles.map((file) => (
                                <tr key={file.id}>
                                <td>
                                    <div className="file-name">
                                    <div className="excel-icon">XLS</div>
                                    <span>{file.original_filename}</span>
                                    </div>
                                </td>

                                <td>{formatFileSize(file.file_size)}</td>
                                <td>{formatDate(file.uploaded_at)}</td>

                                <td>
                                    <div className="action-buttons">
                                    <button
                                        className="action-button preview"
                                        onClick={() => handlePreview(file)}
                                    >
                                        Preview
                                    </button>

                                    <a
                                        className="action-button download"
                                        href={`http://127.0.0.1:8080/files/${file.id}/download`}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        Download
                                    </a>

                                    <button
                                        className="action-button delete"
                                        onClick={() => handleDelete(file)}
                                    >
                                        Delete
                                    </button>
                                    </div>
                                </td>
                                </tr>
                            ))
                            )}
                        </tbody>
                        </table>
                    </div>

                    <div className="table-footer">
                        แสดง {filteredFiles.length} จาก {files.length} ไฟล์
                        <button onClick={fetchFiles} className="refresh-button">↻ Refresh</button>
                    </div>
                </section>

                {selectedFile && (
                    <div className="modal-overlay" onClick={closePreview}>
                        <div className="preview-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h2>Excel Preview</h2>
                                <p>{selectedFile.original_filename}</p>
                            </div>

                            <button className="close-button" onClick={closePreview}>×</button>
                        </div>

                        {!preview ? (
                            <div className="empty-state">กำลังโหลดตัวอย่างข้อมูล...</div>
                        ) : (
                            <>
                            <div className="preview-table-wrapper sheet-grid">
                                <table>
                                    <thead>
                                        <tr>
                                        <th className="row-num"></th>
                                        {Array.from({ length: preview.column_count || 0 }, (_, index) => (
                                            <th key={index}>{columnLetter(index)}</th>
                                        ))}
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {preview.rows?.map((row, rowIndex) => (
                                        <tr key={rowIndex}>
                                            <td className="row-num">{rowIndex + 1}</td>
                                            {row.map((cell, colIndex) => (
                                            <td key={colIndex}>
                                                {cell == null ? "" : String(cell)}
                                            </td>
                                            ))}
                                        </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="sheet-tabs">
                                {preview.sheets?.map((name) => (
                                <button
                                    key={name}
                                    className={`sheet-tab ${name === preview.active_sheet ? "active" : ""}`}
                                    onClick={() => handleSheetChange(name)}
                                    disabled={sheetLoading}
                                >
                                    {name}
                                </button>
                                ))}
                                <span className="sheet-info">
                                    {preview.rows?.length || 0} rows
                                    {preview.truncated ? " (แสดงบางส่วน)" : ""}
                                </span>
                            </div>
                            </>
                        )}
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}


export default FileManager;
