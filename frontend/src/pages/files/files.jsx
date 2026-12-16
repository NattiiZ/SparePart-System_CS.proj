// หน้า Files: รายการไฟล์ อัปโหลด ตรวจก่อนนำเข้า และดูตัวอย่างชีต
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { runAction } from "../../utils/action-status";
import { createPortal } from "react-dom";
import { Calendar, CalendarRange, CheckCircle2, Download, Eye, FileSpreadsheet, FileUp, SearchX, Trash2 } from "lucide-react";
import { getFiles, getFilePreview, deleteFile, downloadFile, downloadTemplate, getErrorMessage } from "../../services/api";
import Dropdown from "../../components/dropdown";
import ConfirmDialog from "../../components/confirm-dialog";
import LoadingCenter from "../../components/loading-center";
import EmptyState from "../../components/empty-state";
import ResetFilterButton from "../../components/reset-filter";
import FilesImportReview from "./files-review";
import FileNotes from "./files-notes";
import { cancelImport, commitImport, getImportRows, importErrorText, previewUpload } from "../../services/order-import";


import dropdownStyles from "../../styles/components/dropdown.module.css";
import fileManagerPageStyles from "../../styles/pages/files.module.css";
import Pager from "../../components/pager";
import { getIsoWeek, isWeekFileMissing } from "../../services/orders";
import useModalExit from "../../hooks/use-modal-exit";
import { PREVIEW_PAGE_SIZE as PREVIEW_ROWS } from "../../config";
import { formatFileSize, formatDate, formatTime, weekKey, fileWeek, columnLetter } from "./files-format";
// ช่องข้อความยาวเท่านั้นที่ตัดด้วย … (มี title ให้ชี้ดูเต็ม) ช่องสั้นไม่ต้องตัด
// การตัดข้อความทุกช่อง (overflow: hidden + ellipsis) ในตารางหลายหมื่นช่องทำให้เลื่อนตารางกระตุก
const LONG_CELL = 28;
function PreviewCell({ value }) {
    const text = value == null ? "" : String(value);
    if (text.length <= LONG_CELL) return <td>{text}</td>;
    return <td className={fileManagerPageStyles.cellClip} title={text}>{text}</td>;
}

function FilesPage()
{
    const [files, setFiles] = useState([]);
    const [search, setSearch] = useState("");
    const [weekFilter, setWeekFilter] = useState("");
    const [yearFilter, setYearFilter] = useState("");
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
    const tableRef = useRef(null);

    // ความกว้างชื่อไฟล์ที่ยาวสุดจากทุกไฟล์ (ไม่ใช่เฉพาะที่กรองอยู่) กรองแล้วคอลัมน์จึงไม่ขยับ
    useLayoutEffect(() => {
        let active = true;
        const measure = () => {
            const table = tableRef.current;
            if (!active || !table) return;
            const ctx = document.createElement("canvas").getContext("2d");
            ctx.font = `600 13px ${getComputedStyle(table).fontFamily}`;
            const widest = Math.max(0, ...files.map((f) => ctx.measureText(f.original_filename || "").width));
            table.style.setProperty("--name-text", `${Math.ceil(widest)}px`);
        };
        measure();
        document.fonts?.ready.then(measure);   // ฟอนต์โหลดเสร็จทีหลัง ความกว้างเปลี่ยน
        return () => { active = false; };
    }, [files]);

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
            await runAction("Saving import...", async () => {
                const result = await commitImport(review.id, body);
                setReview(null);
                const skipped = result.applied?.delete_skipped || [];
                if (skipped.length)
                    setError(`Saved. ${skipped.length} packed item(s) were kept instead of deleted: ${skipped.slice(0, 10).join(", ")}`);
                setUploading(false);
                await fetchFiles(true);
            });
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
            setPendingDelete(null);
            await runAction("Deleting file...", async () => {
                await deleteFile(file.id);

                if (selectedFile?.id === file.id) {
                    setSelectedFile(null);
                    setPreview(null);
                }

                await fetchFiles();
            });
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

    // ช่องค้นหา = ชื่อไฟล์อย่างเดียว ส่วนสัปดาห์กับปีเลือกจากดรอปดาวน์
    // ทุกคำที่พิมพ์ (คั่นด้วยเว้นวรรค) ต้องอยู่ในชื่อไฟล์
    const searchTerms = search.toLowerCase().split(/\s+/).filter(Boolean);

    // ปี / สัปดาห์ที่มีไฟล์ ล่าสุดก่อน (สัปดาห์เฉพาะของปีที่เลือก)
    const weekYears = files
        .map((file) => ({ key: weekKey(file), ...fileWeek(file) }))
        .sort((a, b) => b.key.localeCompare(a.key));
    const inYear = (year) => weekYears.filter((row) => !year || row.year === year);
    const yearOptions = [...new Set(weekYears.map((row) => row.year))];
    const weekOptions = [...new Set(inYear(yearFilter).map((row) => row.week))];

    // เปลี่ยนปีแล้วปีนั้นไม่มีสัปดาห์ที่เลือกไว้ = กลับไปทุกสัปดาห์
    const handleYearChange = (year) => {
        setYearFilter(year);
        if (weekFilter && !inYear(year).some((row) => row.week === weekFilter))
            setWeekFilter("");
    };

    // จุดสีเขียวหน้าสุด = ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
    const filterOptions = (values, latestTitle) => [
        { value: "", valueLabel: "All", label: <><span className={dropdownStyles.dropdownMark} />All</> },
        ...values.map((value, idx) => ({
            value,
            valueLabel: value,
            label: <><span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? latestTitle : undefined} />W{value}</>,
        })),
    ];

    const filteredFiles = files.filter((file) => {
        const { year, week } = fileWeek(file);
        if ((yearFilter && year !== yearFilter) || (weekFilter && week !== weekFilter))
            return false;

        const name = (file.original_filename || "").toLowerCase();
        return searchTerms.every((term) => name.includes(term));
    });

    const hasFilter = searchTerms.length > 0 || weekFilter || yearFilter;

    const clearFilters = () => {
        setSearch("");
        setWeekFilter("");
        setYearFilter("");
    };

    const [previewClosing, closePreview] = useModalExit(() => {
        setSelectedFile(null);
        setPreview(null);
    });

    // Esc ปิดหน้าดูข้อมูลไฟล์ (ถ้า Esc ถูกใช้ปิดเมนู Dropdown ไปแล้วจะไม่ปิดซ้ำ)
    useEffect(() => {
        if (!selectedFile) return;
        const onKey = (e) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            closePreview();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [selectedFile, closePreview]);


    return (
        <div className="app-container page-fit">
            <main className="main-content fit-grow">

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
                            <FileNotes notes={notices} />
                        </div>
                        <button onClick={() => setNotices([])}>×</button>
                    </div>
                )}

                <section className="file-section fit-grow">
                    <div className="section-header">
                        <h1>File List</h1>
                    </div>

                    {/* เหมือนหน้า Users: ซ้าย = ค้นหา + ตัวกรอง ขวา = สถานะไฟล์สัปดาห์นี้ + ปุ่ม */}
                    <div className={`filter-bar ${fileManagerPageStyles.fmToolbar}`}>
                        <div className={`filter-group ${fileManagerPageStyles.fmFilters}`}>
                            <div className="filter-search">
                                <input
                                    className="search-input"
                                    type="text"
                                    placeholder="Search file name..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                            </div>
                            <div className={`filter-group ${fileManagerPageStyles.filemanagerWeek}`}>
                                <Dropdown
                                    filter="md"
                                    prefix="Week:"
                                    icon={CalendarRange}
                                    value={weekFilter}
                                    onChange={setWeekFilter}
                                    title="Select week"
                                    options={filterOptions(weekOptions, "Latest week")}
                                />
                                <Dropdown
                                    filter="md"
                                    prefix="Year:"
                                    icon={Calendar}
                                    value={yearFilter}
                                    onChange={handleYearChange}
                                    title="Select year"
                                    options={filterOptions(yearOptions, "Latest year")}
                                />
                            </div>
                            <ResetFilterButton active={!!hasFilter} onClick={clearFilters} title="Reset filters" />
                        </div>
                        <div className={`filter-group ${fileManagerPageStyles.fmHeadActions}`}>
                            {activeFile ? (
                            !isWeekFileMissing(activeFile.week_no)
                                ? <span className={`${fileManagerPageStyles.fmBadge} ${fileManagerPageStyles.fmBadgeOk}`} title="This week's file is uploaded">W{getIsoWeek(new Date())} <span className="filter-text">uploaded</span></span>
                                : <span className={`${fileManagerPageStyles.fmBadge} ${fileManagerPageStyles.fmBadgeWarn}`} title="This week's file is not uploaded yet">W{getIsoWeek(new Date())} <span className="filter-text">not uploaded yet</span></span>
                        ) : <span />}
                            <button
                            className={`refresh-button filter-action ${fileManagerPageStyles.fileAction}`}
                            onClick={handleDownloadTemplate}
                            title="Download Excel template"
                        >
                            <Download className={fileManagerPageStyles.fmBtnIcon} /> <span className="filter-text">Template</span>
                        </button>

                        <button
                            className={`upload-button filter-action ${fileManagerPageStyles.fileAction}`}
                            title="Upload Excel file"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading || !!pendingUpload || !!review}
                        >
                            <FileUp className={fileManagerPageStyles.fmBtnIcon} /> <span className="filter-text">Upload</span>
                        </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx"
                        hidden
                        onChange={handlePickFile}
                    />
                        </div>
                    </div>

                    <div className="table-card">
                    <div className={`table-wrapper table-scroll ${fileManagerPageStyles.fmScroll}`}>
                        <table ref={tableRef} className={fileManagerPageStyles.fmTable}>
                        <colgroup>
                            <col className={fileManagerPageStyles.colName} />
                            <col className={fileManagerPageStyles.colWeek} />
                            <col className={fileManagerPageStyles.colYear} />
                            <col className={fileManagerPageStyles.colDate} />
                            <col className={fileManagerPageStyles.colTime} />
                            <col className={fileManagerPageStyles.colSize} />
                            <col className={fileManagerPageStyles.colBy} />
                            <col className={fileManagerPageStyles.colActions} />
                        </colgroup>
                        <thead>
                            <tr>
                            <th className={fileManagerPageStyles.fmColName}><span className={fileManagerPageStyles.fmNameHead}>File Name</span></th>
                            <th className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmGroupStart}`}>Week</th>
                            <th className={fileManagerPageStyles.fmColData}>Year</th>
                            <th className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmGroupStart}`}>Upload Date</th>
                            <th className={fileManagerPageStyles.fmColData}>Time</th>
                            <th className={fileManagerPageStyles.fmColData}>Size</th>
                            <th className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmGroupStart}`}>Uploaded by</th>
                            <th className={fileManagerPageStyles.filemanagerActionsCol}>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {loading ? (
                            <tr>
                                <td colSpan="8" className="empty-state">
                                <LoadingCenter>{loadingLabel}</LoadingCenter>
                                </td>
                            </tr>
                            ) : filteredFiles.length === 0 ? (
                            <tr>
                                <td colSpan="8" className={fileManagerPageStyles.fmEmptyCell}>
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
                                    {/* ช่องติ๊ก: ไฟล์ที่ระบบใช้อยู่ (แถวอื่นเว้นช่องไว้ ชื่อจะตรงแนว) */}
                                    <span className={fileManagerPageStyles.fmMark}>
                                        {file.id === activeFile?.id && (
                                            <CheckCircle2 className={fileManagerPageStyles.fmMarkIcon} role="img" aria-label="Active file"><title>Active file (used across the system)</title></CheckCircle2>
                                        )}
                                    </span>
                                    <div className={fileManagerPageStyles.fmNameWrap}>
                                        <span className={fileManagerPageStyles.fmNameText} title={file.original_filename}>{file.original_filename}</span>
                                    </div>
                                    </div>
                                </td>

                                <td className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmGroupStart} ${fileManagerPageStyles.fmKey}`}>{fileWeek(file).week}</td>
                                <td className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmKey}`}>{fileWeek(file).year}</td>
                                <td className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmGroupStart}`}>{formatDate(file.uploaded_at)}</td>
                                <td className={fileManagerPageStyles.fmColData}>{formatTime(file.uploaded_at)}</td>
                                <td className={fileManagerPageStyles.fmColData}>{formatFileSize(file.file_size)}</td>
                                <td className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmGroupStart} ${fileManagerPageStyles.fmUploader}`}>{file.uploaded_by || "-"}</td>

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
                    <div className={fileManagerPageStyles.modalOverlay} data-anim="" data-closing={previewClosing || undefined} onClick={closePreview}>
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
                                    <Pager from={preview.rows.length ? preview.offset + 1 : 0} to={preview.offset + preview.rows.length} total={preview.total_rows}
                                        onPrev={() => handlePageChange(Math.max(preview.offset - preview.limit, 0))} prevDisabled={sheetLoading || preview.offset === 0}
                                        onNext={() => handlePageChange(preview.offset + preview.limit)} nextDisabled={sheetLoading || preview.offset + preview.rows.length >= preview.total_rows} />
                                </span>
                            </div>
                            </>
                        )}
                        </div>
                    </div>,
                    document.body
                )}
                {review && (
                    <FilesImportReview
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


export default FilesPage;
