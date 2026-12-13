import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, useDeferredValue } from "react";
import useAfterDelay from "../../hooks/useAfterDelay";
import useDelayedFlag from "../../hooks/useDelayedFlag";
import { getErrorMessage, getOrderSheet, getOrderSheets, peekOrderSheet, watchOrderVersion } from "../../services/api";
import { ORDER_TYPES, getParam } from "../../utils/route";
import Dropdown from "../../components/Dropdown/Dropdown";
import { Ban, CheckSquare, ClipboardList, FileCheck, FileX, FolderUp, Info, ChevronDown, ChevronUp, ChevronsUpDown, Eye, SearchX, TriangleAlert, X } from "lucide-react";
import Highlight from "../../components/Highlight/Highlight";

import { cachedOrdersFor, extractWeekNumber, findSheetForCategory, orderState, parseDate, parseOrdersFromPreview } from "../../services/orders";
import LoadingCenter from "../../components/LoadingCenter/LoadingCenter";
import EmptyState from "../../components/EmptyState/EmptyState";
import ResetFilterButton from "../../components/ResetFilterButton/ResetFilterButton";

import dropdownStyles from "../../components/Dropdown/Dropdown.module.css";
import orderPageStyles from "./OrderPage.module.css";
import { MENU_ANIM_MS, TABLE_PAGE_SIZE as PAGE } from "../../config";
// [พื้น, ตัวอักษร, ขอบ] ผ่านตัวแปรสี เพื่อให้ธีมมืดใช้โทนที่ไม่จ้า (ดู dark.css)
const BADGE_COLORS = {
  done: ["var(--badge-done-bg, #dcfce7)", "var(--badge-done-fg, #15803d)", "var(--badge-done-bd, #4ade80)"],
  cancel: ["var(--badge-cancel-bg, #fee2e2)", "var(--badge-cancel-fg, #b91c1c)", "var(--badge-cancel-bd, #f87171)"],
  progress: ["var(--badge-progress-bg, #dbeafe)", "var(--badge-progress-fg, #1d4ed8)", "var(--badge-progress-bd, #93c5fd)"],
  pending: ["var(--badge-pending-bg, #fefce8)", "var(--badge-pending-fg, #a16207)", "var(--badge-pending-bd, #fde68a)"],
};

const NO_ROWS = { start: 0, rows: [] };
// ยาวกว่าแอนิเมชันเมนูย่อยหดใน Navbar (350ms) นิดหน่อย

const AGING_COLORS = { overdue: "var(--aging-overdue, #dc2626)", urgent: "var(--aging-urgent, #d97706)", ok: "var(--aging-ok, #059669)" };

function OrderDetailModal({ order, onClose }) {
  useEffect(() => {
    if (!order) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [order, onClose]);

  if (!order) return null;

  return (
    <div
      className={orderPageStyles.detailOverlay}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" className={orderPageStyles.detailDialog}>
        <div className={orderPageStyles.detailHeader}>
          <div className={orderPageStyles.shrinkBox}>
            <div className={orderPageStyles.detailEyebrow}>Order #{order.item}</div>
            <h2 className={orderPageStyles.detailTitle}>
              <span className={orderPageStyles.ellipsis}>PO {order.poNo}</span>
              {isUrgent(order) && (
                <span className={orderPageStyles.detailUrgent}>
                  <TriangleAlert className={orderPageStyles.iconSm} /> Urgent
                </span>
              )}
            </h2>
            <p className={orderPageStyles.detailSub}>SO {order.so}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={orderPageStyles.detailClose}>
            <X className={orderPageStyles.iconLg} />
          </button>
        </div>
        <div className={orderPageStyles.detailBody}>
          <p className={orderPageStyles.detailName}>{order.partDescription}</p>
          <dl className={orderPageStyles.detailSummary}>
            {[
              ["Status Packed", <StatusBadge key="p" value={order.statusPacked} />],
              ["Status Sent", <StatusBadge key="s" value={order.statusSent} />],
              ["Aging (days)", <span key="a" style={{ color: AGING_COLORS[order.agingLevel] }}>{agingText(order)}</span>],
              ["Q'TY", order.qty?.toLocaleString()],
              ["Target Delivery", order.targetDelivery],
              ["Order Type", order.orderType],
            ].map(([label, value]) => (
              <div key={label} className={orderPageStyles.shrinkBox}>
                <dt className={orderPageStyles.summaryLabel}>{label}</dt>
                <dd className={orderPageStyles.summaryValue}>{value || "-"}</dd>
              </div>
            ))}
          </dl>
          <h3 className={orderPageStyles.detailSectionTitle}>All Details</h3>
          <dl className={orderPageStyles.detailFields}>
            {(order.details || []).map(([label, value], i) => (
              <div key={i} className={orderPageStyles.detailRow}>
                <dt className={orderPageStyles.detailKey}>{label}</dt>
                <dd className={orderPageStyles.detailValue}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

const isUrgent = (order) => order.orderType.toLowerCase().includes("urgent");

// แท็กสถานะเป็นแท็กธรรมดา (ไม่ทำเป็นลิงก์) ตามแนว design system ทั่วไป
// ถ้ามีการกระทำต่อ (finish / cancel) ให้เป็นปุ่มไอคอนเล็กแยกอยู่ข้างแท็ก พร้อม tooltip
// onLink: ถ้ามี จะเว้นช่องไอคอนไว้ข้างแท็กทุกแถว (แท็กจึงตรงแนวเดียวกัน) และแสดงปุ่มเฉพาะ done/cancel
// Aging แสดงเป็นตัวเลขจำนวนวันอย่างเดียว: เหลือ 1 วัน = 1, วันนี้ = 0, เลยกำหนด 1 วัน = -1 (หน่วยอยู่ที่หัวคอลัมน์)
const agingText = (o) => (o.agingDays === null || o.agingDays === undefined ? o.aging : String(o.agingDays));

const LINK_ICONS = {
  packed: { done: ClipboardList, cancel: Info },
  sent: { done: FileCheck, cancel: Info },
};

function StatusBadge({ value, onLink, linkTitle, kind }) {
  if (!value) return <span style={{ color: "var(--color-slate-300)" }}>-</span>;
  const state = orderState(value);
  const [background, color, border] = BADGE_COLORS[state];
  const badge = (
    <span
      style={{
        background,
        color,
        border: `1px ${state === "done" || state === "cancel" ? "dashed" : "solid"} ${state === "done" || state === "cancel" ? "currentColor" : border}`,
        padding: "3px 0",
        borderRadius: "4px",
        fontSize: "11px",
        fontWeight: "600",
        // ทุกแท็กกว้างเท่ากัน
        display: "inline-block",
        boxSizing: "border-box",
        width: "68px",
        textAlign: "center",
        whiteSpace: "nowrap",
      }}
    >
      {value}
    </span>
  );
  const Icon = onLink ? LINK_ICONS[kind]?.[state] : null;
  if (!Icon) return badge;
  // ไอคอนลอยอยู่ขวาแท็ก (absolute) ไม่ดันความกว้างคอลัมน์ โผล่เฉพาะตอนชี้แท็ก
  return (
    <span className={orderPageStyles.statusWrap}>
      {badge}
      <span className={orderPageStyles.statusAction}>
        <button
          type="button"
          className={orderPageStyles.statusActionBtn}
          onClick={(e) => { e.stopPropagation(); onLink(state); }}
          title={linkTitle?.[state]}
          aria-label={linkTitle?.[state]}
        >
          <Icon className={orderPageStyles.statusActionIcon} />
        </button>
      </span>
    </span>
  );
}

// ค่าที่ใช้เรียงของแต่ละคอลัมน์ (null = ไม่มีค่า ไว้ท้ายเสมอ)
const dateVal = (v) => parseDate(v)?.getTime() ?? null;
const SORT_VALUE = {
  item: (o) => (Number.isFinite(Number(o.item)) && o.item !== "" ? Number(o.item) : null),
  aging: (o) => o.agingDays ?? null,
  week: (o) => extractWeekNumber(o.week) || null,
  submitDate: (o) => dateVal(o.submitDate),
  startDate: (o) => dateVal(o.startDate),
  targetDelivery: (o) => dateVal(o.targetDelivery),
};

// ตัวเลือกของ Dropdown กรองสถานะ เช่น "Packed: ทั้งหมด", "Packed: เสร็จแล้ว"
const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "done", label: "Finish" },
  { value: "cancel", label: "Cancel" },
];


const LINK_TITLES = {
  packed: { done: "Go to this order's Packing List", cancel: "View cancellation reason" },
  sent: { done: "Go to the delivery confirmation page", cancel: "View cancellation reason" },
};

// แถวที่มี Cancel (Packed หรือ Sent) = เทา เลือกไม่ได้
const isCancelled = (o) => orderState(o.statusPacked) === "cancel" || orderState(o.statusSent) === "cancel";

const OrderRow = memo(function OrderRow({ order, idx, checked, isJobDoor, onOpen, onStatusLink, q }) {
  // ส่วนที่ตรงกับคำค้น = ไฮไลต์เหลือง
  const H = (v) => <Highlight text={v} q={q} />;
  return (
                    <tr data-idx={idx} data-cancelled={isCancelled(order) || undefined} className={`${orderPageStyles.orderRow} ${isCancelled(order) ? orderPageStyles.rowCancelled : ""} ${checked ? orderPageStyles.rowPicked : ""}`} onDoubleClick={() => onOpen(order)}>
                      <td className={orderPageStyles.orderDetailCol}>
                        <span className={orderPageStyles.detailSlot}>
                        {/* ช่องติ๊กกับปุ่มดูรายละเอียดมีอยู่ตลอด สลับการแสดงด้วย CSS (class selecting บนกรอบตาราง)
                            กดปุ่ม Select แล้วไม่ต้องวาดแถวใหม่ทั้งตาราง จึงไม่ต้องขึ้นโหลด */}
                        {isCancelled(order) ? (
                          // ยกเลิกแล้ว = เลือกไม่ได้: แสดงไอคอนห้ามแทนช่องติ๊ก
                          <Ban className={`${orderPageStyles.rowCheck} ${orderPageStyles.rowBan}`} aria-label="Cancelled, can't be selected" />
                        ) : (
                          <input type="checkbox" className={orderPageStyles.rowCheck} checked={checked} readOnly aria-label="Select row" />
                        )}
                        <button
                          type="button"
                          onClick={() => onOpen(order)}
                          title="View details"
                          aria-label="View details"
                          className={`${orderPageStyles.orderDetailBtn} ${orderPageStyles.rowDetailIcon}`}
                        >
                          <Eye className={orderPageStyles.icon} />
                        </button>
                        </span>
                      </td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-400)" }}>{H(order.item)}</td>
                      <td className={`col-key ${orderPageStyles.colPo}`} style={{ fontWeight: 600 }}>
                        <span className={orderPageStyles.orderPo}>
                          <span className={orderPageStyles.orderDotSlot}>
                            {isUrgent(order) && <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Urgent" title="Urgent" />}
                          </span>
                          <span>{H(order.poNo)}</span>
                        </span>
                      </td>
                      <td className={`col-key ${orderPageStyles.colSo}`} style={{ textAlign: "center", fontFamily: "monospace" }}>
                        {/* SO ไม่ใช่เลข 10 หลัก (เช่น "รอ SCM ทำราคา") = ตัวแดง แบบเดียวกับหน้า Packing */}
                        {order.so && order.so !== "-" && !/^\d{10}$/.test(order.so)
                          ? <span className={orderPageStyles.soWarn} title="This SO doesn't look like a valid SO number. Check the Excel file.">{H(order.so)}</span>
                          : H(order.so)}
                      </td>
                      <td style={{ textAlign: "center" }}><StatusBadge value={order.statusPacked} onLink={(st) => onStatusLink(order, "packed", st)} linkTitle={LINK_TITLES.packed} kind="packed" /></td>
                      <td style={{ textAlign: "center" }}><StatusBadge value={order.statusSent} onLink={(st) => onStatusLink(order, "sent", st)} linkTitle={LINK_TITLES.sent} kind="sent" /></td>
                      <td style={{ textAlign: "center" }}>
                        {order.agingLevel === "muted" || order.aging === "-" ? (
                          <span className={orderPageStyles.dash}>-</span>
                        ) : (
                          <span style={{ fontWeight: 600, color: AGING_COLORS[order.agingLevel] || "var(--color-slate-700)" }}>{agingText(order)}</span>
                        )}
                      </td>
                      <td title={order.partDescription} style={{ maxWidth: "300px", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {H(order.partDescription)}
                      </td>
                      <td className={`col-key ${orderPageStyles.colQty}`} style={{ textAlign: "right", fontWeight: 600 }}>{order.qty?.toLocaleString()}</td>
                      <td style={{ fontFamily: "monospace", color: "var(--color-slate-500)" }}>{H(order.haierPartNo)}</td>
                      <td style={{ fontFamily: "monospace", color: "var(--color-slate-500)" }}>{H(order.customerPartNo)}</td>
                      {isJobDoor && (
                        <td style={{ textAlign: "center", fontFamily: "monospace" }}>{order.jobNo ? H(order.jobNo) : "-"}</td>
                      )}
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)", fontWeight: 600 }}>{H(order.week)}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)", fontWeight: 600 }}>
                        {order.submitDate === "-" ? <span className={orderPageStyles.dash}>-</span> : order.submitDate}
                      </td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{H(order.startDate)}</td>
                      <td className={`col-key ${orderPageStyles.colTarget}`} style={{ textAlign: "center", fontWeight: 600 }}>{H(order.targetDelivery)}</td>
                      <td style={{ color: "var(--color-slate-500)", maxWidth: "330px", overflow: "hidden", textOverflow: "ellipsis" }}>{H(order.customer)}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{H(order.customerId)}</td>
                      <td style={{ textAlign: "center", color: "var(--color-slate-500)" }}>{H(order.orderReceived)}</td>
                    </tr>
  );
});

function OrderPage({ onNavigate }) {
  const tableContainerRef = useRef(null);

  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchOrder, setSearchOrder] = useState("");
  const deferredSearch = useDeferredValue(searchOrder);
  const [selectedWeek, setSelectedWeek] = useState("");
  const [urgentOnly, setUrgentOnly] = useState(false);
  // ตัวกรองสถานะ: "all" หรือ done | progress | pending | cancel
  const [packedFilter, setPackedFilter] = useState("all");
  const [sentFilter, setSentFilter] = useState("all");
  const lastPicked = useRef(null);
  const shiftHeld = useRef(false);
  useEffect(() => {
    const sync = (e) => { shiftHeld.current = e.shiftKey; };
    const clear = () => { shiftHeld.current = false; };
    window.addEventListener("keydown", sync);
    window.addEventListener("keyup", sync);
    window.addEventListener("blur", clear);
    return () => { window.removeEventListener("keydown", sync); window.removeEventListener("keyup", sync); window.removeEventListener("blur", clear); };
  }, []);
  // อัปเดตตัวกรอง/เรียงแบบ transition: UI ตอบสนองทันที ตารางใหญ่ค่อยเรนเดอร์ตามหลัง พร้อมตัววงหมุน
  const [busy, startTransition] = useTransition();
  const actionsRef = useRef(null);
  // ตำแหน่งปุ่มให้ตรงคอลัมน์ตาราง: เลือก = ไม่เกินขอบขวา Item, Urgent = เริ่มที่ขอบซ้ายตัวเลข PO
  const [align, setAlign] = useState({ pad: 0, selectW: 118, gap: 8 });
  const [colWidths, setColWidths] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  // สถานะที่ปุ่ม/หัวตารางใช้แสดงผลทันที (ตัวตารางจริงตามหลังผ่าน transition)
  const [selectUi, setSelectUi] = useState(false);
  const [urgentUi, setUrgentUi] = useState(false);
  const [sortUi, setSortUi] = useState({ key: null, dir: "asc" });
  const [selected, setSelected] = useState(() => new Set());
  const [sort, setSort] = useState({ key: null, dir: "asc" });
  const toggleSort = (key) => {
    const next = sortUi.key !== key ? { key, dir: "asc" } : sortUi.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" };
    setSortUi(next);
    startTransition(() => setSort(next));
  };

  // ข้อมูลจริงจาก Backend
  // เคยโหลดแล้วแสดงข้อมูลที่จำไว้ทันที (ค่อยเช็กของใหม่เบื้องหลัง)
  const [orders, setOrders] = useState(() => cachedOrdersFor(orderCategory)?.orders ?? []);
  const [detailOrder, setDetailOrder] = useState(null);
  // โหมดเลือก: ดับเบิลคลิกแถวไม่เปิดรายละเอียด (อ่านจาก ref แถวจะได้ไม่ต้องวาดใหม่ตอนสลับโหมด)
  const selectModeRef = useRef(false);
  useLayoutEffect(() => { selectModeRef.current = selectMode; }, [selectMode]);
  const openDetail = useCallback((o) => { if (!selectModeRef.current) setDetailOrder(o); }, []);
  const COLS = orderCategory === "job_door" ? 20 : 19;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeSheetName, setActiveSheetName] = useState("");
  // ยังไม่มีไฟล์ Excel ในระบบ
  const [noFile, setNoFile] = useState(false);

  // ข้อมูลดิบชุดที่ตารางแสดงอยู่ตอนนี้
  const shownData = useRef(null);
  // silent = รีเฟรชเบื้องหลังเพราะมีข้อมูลใหม่: ไม่ขึ้นโหลด ไม่ล้างตาราง ไม่รีเซ็ต Week ที่ผู้ใช้เลือกไว้
  const fetchRealOrders = async (category, silent = false) => {
    try {
      if (!silent) {
        // เช็กข้อมูลที่จำไว้ของหมวดนี้ทุกครั้งที่สลับหมวด
        // มี = แสดงทันที แล้วเช็กของใหม่เบื้องหลัง / ไม่มี = ขึ้นหน้าโหลด
        const cached = cachedOrdersFor(category);
        if (cached) {
          setOrders(cached.orders);
          setActiveSheetName(cached.sheet);
          shownData.current = peekOrderSheet(cached.sheet);
        } else {
          shownData.current = null;
          setOrders([]);
          setLoading(true);
        }
      }
      setError("");
      setNoFile(false);

      // 1. ชีตที่มีข้อมูลในระบบ (DB) ว่าง = ยังไม่เคยนำเข้าไฟล์
      const { sheets, version } = await getOrderSheets();
      if (!Array.isArray(sheets) || sheets.length === 0) {
        setNoFile(true);
        setOrders([]);
        shownData.current = null;
        return;
      }

      // 2. เลือกชีตของหมวดนี้
      const targetSheet = findSheetForCategory(sheets, category);
      setActiveSheetName(targetSheet || "");

      // 3. ดึงข้อมูลปัจจุบันทั้งหมดของชีตนั้น (สูงสุด 10,000 แถว เพื่อให้ครอบคลุมทุก Week)
      const sheetData = await getOrderSheet(targetSheet, 0, 10000, version);

      // 4. แปลงข้อมูลแถวลงตาราง
      // ข้อมูลชุดเดิมกับที่แสดงอยู่ (version ไม่เปลี่ยน) ไม่ต้องวาดตารางใหม่
      if (sheetData !== shownData.current) {
        shownData.current = sheetData;
        setOrders(parseOrdersFromPreview(sheetData));
      }

      // 5. เริ่มต้นแสดงทุกสัปดาห์ (เฉพาะตอนเปิดหน้า/สลับหมวด)
      if (!silent) setSelectedWeek("all");
    } catch (err) {
      console.error("Error fetching real orders:", err);
      // รีเฟรชเบื้องหลังพลาด = เก็บตารางเดิมไว้ รอบหน้าค่อยลองใหม่
      if (silent) return;
      setError(getErrorMessage(err, "Couldn't load order data"));
      setOrders([]);
      shownData.current = null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRealOrders(orderCategory);
    // มีคนนำเข้า/แพ็ค/ลบข้อมูล (version เปลี่ยน) = โหลดใหม่เบื้องหลังเอง
    return watchOrderVersion(() => fetchRealOrders(orderCategory, true));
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

  const matchedOrders = useMemo(() => {
    return orders.filter((order) => {
      // 1. กรองตาม Week ที่เลือก
      if (selectedWeek && selectedWeek !== "all") {
        const orderWeekNum = extractWeekNumber(order.week);
        const selectedWeekNum = extractWeekNumber(selectedWeek);
        if (orderWeekNum !== selectedWeekNum) return false;
      }

      // 2. กรองตามสถานะ Packed / Sent
      if (packedFilter !== "all" && orderState(order.statusPacked) !== packedFilter) return false;
      if (sentFilter !== "all" && orderState(order.statusSent) !== sentFilter) return false;

      // 3. กรองตามคำค้นหา
      const q =searchOrder.toLowerCase().trim();
      if (!q) return true;

      return (
        String(order.item || "").toLowerCase().includes(q) ||
        String(order.statusSent || "").toLowerCase().includes(q) ||
        String(order.statusPacked || "").toLowerCase().includes(q) ||
        String(order.customerId || "").toLowerCase().includes(q) ||
        String(order.customer || "").toLowerCase().includes(q) ||
        String(order.poNo || "").toLowerCase().includes(q) ||
        String(order.orderType || "").toLowerCase().includes(q) ||
        String(order.orderReceived || "").toLowerCase().includes(q) ||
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
  }, [orders, selectedWeek, deferredSearch, packedFilter, sentFilter]);

  // ปุ่ม Urgent: นับงานด่วนorders by week/คำค้นที่เลือก กดเพื่อดูเฉพาะงานด่วน
  const urgentOrders = useMemo(() => matchedOrders.filter(isUrgent), [matchedOrders]);
  // แบ่งหน้าแบบหน้า Preview ไฟล์: แสดงทีละ PAGE แถว ตารางใหญ่จึงเลื่อนลื่น
  const [pageStart, setPageStart] = useState(0);
  const baseOrders = urgentOnly ? urgentOrders : matchedOrders;
  const filteredOrders = useMemo(() => {
    if (!sort.key) return baseOrders;
    const m = sort.dir === "asc" ? 1 : -1;
    const val = SORT_VALUE[sort.key];
    return [...baseOrders].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return m * (x - y);
    });
  }, [baseOrders, sort]);
  // ชุดข้อมูลเปลี่ยน (กรอง/เรียง) → เริ่มแสดงจากชุดแรกและเลื่อนกลับบนสุด
  useEffect(() => {
    setPageStart(0);
    setPageWidths(null);
    if (tableContainerRef.current) tableContainerRef.current.scrollTop = 0;
  }, [filteredOrders]);
  // เปลี่ยนหน้า: ล็อกความกว้างคอลัมน์ตามหน้าปัจจุบัน ตารางไม่ขยับ เปลี่ยนแค่ข้อมูล
  // แถวชุดเดิมโชว์ไว้ระหว่างวาดชุดใหม่ (useDeferredValue) นานเกิน 300ms ค่อยขึ้นโหลด
  const [pageWidths, setPageWidths] = useState(null);
  const goPage = (start) => {
    if (!pageWidths) setPageWidths(Array.from(tableContainerRef.current?.querySelectorAll("thead th") || [], (th) => th.getBoundingClientRect().width));
    if (tableContainerRef.current) tableContainerRef.current.scrollTop = 0;
    setPageStart(start);
  };
  const lockWidths = urgentOnly && colWidths ? colWidths : pageWidths;

  // รีเซ็ตตัวกรอง/การเรียงทั้งหมดกลับค่าเริ่มต้น (ทุกสัปดาห์, ไม่กรองสถานะ, ไม่เรียง, ไม่ดูเฉพาะ Urgent)
  const filtersDirty = !!searchOrder || (selectedWeek && selectedWeek !== "all") || packedFilter !== "all" || sentFilter !== "all" || urgentUi || !!sortUi.key;
  const resetFilters = () => {
    setSearchOrder("");
    setUrgentUi(false);
    setSortUi({ key: null, dir: "asc" });
    startTransition(() => {
      setSelectedWeek("all");
      setPackedFilter("all");
      setSentFilter("all");
      setUrgentOnly(false);
      setSort({ key: null, dir: "asc" });
    });
  };

  // ไม่มีรายการให้เลือก/กรอง (กำลังโหลด, โหลดไม่ได้, ยังไม่มีไฟล์) → ปิดปุ่ม Select / Urgent
  const noOrders = loading || !!error || noFile || orders.length === 0;
  // กรองแล้วไม่เหลือรายการที่เลือกได้ / ไม่มีงานด่วน → ปิดปุ่ม (ถ้าเปิดค้างอยู่ ยังกดปิดได้)
  // แถวของหน้านี้ วาดแบบไม่บล็อกหน้าจอ (React แบ่งงานเป็นช่วงสั้น ๆ ระหว่างนั้นเมนู/แอนิเมชันยังลื่น)
  // แล้วแสดงทีเดียวครบทุกแถว ตารางไม่เด้ง / ตอนเปิดหน้าเริ่มจากว่างก่อน หน้าโผล่ทันที
  const pageRows = useMemo(
    () => ({ start: pageStart, rows: filteredOrders.slice(pageStart, pageStart + PAGE) }),
    [filteredOrders, pageStart],
  );
  // เลขแถว (start) มากับชุดแถวเดียวกัน ไม่คลาดกันระหว่างรอวาด
  // เปิดหน้า: รอเมนูย่อยหดเสร็จก่อนค่อยวาดแถว (เมนูลื่น) หลังจากนั้นวาดตามปกติ
  const afterMenuAnim = useAfterDelay(MENU_ANIM_MS);
  const shownPage = useDeferredValue(afterMenuAnim ? pageRows : NO_ROWS, NO_ROWS);
  const { start: shownStart, rows: shownRows } = shownPage;
  // ยังวาดชุดใหม่ไม่เสร็จ (ระหว่างนี้แถวชุดเดิมยังโชว์อยู่) / เกิน 300ms ค่อยขึ้นโหลด เร็วกว่านั้นสลับเลย
  const pageStale = afterMenuAnim && shownPage !== pageRows;
  const showBusy = useDelayedFlag(busy || pageStale, 300);

  const selectOff = !selectUi && (noOrders || !filteredOrders.some((o) => !isCancelled(o)));
  const urgentOff = !urgentUi && (noOrders || urgentOrders.length === 0);

  // หัวคอลัมน์ที่กดเรียงได้ (น้อย→มาก, มาก→น้อย, ยกเลิก)
  const sortTh = (key, label, extra = {}) => {
    const active = sortUi.key === key;
    const Icon = !active ? ChevronsUpDown : sortUi.dir === "asc" ? ChevronUp : ChevronDown;
    return (
      <th
        style={{ textAlign: "center", ...extra.style }}
        className={extra.className}
        aria-sort={active ? (sortUi.dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button type="button" className={`${orderPageStyles.sortBtn} ${active ? orderPageStyles.sortBtnOn : ""}`} onClick={() => toggleSort(key)} title="Sort">
          {label}
          <Icon className={orderPageStyles.sortIcon} />
        </button>
      </th>
    );
  };

  // Shift+คลิก = เลือก/ยกเลิกคลุมช่วงจากแถวที่คลิกล่าสุด
  const pickRow = (idx, shift) => {
    const order = filteredOrders[idx];
    if (isCancelled(order)) return;
    const on = !selected.has(order);
    // คำนวณช่วงก่อน setSelected (ตัวอัปเดตรันทีหลัง ตอนนั้น lastPicked ถูกเขียนทับแล้ว)
    const [a, b] = shift && lastPicked.current !== null ? [lastPicked.current, idx].sort((x, y) => x - y) : [idx, idx];
    const range = filteredOrders.slice(a, b + 1).filter((o) => !isCancelled(o));
    setSelected((prev) => {
      const next = new Set(prev);
      range.forEach((o) => (on ? next.add(o) : next.delete(o)));
      return next;
    });
    lastPicked.current = idx;
  };
  // ส่งให้แถวแบบอ้างอิงคงที่ เพื่อให้ memo ของแถวไม่หลุดทุกครั้งที่เลือก
  // ลิงก์จากแท็กสถานะ: เตรียมจุดเชื่อมไว้ก่อน ยังไม่นำทาง/ไม่เปิด popup จริง
  // (packed+done → Packing List, sent+done → หน้าคำยืนยัน, cancel → popup เหตุผล)
  // Finish ของ Packed: ไปหน้า Packing แล้วเปิดใบ PL ที่รายการนี้อยู่
  const handleStatusLink = useCallback((order, kind, state) => {
    if (kind !== "packed" || state !== "done" || !onNavigate) return;
    const type = orderCategory === "job_door" ? "door" : "spare";
    onNavigate("packing", `?type=${type}&item=${encodeURIComponent(order.item)}`);
  }, [onNavigate, orderCategory]);
  const pickRowRef = useRef(pickRow);
  pickRowRef.current = pickRow;
  const stablePick = useCallback((i, shift) => pickRowRef.current(i, shift || shiftHeld.current), []);

  // ดู Urgent: ล็อกความกว้างหัวคอลัมน์ทุกอันตามที่วัดไว้ตอนกด (border-box + min-width) คอลัมน์ไม่ขยับเมื่อเหลือแถวน้อยลง
  useLayoutEffect(() => {
    const ths = tableContainerRef.current?.querySelectorAll("thead th");
    if (!ths) return;
    ths.forEach((th, i) => {
      if (lockWidths && lockWidths[i]) {
        if (th.dataset.w === undefined) th.dataset.w = th.style.width || "-";
        th.style.boxSizing = "border-box";
        th.style.width = `${lockWidths[i]}px`;
        th.style.minWidth = `${lockWidths[i]}px`;
      } else if (th.dataset.w !== undefined) {
        th.style.width = th.dataset.w === "-" ? "" : th.dataset.w;
        th.style.minWidth = "";
        th.style.boxSizing = "";
        delete th.dataset.w;
      }
    });
  });

  useLayoutEffect(() => {
    const measure = () => {
      const box = actionsRef.current?.getBoundingClientRect();
      const ths = tableContainerRef.current?.querySelectorAll("thead th");
      if (!box || !ths || ths.length < 3) return;
      const t0 = ths[0].getBoundingClientRect();
      const t1 = ths[1].getBoundingClientRect();
      const poText = ths[2].querySelector("span")?.getBoundingClientRect().left ?? ths[2].getBoundingClientRect().left;
      const pad = Math.max(0, Math.round(t0.left - box.left));
      const selectW = Math.max(72, Math.round(t1.right - t0.left));
      const gap = Math.max(0, Math.round(poText - t1.right));
      setAlign((a) => (a.pad === pad && a.selectW === selectW && a.gap === gap ? a : { pad, selectW, gap }));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [loading, orders, selectedWeek, searchOrder, urgentOnly, orderCategory]);

  return (
    <div className="app-container page-fit">
      <main className="main-content fit-grow">
        <section className="file-section fit-grow">
          <div className="section-header">
            <div>
              <h1 style={{ display: "flex", alignItems: "center" }}>
                Order Table
                {selectedWeek && selectedWeek !== "all" && (
                  <span
                    style={{
                      marginLeft: "8px",
                      display: "inline-block",
                      padding: "2px 8px",
                      backgroundColor: "var(--t-eff6ff, #eff6ff)",
                      color: "var(--t-0c5ca8, #0C5CA8)",
                      borderRadius: "4px",
                      fontSize: "12px",
                      fontWeight: "600",
                    }}
                  >
                    Week {selectedWeek}
                  </span>
                )}
              </h1>
              <div ref={actionsRef} className={orderPageStyles.titleActions} style={{ paddingLeft: align.pad, gap: align.gap }}>
              <span style={{ display: "inline-flex", width: align.selectW, flexShrink: 0 }}>
              <button
                type="button"
                className={`${orderPageStyles.orderSelectButton} ${selectUi ? orderPageStyles.orderSelectButtonOn : ""}`}
                aria-pressed={selectUi}
                disabled={selectOff}
                title={selectOff ? "No orders to select" : undefined}
                style={{ width: align.selectW }}
                onClick={() => { const on = !selectUi; setSelectUi(on); setSelected(new Set()); lastPicked.current = null; setSelectMode(on); }}
              >
                <CheckSquare className={orderPageStyles.orderSelectIcon} />
                Select
                <span className={`${orderPageStyles.orderSelectCount} ${selectUi ? orderPageStyles.orderSelectCountOn : ""}`}>{selected.size.toLocaleString()}</span>
              </button>
              </span>

              <button
                type="button"
                className={`order-urgent-filter ${urgentUi ? orderPageStyles.orderUrgentFilterOn : ""}`}
                aria-pressed={urgentUi}
                disabled={urgentOff}
                title={urgentOff ? "No urgent orders" : urgentUi ? "Click to show all" : "Click to show urgent only"}
                onClick={() => {
                  // เปิด: ล็อกความกว้างคอลัมน์ตามตารางตอนนี้ไว้ ไม่ให้หดเมื่อเหลือแถวน้อยลง
                  // ปิด: ไม่ล้างค่าที่ล็อกทันที (แถวด่วนยังโชว์อยู่ระหว่างวาดชุดเต็ม ถ้าล้างตอนนี้คอลัมน์จะหดแล้วเด้ง)
                  //      lockWidths ใช้ colWidths เฉพาะตอน urgentOnly อยู่แล้ว พอชุดเต็มขึ้นก็เลิกใช้เอง
                  if (!urgentUi) setColWidths(Array.from(tableContainerRef.current?.querySelectorAll("thead th") || [], (th) => th.getBoundingClientRect().width));
                  const on = !urgentUi;
                  setUrgentUi(on);
                  startTransition(() => setUrgentOnly(on));
                }}
              >
                <TriangleAlert className={orderPageStyles.orderUrgentIcon} />
                Urgent
                <strong className={orderPageStyles.urgentCount}>{urgentOrders.length.toLocaleString()}</strong>
              </button>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "flex-end", gap: "10px", flexWrap: "wrap" }}>
              <div className={orderPageStyles.fieldCol}>
                {/* <span className={orderPageStyles.fieldCap}>Search</span> */}
                <div className={orderPageStyles.orderFlexRow}>
                  <input
                    className="search-input"
                    type="text"
                    placeholder="Search part no., SO..."
                    value={searchOrder}
                    onChange={(e) => setSearchOrder(e.target.value)}
                  />
                </div>
              </div>

              <div className={orderPageStyles.fieldCol}>
                <span className={orderPageStyles.fieldCap}>Week</span>
                <Dropdown
                  value={selectedWeek}
                  onChange={(v) => startTransition(() => setSelectedWeek(v))}
                  title="Select week"
                  className={orderPageStyles.filterMin}
                  options={[
                    { value: "all", label: <><span className={dropdownStyles.dropdownMark} />All Weeks</> },
                    // จุดสีเขียวหน้าสุด = สัปดาห์ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
                    ...availableWeeks.map((item, idx) => ({
                      value: item.week,
                      label: <><span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? "Latest week" : undefined} />{item.week} · {item.count.toLocaleString()} items</>,
                    })),
                  ]}
                />
              </div>

              {[["Packed", packedFilter, setPackedFilter], ["Sent", sentFilter, setSentFilter]].map(([name, value, setter]) => (
                <div key={name} className={orderPageStyles.fieldCol}>
                  <span className={orderPageStyles.fieldCap}>{name}</span>
                  <Dropdown
                    value={value}
                    onChange={(v) => startTransition(() => setter(v))}
                    title={`Filter by Status ${name}`}
                    className={orderPageStyles.filterStatus}
                    menuMinWidth={104}
                    options={STATUS_FILTER_OPTIONS}
                  />
                </div>
              ))}

              <ResetFilterButton onClick={resetFilters} active={filtersDirty} />
            </div>
          </div>

          <OrderDetailModal order={detailOrder} onClose={() => setDetailOrder(null)} />
          <div className={`table-card ${urgentOnly ? orderPageStyles.urgentView : ""}`} style={{ position: "relative" }}>
          {showBusy && <LoadingCenter>Updating...</LoadingCenter>}
          <div ref={tableContainerRef} className={`order-table-container ${selectMode ? orderPageStyles.selecting : ""}`} style={{ ...(selectMode ? { userSelect: "none" } : null), ...(showBusy ? { pointerEvents: "none" } : null) }}>
            <table
              className="order-table"
              style={lockWidths
                ? { width: lockWidths.reduce((x, y) => x + y, 0), tableLayout: "fixed", borderCollapse: "collapse" }
                : { width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}
            >
              <thead>
                <tr>
                  <th className={orderPageStyles.orderDetailCol} aria-label="Details" />
                  {sortTh("item", "Item")}
                  <th className="col-key" style={{ minWidth: "130px" }}>
                    <span className={orderPageStyles.orderDotSlot} />PO. NO
                  </th>
                  <th className="col-key" style={{ textAlign: "center" }}>SO</th>
                  <th style={{ textAlign: "center" }}>Status Packed</th>
                  <th style={{ textAlign: "center" }}>Status Sent</th>
                  {sortTh("aging", "Aging (days)")}
                  <th style={{ width: "300px", maxWidth: "300px" }}>Part Description</th>
                  <th className="col-key" style={{ textAlign: "right" }}>Q'TY</th>
                  <th>Haier Part No.</th>
                  <th>Customer Part No.</th>
                  {orderCategory === "job_door" && <th style={{ textAlign: "center" }}>Job no.</th>}
                  {sortTh("week", "Week")}
                  {sortTh("submitDate", "Submit Date")}
                  {sortTh("startDate", "Start Date")}
                  {sortTh("targetDelivery", "Target Delivery", { className: "col-key" })}
                  <th>Customer</th>
                  <th style={{ textAlign: "center" }}>Customer ID</th>
                  <th style={{ textAlign: "center" }}>Order Received / Type</th>
                </tr>
              </thead>

              <tbody
                onClick={(e) => {
                  // โหมดเลือก: คลิกที่แถว/ช่องติ๊ก (Shift+คลิก = เลือกทั้งช่วง) อ่านค่า Shift จาก click จริง
                  if (!selectMode) return;
                  const tr = e.target.closest("tr[data-idx]");
                  if (tr) pickRow(Number(tr.dataset.idx), e.shiftKey || shiftHeld.current);
                }}
              >
                {/* มีข้อมูลแล้วแต่แถวยังวาดไม่เสร็จ (ตอนเปิดหน้า) = โชว์โหลดหมุนแทนตารางว่าง */}
                {loading || (filteredOrders.length > 0 && shownRows.length === 0) ? (
                  <tr>
                    <td colSpan={COLS} className="empty-state" style={{ padding: "32px 12px" }}>
                      <LoadingCenter>Loading orders...</LoadingCenter>
                    </td>
                  </tr>
                ) : noFile || error || filteredOrders.length === 0 ? (
                  // ข้อความจริงอยู่ใน overlay ด้านล่าง (กลางพื้นที่ที่มองเห็น) แถวนี้แค่กันความสูง
                  <tr className={orderPageStyles.emptyRow}>
                    <td colSpan={COLS} />
                  </tr>
                ) : (
                  shownRows.map((order, i) => (
                    <OrderRow
                      key={`${order.item}-${shownStart + i}`}
                      order={order}
                      idx={shownStart + i}
                      checked={selected.has(order)}
                      isJobDoor={orderCategory === "job_door"}
                      onOpen={openDetail}
                      onStatusLink={handleStatusLink}
                      q={deferredSearch}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!loading && (noFile || error || filteredOrders.length === 0) && (
            <div className={`${orderPageStyles.emptyOverlay} ${error ? orderPageStyles.emptyOverlayError : ""}`}>
              {noFile ? (
                <EmptyState
                  icon={FileX}
                  title="No file uploaded yet"
                  desc="Upload an Excel file on the Files page first."
                  action={onNavigate && { label: "Go to Files", icon: FolderUp, onClick: () => onNavigate("file") }}
                />
              ) : error ? (
                <EmptyState icon={TriangleAlert} title="Couldn't load orders" desc={error} />
              ) : (
                <EmptyState icon={SearchX} title="No orders found" desc="Try a different search or filter" />
              )}
            </div>
          )}
          <div className="table-footer">
            <span>{loading || error || noFile ? "" : `${urgentOnly ? "Urgent only • " : ""}Showing ${filteredOrders.length.toLocaleString()} of ${orders.length.toLocaleString()} orders`}</span>
            {selectMode && <span className={orderPageStyles.rowSelectHint}>Tip: Shift+click to select a range</span>}
            {!loading && !error && !noFile && filteredOrders.length > PAGE && (
              <span className={orderPageStyles.pager}>
                <button type="button" onClick={() => goPage(Math.max(pageStart - PAGE, 0))} disabled={busy || pageStart === 0}>‹ Previous</button>
                Rows {(pageStart + 1).toLocaleString()}–{Math.min(pageStart + PAGE, filteredOrders.length).toLocaleString()} of {filteredOrders.length.toLocaleString()}
                <button type="button" onClick={() => goPage(pageStart + PAGE)} disabled={busy || pageStart + PAGE >= filteredOrders.length}>Next ›</button>
              </span>
            )}
          </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default OrderPage;
