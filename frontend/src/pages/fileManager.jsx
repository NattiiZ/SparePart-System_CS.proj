import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Download, Eye, FileSpreadsheet, Trash2 } from "lucide-react";
import { getFiles, uploadFile, getFilePreview, deleteFile, updateRowStatus, downloadFile, downloadTemplate, getErrorMessage } from "../services/api";
import Dropdown from "./Dropdown";
import ConfirmDialog from "./ConfirmDialog";
import LoadingCenter from "./LoadingCenter";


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
    const fileInputRef = useRef(null);

    const fetchFiles = async () => {
        try {
            setLoading(true);
            setError("");
            const data = await getFiles();
            setFiles(data);
        } 
        catch (err) {
            setError(getErrorMessage(err, "ไม่สามารถโหลดรายการไฟล์ได้"));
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
            setError("รองรับเฉพาะไฟล์ .xlsx เท่านั้น");
            return;
        }

        setPendingUpload(file);
    };

    const handleUpload = async () => {
        const file = pendingUpload;

        try {
            setUploading(true);
            setError("");
            await uploadFile(file);
            setPendingUpload(null);
            await fetchFiles();
        }
        catch (err) {
            setPendingUpload(null);
            setError(err.response?.data?.detail || "อัปโหลดไฟล์ไม่สำเร็จ");
        }
        finally {
            setUploading(false);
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
            loadPreview(sheetName, 0, "ไม่สามารถเปิด Sheet นี้ได้");
    };

    const handlePageChange = (offset) => {
        loadPreview(preview.active_sheet, offset, "ไม่สามารถโหลดหน้านี้ได้");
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
            setError(err.response?.data?.detail || "อัปเดตสถานะไม่สำเร็จ");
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
            setError(getErrorMessage(err, "ดาวน์โหลดไฟล์ไม่สำเร็จ"));
        }
    };

    const handleDownloadTemplate = async () => {
        try {
            setError("");
            await downloadTemplate();
        }
        catch (err) {
            setError(getErrorMessage(err, "ดาวน์โหลด template ไม่สำเร็จ"));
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
            setError(err.response?.data?.detail || "ลบไฟล์ไม่สำเร็จ");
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


    return (
        <div className="app-container page-fit">
            <main className="main-content fit-grow">
                <header className="topbar">
                    <div>
                        <h1>จัดการไฟล์ Excel</h1>
                        {/* <p>อัปโหลด เรียกดู ค้นหา และดาวน์โหลดไฟล์ Excel ประจำสัปดาห์ที่บันทึกอยู่ในระบบ</p> */}
                    </div>

                    <div className={fileManagerPageStyles.filemanagerHeaderActions}>
                        <button
                            className="refresh-button"
                            onClick={handleDownloadTemplate}
                            title="ดาวน์โหลดไฟล์ template สำหรับกรอกข้อมูล"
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

                <section className="file-section fit-grow">
                    <div className="section-header">
                        <div>
                        <h1>รายการไฟล์</h1>
                        </div>
                        {/* เรียงและหน้าตาเหมือนหน้า Orders: ช่องค้นหาก่อน แล้วตัวกรองสัปดาห์ */}
                        <div className={fileManagerPageStyles.filemanagerSearchWrap}>
                            <input
                                className="search-input"
                                type="text"
                                placeholder="ค้นหาชื่อไฟล์..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />

                            <div className={fileManagerPageStyles.filemanagerWeek}>
                                <Dropdown
                                    value={weekFilter}
                                    onChange={setWeekFilter}
                                    title="เลือกสัปดาห์"
                                    className={fileManagerPageStyles.filterMin}
                                    options={[
                                        { value: "", label: <><span className={dropdownStyles.dropdownMark} />ทุกสัปดาห์</> },
                                        // จุดสีเขียวหน้าสุด = สัปดาห์ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
                                        ...weekOptions.map((key, idx) => ({
                                            value: key,
                                            label: <><span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? "สัปดาห์ล่าสุด" : undefined} />{weekLabel(key)} · {weekCounts.get(key)} ไฟล์</>,
                                        })),
                                    ]}
                                />
                            </div>

                            {hasFilter && (
                                <button className={fileManagerPageStyles.filemanagerClear} onClick={clearFilters}>
                                    ล้างตัวกรอง
                                </button>
                            )}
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
                            <th className={fileManagerPageStyles.fmColName}>ชื่อไฟล์</th>
                            <th className={`${fileManagerPageStyles.fmColData} ${fileManagerPageStyles.fmColDataFirst}`}>สัปดาห์</th>
                            <th className={fileManagerPageStyles.fmColData}>วันที่อัปโหลด</th>
                            <th className={fileManagerPageStyles.fmColData}>เวลา</th>
                            <th className={fileManagerPageStyles.fmColData}>ขนาด</th>
                            <th className={fileManagerPageStyles.filemanagerActionsCol}>จัดการ</th>
                            </tr>
                        </thead>

                        <tbody>
                            {loading ? (
                            <tr>
                                <td colSpan="6" className="empty-state">
                                <LoadingCenter>กำลังโหลดข้อมูล...</LoadingCenter>
                                </td>
                            </tr>
                            ) : filteredFiles.length === 0 ? (
                            <tr>
                                <td colSpan="6" className="empty-state">
                                {files.length === 0 ? "ยังไม่มีไฟล์ Excel" : "ไม่พบไฟล์ที่ตรงกับการค้นหา"}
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
                                            <span className={fileManagerPageStyles.filemanagerActiveBadge} title="ระบบใช้ข้อมูลจากไฟล์นี้แสดงผลอยู่">
                                                <CheckCircle2 className={fileManagerPageStyles.iconXs} /> ปัจจุบัน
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
                                        title="เปิดดูข้อมูลในไฟล์แบบ Excel"
                                    >
                                        <Eye className={fileManagerPageStyles.iconSm} /> ดูข้อมูล
                                    </button>

                                    <button
                                        className={`${fileManagerPageStyles.filemanagerBtn} ${fileManagerPageStyles.filemanagerBtnLatest}`}
                                        onClick={() => handleDownload(file, "working")}
                                        title="ดาวน์โหลดไฟล์ (เวอร์ชันล่าสุดที่อัปเดตในระบบแล้ว)"
                                    >
                                        <Download className={fileManagerPageStyles.iconSm} /> ดาวน์โหลด
                                    </button>

                                    <button
                                        className={`action-button delete ${fileManagerPageStyles.filemanagerIconButton}`}
                                        onClick={() => setPendingDelete(file)}
                                        title="ลบไฟล์"
                                        aria-label="ลบไฟล์"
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
                        แสดง {filteredFiles.length} จาก {files.length} ไฟล์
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
                            <div className={`empty-state ${fileManagerPageStyles.previewGridFrame} ${fileManagerPageStyles.previewGridLoading}`}><LoadingCenter>กำลังโหลดตัวอย่างข้อมูล...</LoadingCenter></div>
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
                            {sheetLoading && <LoadingCenter>กำลังโหลด Sheet...</LoadingCenter>}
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
                                        ‹ ก่อนหน้า
                                    </button>
                                    แถว {preview.rows.length ? preview.offset + 1 : 0}–{preview.offset + preview.rows.length} จาก {preview.total_rows}
                                    <button
                                        className={fileManagerPageStyles.sheetTab}
                                        onClick={() => handlePageChange(preview.offset + preview.limit)}
                                        disabled={sheetLoading || preview.offset + preview.rows.length >= preview.total_rows}
                                    >
                                        ถัดไป ›
                                    </button>
                                </span>
                            </div>
                            </>
                        )}
                        </div>
                    </div>,
                    document.body
                )}
                <ConfirmDialog
                    open={!!pendingUpload}
                    title="ยืนยันการอัปโหลดไฟล์"
                    message="หลังอัปโหลด ระบบจะเปลี่ยนไปใช้ข้อมูลจากไฟล์นี้แสดงผลแทนไฟล์เดิมทันที"
                    confirmLabel="อัปโหลด"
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
                                    แทนที่ไฟล์ที่ใช้อยู่: <b>{activeFile.original_filename}</b>
                                </p>
                            )}
                        </div>
                    )}
                </ConfirmDialog>

                <ConfirmDialog
                    open={!!pendingDelete}
                    tone="danger"
                    title="ยืนยันการลบไฟล์"
                    message="ไฟล์จะถูกลบออกจากระบบถาวร ไม่สามารถกู้คืนได้"
                    confirmLabel="ลบไฟล์"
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
                                    ไฟล์นี้กำลังใช้แสดงข้อมูลอยู่ {nextActiveFile
                                        ? <>หลังลบ ระบบจะเปลี่ยนไปใช้ <b>{nextActiveFile.original_filename}</b> แทน</>
                                        : "หลังลบจะไม่มีข้อมูลแสดงในระบบ"}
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
