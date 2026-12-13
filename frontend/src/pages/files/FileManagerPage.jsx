import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Download, Eye, FileSpreadsheet, FileUp, SearchX, Trash2 } from "lucide-react";
import { getFiles, getFilePreview, deleteFile, downloadFile, downloadTemplate, getErrorMessage } from "../../services/api";
import Dropdown from "../../components/Dropdown/Dropdown";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog";
import LoadingCenter from "../../components/LoadingCenter/LoadingCenter";
import EmptyState from "../../components/EmptyState/EmptyState";
import ResetFilterButton from "../../components/ResetFilterButton/ResetFilterButton";
import ImportReviewDialog from "./ImportReviewDialog";
import { cancelImport, commitImport, getImportRows, importErrorText, previewUpload } from "../../services/orderImport";


import dropdownStyles from "../../components/Dropdown/Dropdown.module.css";
import fileManagerPageStyles from "./FileManagerPage.module.css";
import { PREVIEW_PAGE_SIZE as PREVIEW_ROWS } from "../../config";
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

// ช่องข้อความยาวเท่านั้นที่ตัดด้วย … (มี title ให้ชี้ดูเต็ม) ช่องสั้นไม่ต้องตัด
// การตัดข้อความทุกช่อง (overflow: hidden + ellipsis) ในตารางหลายหมื่นช่องทำให้เลื่อนตารางกระตุก
const LONG_CELL = 28;
// แถวต่อหน้าของตาราง preview (ชีตกว้างหลายสิบคอลัมน์ วาดทีละ 500 แถวทำให้ค้างตอนเปลี่ยนหน้า)
function PreviewCell({ value }) {
    const text = value == null ? "" : String(value);
    if (text.length <= LONG_CELL) return <td>{text}</td>;
    return <td className={fileManagerPageStyles.cellClip} title={text}>{text}</td>;
}

function FileManager()
{
    const [files, setFiles] = useState([]);
    const [search, setSearch] = useState("");
    const [weekFilter, setWeekFilter] = useState("");
    const [selectedFile, setSelectedFile] = useState(null);
    const [preview, setPreview] = useState(null);
    // เปลี่ยนหน้า (Previous/Next): ล็อกความกว้างคอลัมน์ตามหน้าปัจจุบัน ตารางไม่ขยับ เปลี่ยนแค่ข้อมูล
    const [pageWidths, setPageWidths] = useState(null);
    const previewGridRef = useRef(null);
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
    const [loadingLabel, setLoadingLabel] = useState("Loading data...");
    const [newFileIds, setNewFileIds] = useState(() => new Set()); // แถวที่เพิ่งอัป: ใส่ animation ตอนโผล่
    const fileInputRef = useRef(null);

    // updating = true: หลังอัปโหลด แสดง "Updating..." กลางตารางอย่างน้อยครู่หนึ่ง แล้วให้แถวใหม่ค่อยๆ เลื่อนขึ้นมา
    const fetchFiles = async (updating = false) => {
        try {
            setLoadingLabel(updating ? "Updating..." : "Loading data...");
            setLoading(true);
            setError("");
            const [data] = await Promise.all([
                getFiles(),
                updating ? new Promise((r) => setTimeout(r, 600)) : null,
            ]);
            if (updating) {
                setFiles((prev) => {
                    const old = new Set(prev.map((f) => f.id));
                    setNewFileIds(new Set(data.filter((f) => !old.has(f.id)).map((f) => f.id)));
                    return data;
                });
            } else {
                setFiles(data);
            }
        } 
        catch (err) {
            setError(getErrorMessage(err, "Couldn't load file list"));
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
                setPendingUpload(null);
                setReview(batch);
                return;
            }

            if (batch) {
                await commitImport(batch.id);
                setNotices(batch.summary?.file_warnings || []);
            }
            setPendingUpload(null);
            setUploading(false);
            await fetchFiles(true);
        }
        catch (err) {
            setPendingUpload(null);
            setError(importErrorText(err, "Couldn't upload file"));
        }
        finally {
            setPendingUpload(null);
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
            setUploading(false);
            await fetchFiles(true);
        }
        catch (err) {
            setReviewError(importErrorText(err, "Couldn't save"));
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
            setPageWidths(null);

            const data = await getFilePreview(file.id, undefined, 0, PREVIEW_ROWS);
            
            setPreview(data);
        } 
        catch (err) {
            setSelectedFile(null);
            setError(err.response?.data?.detail || "Couldn't open file preview");
        }
    };

    const loadPreview = async (sheetName, offset, errorMessage) => {
        try {
            setSheetLoading(true);
            setError("");
            setPreview(await getFilePreview(selectedFile.id, sheetName, offset, PREVIEW_ROWS));
        }
        catch (err) {
            setError(err.response?.data?.detail || errorMessage);
        }
        finally {
            setSheetLoading(false);
        }
    };

    const handleSheetChange = (sheetName) => {
        if (sheetName !== preview.active_sheet) {
            setPageWidths(null);
            loadPreview(sheetName, 0, "Couldn't open this sheet");
        }
    };

    const handlePageChange = (offset) => {
        if (!pageWidths)
            setPageWidths(Array.from(previewGridRef.current?.querySelectorAll("thead th") || [], (th) => th.getBoundingClientRect().width));
        loadPreview(preview.active_sheet, offset, "Couldn't load this page");
    };

    // version: "working" = ไฟล์ล่าสุด + ข้อมูลปัจจุบันของระบบ (ไฟล์เก่าได้ต้นฉบับ), "original" = ไฟล์ตามที่อัปโหลดมา
    const handleDownload = async (file, version) => {
        try {
            setError("");
            await downloadFile(file.id, file.original_filename, version);
        }
        catch (err) {
            setError(getErrorMessage(err, "Couldn't download file"));
        }
    };

    const handleDownloadTemplate = async () => {
        try {
            setError("");
            await downloadTemplate();
        }
        catch (err) {
            setError(getErrorMessage(err, "Couldn't download template"));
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
            setError(err.response?.data?.detail || "Couldn't delete file");
        }
        finally {
            setDeleting(false);
        }
    };

    // ไฟล์ที่ระบบใช้แสดงข้อมูลอยู่ = ไฟล์ที่อัปโหลดล่าสุด (backend เรียงล่าสุดก่อน)
    const activeFile = files[0] || null;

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
                    <div />

                    <div className={fileManagerPageStyles.filemanagerHeaderActions}>
                        <button
                            className="refresh-button"
                            onClick={handleDownloadTemplate}
                            title="Download Excel template"
                        >
                            ↓ Template
                        </button>

                        <button
                            className="upload-button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading}
                        >
                            + Upload File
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

                            <ResetFilterButton active={!!hasFilter} onClick={clearFilters} title="Reset filters" />
                        </div>
                        
                    </div>

                    <div className="table-card">
                    <div className="table-wrapper table-scroll">
                        <table className={fileManagerPageStyles.fmTable}>
                        <colgroup>
                            <col />
                            <col className={fileManagerPageStyles.colW114} />
                            <col className={fileManagerPageStyles.colW110} />
                            <col className={fileManagerPageStyles.colW70} />
                            <col className={fileManagerPageStyles.colW90} />
                            <col className={fileManagerPageStyles.colW350} />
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
                                <LoadingCenter>{loadingLabel}</LoadingCenter>
                                </td>
                            </tr>
                            ) : filteredFiles.length === 0 ? (
                            <tr>
                                <td colSpan="6" className={fileManagerPageStyles.fmEmptyCell}>
                                {files.length === 0 ? (
                                    // ยังไม่มีไฟล์เลย: ชวนอัปโหลดก่อน (ทุกหน้าใช้ข้อมูลจากไฟล์นี้)
                                    <EmptyState
                                        icon={FileSpreadsheet}
                                        title="No Excel file uploaded yet"
                                        desc="Upload this week's Excel file. Orders, Packing and Overview all use its data."
                                        // action={{ label: uploading ? "Uploading..." : "Upload File", icon: FileUp, onClick: () => !uploading && fileInputRef.current?.click() }}
                                    />
                                ) : (
                                    <EmptyState icon={SearchX} title="No files found" desc="No files match your search" />
                                )}
                                </td>
                            </tr>
                            ) : (
                            filteredFiles.map((file) => (
                                <tr key={file.id} className={newFileIds.has(file.id) ? fileManagerPageStyles.fmRowNew : undefined}>
                                <td className={fileManagerPageStyles.fmColName}>
                                    <div className="file-name">
                                    <div className="excel-icon">XLS</div>
                                    <div className={fileManagerPageStyles.fmNameWrap}>
                                        <span className={fileManagerPageStyles.fmNameText} title={file.original_filename}>{file.original_filename}</span>
                                        {file.id === activeFile?.id && (
                                            <span className={fileManagerPageStyles.filemanagerActiveBadge} title="Active file (used across the system)">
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
                                        title={file.id === activeFile?.id
                                            ? "Download this file with the latest system data"
                                            : "Download the original file as uploaded"}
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
                                ref={previewGridRef}
                                className={`preview-table-wrapper ${fileManagerPageStyles.sheetGrid}`}
                                key={`${preview.active_sheet}-${preview.offset}`}
                            >
                                <table style={pageWidths && pageWidths.length === (preview.column_count || 0) + 1 ? { tableLayout: "fixed", width: pageWidths.reduce((x, y) => x + y, 0) } : undefined}>
                                    <thead>
                                        <tr>
                                        <th className={fileManagerPageStyles.rowNum} style={pageWidths ? { width: pageWidths[0], minWidth: pageWidths[0], boxSizing: "border-box" } : undefined}></th>
                                        {Array.from({ length: preview.column_count || 0 }, (_, index) => (
                                            <th key={index} style={pageWidths?.[index + 1] ? { width: pageWidths[index + 1], minWidth: pageWidths[index + 1], boxSizing: "border-box" } : undefined}>{columnLetter(index)}</th>
                                        ))}
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {preview.rows?.map((row, rowIndex) => (
                                        <tr key={rowIndex}>
                                            <td className={fileManagerPageStyles.rowNum}>{preview.offset + rowIndex + 1}</td>
                                            {/* แสดงไฟล์ต้นฉบับตามจริง อ่านอย่างเดียว (ข้อมูลที่ใช้งานอยู่ในระบบ) */}
                                            {row.map((cell, colIndex) => (
                                                <PreviewCell key={colIndex} value={cell} />
                                            ))}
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
                    message="The system will start using this file's data right away."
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
                    message="The original file will be permanently deleted and cannot be recovered. Order data imported from this file (and edits made to it) will be deleted too."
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
                        </div>
                    )}
                </ConfirmDialog>
            </main>
        </div>
    );
}


export default FileManager;
