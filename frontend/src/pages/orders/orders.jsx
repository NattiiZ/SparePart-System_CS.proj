// หน้า Orders: ตาราง order ค้นหา กรอง เรียง และเลือกหลายแถว
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, useDeferredValue } from "react";
import useAfterDelay from "../../hooks/use-after-delay";
import useDelayedFlag from "../../hooks/use-delayed-flag";
import { getErrorMessage, getOrderSheet, getOrderSheets, peekOrderSheet, watchOrderVersion } from "../../services/api";
import { ORDER_TYPES, getParam, getSearchParam, setParams } from "../../utils/route";
import { longestTexts } from "../../utils/longest-texts";
import ColumnSizer from "../../components/column-sizer";
import Dropdown from "../../components/dropdown";
import { CheckSquare, FileX, FolderUp, ChevronDown, ChevronUp, ChevronsUpDown, SearchX, TriangleAlert } from "lucide-react";

import { cachedOrdersFor, extractWeekNumber, findSheetForCategory, orderState, parseDate, parseOrdersFromPreview } from "../../services/orders";
import LoadingCenter from "../../components/loading-center";
import EmptyState from "../../components/empty-state";
import ResetFilterButton from "../../components/reset-filter";

import dropdownStyles from "../../styles/components/dropdown.module.css";
import orderPageStyles from "../../styles/pages/orders.module.css";
import Pager from "../../components/pager";
import OrderDetailModal from "./orders-detail";
import OrderRow from "./orders-row";
import { openPackingList } from "../packing/open-packing-list";
import { subKeyOf } from "../packing/packing-groups";
import { agingText, isCancelled, isUrgent } from "./orders-display";
import { ORDER_FIRST_COL, ORDER_SELECT_ENABLED, canOpenMenu, MENU_ANIM_MS, TABLE_PAGE_SIZE as PAGE } from "../../config";

// ---------- ค่าคงที่ของหน้า ----------
const NO_ROWS = { start: 0, rows: [] };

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

// คอลัมน์ที่กว้างตามข้อความ (คอลัมน์อื่นกว้างคงที่อยู่แล้ว)
const SIZED_COLUMNS = {
  item: (o) => o.item,
  po: (o) => o.poNo,
  so: (o) => o.so,
  aging: agingText,
  qty: (o) => o.qty?.toLocaleString(),
  job: (o) => o.jobNo,
  week: (o) => o.week,
  submitDate: (o) => o.submitDate,
  startDate: (o) => o.startDate,
  targetDelivery: (o) => o.targetDelivery,
  customer: (o) => o.customer,
  customerId: (o) => o.customerId,
  received: (o) => o.orderReceived,
};

// ตัวหนังสือหนาในแถว ตัวจองความกว้างก็ต้องหนาเท่ากัน
const SORT_SIZER = { aging: orderPageStyles.sizerBold, week: orderPageStyles.sizerBold, submitDate: orderPageStyles.sizerBold, targetDelivery: orderPageStyles.sizerBold };

// ตัวเลือกของ Dropdown กรองสถานะ เช่น "Packed: ทั้งหมด", "Packed: เสร็จแล้ว"
const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "done", label: "Finish" },
  { value: "cancel", label: "Cancel" },
];


function OrdersPage({ currentUser, onNavigate }) {
  const tableContainerRef = useRef(null);

  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchOrder, setSearchOrder] = useState(getSearchParam);
  // แก้คำค้นหาแล้ว เอา ?q= ออกจาก URL กด F5 จะได้ไม่กลับไปค้นหาคำเดิม
  useEffect(() => {
    if (searchOrder !== getSearchParam()) setParams({ q: null });
  }, [searchOrder]);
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
  const COLS = (orderCategory === "job_door" ? 19 : 18) + (ORDER_FIRST_COL ? 1 : 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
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

  // ความกว้างคอลัมน์มาจากข้อมูลทั้งหมด ไม่ใช่เฉพาะแถวที่แสดง ค้นหา/กรองแล้วตารางไม่ขยับ
  const columnTexts = useMemo(
    () => Object.fromEntries(Object.entries(SIZED_COLUMNS).map(([key, read]) => [key, longestTexts(orders, read)])),
    [orders],
  );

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
  useLayoutEffect(() => {
    setPageStart(0);
    if (tableContainerRef.current) tableContainerRef.current.scrollTop = 0;
  }, [filteredOrders]);
  // แถวชุดเดิมโชว์ไว้ระหว่างวาดชุดใหม่ (useDeferredValue) นานเกิน 300ms ค่อยขึ้นโหลด
  const goPage = (start) => {
    if (tableContainerRef.current) tableContainerRef.current.scrollTop = 0;
    setPageStart(start);
  };

  // รีเซ็ตตัวกรอง/การเรียงทั้งหมดกลับค่าเริ่มต้น (ทุกสัปดาห์, ไม่กรองสถานะ, ไม่เรียง, ไม่ดูเฉพาะ Urgent)
  const filtersDirty = !!searchOrder || (selectedWeek && selectedWeek !== "all") || packedFilter !== "all" || sentFilter !== "all" || urgentUi || !!sortUi.key;
  const resetFilters = () => {
    setUrgentUi(false);
    setSortUi({ key: null, dir: "asc" });
    startTransition(() => {
      setSearchOrder(""); // อยู่ใน transition เดียวกัน ข้อมูลเปลี่ยนรอบเดียว ความกว้างที่ล็อกไม่หลุด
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
        data-col={key}
        className={`${orderPageStyles.thCenter} ${extra.className || ""}`}
        aria-sort={active ? (sortUi.dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button type="button" className={`${orderPageStyles.sortBtn} ${active ? orderPageStyles.sortBtnOn : ""}`} onClick={() => toggleSort(key)} title="Sort">
          {label}
          <Icon className={orderPageStyles.sortIcon} />
        </button>
        <ColumnSizer texts={columnTexts[key]} className={SORT_SIZER[key]} />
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
  // Finish ของ Packed: เปิด popup ใบ PL ที่รายการนี้อยู่ ทับหน้า Orders
  const handleStatusLink = useCallback((order, kind, state) => {
    if (kind === "packed" && state === "done") openPackingList(subKeyOf(order));
  }, []);

  // Part Description กว้างเท่าที่เหลือ ให้คอลัมน์ Week จบพอดีขอบขวาของตาราง (จอแคบ = กว้างขั้นต่ำตาม CSS)
  useLayoutEffect(() => {
    const box = tableContainerRef.current;
    const table = box?.querySelector("table");
    const desc = table?.querySelector('th[data-col="desc"]');
    const week = table?.querySelector('th[data-col="week"]');
    if (!desc || !week) return;
    const fit = () => {
      const others = week.getBoundingClientRect().right - table.getBoundingClientRect().left - desc.getBoundingClientRect().width;
      box.style.setProperty("--desc-fit", `${Math.floor(box.clientWidth - others)}px`);
    };
    fit();
    // จอ/เมนูซ้ายเปลี่ยนขนาด หรือคอลัมน์อื่นเปลี่ยนตามข้อมูล = คำนวณใหม่
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    // ดูทุกหัวคอลัมน์ด้วย: บางคอลัมน์เปลี่ยนได้โดยที่ความกว้างรวมของตารางเท่าเดิม
    table.querySelectorAll("thead th").forEach((th) => observer.observe(th));
    return () => observer.disconnect();
  }, [orderCategory]);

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
        <section className="file-section fit-grow fit-fill">
          <div className="section-header">
            <div>
              <h1 className={orderPageStyles.pageTitle}>
                Order Table
                {selectedWeek && selectedWeek !== "all" && (
                  <span className={orderPageStyles.weekBadge}>
                    Week {selectedWeek}
                  </span>
                )}
              </h1>
              <div ref={actionsRef} className={orderPageStyles.titleActions} style={{ paddingLeft: align.pad, gap: align.gap }}>
              {/* ช่องของปุ่ม Select: ตำแหน่งเดิมคือใต้ชื่อตาราง ปิดปุ่มอยู่ = ช่องหุบ (CSS) เปิดกลับมาแล้วปุ่มอยู่ที่เดิม */}
              <span className={orderPageStyles.selectSlot} style={{ width: align.selectW }}>
              {ORDER_SELECT_ENABLED && (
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
              )}
              </span>
              </div>
            </div>

            <div className={orderPageStyles.filterRow}>
              <div className={orderPageStyles.fieldCol}>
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
                <Dropdown
                  prefix="Week:"
                  value={selectedWeek}
                  onChange={(v) => startTransition(() => setSelectedWeek(v))}
                  title="Select week"
                  className={orderPageStyles.filterMin}
                  options={[
                    { value: "all", valueLabel: "All", label: <><span className={dropdownStyles.dropdownMark} />All</> },
                    // จุดสีเขียวหน้าสุด = สัปดาห์ล่าสุด ทุกแถวมีช่องจุดกว้างเท่ากัน ข้อความจึงตรงแนว
                    ...availableWeeks.map((item, idx) => ({
                      value: item.week,
                      valueLabel: item.week,
                      label: <><span className={`${dropdownStyles.dropdownMark} ${idx === 0 ? dropdownStyles.dropdownMarkOn : ""}`} title={idx === 0 ? "Latest week" : undefined} />{item.week} · {item.count.toLocaleString()} items</>,
                    })),
                  ]}
                />
              </div>

              {[["Packed", packedFilter, setPackedFilter], ["Sent", sentFilter, setSentFilter]].map(([name, value, setter]) => (
                <div key={name} className={orderPageStyles.fieldCol}>
                  <Dropdown
                    prefix={`${name}:`}
                    value={value}
                    onChange={(v) => startTransition(() => setter(v))}
                    title={`Filter by Status ${name}`}
                    className={orderPageStyles.filterStatusNamed}
                    menuMinWidth={104}
                    options={STATUS_FILTER_OPTIONS}
                  />
                </div>
              ))}

              <button
                type="button"
                className={`order-urgent-filter ${urgentUi ? orderPageStyles.orderUrgentFilterOn : ""}`}
                aria-pressed={urgentUi}
                disabled={urgentOff}
                title={urgentOff ? "No urgent orders" : urgentUi ? "Click to show all" : "Click to show urgent only"}
                onClick={() => {
                  const on = !urgentUi;
                  setUrgentUi(on);
                  startTransition(() => setUrgentOnly(on));
                }}
              >
                <TriangleAlert className={orderPageStyles.orderUrgentIcon} />
                Urgent
                <strong className={orderPageStyles.urgentCount}>{urgentOrders.length.toLocaleString()}</strong>
              </button>

              <ResetFilterButton onClick={resetFilters} active={filtersDirty} />
            </div>
          </div>

          <OrderDetailModal order={detailOrder} onClose={() => setDetailOrder(null)} />
          <div className={`table-card fit-fill ${orderPageStyles.tableCard} ${urgentOnly ? orderPageStyles.urgentView : ""}`}>
          {showBusy && <LoadingCenter>Updating...</LoadingCenter>}
          <div ref={tableContainerRef} className={`order-table-container ${selectMode ? `${orderPageStyles.selecting} ${orderPageStyles.noSelect}` : ""} ${showBusy ? orderPageStyles.noPointer : ""}`}>
            <table
              className="order-table"
              style={{ width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}
            >
              <thead>
                <tr>
                  {ORDER_FIRST_COL && <th className={orderPageStyles.orderDetailCol} aria-label="Details" />}
                  {sortTh("item", "Item")}
                  <th className={`col-key ${orderPageStyles.thPo}`}>
                    <span className={orderPageStyles.orderDotSlot} />PO. NO
                    <ColumnSizer texts={columnTexts.po} className={`${orderPageStyles.sizerBold} ${orderPageStyles.sizerPo}`} lead={<span className={orderPageStyles.orderDotSlot} />} />
                  </th>
                  <th className={`col-key ${orderPageStyles.thCenter} ${orderPageStyles.colSo}`}>SO<ColumnSizer texts={columnTexts.so} className={`${orderPageStyles.sizerMono} ${orderPageStyles.sizerSo}`} /></th>
                  <th className={orderPageStyles.thCenter}>Status Packed</th>
                  <th className={`${orderPageStyles.thCenter} ${orderPageStyles.thStatus}`}>Status Sent</th>
                  {sortTh("aging", "Aging (days)")}
                  <th data-col="desc" className={orderPageStyles.thDesc}>Part Description</th>
                  <th className={`col-key ${orderPageStyles.thRight}`}>Q'TY<ColumnSizer texts={columnTexts.qty} className={orderPageStyles.sizerBold} /></th>
                  <th className={orderPageStyles.thPart}>Haier Part No.</th>
                  <th className={orderPageStyles.thPart}>Customer Part No.</th>
                  {orderCategory === "job_door" && <th className={orderPageStyles.thCenter}>Job no.<ColumnSizer texts={columnTexts.job} className={orderPageStyles.sizerMono} /></th>}
                  {sortTh("week", "Week")}
                  {sortTh("submitDate", "Submit Date")}
                  {sortTh("startDate", "Start Date")}
                  {sortTh("targetDelivery", "Target Delivery", { className: "col-key" })}
                  <th>Customer<ColumnSizer texts={columnTexts.customer} className={orderPageStyles.sizerCustomer} /></th>
                  <th className={orderPageStyles.thCenter}>Customer ID<ColumnSizer texts={columnTexts.customerId} /></th>
                  <th className={orderPageStyles.thCenter}>Order Received / Type<ColumnSizer texts={columnTexts.received} /></th>
                </tr>
              </thead>

              <tbody
                title={!selectMode && shownRows.length > 0 ? "Click to view details" : undefined}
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
                    <td colSpan={COLS} className={`empty-state ${orderPageStyles.emptyCell}`}>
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
                  action={onNavigate && canOpenMenu(currentUser?.role, "file") && { label: "Go to Files", icon: FolderUp, onClick: () => onNavigate("file") }}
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
              <Pager from={pageStart + 1} to={Math.min(pageStart + PAGE, filteredOrders.length)} total={filteredOrders.length}
                onPrev={() => goPage(Math.max(pageStart - PAGE, 0))} prevDisabled={busy || pageStart === 0}
                onNext={() => goPage(pageStart + PAGE)} nextDisabled={busy || pageStart + PAGE >= filteredOrders.length} />
            )}
          </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default OrdersPage;
