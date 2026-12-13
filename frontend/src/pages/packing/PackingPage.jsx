import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useAfterDelay from "../../hooks/useAfterDelay";
import useDelayedFlag from "../../hooks/useDelayedFlag";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronDown, ChevronRight, Ellipsis, Layers, CircleDollarSign, Info, ChevronUp, ChevronsUpDown, FileText, FileX, FolderUp, PackageCheck, SearchX, TriangleAlert, X } from "lucide-react";
import Highlight from "../../components/Highlight/Highlight";
import { getErrorMessage, getOrderSheet, getOrderSheets, getPackingRecord, getPackingSummaries, peekPackingSummaries, watchOrderVersion } from "../../services/api";
import { ORDER_TYPES, getParam } from "../../utils/route";
import {
  extractWeekNumber,
  findSheetForCategory,
  orderState,
  parseOrdersFromPreview,
  cachedOrdersFor,
  daysUntil,
} from "../../services/orders";
import { formatEditorLabel } from "../../utils/packingStorage";
import Dropdown from "../../components/Dropdown/Dropdown";
import LoadingCenter from "../../components/LoadingCenter/LoadingCenter";
import EmptyState from "../../components/EmptyState/EmptyState";
import ResetFilterButton from "../../components/ResetFilterButton/ResetFilterButton";
import PackingListModal from "./PackingListModal";
import PackingWorkstation from "./PackingWorkstation";

import dropdownStyles from "../../components/Dropdown/Dropdown.module.css";
import packingPageStyles from "./PackingPage.module.css";
import orderPageStyles from "../orders/OrderPage.module.css";
import wsStyles from "./PackingWorkstation.module.css";
import { MENU_ANIM_MS, TABLE_PAGE_SIZE as PAGE } from "../../config";
// ใบย่อย (หน่วยที่แพ็ค) = 1 ลูกค้า / 1 SO / 1 PO ในสัปดาห์นั้น แล้วตารางรวมใบย่อยเป็น 1 แถวต่อ PO (กางดูได้)
const NO_GROUPS = [];
// ยาวกว่าแอนิเมชันเมนูย่อยหดใน Navbar (350ms) นิดหน่อย
// จำนวนใบสั่งซื้อต่อหน้า

// ระดับสีของ Aging จากจำนวนวัน (เกณฑ์เดียวกับหน้า Orders)
function agingLevelOf(days) {
  if (days < 0) return "overdue";
  if (days <= 3) return "urgent";
  return "ok";
}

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
    let cancel = 0;
    let totalQty = 0;
    let urgentItem = null;
    let urgent = false;

    group.items.forEach((item) => {
      const st = orderState(item.statusPacked || item.status);
      if (st === "done") done += 1;
      else if (st === "cancel") cancel += 1;

      if (st !== "cancel") {
        totalQty += Number(item.qty) || 0;
        if (String(item.orderType || "").toLowerCase().includes("urgent")) urgent = true;
      }

      // หา Aging ที่เร่งด่วนที่สุดในใบสั่งซื้อนี้ (เฉพาะงานที่ยังไม่เสร็จ/ไม่ยกเลิก)
      if (st !== "done" && st !== "cancel" && item.agingDays !== null && item.agingDays !== undefined) {
        if (!urgentItem || item.agingDays < urgentItem.agingDays) {
          urgentItem = item;
        }
      }
    });

    // วันส่งที่ใกล้สุดของใบนี้ (ไม่นับที่ยกเลิก) ใช้แสดงรายละเอียดแถว SO
    let due = null;
    group.items.forEach((item) => {
      if (orderState(item.statusPacked || item.status) === "cancel") return;
      const d = daysUntil(item.targetDelivery);
      if (d !== null && (!due || d < due.days)) due = { days: d, value: item.targetDelivery };
    });

    // แพ็คเสร็จหมดแล้ว: ยังแสดง Aging (นับจากวันส่งของรายการที่ใกล้สุด) แต่เป็นสีจาง ไม่ใช่งานค้าง
    let agingDone = false;
    if (!urgentItem) {
      group.items.forEach((item) => {
        if (orderState(item.statusPacked || item.status) !== "done") return;
        const days = daysUntil(item.targetDelivery);
        if (days !== null && (!urgentItem || days < urgentItem.agingDays)) urgentItem = { ...item, agingDays: days, agingLevel: "done" };
      });
      agingDone = !!urgentItem;
    }

    // Aging ที่แสดง = ค้าง/เลยกำหนดมากสุดของทุกรายการที่ไม่ยกเลิก (รวมที่แพ็คแล้ว) สีตามระดับเสมอ
    {
      let worst = null;
      group.items.forEach((item) => {
        if (orderState(item.statusPacked || item.status) === "cancel") return;
        const d = item.agingDays ?? daysUntil(item.targetDelivery);
        if (d !== null && d !== undefined && (worst === null || d < worst.d)) worst = { item, d };
      });
      if (worst) urgentItem = { ...worst.item, agingDays: worst.d, agingLevel: agingLevelOf(worst.d) };
    }

    const total = group.items.length;
    const active = total - cancel;

    // สถานะมีแค่ Pending / Finish / Cancel (เหมือนหน้า Orders) งานที่แพ็คไปบางส่วนยังเป็น Pending
    // แต่แสดงความคืบหน้าแยกใต้ป้ายสถานะ
    let statusLabel = "Pending";
    let statusTone = "pending";
    if (active === 0) {
      statusLabel = "Cancel";
      statusTone = "cancel";
    } else if (done === active) {
      statusLabel = "Finish";
      statusTone = "done";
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
      agingDone,
      due: due ? formatDue(due.value) : null,
      statusLabel,
      statusTone,
      urgent,
    };
  });
}

const poKeyOf = (g) => `${g.poNo}__${g.customer}`;

// SO ปกติเป็นตัวเลข 10 หลัก ไม่ใช่แบบนี้ = น่าจะกรอกผิดในไฟล์ (เช่น "Discont", เลขขาดหลัก)
const soLooksWrong = (so) => so !== "-" && !/^\d{10}$/.test(so);

// รวมใบย่อย (SO + Week) เป็น 1 แถวต่อ PO + ลูกค้า / totalSubs = จำนวนใบย่อยทั้งหมดของ PO ก่อนกรอง
function groupByPo(subs, totalSubs) {
  const map = new Map();
  subs.forEach((g) => {
    const key = poKeyOf(g);
    if (!map.has(key)) map.set(key, { key: `po__${key}`, poKey: key, poNo: g.poNo, customer: g.customer, subs: [] });
    map.get(key).subs.push(g);
  });
  return Array.from(map.values()).map((po) => {
    po.subs.sort((a, b) => a.so.localeCompare(b.so) || (a.weekNum || 0) - (b.weekNum || 0));
    const sos = [...new Set(po.subs.map((g) => g.so))];
    const weekNums = [...new Set(po.subs.map((g) => g.weekNum).filter((n) => n > 0))].sort((a, b) => a - b);
    const wk = (n) => `W${String(n).padStart(2, "0")}`;
    // Aging ของ PO = ใบย่อยที่ยังค้างและด่วนที่สุด / เสร็จหมดแล้วค่อยใช้ของใบที่เสร็จ (สีจาง)
    const withAging = po.subs.filter((g) => g.agingDays != null && g.agingLevel !== "muted");
    const pendingAged = withAging.filter((g) => !g.agingDone);
    const aged = withAging; // ค่าที่ค้างมากสุดของทุก SO (ไม่ใช่เฉพาะที่ยังไม่เสร็จ)
    const mostUrgent = aged.reduce((m, g) => (!m || g.agingDays < m.agingDays ? g : m), null);
    const active = po.subs.filter((g) => g.statusTone !== "cancel");
    // Week ของ PO = สัปดาห์ที่ค้างนานสุดในใบที่ยังไม่เสร็จ (เสร็จหมดแล้ว = สัปดาห์แรก)
    const pendingWeeks = po.subs.filter((g) => g.statusTone === "pending" && g.weekNum > 0).map((g) => g.weekNum);
    const focusWeek = pendingWeeks.length ? Math.min(...pendingWeeks) : weekNums[0] || 0;
    const statusTone = active.length === 0 ? "cancel" : active.every((g) => g.statusTone === "done") ? "done" : "pending";
    return {
      ...po,
      sos,
      weekNums,
      weekNum: weekNums[0] || 0,
      // หลายสัปดาห์: ช่วงสัปดาห์แรก–สุดท้าย (ชี้ดูทุกสัปดาห์)
      weekLabel: weekNums.length === 0 ? po.subs[0].week : weekNums.length === 1 ? wk(weekNums[0]) : `${wk(weekNums[0])}–${wk(weekNums[weekNums.length - 1])}`,
      weekTitle: weekNums.map(wk).join(", "),
      focusWeekLabel: focusWeek ? wk(focusWeek) : po.subs[0].week,
      itemCount: po.subs.reduce((s, g) => s + g.itemCount, 0),
      totalQty: po.subs.reduce((s, g) => s + g.totalQty, 0),
      urgent: po.subs.some((g) => g.urgent),
      agingDays: mostUrgent ? mostUrgent.agingDays : null,
      agingLevel: mostUrgent ? mostUrgent.agingLevel : "muted",
      agingDone: !pendingAged.length && !!mostUrgent,
      agingMin: withAging.length ? Math.min(...withAging.map((g) => g.agingDays)) : null,
      agingMaxAll: withAging.length ? Math.max(...withAging.map((g) => g.agingDays)) : null,
      statusTone,
      statusLabel: { pending: "Pending", done: "Finish", cancel: "Cancel" }[statusTone],
      doneSubs: po.subs.filter((g) => g.statusTone === "done").length,
      activeSubs: active.length,
      // Aging ไม่เท่ากันทุก SO = แสดงเป็นช่วง (ด่วนสุด … ช้าสุด)
      agingMax: aged.length ? Math.max(...aged.map((g) => g.agingDays)) : null,
      hiddenSubs: (totalSubs.get(po.poKey) || 0) - po.subs.length,
    };
  });
}

// ใบรวมหลาย SO ของ PO เดียวกัน (เปิดในโต๊ะแพ็คเหมือนใบปกติ / members = คีย์ใบย่อยที่รวมอยู่)
function buildCombo(subs, key) {
  const [po] = groupByPo(subs, new Map());
  return {
    ...po,
    key,
    so: po.sos.join(", "),
    // ใบรวม: ช่วงสัปดาห์ เช่น W06–W09 (หัวใบ / ไฟล์ Packing List)
    week: po.weekLabel,
    items: subs.flatMap((g) => g.items),
    members: subs.map((g) => g.key),
  };
}

// วันส่ง (Target Delivery) แสดงแบบเดียวกับคอลัมน์ Target Delivery หน้า Orders (ค่าจากไฟล์)
function formatDue(value) {
  return String(value ?? "").trim() || null;
}

function formatWhen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// จำนวนชิ้นที่ลงกล่องแล้ว / ทั้งหมด จากใบ Packing ที่บันทึกไว้ (null = ยังไม่มีใบ)
function packedProgress(rec) {
  if (!rec || rec.boxCount <= 0) return null;
  const total = Number(rec.totalQty) || 0;
  return { packed: Math.min(Number(rec.packedQty) || 0, total), total };
}

// ปุ่ม i เล็กข้างป้ายสถานะ กดดูว่าใครแพ็ค/ออกใบ เวลาไหน (กล่องวาดที่ body ไม่ถูกขอบตารางตัด)
function PackingInfo({ rec }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const prog = packedProgress(rec);
  // ไม่มีใบ: เว้นช่องไว้เท่าปุ่ม i ป้ายสถานะทุกแถวจะได้ตรงแนวกัน
  if (!prog) return <span className={packingPageStyles.infoSlot} aria-hidden="true" />;
  const issued = rec.status === "confirmed";
  const by = formatEditorLabel(issued ? rec.confirmedBy : rec.updatedBy);
  const at = formatWhen(issued ? rec.confirmedAt : rec.savedAt);

  const toggle = () => {
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left + r.width / 2 });
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`${packingPageStyles.infoBtn} ${open ? packingPageStyles.infoBtnOn : ""}`}
        onClick={toggle}
        aria-expanded={open}
        aria-label="Packing details"
        title="Packing details"
      >
        <Info />
      </button>
      {open && pos && createPortal(
        <div ref={popRef} className={packingPageStyles.progressPop} style={{ top: pos.top, left: pos.left }} role="dialog">
          <strong>{issued ? "Issued" : "In progress"} · {prog.packed.toLocaleString()}/{prog.total.toLocaleString()} pcs</strong>
          <dl>
            <dt>By</dt>
            <dd>{by || "-"}</dd>
            <dt>At</dt>
            <dd>{at || "-"}</dd>
          </dl>
        </div>,
        document.body
      )}
    </>
  );
}

// ปุ่ม ⋯ งานรองของแถว (เมนูวาดที่ body ไม่ถูกขอบตารางตัด) / ไม่มีงานรอง = เว้นช่องไว้ ปุ่มหลักตรงแนว
function RowMenu({ items }) {
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!pos) return undefined;
    const close = (e) => {
      if (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setPos(null);
    };
    const onKey = (e) => e.key === "Escape" && setPos(null);
    const onScroll = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [pos]);
  if (!items.length) return null;
  const toggle = () => {
    if (pos) return setPos(null);
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
  };
  return (
    <>
      <button ref={btnRef} type="button" className={`${packingPageStyles.actionMore} ${pos ? packingPageStyles.actionMoreOn : ""}`} onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos} aria-label="More actions" title="More actions">
        <Ellipsis className={packingPageStyles.iconSm} />
      </button>
      {pos && createPortal(
        <div ref={menuRef} className={packingPageStyles.rowMenu} style={{ top: pos.top, right: pos.right }} role="menu">
          {items.map(({ label, icon: Icon, onClick }) => (
            <button key={label} type="button" role="menuitem" onClick={() => { setPos(null); onClick(); }}>
              <Icon className={packingPageStyles.iconSm} />
              {label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}

// ตัวเลือกกรองสถานะแพ็ค (ตาม statusTone ของแต่ละใบสั่งซื้อ)
const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "done", label: "Finish" },
  { value: "cancel", label: "Cancel" },
];

// คอลัมน์ที่เรียงได้ (เฉพาะที่หน้า Orders เรียงได้เหมือนกัน)
const SORT_VALUE = {
  week: (g) => g.weekNum || null,
  aging: (g) => g.agingDays ?? null,
};

export default function PackingPage({ currentUser, onNavigate }) {
  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchText, setSearchText] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("all");
  const defaultWeek = "all"; // เริ่มต้น/รีเซ็ต = ทุกสัปดาห์
  const [statusFilter, setStatusFilter] = useState("all");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [sort, setSort] = useState({ key: null, dir: "asc" });
  // กดหัวคอลัมน์: น้อย→มาก, มาก→น้อย, ยกเลิก (เหมือนหน้า Orders)
  const toggleSort = (key) =>
    setSort((cur) => (cur.key !== key ? { key, dir: "asc" } : cur.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" }));

  // ข้อมูลจริงจาก Backend (เหมือนหน้า Orders)
  // เคยโหลดแล้วแสดงข้อมูลที่จำไว้ทันที (ค่อยเช็กของใหม่เบื้องหลัง)
  const [cached] = useState(() => cachedOrdersFor(orderCategory));
  const [orders, setOrders] = useState(() => cached?.orders ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // ยังไม่มีไฟล์ Excel ในระบบ
  const [noFile, setNoFile] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const selectedGroupRef = useRef(null);
  useEffect(() => { selectedGroupRef.current = selectedGroup; }, [selectedGroup]);
  const [previewPacking, setPreviewPacking] = useState(null); // { group, boxes, savedAt, updatedBy }
  const [fileInfo, setFileInfo] = useState(() => ({ id: cached?.file?.id ?? null, sheet: cached?.sheet ?? "" }));
  const [packingMap, setPackingMap] = useState(() => Object.fromEntries((peekPackingSummaries() ?? []).map((r) => [r.key, r]))); // key -> สรุปสถานะ (draft/confirmed) จากฐานข้อมูล
  const [packingError, setPackingError] = useState("");
  const [toast, setToast] = useState(null); // { text, sub } แจ้งเตือนหลังออกใบ Packing List

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  

  // สถานะการแพ็คมาแล้ว (จากที่จำไว้หรือโหลดเสร็จ) ค่อยแสดงรายการ คอลัมน์สถานะจะไม่ขยับทีหลัง
  const [packingReady, setPackingReady] = useState(() => peekPackingSummaries() != null);
  const refreshPacking = async () => {
    try {
      const list = await getPackingSummaries();
      setPackingMap(Object.fromEntries(list.map((r) => [r.key, r])));
      setPackingReady(true);
      setPackingError("");
    } catch (err) {
      setPackingError(getErrorMessage(err, "Couldn't load packing status"));
    }
  };

  const handleOpenSavedPackingList = async (group) => {
    let rec = null;
    try {
      rec = await getPackingRecord(group.key);
    } catch (err) {
      setPackingError(getErrorMessage(err, "Couldn't open the packing list"));
    }
    if (!rec) return;
    setPreviewPacking({
      group,
      boxes: rec.boxes,
      savedAt: rec.confirmedAt || rec.savedAt,
      canExport: rec.status === "confirmed",
      updatedBy: (rec.confirmedBy?.name ? rec.confirmedBy : rec.updatedBy) || null,
    });
  };

  // silent = รีเฟรชเบื้องหลังเพราะมีข้อมูลใหม่: พลาดก็เก็บตารางเดิมไว้
  const fetchRealOrders = async (category, silent = false) => {
    try {
      // มีข้อมูลที่จำไว้ = ไม่ต้องขึ้นหน้าโหลด ตารางยังแสดงอยู่ระหว่างเช็กของใหม่
      if (!cached) setLoading(true);
      setError("");
      setNoFile(false);

      // 1. ชีตที่มีข้อมูลในระบบ (DB) ว่าง = ยังไม่เคยนำเข้าไฟล์
      const { sheets, file, version } = await getOrderSheets();
      if (!Array.isArray(sheets) || sheets.length === 0) {
        setNoFile(true);
        setOrders([]);
        return;
      }

      // 2. เลือกชีตของหมวดนี้ (ชื่อชีตใช้ตอนยืนยันใบ packing เพื่ออัปเดต Finshed ใน DB)
      const targetSheet = findSheetForCategory(sheets, category);
      setFileInfo({ id: file?.id ?? null, sheet: targetSheet || "" });

      // 3. ดึงข้อมูลปัจจุบันทั้งหมดของชีตนั้น
      const sheetData = await getOrderSheet(targetSheet, 0, 10000, version);
      const parsed = parseOrdersFromPreview(sheetData);
      setOrders(parsed);

    } catch (err) {
      console.error("Error fetching packing orders:", err);
      if (silent) return;
      setError(getErrorMessage(err, "Couldn't load packing data"));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRealOrders(orderCategory);
    refreshPacking();
    // มีคนนำเข้า/แพ็ค/ลบข้อมูล (version เปลี่ยน) = โหลดใหม่เบื้องหลังเอง
    // ระหว่างเปิดหน้าแพ็คใบใดใบหนึ่งอยู่ไม่รีเฟรช กันข้อมูลเปลี่ยนใต้มือคนที่กำลังแพ็ค (ปิดกลับมาค่อยรีเฟรช)
    return watchOrderVersion(() => {
      if (selectedGroupRef.current) return;
      fetchRealOrders(orderCategory, true);
      refreshPacking();
    });
  }, [orderCategory]);

  // รวมรายการเป็น 1 แถวต่อ 1 ใบสั่งซื้อ (ลูกค้า + PO)
  const groupedOrders = useMemo(() => groupOrdersForPacking(orders), [orders]);
  const subByKey = useMemo(() => new Map(groupedOrders.map((g) => [g.key, g])), [groupedOrders]);

  // ใบรวมหลาย SO: คีย์ใบย่อย -> สรุปใบรวมที่ใบย่อยนั้นอยู่
  const memberOf = useMemo(() => {
    const m = new Map();
    Object.values(packingMap).forEach((rec) => (rec.members || []).forEach((k) => m.set(k, rec)));
    return m;
  }, [packingMap]);
  // สถานะการแพ็คของใบย่อย = ใบของตัวเอง หรือใบรวมที่อยู่
  const recFor = (g) => packingMap[g.key] || memberOf.get(g.key);
  // ใบที่จะเปิดแพ็ค/ดู: ใบย่อยที่อยู่ในใบรวม = เปิดใบรวม
  const packTarget = (g) => {
    const combo = memberOf.get(g.key);
    if (!combo) return g;
    const subs = combo.members.map((k) => subByKey.get(k)).filter(Boolean);
    return subs.length ? buildCombo(subs, combo.key) : g;
  };

  // มาจากหน้า Orders (?item=...) เปิดใบ PL ที่รายการนั้นอยู่ทันทีหลังโหลดข้อมูลเสร็จ
  // เปิดใบ PL จากลิงก์หน้า Orders: กดปิดแล้วย้อนกลับไปหน้า Orders
  const cameFromOrdersRef = useRef(false);
  const linkItemRef = useRef(new URLSearchParams(window.location.search).get("item"));
  useEffect(() => {
    const item = linkItemRef.current;
    if (!item || loading || groupedOrders.length === 0) return;
    const group = groupedOrders.find((g) => g.items.some((r) => String(r.item) === item));
    // รอสถานะ packing โหลดเสร็จ (รายการที่ Finish ต้องมีใบ PL บันทึกไว้)
    if (group && !recFor(group)) return;
    linkItemRef.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("item");
    window.history.replaceState(null, "", url.pathname + url.search);
    if (group) {
      cameFromOrdersRef.current = true;
      handleOpenSavedPackingList(packTarget(group));
    }
  }, [loading, groupedOrders, packingMap]);

  const canPack = currentUser?.role !== "sales";
  // แอดมิน: ปุ่มหลักในแถว SO = ดูใบ Packing List (แพ็ค/ดูโต๊ะแพ็ค ย้ายไปเมนู ⋯)
  const isAdmin = ["superadmin", "admin"].includes(currentUser?.role);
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
  const matchedGroups = useMemo(() => {
    return groupedOrders.filter((group) => {
      if (selectedWeek && selectedWeek !== "all") {
        if (group.weekNum !== extractWeekNumber(selectedWeek)) return false;
      }
      if (statusFilter !== "all" && group.statusTone !== statusFilter) return false;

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
  }, [groupedOrders, selectedWeek, searchText, statusFilter]);

  // จำนวนใบย่อยทั้งหมดของแต่ละ PO (ไว้บอกว่ามีสัปดาห์/SO อื่นที่ถูกกรองออก)
  const subsPerPo = useMemo(() => {
    const m = new Map();
    groupedOrders.forEach((g) => m.set(poKeyOf(g), (m.get(poKeyOf(g)) || 0) + 1));
    return m;
  }, [groupedOrders]);

  // กรองที่ระดับใบย่อย (SO + Week) แล้วค่อยรวมเป็น 1 แถวต่อ PO
  const matchedPos = useMemo(() => groupByPo(matchedGroups, subsPerPo), [matchedGroups, subsPerPo]);
  const totalPos = subsPerPo.size;

  // แถว PO ที่กางอยู่ / ค้นหาด้วยเลข SO = กาง PO ที่เจอให้เอง
  const [expanded, setExpanded] = useState(() => new Set());
  // หุบ: เล่นแอนิเมชันแถว SO หดก่อน (closing) แล้วค่อยเอาออก
  const [closing, setClosing] = useState(() => new Set());
  const SUB_ANIM_MS = 200;
  const toggleExpand = (key) => {
    if (closing.has(key)) return;
    if (!expanded.has(key)) {
      setExpanded((cur) => new Set(cur).add(key));
      return;
    }
    setClosing((cur) => new Set(cur).add(key));
    setTimeout(() => {
      setExpanded((cur) => { const next = new Set(cur); next.delete(key); return next; });
      setClosing((cur) => { const next = new Set(cur); next.delete(key); return next; });
    }, SUB_ANIM_MS);
  };
  // SO ที่ติ๊กเลือกไว้แพ็ครวม (คีย์ใบย่อย) เลือกได้ทีละ PO
  const [picked, setPicked] = useState(() => ({ po: null, keys: [] }));
  const isPicked = (g) => picked.po === poKeyOf(g) && picked.keys.includes(g.key);
  // Shift+คลิก = เลือก/ยกเลิกทั้งช่วงจากแถวที่คลิกล่าสุด (ใน PO เดียวกัน เหมือนหน้า Orders)
  const lastPickRef = useRef(null); // { po, key }
  const orderedSubsRef = useRef(new Map()); // poKey -> ลำดับใบย่อยที่แสดงอยู่
  const canPickSub = (g) => !recFor(g) && g.statusTone === "pending";
  const togglePick = (g, shift = false) => {
    const po = poKeyOf(g);
    const last = lastPickRef.current;
    const list = orderedSubsRef.current.get(po) || [g];
    let range = [g];
    if (shift && last && last.po === po) {
      const a = list.findIndex((x) => x.key === last.key);
      const b = list.findIndex((x) => x.key === g.key);
      if (a !== -1 && b !== -1) range = list.slice(Math.min(a, b), Math.max(a, b) + 1).filter(canPickSub);
    }
    setPicked((cur) => {
      const keys = new Set(cur.po === po ? cur.keys : []);
      const on = !keys.has(g.key);
      range.forEach((x) => (on ? keys.add(x.key) : keys.delete(x.key)));
      return { po, keys: [...keys] };
    });
    lastPickRef.current = { po, key: g.key };
  };
  // กด "Pack N SOs" = ถามยืนยันก่อน (แสดง SO ที่จะรวม) ค่อยเปิดโต๊ะแพ็ค
  const [confirmCombo, setConfirmCombo] = useState(null); // { po, subs }
  const packPicked = (po) => {
    const subs = po.subs.filter((g) => picked.po === po.poKey && picked.keys.includes(g.key) && !recFor(g));
    if (!subs.length) return;
    // เลือกใบเดียว = แพ็คเดี่ยวเลย ไม่ต้องยืนยัน
    if (subs.length === 1) {
      setPicked({ po: null, keys: [] });
      setSelectedGroup(subs[0]);
      return;
    }
    setConfirmCombo({ po, subs });
  };
  const startCombo = () => {
    const { po, subs } = confirmCombo;
    setConfirmCombo(null);
    setPicked({ po: null, keys: [] });
    setSelectedGroup(buildCombo(subs, `combo__${po.poKey}__${Date.now()}`));
  };
  const searchQ = searchText.toLowerCase().trim();
  const soHit = (g) => !!searchQ && g.so.toLowerCase().includes(searchQ) && !g.poNo.toLowerCase().includes(searchQ);

  // ปุ่ม Urgent: กรองที่ระดับ SO (PO หลาย SO แสดงเฉพาะ SO ที่ด่วน) แล้วนับเป็น PO
  const urgentPos = useMemo(() => groupByPo(matchedGroups.filter((g) => g.urgent), subsPerPo), [matchedGroups, subsPerPo]);
  const urgentCount = urgentPos.length;

  const filteredGroups = useMemo(() => {
    const base = urgentOnly ? urgentPos : matchedPos;
    if (!sort.key) return base;
    const m = sort.dir === "asc" ? 1 : -1;
    const val = SORT_VALUE[sort.key];
    return [...base].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return m * (x - y);
    });
  }, [matchedPos, urgentPos, urgentOnly, sort]);
  // วาดรายการแบบไม่บล็อกหน้าจอ แล้วแสดงทีเดียวครบ (ไม่เด้ง) / เปิดหน้าเริ่มจากว่างก่อน หน้าโผล่ทันที
  // แบ่งหน้าละ PAGE ใบ (เหมือนหน้า Orders) วาดน้อยลง เปิดหน้า/สลับเมนูไม่ค้าง
  const [pageStart, setPageStart] = useState(0);
  const tableScrollRef = useRef(null);
  // ตัวกรอง/เรียงเปลี่ยน → กลับหน้าแรกและเลื่อนขึ้นบนสุด
  // เปลี่ยนหน้า: ล็อกความกว้างคอลัมน์ตามหน้าปัจจุบัน ตารางไม่ขยับ (เหมือนหน้า Orders) / กรองใหม่ปลดล็อก
  const [pageWidths, setPageWidths] = useState(null);
  // กด Urgent: จำความกว้างคอลัมน์ก่อนกรอง แล้วล็อกไว้ ตารางไม่ขยับ
  const keepWidthsRef = useRef(null);
  const lockCurrentWidths = () => {
    const ths = tableScrollRef.current?.querySelectorAll("thead th") || [];
    keepWidthsRef.current = pageWidths || Array.from(ths, (th) => th.getBoundingClientRect().width);
  };
  useEffect(() => {
    setPageStart(0);
    setPageWidths(keepWidthsRef.current);
    keepWidthsRef.current = null;
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
  }, [filteredGroups]);
  const goPage = (start) => {
    if (!pageWidths) {
      const ths = tableScrollRef.current?.querySelectorAll("thead th") || [];
      setPageWidths(Array.from(ths, (th) => th.getBoundingClientRect().width));
    }
    setPageStart(start);
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
  };
  const pageGroups = useMemo(() => filteredGroups.slice(pageStart, pageStart + PAGE), [filteredGroups, pageStart]);
  // เปิดหน้า: รอเมนูย่อยหดเสร็จ + สถานะการแพ็คมาก่อน ค่อยวาดรายการ (เมนูลื่น ตารางไม่ขยับ) หลังจากนั้นวาดตามปกติ
  const afterMenuAnim = useAfterDelay(MENU_ANIM_MS);
  const packingKnown = packingReady || !!packingError;
  const shownGroups = useDeferredValue(afterMenuAnim && packingKnown ? pageGroups : NO_GROUPS, NO_GROUPS);
  // ยังวาดหน้าใหม่ไม่เสร็จ (ชุดเดิมยังโชว์) / เกิน 300ms ค่อยขึ้นโหลด เร็วกว่านั้นสลับเลย
  const showBusy = useDelayedFlag(afterMenuAnim && packingKnown && shownGroups !== pageGroups, 300);
  useLayoutEffect(() => {
    const ths = tableScrollRef.current?.querySelectorAll("thead th");
    ths?.forEach((th, i) => {
      const w = pageWidths?.[i];
      th.style.boxSizing = w ? "border-box" : "";
      th.style.width = w ? `${w}px` : "";
    });
  }, [pageWidths]);

  const filtersDirty = !!searchText || selectedWeek !== defaultWeek || statusFilter !== "all" || urgentOnly || !!sort.key;
  const resetFilters = () => {
    setSearchText("");
    setSelectedWeek(defaultWeek);
    setStatusFilter("all");
    setUrgentOnly(false);
    setSort({ key: null, dir: "asc" });
  };

  const sortTh = (key, label, minWidth) => {
    const active = sort.key === key;
    const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
    return (
      <th
        style={{ textAlign: "center", minWidth, padding: "12px 16px" }}
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          className={`${orderPageStyles.sortBtn} ${active ? orderPageStyles.sortBtnOn : ""}`}
          onClick={() => toggleSort(key)}
          title="Sort"
        >
          {label}
          <Icon className={orderPageStyles.sortIcon} />
        </button>
      </th>
    );
  };

  // แถวใบย่อย (1 SO + 1 Week) = หน่วยที่แพ็ค / child = แสดงใต้แถว PO ที่กางอยู่
  const renderSubRow = (group, child = false, leaving = false, last = false) => (
                        <tr key={group.key} className={`${packingPageStyles.packingRow} ${child ? packingPageStyles.subRow : ""} ${child && last ? packingPageStyles.subRowLast : ""} ${leaving ? packingPageStyles.subRowOut : ""} ${child && soHit(group) ? packingPageStyles.subRowHit : ""} ${child && isPicked(group) ? packingPageStyles.subRowPicked : ""} ${group.statusTone === "cancel" ? packingPageStyles.rowCancel : ""}`}>
                          {child ? (
                            /* แถว SO ใต้ PO: ช่องติ๊ก + เลข SO + ป้าย (Urgent/Combined) + สัปดาห์/วันส่ง */
                            <td style={{ padding: "10px 16px 10px 22px" }}>
                              <label className={packingPageStyles.subLabel}>
                                {/* ช่องติ๊กอยู่หน้าสุด (ตรงกับช่องไอคอนของแถว PO) */}
                                <span className={packingPageStyles.subPickSlot}>
                                  {canPack && (() => {
                                    const blocked = !canPickSub(group);
                                    return (
                                      <input
                                        type="checkbox"
                                        className={packingPageStyles.subPick}
                                        checked={!blocked && isPicked(group)}
                                        disabled={blocked}
                                        onChange={() => {}}
                                        onClick={(e) => togglePick(group, e.shiftKey)}
                                        title={blocked ? "Already packed, or has its own packing list" : "Select to pack (tick 2 or more to pack together). Shift+click to select a range"}
                                        aria-label={`Select SO ${group.so} ${group.week}`}
                                      />
                                    );
                                  })()}
                                </span>
                                {/* บรรทัดบน = เลข SO (+ ⚠ ด่วน / Combined) / บรรทัดล่าง = เลข PO (ตัวเล็กสีเทา) */}
                                <span className={packingPageStyles.subText}>
                                  <span className={packingPageStyles.subSo}>
                                    <Highlight text={group.so} q={searchQ} />
                                    {group.urgent && <TriangleAlert className={packingPageStyles.subUrgent} role="img" aria-label="Urgent" title="Urgent" />}
                                    {memberOf.has(group.key) && <span className={packingPageStyles.comboTag} title="Packed together with other SOs of this PO">Combined</span>}
                                  </span>
                                  <span className={packingPageStyles.subOf} title={`PO ${group.poNo}`}>
                                    <span className={packingPageStyles.subPo}><Highlight text={group.poNo} q={searchQ} /></span>
                                  </span>
                                </span>
                              </label>
                            </td>
                          ) : (
                            /* ชื่อผู้สั่ง + รายละเอียดใบสั่งซื้อย่อย (SO + PO) */
                            <td style={{ padding: "12px 16px" }}>
                              {/* ช่องหน้าเลข PO กว้างตายตัว (มี/ไม่มีไอคอนด่วน เลข PO ก็ตรงแนว) เหมือนหน้า Orders */}
                              <span className={orderPageStyles.orderPo} style={{ fontWeight: "600", color: "var(--t-0f172a, #0f172a)" }}>
                                <span className={orderPageStyles.orderDotSlot}>
                                  {group.urgent && (
                                    <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Urgent" title="Urgent" />
                                  )}
                                </span>
                                <span><Highlight text={group.poNo} q={searchQ} /></span>
                              </span>
                              <div
                                title={group.customer}
                                style={{ fontSize: "11px", color: "var(--t-64748b, #64748b)", marginTop: "2px", marginLeft: "22px", maxWidth: "220px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                              >
                                <span style={{ color: "var(--t-0c5ca8, #0C5CA8)", fontWeight: "700", fontFamily: "monospace" }}>
                                 <Highlight text={group.customer} q={searchQ} />
                                </span>
                              </div>
                            </td>
                          )}

                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 8px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {soLooksWrong(group.so) ? (
                              <span className={packingPageStyles.soWarn} title="This SO doesn't look like a valid SO number. Check the Excel file.">
                                <Highlight text={group.so} q={searchQ} />
                              </span>
                            ) : <Highlight text={group.so} q={searchQ} />}
                          </td>

                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {group.itemCount.toLocaleString()}
                          </td>
                          {/* ระหว่างแพ็ค: แสดง ชิ้นที่ลงกล่องแล้ว/ทั้งหมด */}
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-64748b, #64748b)", padding: "12px 16px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {(() => {
                              const rec = recFor(group);
                              const prog = packedProgress(rec);
                              // ยังไม่เริ่ม / ยกเลิก: แสดงจำนวนรวม  เริ่มลงกล่องแล้ว: แพ็คแล้ว / ทั้งหมด (เสร็จหรือไม่ก็แสดง)
                              if (!prog || group.statusTone === "cancel") {
                                return group.totalQty.toLocaleString();
                              }
                              const full = prog.total > 0 && prog.packed >= prog.total;
                              return (
                                <span className={`${packingPageStyles.qtyProgress} ${full ? packingPageStyles.qtyFull : ""} ${String(prog.packed).length + String(prog.total).length > 6 ? packingPageStyles.qtyLong : ""}`} title={`${prog.packed} of ${prog.total} pcs packed`}>
                                  <span className={packingPageStyles.qtyNums}>
                                    <span className={packingPageStyles.qtyPacked}>{prog.packed.toLocaleString()}</span>
                                    <span className={packingPageStyles.qtySlash}>/</span>
                                    <span className={packingPageStyles.qtyTotal}>{prog.total.toLocaleString()}</span>
                                  </span>
                                  <span className={packingPageStyles.qtyBar}>
                                    <span style={{ width: `${prog.total > 0 ? Math.round((prog.packed / prog.total) * 100) : 0}%` }} />
                                  </span>
                                </span>
                              );
                            })()}
                          </td>
                          {/* Week */}
                          <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-brand, #0C5CA8)", whiteSpace: "nowrap" }}>
                            <Highlight text={group.week} q={searchQ} />
                          </td>

                          {/* Aging */}
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            {/* แสดงจำนวนวันแบบหน้า Orders (ติดลบ = เลยกำหนด) */}
                            {group.agingLevel === "muted" || group.agingDays == null ? (
                              <span className={orderPageStyles.dash}>-</span>
                            ) : (
                              <span
                                style={{ fontWeight: 600, color: { overdue: "var(--aging-overdue, #dc2626)", urgent: "var(--aging-urgent, #d97706)", ok: "var(--aging-ok, #059669)" }[group.agingLevel] || "var(--color-slate-700)" }}
                                title={group.agingDone ? "Packed. Most overdue item (days from the delivery date)" : "Most overdue item (days from the delivery date)"}
                              >
                                {group.agingDays}
                              </span>
                            )}
                          </td>

                          {/* สถานะ + ความคืบหน้าการแพ็ค */}
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            <div className={packingPageStyles.statusInline}>
                              <span className={`${packingPageStyles.statusTag} ${{ pending: packingPageStyles.statusTagPending, done: packingPageStyles.statusTagDone, cancel: packingPageStyles.statusTagCancel }[group.statusTone] || ""} ${packedProgress(recFor(group)) && recFor(group).status !== "confirmed" && group.statusTone === "pending" ? packingPageStyles.statusTagWorking : ""}`}
                                title={packedProgress(recFor(group)) && recFor(group).status !== "confirmed" && group.statusTone === "pending" ? "Packing in progress" : undefined}>
                                {group.statusLabel}
                              </span>
                              <PackingInfo rec={recFor(group)} />
                            </div>
                          </td>

                          {/* ปุ่มหลัก + เมนู ⋯ อยู่กลางช่องทุกแถว */}
                          <td style={{ padding: "12px 16px 12px 16px", whiteSpace: "nowrap" }}>
                            {(() => {
                              const savedRec = recFor(group);
                              const hasSaved = Boolean(savedRec && savedRec.boxCount > 0);
                              const confirmed = savedRec?.status === "confirmed";
                              const showPrice = canPrice && group.statusTone === "done";
                              return (
                                <div className={packingPageStyles.actionGroup}>
                                  {/* ปุ่มหลักอยู่กลางช่องเสมอ ปุ่ม ⋯ ลอยต่อทางขวา (มี/ไม่มี ปุ่มหลักก็ไม่ขยับ) */}
                                  <span className={packingPageStyles.actionAnchor}>
                                  {/* ปุ่มหลัก = งานของ role: ฝ่ายแพ็ค → Pack/View, ฝ่ายขาย → Price */}
                                  {canPack && child && isPicked(group) && picked.keys.length >= 2 ? (
                                    /* ติ๊กไว้แพ็ครวมแล้ว: แพ็คเดี่ยวไม่ได้ (เอาติ๊กออกก่อน) */
                                    <button type="button" className={`${packingPageStyles.actionMain} ${packingPageStyles.actionMainPicked}`} disabled title="Selected to pack together. Untick it to pack this SO alone">
                                      <Layers className={packingPageStyles.iconSm} />
                                      <span>Selected</span>
                                    </button>
                                  ) : isAdmin ? (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionMain} ${packingPageStyles.actionMainView}`}
                                      disabled={!hasSaved}
                                      title={hasSaved ? "View packing list" : "No packing list saved yet"}
                                      onClick={() => handleOpenSavedPackingList(packTarget(group))}
                                    >
                                      <FileText className={packingPageStyles.iconSm} />
                                      <span>PL</span>
                                    </button>
                                  ) : canPack ? (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionMain} ${confirmed ? packingPageStyles.actionMainView : ""}`}
                                      onClick={() => setSelectedGroup(packTarget(group))}
                                    >
                                      <PackageCheck className={packingPageStyles.iconSm} />
                                      <span>{confirmed ? "View" : "Pack"}</span>
                                    </button>
                                  ) : canPrice ? (
                                    <button
                                      type="button"
                                      className={`${packingPageStyles.actionMain} ${packingPageStyles.actionMainPrice}`}
                                      disabled={!showPrice}
                                      title={showPrice ? "Set price" : "Available once packing is finished"}
                                      onClick={() => {
                                        /* ใส่การทำงานของปุ่มนี้ตรงนี้ */
                                      }}
                                    >
                                      <CircleDollarSign className={packingPageStyles.iconSm} />
                                      <span>Price</span>
                                    </button>
                                  ) : null}
                                  {/* งานรอง (ดูใบ Packing List / ราคา) อยู่ในเมนู ⋯ ไม่มีก็เว้นช่องไว้ ปุ่มหลักตรงแนวทุกแถว */}
                                  <RowMenu
                                    items={[
                                      isAdmin
                                        ? canPack && !(child && isPicked(group) && picked.keys.length >= 2) && { label: confirmed ? "View packing" : "Pack", icon: PackageCheck, onClick: () => setSelectedGroup(packTarget(group)) }
                                        : hasSaved && { label: "Packing list", icon: FileText, onClick: () => handleOpenSavedPackingList(packTarget(group)) },
                                      canPack && showPrice && { label: "Price", icon: CircleDollarSign, onClick: () => { /* ใส่การทำงานของปุ่มนี้ตรงนี้ */ } },
                                    ].filter(Boolean)}
                                  />
                                  </span>
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
  );

  // 1 PO: มีใบย่อยเดียวและไม่มีอะไรถูกกรองออก = แสดงแถวแพ็คแบบเดิมเลย / หลายใบ = แถว PO + กางดูใบย่อย
  const renderPo = (po) => {
    if (po.subs.length === 1 && po.hiddenSubs === 0) return [renderSubRow(po.subs[0])];
    const leaving = closing.has(po.key);
    const shown = expanded.has(po.key) || po.subs.some(soHit);
    // กำลังหุบ: ปุ่ม/สีแถวกลับเป็นปิดทันที แต่แถว SO ยังอยู่จนแอนิเมชันจบ
    const open = shown && !leaving;
    const tone = { pending: packingPageStyles.statusTagPending, done: packingPageStyles.statusTagDone, cancel: packingPageStyles.statusTagCancel }[po.statusTone] || "";
    const head = (
      <tr
        key={po.key}
        className={`${packingPageStyles.packingRow} ${packingPageStyles.poRow} ${open ? packingPageStyles.poRowOpen : ""}`}
        onClick={() => toggleExpand(po.key)}
      >
        <td style={{ padding: "12px 16px" }}>
          <span className={orderPageStyles.orderPo} style={{ fontWeight: "600", color: "var(--t-0f172a, #0f172a)" }}>
            <span className={orderPageStyles.orderDotSlot}>
              {po.urgent && <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Has urgent SO" title="Has urgent SO" />}
            </span>
            <span><Highlight text={po.poNo} q={searchQ} /></span>
          </span>
          <div
            title={po.customer}
            style={{ fontSize: "11px", marginTop: "2px", marginLeft: "22px", maxWidth: "220px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            <span style={{ color: "var(--t-0c5ca8, #0C5CA8)", fontWeight: "700", fontFamily: "monospace" }}><Highlight text={po.customer} q={searchQ} /></span>
          </div>
        </td>
        <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 8px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }} >
          {/* หลาย SO: บอกจำนวน (ชี้ดูเลข SO ทั้งหมด / กางดูราย SO) */}
          {po.sos.length === 1 ? po.sos[0] : (
            <span className={packingPageStyles.multiVal} title={`${po.sos.length} SOs in this PO\n${po.subs.map((g) => `${g.urgent ? "⚠ " : ""}${g.so} · ${g.week}`).join("\n")}`}>
              {po.sos.length} SOs
            </span>
          )}
        </td>
        <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-0f172a, #0f172a)", padding: "12px 16px", whiteSpace: "nowrap" }}>
          <span className={`${packingPageStyles.multiVal} ${packingPageStyles.multiNum}`} title={`Total of ${po.subs.length} SO/week`}>{po.itemCount.toLocaleString()}</span>
        </td>
        <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-64748b, #64748b)", padding: "12px 16px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
          {(() => {
            // ยอดแพ็ครวมทั้ง PO: ไม่นับ SO ที่ยกเลิก / ใบแพ็ครวม (Combined) นับครั้งเดียว
            const live = po.subs.filter((g) => g.statusTone !== "cancel");
            const total = live.reduce((n, g) => n + g.totalQty, 0);
            const recs = new Set();
            live.forEach((g) => { const r = recFor(g); if (packedProgress(r)) recs.add(r); });
            if (!recs.size) {
              return <span className={`${packingPageStyles.multiVal} ${packingPageStyles.multiNum}`} title={`Total pcs of ${live.length} SO/week`}>{total.toLocaleString()}</span>;
            }
            const packed = Math.min([...recs].reduce((n, r) => n + packedProgress(r).packed, 0), total);
            const full = total > 0 && packed >= total;
            return (
              <span className={`${packingPageStyles.qtyProgress} ${packingPageStyles.qtyRoll} ${full ? packingPageStyles.qtyFull : ""} ${String(packed).length + String(total).length > 6 ? packingPageStyles.qtyLong : ""}`} title={`Whole PO: ${packed.toLocaleString()} of ${total.toLocaleString()} pcs packed (${total > 0 ? Math.floor((packed / total) * 100) : 0}%, ${live.length} SO/week)`}>
                <span className={packingPageStyles.qtyNums}>
                  <span className={packingPageStyles.qtyPacked}>{packed.toLocaleString()}</span>
                  <span className={packingPageStyles.qtySlash}>/</span>
                  <span className={packingPageStyles.qtyTotal}>{total.toLocaleString()}</span>
                </span>
                <span className={packingPageStyles.qtyBar}>
                  <span style={{ width: `${total > 0 ? Math.round((packed / total) * 100) : 0}%` }} />
                </span>
              </span>
            );
          })()}
        </td>
        <td style={{ textAlign: "center", fontWeight: "600", color: "var(--t-brand, #0C5CA8)", whiteSpace: "nowrap", position: "relative" }}>
          {/* หลายสัปดาห์: แสดงสัปดาห์ที่ค้างนานสุด (ใบที่ยังไม่เสร็จ) ชี้ดูทุกสัปดาห์ */}
          {po.weekNums.length > 1 ? (
            /* ค่าอยู่กลางช่อง ⓘ ลอยติดด้านขวาของค่า (ไม่ดันค่าออกจากกลาง) */
            <span className={packingPageStyles.hintAnchor}>
              <span className={packingPageStyles.multiVal} title={`Oldest pending week shown\nAll weeks: ${po.weekTitle}`}>
                {po.focusWeekLabel}
              </span>
              <span className={packingPageStyles.hintEdge} title={`Oldest pending week shown\nAll weeks: ${po.weekTitle}`}>
                <Info />
              </span>
            </span>
          ) : po.weekLabel}
        </td>
        <td style={{ textAlign: "center", whiteSpace: "nowrap", position: "relative" }}>
          {po.agingDays == null ? (
            <span className={orderPageStyles.dash}>-</span>
          ) : (
            /* แสดงค่าที่ด่วนที่สุด (แบบเดียวกับที่ใช้เรียง) ชี้ดูช่วงของทุก SO / ⓘ ลอยติดด้านขวา */
            <span className={packingPageStyles.hintAnchor}>
            <span
              style={{ fontWeight: 600, color: { overdue: "var(--aging-overdue, #dc2626)", urgent: "var(--aging-urgent, #d97706)", ok: "var(--aging-ok, #059669)" }[po.agingLevel] || "var(--color-slate-700)" }}
              className={po.agingMin !== po.agingMaxAll ? packingPageStyles.multiVal : undefined}
              title={po.agingMin !== po.agingMaxAll ? `Most overdue shown\nAll SOs: ${po.agingMin} to ${po.agingMaxAll} days` : undefined}
            >
              {po.agingDays}
            </span>
              {po.agingMin !== po.agingMaxAll && (
                <span className={packingPageStyles.hintEdge} title={`Most overdue shown\nAll SOs: ${po.agingMin} to ${po.agingMaxAll} days`}>
                  <Info />
                </span>
              )}
            </span>
          )}
        </td>
        <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
          <div className={packingPageStyles.statusInline}>
            {/* แพ็คเสร็จแค่บาง SO = บอกจำนวนที่เสร็จแทนคำว่า Pending */}
            {po.statusTone === "pending" && po.doneSubs > 0 ? (
              <span className={`${packingPageStyles.statusTag} ${packingPageStyles.statusTagPending} ${packingPageStyles.statusTagWorking}`} title={`${po.doneSubs} of ${po.activeSubs} SO/week finished`}>
                <span className={packingPageStyles.statusCount}>{po.doneSubs}/{po.activeSubs}</span>
                <span>Finish</span>
              </span>
            ) : (
              <span className={`${packingPageStyles.statusTag} ${tone}`}>{po.statusLabel}</span>
            )}
            <span className={packingPageStyles.infoSlot} aria-hidden="true" />
          </div>
        </td>
        <td style={{ padding: "12px 16px 12px 16px", whiteSpace: "nowrap" }}>
          <div className={packingPageStyles.actionGroup}>
            {/* ติ๊ก SO แล้ว = ปุ่มแพ็คที่เลือก (1 ใบ = แพ็คเดี่ยว / 2 ใบขึ้นไป = แพ็ครวม) / ปกติ = ปุ่มกางดู SO */}
            {canPack && picked.po === po.poKey && picked.keys.length >= 1 ? (
              <button
                type="button"
                className={packingPageStyles.comboBtn}
                onClick={(e) => { e.stopPropagation(); packPicked(po); }}
                title={picked.keys.length === 1 ? "Pack the selected SO" : "Pack the selected SOs together in one packing list"}
              >
                {/* "Pack" + จำนวนที่เลือกเป็นป้ายขาว (ขนาดเท่าปุ่ม Pack ปกติ) */}
                <span>Pack</span>
                <span className={packingPageStyles.comboCount}>{picked.keys.length}</span>
              </button>
            ) : (
              <button
                type="button"
                className={packingPageStyles.poExpand}
                title={open ? "Hide SOs of this PO" : "Show SOs of this PO"}
                aria-expanded={open}
                onClick={(e) => { e.stopPropagation(); toggleExpand(po.key); }}
              >
                <span>{open ? "Hide" : "Show"}</span>
                <ChevronDown className={`${packingPageStyles.poExpandIcon} ${open ? packingPageStyles.poExpandOpen : ""}`} />
              </button>
            )}
          </div>
        </td>
      </tr>
    );
    if (!shown) return [head];
    const ordered = [...po.subs].sort((a, b) => b.urgent - a.urgent);
    orderedSubsRef.current.set(po.poKey, ordered);
    const rows = [head, ...ordered.map((g, i) => renderSubRow(g, true, leaving, i === ordered.length - 1))];
    // ใบที่ถูกกรองออก (สัปดาห์/สถานะอื่น): ไม่แสดงแถว บอกแค่จำนวน
    if (po.hiddenSubs > 0) {
      rows.push(
        <tr key={`${po.key}__hidden`} className={`${packingPageStyles.subRow} ${packingPageStyles.subHiddenRow} ${leaving ? packingPageStyles.subRowOut : ""}`}>
          <td colSpan={8} className={packingPageStyles.subHidden}>
            +{po.hiddenSubs} more SO/week not in this filter
          </td>
        </tr>
      );
    }
    return rows;
  };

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
                          borderRadius: "4px",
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

                  <Dropdown
                    value={statusFilter}
                    onChange={setStatusFilter}
                    title="Filter by packing status"
                    className={orderPageStyles.filterStatus}
                    menuMinWidth={120}
                    options={STATUS_FILTER_OPTIONS.map((o) => ({
                      ...o,
                      label: o.value === "all" ? "All statuses" : o.label,
                    }))}
                  />

                  <button
                    type="button"
                    className={`order-urgent-filter ${urgentOnly ? orderPageStyles.orderUrgentFilterOn : ""}`}
                    aria-pressed={urgentOnly}
                    disabled={loading || noFile || !!error || groupedOrders.length === 0}
                    title={urgentOnly ? "Show all" : "Show urgent only"}
                    onClick={() => { lockCurrentWidths(); setUrgentOnly((v) => !v); }}
                  >
                    <TriangleAlert className={orderPageStyles.orderUrgentIcon} />
                    Urgent
                    <strong className={orderPageStyles.urgentCount}>{urgentCount.toLocaleString()}</strong>
                  </button>

                  <ResetFilterButton active={filtersDirty} onClick={resetFilters} title="Reset filters" />
                </div>
              </div>

              {/* ดูเฉพาะ Urgent: ขอบ/พื้นตารางโทนแดงแบบหน้า Orders */}
              <div className={`table-card ${urgentOnly ? `${orderPageStyles.urgentView} ${packingPageStyles.urgentRows}` : ""}`} style={{ position: "relative" }}>
              {showBusy && <LoadingCenter>Updating...</LoadingCenter>}
              <div ref={tableScrollRef} className={`table-scroll ${packingPageStyles.packingScroll}`} style={showBusy ? { pointerEvents: "none" } : undefined}>
                <table
                  style={pageWidths ? { width: pageWidths.reduce((x, y) => x + y, 0), tableLayout: "fixed" } : undefined}
                >
                  <thead>
                    <tr>
                      <th style={{ minWidth: "220px", padding: "12px 16px" }}>
                        <span className={orderPageStyles.orderDotSlot} />Customer
                      </th>
                      <th style={{ textAlign: "center", minWidth: "100px", padding: "12px 8px" }}>SO</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }} title="Number of different parts in this order">Items</th>
                      <th style={{ textAlign: "center", minWidth: "90px", padding: "12px 16px" }}>Q'TY</th>
                      {sortTh("week", "Week", "90px")}
                      {sortTh("aging", "Aging (days)", "110px")}
                      <th style={{ textAlign: "center", minWidth: "140px", padding: "12px 16px" }}>Status Packed</th>
                      <th style={{ textAlign: "center", minWidth: "180px", padding: "12px 16px" }}>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {/* มีข้อมูลแล้วแต่รายการยังวาดไม่เสร็จ (ตอนเปิดหน้า) = โชว์โหลดหมุนแทนตารางว่าง */}
                    {loading || (filteredGroups.length > 0 && shownGroups.length === 0) ? (
                      <tr>
                        <td colSpan={8} className="empty-state" style={{ padding: "32px 12px" }}>
                          <LoadingCenter>Loading orders...</LoadingCenter>
                        </td>
                      </tr>
                    ) : noFile || error || filteredGroups.length === 0 ? (
                      // ข้อความจริงอยู่ใน overlay ด้านล่าง (เหมือนหน้า Orders) แถวนี้แค่กันความสูง
                      <tr className={orderPageStyles.emptyRow}>
                        <td colSpan={8} />
                      </tr>
                    ) : (
                      shownGroups.flatMap(renderPo)
                    )}
                  </tbody>
                </table>
              </div>
              {!loading && (noFile || error || filteredGroups.length === 0) && (
                <div className={`${orderPageStyles.emptyOverlay} ${error ? orderPageStyles.emptyOverlayError : ""}`}>
                  {noFile ? (
                    <EmptyState
                      icon={FileX}
                      title="No file uploaded yet"
                      desc="Upload an Excel file on the Files page first."
                      action={onNavigate && { label: "Go to Files", icon: FolderUp, onClick: () => onNavigate("file") }}
                    />
                  ) : error ? (
                    <EmptyState icon={TriangleAlert} title="Couldn't load packing data" desc={error} />
                  ) : (
                    <EmptyState icon={SearchX} title="No orders found" desc="Try a different search or filter" />
                  )}
                </div>
              )}
              <div className="table-footer">
                {packingError && <span style={{ color: "var(--t-ef4444, #ef4444)" }}>{packingError}</span>}
                <span>{loading || error || noFile ? "" : `Showing ${filteredGroups.length.toLocaleString()} of ${totalPos.toLocaleString()} POs`}</span>
                {!loading && !error && !noFile && filteredGroups.length > PAGE && (
                  <span className={orderPageStyles.pager}>
                    <button type="button" onClick={() => goPage(Math.max(pageStart - PAGE, 0))} disabled={pageStart === 0}>‹ Previous</button>
                    Rows {(pageStart + 1).toLocaleString()}–{Math.min(pageStart + PAGE, filteredGroups.length).toLocaleString()} of {filteredGroups.length.toLocaleString()}
                    <button type="button" onClick={() => goPage(pageStart + PAGE)} disabled={pageStart + PAGE >= filteredGroups.length}>Next ›</button>
                  </span>
                )}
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
            onDone={(msg) => {
              // ออกใบเสร็จแล้ว กลับหน้ารายการรอแพ็คพร้อมแจ้งเตือน
              setSelectedGroup(null);
              setToast(msg);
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
          canExport={Boolean(previewPacking?.canExport)}
          onClose={() => {
            setPreviewPacking(null);
            if (cameFromOrdersRef.current) {
              cameFromOrdersRef.current = false;
              window.history.back();
            }
          }}
        />

        {/* ยืนยันก่อนแพ็ครวมหลาย SO */}
        {confirmCombo && createPortal(
          <div className={packingPageStyles.confirmBackdrop} onMouseDown={(e) => e.target === e.currentTarget && setConfirmCombo(null)}>
            <div className={packingPageStyles.confirmBox} role="dialog" aria-modal="true" aria-labelledby="combo-confirm-title">
              <div className={packingPageStyles.confirmIcon}><Layers /></div>
              <h3 id="combo-confirm-title">Pack {confirmCombo.subs.length} SOs together?</h3>
              <p>PO <strong>{confirmCombo.po.poNo}</strong> · {confirmCombo.po.customer}</p>
              <ul className={packingPageStyles.confirmList}>
                {confirmCombo.subs.map((g) => (
                  <li key={g.key}>
                    <span>SO {g.so}</span>
                    <span>{g.week} · {g.itemCount.toLocaleString()} items · {g.totalQty.toLocaleString()} pcs</span>
                  </li>
                ))}
              </ul>
              <p className={packingPageStyles.confirmNote}>These SOs will share one packing list. You can split them again while it is still a draft.</p>
              <div className={packingPageStyles.confirmActions}>
                <button type="button" className={packingPageStyles.confirmCancel} onClick={() => setConfirmCombo(null)}>Cancel</button>
                <button type="button" className={packingPageStyles.comboBtn} onClick={startCombo} autoFocus>
                  <Layers className={packingPageStyles.iconSm} />
                  Pack together
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* วาดที่ body: ไม่ถูกแอนิเมชันของหน้า (transform) ดึงไปอยู่กลางจอระหว่างโหลด */}
        {toast && createPortal(
          <div className={wsStyles.toast} role="status">
            <CheckCircle2 className={wsStyles.toastIcon} />
            <div className={wsStyles.toastBody}>
              <strong>{toast.text}</strong>
              {toast.sub && <span>{toast.sub}</span>}
            </div>
            <button type="button" className={wsStyles.alertClose} onClick={() => setToast(null)} title="Dismiss">
              <X className={wsStyles.iconXs} />
            </button>
          </div>,
          document.body
        )}
      </main>
    </div>
  );
}
