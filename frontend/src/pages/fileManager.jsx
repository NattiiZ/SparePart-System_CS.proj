import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Download, Eye, FileSpreadsheet, Trash2 } from "lucide-react";
import { getFiles, getFilePreview, deleteFile, updateRowStatus, downloadFile, downloadTemplate, getErrorMessage } from "../services/api";
import Dropdown from "./Dropdown";
import ConfirmDialog from "./ConfirmDialog";
import LoadingCenter from "./LoadingCenter";
import ResetFilterButton from "./ResetFilterButton";
import ImportReviewDialog from "./ImportReviewDialog";
import { cancelImport, commitImport, getImportRows, importErrorText, previewUpload } from "../services/orderImport";


import dropdownStyles from "../styles/Dropdown.module.css";
import fileManagerPageStyles from "../styles/FileManagerPage.module.css";
function formatFileSize(bytes) 
{
    if (bytes < 1024) 
        return `${bytes} B`;
    if (bytes < 1024 * 1024) 
        return `${(bytes / 1024).toFixed(1)} KB`;

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// วันที่แบบสากล (ค.ศ.) dd/mm/yyyy
function formatDate(value) 
{
    return new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// เวลา 24 ชม. HH:mm
function formatTime(value)
{
    return new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

// week_no เป็นสัปดาห์แบบ ISO (ไม่มีปี) หาปีจากวันที่อัปโหลด ต้นม.ค./ปลายธ.ค. อาจเป็นสัปดาห์ของปีข้างเคียง
function weekKey(file)
{
    const d = new Date(file.uploaded_at);
    let year = d.getFullYear();

    if (file.week_no >= 52 && d.getMonth() === 0) year -= 1;
    if (file.week_no === 1 && d.getMonth() === 11) year += 1;

    return `${year}-W${String(file.week_no).padStart(2, "0")}`;
}

function weekLabel(key)
{
    const [year, week] = key.split("-W");
    return `${Number(week)} / ${year}`;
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
    const [weekFilter, setWeekFilter] = useState("");
    const [selectedFile, setSelectedFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [sheetLoading, setSheetLoading] = useState(false);
    const [error, setError] = useState("");
    const [pendingUpload, setPendingUpload] = useState(null);   // ไฟล์ที่รอยืนยันอัปโหลด
    const [pendingDelete, setPendingDelete] = useState(null);   // ไฟล์ที่รอยืนยันลบ
    const [deleting, setDeleting] = useState(false);
    const [review, setReview] = useState(null);                 // รอบนำเข้าที่รอผู้ใช้เลือกรายการ
    const [reviewError, setReviewError] = useState("");
    const [notices, setNotices] = useState([]);                  // คำเตือนหลังบันทึก (ไม่ใช่ข้อผิดพลาด)
    const fileInputRef = useRef(null);

    const fetchFiles = async () => {
        try {
            setLoading(true);
            setError("");
            const data = await getFiles();
            setFiles(data);
        } 
        catch (err) {
            setError(getErrorMessage(err, "Unable to load file list"));
        } 
        finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchFiles();
    }, []);

    // เลือกไฟล์แล้วยังไม่อัปโหลด ให้ยืนยันก่อน
    const handlePickFile = (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";

        if (!file)
            return;

        if (!file.name.toLowerCase().endsWith(".xlsx"))
        {
            setError("Only .xlsx files are supported");
            return;
        }

        setPendingUpload(file);
    };

    const handleUpload = async () => {
        const file = pendingUpload;

        try {
            setUploading(true);
            setError("");
            setNotices([]);
            const batch = await previewUpload(file);
            setPendingUpload(null);

            if (batch?.blocked) {
                // ไฟล์มีแถวผิด: แสดงข้อผิดพลาด แล้วยกเลิกรอบนี้
                const bad = await getImportRows(batch.id, "error").catch(() => []);
                await cancelImport(batch.id).catch(() => {});
                const lines = bad.slice(0, 8).map((r) => `${r.source} row ${r.row_no}: ${(r.messages || []).join("; ")}`);
                setError(`The file has ${batch.summary.total.error} invalid row(s) and was not imported. ${lines.join(" | ")}`);
                return;
            }

            const t = batch?.summary?.total || {};
            if (batch && (t.changed || t.conflict || t.missing)) {
                setReviewError("");
                setReview(batch);
                return;
            }

            if (batch) {
                await commitImport(batch.id);
                setNotices(batch.summary?.file_warnings || []);
            }
            await fetchFiles();
        }
        catch (err) {
            setPendingUpload(null);
            setError(importErrorText(err, "Failed to upload file"));
        }
        finally {
            setUploading(false);
        }
    };

    const handleReviewCommit = async (body) => {
        try {
            setUploading(true);
            setReviewError("");
            const result = await commitImport(review.id, body);
            setReview(null);
            const skipped = result.applied?.delete_skipped || [];
            if (skipped.length)
                setError(`Saved. ${skipped.length} packed item(s) were kept instead of deleted: ${skipped.slice(0, 10).join(", ")}`);
            await fetchFiles();
        }
        catch (err) {
            setReviewError(importErrorText(err, "Failed to save"));
        }
        finally {
            setUploading(false);
        }
    };

    const handleReviewCancel = async () => {
        const batch = review;
        setReview(null);
        await cancelImport(batch.id).catch(() => {});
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
            setError(err.response?.data?.detail || "Unable to open file preview");
        }
    };

    const loadPreview = async (sheetName, offset, errorMessage) => {
        try {
            setSheetLoading(true);
            setError("");
            setPreview(await getFilePreview(selectedFile.id, sheetName, offset));
        }
        catch (err) {
            setError(err.response?.data?.detail || errorMessage);
        }
        finally {
            setSheetLoading(false);
        }
    };

    const handleSheetChange = (sheetName) => {
        if (sheetName !== preview.active_sheet)
            loadPreview(sheetName, 0, "Unable to open this sheet");
    };

    const handlePageChange = (offset) => {
        loadPreview(preview.active_sheet, offset, "Unable to load this page");
    };

    const handleStatusChange = async (rowIndex, status) => {
        try {
            setSheetLoading(true);
            setError("");
            await updateRowStatus(
                selectedFile.id,
                preview.active_sheet,
                preview.offset + rowIndex + 1,
                status,
            );

            // อัปเดตค่าในตารางทันที ไม่ต้องโหลดใหม่
            setPreview((prev) => prev && ({
                ...prev,
                rows: prev.rows.map((row, i) =>
                    i === rowIndex
                        ? row.map((cell, c) => (c === prev.status_col - 1 ? status : cell))
                        : row,
                ),
            }));
        }
        catch (err) {
            setError(err.response?.data?.detail || "Failed to update status");
        }
        finally {
            setSheetLoading(false);
        }
    };

    // version: "working" = ไฟล์ที่ทำงานผ่านระบบแล้ว, "original" = ไฟล์ตามที่อัปโหลดมา
    const handleDownload = async (file, version) => {
        try {
            setError("");
            await downloadFile(file.id, file.original_filename, version);
        }
        catch (err) {
            setError(getErrorMessage(err, "Failed to download file"));
        }
    };

    const handleDownloadTemplate = async () => {
        try {
            setError("");
            await downloadTemplate();
        }
        catch (err) {
            setError(getErrorMessage(err, "Failed to download template"));
        }
    };

    const handleDelete = async () => {
        const file = pendingDelete;

        try {
            setDeleting(true);
            setError("");
            await deleteFile(file.id);

            if (selectedFile?.id === file.id) {
                setSelectedFile(null);
                setPreview(null);
            }

            setPendingDelete(null);
            await fetchFiles();
        }
        catch (err) {
            setPendingDelete(null);
            setError(err.response?.data?.detail || "Failed to delete file");
        }
        finally {
            setDeleting(false);
        }
    };

    // ไฟล์ที่ระบบใช้แสดงข้อมูลอยู่ = ไฟล์ที่อัปโหลดล่าสุด (backend เรียงล่าสุดก่อน)
    const activeFile = files[0] || null;
    const nextActiveFile = files[1] || null;

    // ช่องค้นหา = ชื่อไฟล์อย่างเดียว ส่วนสัปดาห์เลือกจากดรอปดาวน์
    // ทุกคำที่พิมพ์ (คั่นด้วยเว้นวรรค) ต้องอยู่ในชื่อไฟล์
    const searchTerms = search.toLowerCase().split(/\s+/).filter(Boolean);

    // สัปดาห์ที่มีไฟล์ ล่าสุดก่อน พร้อมจำนวนไฟล์
    const weekCounts = new Map();
    files.forEach((file) => {
        const key = weekKey(file);
        weekCounts.set(key, (weekCounts.get(key) || 0) + 1);
    });
    const weekOptions = [...weekCounts.keys()].sort().reverse();

    const filteredFiles = files.filter((file) => {
        if (weekFilter && weekKey(file) !== weekFilter)
            return false;

        const name = (file.original_filename || "").toLowerCase();
        return searchTerms.every((term) => name.includes(term));
    });

    const hasFilter = searchTerms.length > 0 || weekFilter;

    const clearFilters = () => {
        setSearch("");
        setWeekFilter("");
    };

    const closePreview = () => {
        setSelectedFile(null);
        setPreview(null);
    };

    // Esc ปิดหน้าดูข้อมูลไฟล์ (ถ้า Esc ถูกใช้ปิดเมนู Dropdown ไปแล้วจะไม่ปิดซ้ำ)
    useEffect(() => {
        if (!selectedFile) return;
        const onKey = (e) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            setSelectedFile(null);
            setPreview(null);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [selectedFile]);


    return (
        <div className="app-container page-fit">
            <main className="main-content fit-grow">
                <header className="topbar">
                    <div>
                        <h1>Excel File Manager</h1>
                        {/* <p>อัปโหลด เรียกดู ค้นหา และดาวน์โหลดไฟล์ Excel ประจำสัปดาห์ที่บันทึกอยู่ในระบบ</p> */}
                    </div>

                    <div className={fileManagerPageStyles.filemanagerHeaderActions}>
                        <button
                            className="refresh-button"
                            onClick={handleDownloadTemplate}
                            title="Download Excel template for data entry"
                        >
                            ↓ Template
                        </button>

                        <button
                            className="upload-button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading}
                        >
                            {uploading ? "Uploading..." : "+ Upload File"}
                        </button>
                    </div>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx"
                        hidden
                        onChange={handlePickFile}
                    />
                </header>

                {error && (
                    <div className="error-message">
                        {error}
                        <button onClick={() => setError("")}>×</button>
                    </div>
                )}

                {notices.length > 0 && (
                    <div className={`error-message ${fileManagerPageStyles.notice}`}>
                        <div>
                            <b>File saved. Notes:</b>
                            {notices.map((n, i) => <div key={i}>{n.sheet}: {n.message}</div>)}
                        </div>
                        <button onClick={() => setNotices([])}>×</button>
                    </div>
                )}

                <section className="file-section fit-grow">
                    <div className="section-header">
                        <div>
                        <h1>File List</h1>
                        </div>
                        {/* เรียงและหน้าตาเหมือนหน้า Orders: ช่องค้นหาก่อน แล้วตัวกรองสัปดาห์ */}
                        <div className={fileManagerPageStyles.filemanagerSearchWrap}>
                            <input
                                className="search-input"
                                type="text"
                                placeholder="Search file name..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />

                            <div className={fileManagerPageStyles.filemanagerWeek}>
                                <Dropdown
                                    value={weekFilter}
                                    onChange={setWeekFilter}
                                    title="Select week"
                                    className={fileManagerPageStyles.filterMin}
                                    options={[
                                        { value: "", label: <><span className={dropdownStyles.dropdownMark} />All Weeks</> },
                                        // จุดสีเขียวหน้าสุด = สัปดาห์ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
                                        ...weekOptions.map((key, idx) => ({
                                            value: key,
                                            label: <><span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? "Latest week" : undefined} />{weekLabel(key)} · {weekCounts.get(key)} files</>,
                                        })),
                                    ]}
                                />
                            </div>

                            <ResetFilterButton active={!!hasFilter} onClick={clearFilters} title="Clear Filter" />
                        </div>
                        
                    </div>

                    <div className="table-card">
                    <div className="table-wrapper table-scroll">
                        <table className={fileManagerPageStyles.fmTable}>
                        <colgroup>
                            <col />
                            <col style={{ width: 114 }} />
                            <col style={{ width: 110 }} />
                            <col style={{ width: 70 }} />
                            <col style={{ width: 90 }} />
                            <col style={{ width: 350 }} />
                        </colgroup>
                        <thead>
                            <tr>
                            <th className={fileManagerPageStyles.fmColName}>File Name</th>
                            <th className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmColDataFirst}`}>Week</th>
                            <th className={fileManagerPageStyles.fmColData}>Upload Date</th>
                            <th className={fileManagerPageStyles.fmColData}>Time</th>
                            <th className={fileManagerPageStyles.fmColData}>Size</th>
                            <th className={fileManagerPageStyles.filemanagerActionsCol}>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {loading ? (
                            <tr>
                                <td colSpan="6" className="empty-state">
                                <LoadingCenter>Loading data...</LoadingCenter>
                                </td>
                            </tr>
                            ) : filteredFiles.length === 0 ? (
                            <tr>
                                <td colSpan="6" className="empty-state">
                                {files.length === 0 ? "No Excel files uploaded yet" : "No files match your search"}
                                </td>
                            </tr>
                            ) : (
                            filteredFiles.map((file) => (
                                <tr key={file.id}>
                                <td className={fileManagerPageStyles.fmColName}>
                                    <div className="file-name">
                                    <div className="excel-icon">XLS</div>
                                    <div className={fileManagerPageStyles.fmNameWrap}>
                                        <span className={fileManagerPageStyles.fmNameText} title={file.original_filename}>{file.original_filename}</span>
                                        {file.id === activeFile?.id && (
                                            <span className={fileManagerPageStyles.filemanagerActiveBadge} title="Currently active file used across the system">
                                                <CheckCircle2 className={fileManagerPageStyles.iconXs} /> Active
                                            </span>
                                        )}
                                    </div>
                                    </div>
                                </td>

                                <td className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmColDataFirst}`}>{weekLabel(weekKey(file))}</td>
                                <td className={fileManagerPageStyles.fmColData}>{formatDate(file.uploaded_at)}</td>
                                <td className={fileManagerPageStyles.fmColData}>{formatTime(file.uploaded_at)}</td>
                                <td className={fileManagerPageStyles.fmColData}>{formatFileSize(file.file_size)}</td>

                                <td className={fileManagerPageStyles.filemanagerActionsCol}>
                                    <div className={`action-buttons ${fileManagerPageStyles.filemanagerActions}`}>
                                    <button
                                        className={`${fileManagerPageStyles.filemanagerBtn} ${fileManagerPageStyles.filemanagerBtnView}`}
                                        onClick={() => handlePreview(file)}
                                        title="Preview Excel data"
                                    >
                                        <Eye className={fileManagerPageStyles.iconSm} /> Preview
                                    </button>

                                    <button
                                        className={`${fileManagerPageStyles.filemanagerBtn} ${fileManagerPageStyles.filemanagerBtnLatest}`}
                                        onClick={() => handleDownload(file, "working")}
                                        title="Download latest version with system updates"
                                    >
                                        <Download className={fileManagerPageStyles.iconSm} /> Download
                                    </button>

                                    <button
                                        className={`action-button delete ${fileManagerPageStyles.filemanagerIconButton}`}
                                        onClick={() => setPendingDelete(file)}
                                        title="Delete file"
                                        aria-label="Delete file"
                                    >
                                        <Trash2 className={fileManagerPageStyles.icon} />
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
                        Showing {filteredFiles.length} of {files.length} files
                        <button onClick={fetchFiles} className="refresh-button">↻ Refresh</button>
                    </div>
                    </div>
                </section>

                {selectedFile && createPortal(
                    <div className={fileManagerPageStyles.modalOverlay} onClick={closePreview}>
                        <div className={fileManagerPageStyles.previewModal} onClick={(e) => e.stopPropagation()}>
                        <div className={fileManagerPageStyles.modalHeader}>
                            <div>
                                <h2>Excel Preview</h2>
                                <p>{selectedFile.original_filename}</p>
                            </div>

                            <button className={fileManagerPageStyles.closeButton} onClick={closePreview}>×</button>
                        </div>

                        {error && (
                            <div className="error-message">
                                {error}
                                <button onClick={() => setError("")}>×</button>
                            </div>
                        )}

                        {!preview ? (
                            <div className={`empty-state ${fileManagerPageStyles.previewGridFrame} ${fileManagerPageStyles.previewGridLoading}`}><LoadingCenter>Loading preview...</LoadingCenter></div>
                        ) : (
                            <>
                            <div className={fileManagerPageStyles.previewGridFrame}>
                            <div
                                className={`preview-table-wrapper ${fileManagerPageStyles.sheetGrid}`}
                                key={`${preview.active_sheet}-${preview.offset}`}
                            >
                                <table>
                                    <thead>
                                        <tr>
                                        <th className={fileManagerPageStyles.rowNum}></th>
                                        {Array.from({ length: preview.column_count || 0 }, (_, index) => (
                                            <th key={index}>{columnLetter(index)}</th>
                                        ))}
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {preview.rows?.map((row, rowIndex) => (
                                        <tr key={rowIndex}>
                                            <td className={fileManagerPageStyles.rowNum}>{preview.offset + rowIndex + 1}</td>
                                            {row.map((cell, colIndex) => {
                                            const current = cell == null ? "" : String(cell);
                                            const rowNumber = preview.offset + rowIndex + 1;
                                            const isStatusCell =
                                                colIndex + 1 === preview.status_col &&
                                                rowNumber > preview.header_row &&
                                                !preview.status_locked_rows.includes(rowNumber);

                                            if (!isStatusCell) {
                                                return <td key={colIndex}>{current}</td>;
                                            }

                                            const options =
                                                current && !preview.status_options.includes(current)
                                                    ? [...preview.status_options, current]
                                                    : preview.status_options;

                                            return (
                                                <td key={colIndex}>
                                                <Dropdown
                                                    value={current}
                                                    disabled={sheetLoading}
                                                    onChange={(v) => handleStatusChange(rowIndex, v)}
                                                    options={[{ value: "", label: "-" }, ...options.map((opt) => ({ value: opt, label: opt }))]}
                                                    className={fileManagerPageStyles.selectFull}
                                                />
                                                </td>
                                            );
                                            })}
                                        </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {sheetLoading && <LoadingCenter>Loading sheet...</LoadingCenter>}
                            </div>

                            <div className={fileManagerPageStyles.sheetTabs}>
                                {preview.sheets?.map((name) => (
                                <button
                                    key={name}
                                    className={`${fileManagerPageStyles.sheetTab} ${name === preview.active_sheet ? "active" : ""}`}
                                    onClick={() => handleSheetChange(name)}
                                    disabled={sheetLoading}
                                >
                                    {name}
                                </button>
                                ))}

                                <span className={fileManagerPageStyles.sheetInfo}>
                                    <button
                                        className={fileManagerPageStyles.sheetTab}
                                        onClick={() => handlePageChange(Math.max(preview.offset - preview.limit, 0))}
                                        disabled={sheetLoading || preview.offset === 0}
                                    >
                                        ‹ Previous
                                    </button>
                                    Rows {preview.rows.length ? preview.offset + 1 : 0}–{preview.offset + preview.rows.length} of {preview.total_rows}
                                    <button
                                        className={fileManagerPageStyles.sheetTab}
                                        onClick={() => handlePageChange(preview.offset + preview.limit)}
                                        disabled={sheetLoading || preview.offset + preview.rows.length >= preview.total_rows}
                                    >
                                        Next ›
                                    </button>
                                </span>
                            </div>
                            </>
                        )}
                        </div>
                    </div>,
                    document.body
                )}
                {review && (
                    <ImportReviewDialog
                        batch={review}
                        busy={uploading}
                        error={reviewError}
                        onCommit={handleReviewCommit}
                        onCancel={handleReviewCancel}
                    />
                )}
                <ConfirmDialog
                    open={!!pendingUpload}
                    title="Confirm File Upload"
                    message="After uploading, the system will immediately switch to using data from this file."
                    confirmLabel="Upload"
                    busy={uploading}
                    onConfirm={handleUpload}
                    onCancel={() => setPendingUpload(null)}
                >
                    {pendingUpload && (
                        <div className={fileManagerPageStyles.filemanagerConfirmBox}>
                            <div className={fileManagerPageStyles.filemanagerConfirmRow}>
                                <FileSpreadsheet className={fileManagerPageStyles.toastIconOk} />
                                <span className={fileManagerPageStyles.filemanagerConfirmName}>{pendingUpload.name}</span>
                                <span className={fileManagerPageStyles.filemanagerConfirmMeta}>{formatFileSize(pendingUpload.size)}</span>
                            </div>
                            {activeFile && (
                                <p className={fileManagerPageStyles.filemanagerConfirmNote}>
                                    Replaces active file: <b>{activeFile.original_filename}</b>
                                </p>
                            )}
                        </div>
                    )}
                </ConfirmDialog>

                <ConfirmDialog
                    open={!!pendingDelete}
                    tone="danger"
                    title="Confirm File Deletion"
                    message="This file will be permanently deleted and cannot be recovered."
                    confirmLabel="Delete File"
                    busy={deleting}
                    onConfirm={handleDelete}
                    onCancel={() => setPendingDelete(null)}
                >
                    {pendingDelete && (
                        <div className={fileManagerPageStyles.filemanagerConfirmBox}>
                            <div className={fileManagerPageStyles.filemanagerConfirmRow}>
                                <FileSpreadsheet className={fileManagerPageStyles.toastIconError} />
                                <span className={fileManagerPageStyles.filemanagerConfirmName}>{pendingDelete.original_filename}</span>
                            </div>
                            {pendingDelete.id === activeFile?.id && (
                                <p className={fileManagerPageStyles.filemanagerConfirmWarn}>
                                    This file is currently active. {nextActiveFile
                                        ? <>After deletion, the system will switch to <b>{nextActiveFile.original_filename}</b>.</>
                                        : "After deletion, no active data will be displayed."}
                                </p>
                            )}
                        </div>
                    )}
                </ConfirmDialog>
            </main>
        </div>
    );
}


export default FileManager;
