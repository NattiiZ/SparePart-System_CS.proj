import { useEffect, useMemo, useState } from "react";
import { FileText, PackageCheck } from "lucide-react";
import { getErrorMessage, getFiles, getFilePreview, getPackingRecord, getPackingSummaries } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";
import {
  extractWeekNumber,
  findSheetForCategory,
  getMaxWeekFromOrders,
  orderState,
  parseOrdersFromPreview,
  sheetCache,
} from "../services/orders";
import { formatEditorLabel } from "../services/packingStorage";
import Dropdown from "./Dropdown";
import LoadingCenter from "./LoadingCenter";
import ResetFilterButton from "./ResetFilterButton";
import PackingListModal from "./PackingListModal";
import PackingWorkstation from "./PackingWorkstation";

import dropdownStyles from "../styles/Dropdown.module.css";
import packingPageStyles from "../styles/PackingPage.module.css";
// รวมรายการอะไหล่เป็นกลุ่มตามใบสั่งซื้อ (1 แถว = 1 ลูกค้า / 1 SO / 1 PO ในสัปดาห์นั้น)
function groupOrdersForPacking(ordersList) {
  const map = new Map();
  
  ordersList.forEach((row) => {
    const weekNum = extractWeekNumber(row.week);
    const weekLabel = weekNum > 0 ? `W${String(weekNum).padStart(2, "0")}` : String(row.week || "-").trim();
    const customer = String(row.customer || "-").trim() || "-";
    const poNo = String(row.poNo || "-").trim() || "-";
    const so = String(row.so || "-").trim() || "-";
    const key = `${weekLabel}__${poNo}__${so}__${customer}`;
    

    if (!map.has(key)) {
      map.set(key, {
        key,
        customer,
        poNo,
        so,
        week: weekLabel,
        weekNum,
        items: [],
      });
    }
    map.get(key).items.push(row);
  });

  return Array.from(map.values()).map((group) => {
    let done = 0;
    let progress = 0;
    let cancel = 0;
    let totalQty = 0;
    let urgentItem = null;

    group.items.forEach((item) => {
      const st = orderState(item.statusPacked || item.status);
      if (st === "done") done += 1;
      else if (st === "progress") progress += 1;
      else if (st === "cancel") cancel += 1;

      if (st !== "cancel") {
        totalQty += Number(item.qty) || 0;
      }

      // หา Aging ที่เร่งด่วนที่สุดในใบสั่งซื้อนี้ (เฉพาะงานที่ยังไม่เสร็จ/ไม่ยกเลิก)
      if (st !== "done" && st !== "cancel" && item.agingDays !== null && item.agingDays !== undefined) {
        if (!urgentItem || item.agingDays < urgentItem.agingDays) {
          urgentItem = item;
        }
      }
    });

    const total = group.items.length;
    const active = total - cancel;

    let statusLabel = "Pending";
    let statusTone = "pending";
    if (active === 0) {
      statusLabel = "Cancelled";
      statusTone = "cancel";
    } else if (done === active) {
      statusLabel = "Completed";
      statusTone = "done";
    } else if (done > 0 || progress > 0) {
      statusLabel = `In Progress (${done}/${active})`;
      statusTone = "progress";
    }

    return {
      ...group,
      itemCount: total,
      activeCount: active,
      doneCount: done,
      totalQty,
      aging: urgentItem ? urgentItem.aging : "-",
      agingLevel: urgentItem ? urgentItem.agingLevel : "muted",
      agingDays: urgentItem ? urgentItem.agingDays : null,
      statusLabel,
      statusTone,
    };
  });
}

export default function PackingPage({ currentUser }) {
  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchText, setSearchText] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("");
  const [defaultWeek, setDefaultWeek] = useState("all"); // สัปดาห์เริ่มต้นหลังโหลด (ล่าสุด) ใช้ตอนรีเซ็ต

  // ข้อมูลจริงจาก Backend (เหมือนหน้า Orders)
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [previewPacking, setPreviewPacking] = useState(null); // { group, boxes, savedAt, updatedBy }
  const [fileInfo, setFileInfo] = useState({ id: null, sheet: "" });
  const [packingMap, setPackingMap] = useState({}); // key -> สรุปสถานะ (draft/confirmed) จากฐานข้อมูล
  const [packingError, setPackingError] = useState("");
  

  const refreshPacking = async () => {
    try {
      const list = await getPackingSummaries();
      setPackingMap(Object.fromEntries(list.map((r) => [r.key, r])));
      setPackingError("");
    } catch (err) {
      setPackingError(getErrorMessage(err, "Failed to load Packing List status"));
    }
  };

  const handleOpenSavedPackingList = async (group) => {
    let rec = null;
    try {
      rec = await getPackingRecord(group.key);
    } catch (err) {
      setPackingError(getErrorMessage(err, "Failed to open Packing List"));
    }
    if (!rec) return;
    setPreviewPacking({
      group,
      boxes: rec.boxes,
      savedAt: rec.confirmedAt || rec.savedAt,
      updatedBy: rec.updatedBy || null,
    });
  };

  const fetchRealOrders = async (category) => {
    try {
      setLoading(true);
      setError("");

      // 1. ดึงรายการไฟล์ทั้งหมดจาก Backend
      const fileList = await getFiles();
      if (!Array.isArray(fileList) || fileList.length === 0) {
        setError("No Excel file found in the system. Please upload a file on the Files page first.");
        setOrders([]);
        return;
      }

      // 2. ใช้ไฟล์ล่าสุดในระบบ
      const latestFile = fileList[0];

      // 3. ขอรายชื่อ Sheet ทั้งหมดของไฟล์ล่าสุด (ใช้ cache ร่วมกับหน้า Orders)
      let sheets = sheetCache.get(latestFile.id);
      if (!sheets) {
        const info = await getFilePreview(latestFile.id, null, 0, 1);
        sheets = info.sheets;
        sheetCache.set(latestFile.id, sheets);
      }
      const targetSheet = findSheetForCategory(sheets, category);
      setFileInfo({ id: latestFile.id, sheet: targetSheet || "" });

      // 4. ดึงข้อมูลจริงทั้งหมดจากไฟล์ล่าสุด
      const sheetData = await getFilePreview(latestFile.id, targetSheet, 0, 10000);
      const parsed = parseOrdersFromPreview(sheetData);
      setOrders(parsed);

      // 5. ตั้งค่าเริ่มต้นตัวกรองให้เป็นสัปดาห์ล่าสุด (Max Week) โดยอัตโนมัติ
      const maxWeek = getMaxWeekFromOrders(parsed);
      const initialWeek = maxWeek > 0 ? `W${String(maxWeek).padStart(2, "0")}` : "all";
      setDefaultWeek(initialWeek);
      setSelectedWeek(initialWeek);
    } catch (err) {
      console.error("Error fetching packing orders:", err);
      setError(getErrorMessage(err, "Unable to load packing data"));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRealOrders(orderCategory);
    refreshPacking();
  }, [orderCategory]);

  // รวมรายการเป็น 1 แถวต่อ 1 ใบสั่งซื้อ (ลูกค้า + PO)
  const groupedOrders = useMemo(() => groupOrdersForPacking(orders), [orders]);

  const canPack = currentUser?.role !== "sales";
  const canPrice = ["superadmin", "admin", "sales"].includes(currentUser?.role);

  // รายการ Week ทั้งหมดที่มีในไฟล์ เรียงจากสัปดาห์ล่าสุด (มากไปน้อย)
  const availableWeeks = useMemo(() => {
    const weekMap = new Map();
    groupedOrders.forEach((group) => {
      if (group.weekNum > 0) {
        weekMap.set(group.week, (weekMap.get(group.week) || 0) + 1);
      }
    });

    return Array.from(weekMap.entries())
      .sort((a, b) => extractWeekNumber(b[0]) - extractWeekNumber(a[0]))
      .map(([week, count]) => ({ week, count }));
  }, [groupedOrders]);

  // กรองตาม Week และคำค้นหา
  const filteredGroups = useMemo(() => {
    return groupedOrders.filter((group) => {
      if (selectedWeek && selectedWeek !== "all") {
        if (group.weekNum !== extractWeekNumber(selectedWeek)) return false;
      }

      const q = searchText.toLowerCase().trim();
      if (!q) return true;

      return (
        String(group.customer || "").toLowerCase().includes(q) ||
        String(group.poNo || "").toLowerCase().includes(q) ||
        String(group.so || "").toLowerCase().includes(q) ||
        String(group.week || "").toLowerCase().includes(q) ||
        String(group.statusLabel || "").toLowerCase().includes(q) ||
        String(group.aging || "").toLowerCase().includes(q)
      );
    });
  }, [groupedOrders, selectedWeek, searchText]);

  const categoryBadge = (
    <span
      className={packingPageStyles.badge}
    >
      {orderCategory === "job_door" ? "Door Foam" : "Spare Part"}
    </span>
  );

  return (
    <div className="app-container page-fit">
      <main className="main-content fit-grow">
        {!selectedGroup ? (
          /* ============================================================== */
          /* 1. หน้ารายการ Packing (รูปทรงเหมือนหน้า Order — รวมตามใบสั่งซื้อ) */
          /* ============================================================== */
          <>
            <header className="topbar">
              <div>
                <h1 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                  <span>Packing</span>
                  {categoryBadge}
                </h1>
                {/* <p>
                  Select {orderCategory === "job_door" ? "Door Foam" : "Spare Part"} purchase order to open the packing screen
                  {activeSheetName ? ` • Sheet: ${activeSheetName}` : ""}
                </p> */}
              </div>
            </header>

            <section className="file-section fit-grow">
              <div className="section-header">
                <div>
                  <h1 style={{ display: "flex", alignItems: "center" }}>
                    Packing Table
                    {selectedWeek && selectedWeek !== "all" && (
                      <span
                        style={{
                          marginLeft: "8px",
                          display: "inline-block",
                          padding: "2px 8px",
                          backgroundColor: "var(--t-eff6ff, #eff6ff)",
                          color: "var(--t-0c5ca8, #0C5CA8)",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: "600",
                        }}
                      >
                        Week {selectedWeek}
                      </span>
                    )}
                  </h1>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  {/* ช่องค้นหา */}
                  <div className={packingPageStyles.packingFileSearch}>
                    <input
                      className="search-input"
                      type="text"
                      placeholder="Search customer, PO, SO..."
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                  </div>

                  {/* Dropdown ตัวกรองเลือก Week (เหมือนหน้า Orders) */}
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <Dropdown
                      value={selectedWeek}
                      onChange={setSelectedWeek}
                      title="Select week"
                      className={packingPageStyles.filterMin}
                      options={[
                        { value: "all", label: <><span className={dropdownStyles.dropdownMark} />All Weeks</> },
                        ...availableWeeks.map((item, idx) => ({
                          value: item.week,
                          label: (
                            <>
                              <span
                                className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`}
                                title={idx === 0 ? "Latest week" : undefined}
                              />
                              {item.week} · {item.count.toLocaleString()} orders
                            </>
                          ),
                        })),
                      ]}
                    />
                  </div>

                  <ResetFilterButton
                    active={!!searchText || selectedWeek !== defaultWeek}
                    onClick={() => { setSearchText(""); setSelectedWeek(defaultWeek); }}
                    title="Reset filters"
                  />
                </div>
              </div>

              <div className="table-card">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th style={{ minWidth: "300px", padding: "12px 16px" }}>Customer</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Part</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Q'TY</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Week</th>
                      <th style={{ textAlign: "center", minWidth: "130px", padding: "12px 16px" }}>Aging</th>
                      <th style={{ textAlign: "center", minWidth: "160px", padding: "12px 16px" }}>Status Packed</th>
                      <th style={{ textAlign: "center", minWidth: "120px", padding: "12px 16px" }}>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="empty-state" style={{ padding: "32px 12px" }}>
                          <LoadingCenter>Loading data from file...</LoadingCenter>
                        </td>
                      </tr>
                    ) : error ? (
                      <tr>
                        <td colSpan={7} className="empty-state" style={{ color: "var(--t-ef4444, #ef4444)" }}>
                          {error}
                        </td>
                      </tr>
                    ) : filteredGroups.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="empty-state">
                          No purchase orders match your search criteria
                        </td>
                      </tr>
                    ) : (
                      filteredGroups.map((group) => (
                        <tr key={group.key} className={packingPageStyles.packingRow}>
                          {/* ชื่อผู้สั่ง + รายละเอียดใบสั่งซื้อย่อย (SO + PO) */}
                          <td style={{ padding: "12px 16px" }}>
                            <div style={{ fontWeight: "600", color: "var(--t-0f172a, #0f172a)" }}>{group.poNo}</div>
                            <div style={{ fontSize: "11px", color: "var(--t-64748b, #64748b)", marginTop: "2px" }}>
                              <span style={{ color: "var(--t-0c5ca8, #0C5CA8)", fontWeight: "700", fontFamily: "monospace" }}>
                               {group.customer}
                              </span>
                            </div>
                          </td>
                          
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {group.itemCount.toLocaleString()}
                          </td>
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-64748b, #64748b)", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {group.totalQty.toLocaleString()}
                          </td>
                          {/* Week */}
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-brand, #0C5CA8)", whiteSpace: "nowrap" }}>
                            {group.week}
                          </td>

                          {/* Aging */}
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            {group.agingLevel === "muted" || group.aging === "-" ? (
                              <span style={{ color: "var(--color-slate-400)" }}>-</span>
                            ) : (
                              <span
                                style={{
                                  background:
                                    group.agingLevel === "overdue"
                                      ? "var(--t-fef2f2, #fef2f2)"
                                      : group.agingLevel === "urgent"
                                      ? "var(--t-fffbeb, #fffbeb)"
                                      : "var(--t-ecfdf5, #ecfdf5)",
                                  color:
                                    group.agingLevel === "overdue"
                                      ? "var(--t-b91c1c, #b91c1c)"
                                      : group.agingLevel === "urgent"
                                      ? "var(--t-b45309, #b45309)"
                                      : "var(--t-047857, #047857)",
                                  border: `1px solid ${
                                    group.agingLevel === "overdue"
                                      ? "var(--t-fecaca, #fecaca)"
                                      : group.agingLevel === "urgent"
                                      ? "var(--t-fde68a, #fde68a)"
                                      : "var(--t-a7f3d0, #a7f3d0)"
                                  }`,
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  fontSize: "11px",
                                  fontWeight: "600",
                                  display: "inline-block",
                                }}
                              >
                                {group.aging}
                              </span>
                            )}
                          </td>

                          {/* สถานะ */}
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            <span
                              style={{
                                background:
                                  group.statusTone === "done"
                                    ? "var(--t-ecfdf5, #ecfdf5)"
                                    : group.statusTone === "cancel"
                                    ? "var(--t-fef2f2, #fef2f2)"
                                    : group.statusTone === "progress"
                                    ? "var(--t-eff6ff, #eff6ff)"
                                    : "var(--t-fffbeb, #fffbeb)",
                                color:
                                  group.statusTone === "done"
                                    ? "var(--t-047857, #047857)"
                                    : group.statusTone === "cancel"
                                    ? "var(--t-b91c1c, #b91c1c)"
                                    : group.statusTone === "progress"
                                    ? "var(--t-1d4ed8, #1d4ed8)"
                                    : "var(--t-b45309, #b45309)",
                                border: `1px solid ${
                                  group.statusTone === "done"
                                    ? "var(--t-a7f3d0, #a7f3d0)"
                                    : group.statusTone === "cancel"
                                    ? "var(--t-fecaca, #fecaca)"
                                    : group.statusTone === "progress"
                                    ? "var(--t-bfdbfe, #bfdbfe)"
                                    : "var(--t-fde68a, #fde68a)"
                                }`,
                                padding: "3px 8px",
                                borderRadius: "6px",
                                fontSize: "11px",
                                fontWeight: "600",
                                display: "inline-block",
                              }}
                            >
                              {group.statusLabel}
                            </span>
                          </td>

                          {/* ปุ่มเข้าหน้า Pack + ดู Packing List ที่บันทึกไว้ + ชื่อผู้แก้ไขล่าสุด */}
                          <td style={{ textAlign: "center", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {(() => {
                              const savedRec = packingMap[group.key];
                              const hasSaved = Boolean(savedRec && savedRec.boxCount > 0);
                              const confirmed = savedRec?.status === "confirmed";
                              const editorLabel = formatEditorLabel(confirmed ? savedRec?.confirmedBy : savedRec?.updatedBy);
                              return (
                                <div className={packingPageStyles.stack}>
                                  <div className={packingPageStyles.inlineRow}>
                                    {canPack && (
                                    <button
                                      type="button"
                                      className={packingPageStyles.packingPackButton}
                                      onClick={() => setSelectedGroup(group)}
                                    >
                                      <PackageCheck className={packingPageStyles.iconSm} />
                                      <span>{confirmed ? "View" : "Pack"}</span>
                                    </button>                                
                                    )}
                                    {canPrice && group.statusTone === "done" && (
                                    <button
                                      type="button"
                                      className={packingPageStyles.packingListViewButton}
                                      onClick={() => {
                                       /* ใส่การทำงานของปุ่มนี้ตรงนี้ */
                                      }}
                                      >
                                     <span>Price</span>
                                      </button>
                                    )}
                                    {hasSaved && (
                                      
                                      <button
                                        type="button"
                                        className={packingPageStyles.packingListViewButton}
                                        onClick={() => handleOpenSavedPackingList(group)}
                                        title={editorLabel ? `${confirmed ? "Confirmed by" : "Last edited by"} ${editorLabel}` : "View saved Packing List"}
                                      > 
                                        <FileText className={packingPageStyles.iconSm} />
                                        <span>Packing List</span>
                                      </button>
                                    )}
                                  </div>
                                  {hasSaved && (
                                    <span className={packingPageStyles.note}>
                                      {confirmed ? "Confirmed" : "Draft"}
                                      {editorLabel ? <> by <strong className={packingPageStyles.noteStrong}>{editorLabel}</strong></> : null}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                {packingError && <span style={{ color: "var(--t-ef4444, #ef4444)" }}>{packingError}</span>}
                <span>{loading || error ? "" : `Showing ${filteredGroups.length.toLocaleString()} of ${groupedOrders.length.toLocaleString()} orders`}</span>
              </div>
              </div>
            </section>
          </>
        ) : (
          /* ============================================================== */
          /* 2. โต๊ะแพ็คสินค้า (Pending Items ฝั่งซ้าย | Carton Manager ฝั่งขวา) */
          /* ============================================================== */
          <PackingWorkstation
            group={selectedGroup}
            categoryBadge={categoryBadge}
            currentUser={currentUser}
            fileId={fileInfo.id}
            sheet={fileInfo.sheet}
            onBack={() => {
              setSelectedGroup(null);
              // หลังยืนยันค่า Finshed ในไฟล์เปลี่ยน ต้องโหลดสถานะใหม่
              fetchRealOrders(orderCategory);
              refreshPacking();
            }}
            onSaved={refreshPacking}
          />
        )}

        {/* Modal เปิดดูใบ Packing List ที่บันทึกไว้จากหน้าหลัก Packing */}
        <PackingListModal
          open={Boolean(previewPacking)}
          group={previewPacking?.group}
          boxes={previewPacking?.boxes}
          savedAt={previewPacking?.savedAt}
          updatedBy={previewPacking?.updatedBy}
          onClose={() => setPreviewPacking(null)}
        />
      </main>
    </div>
  );
}
