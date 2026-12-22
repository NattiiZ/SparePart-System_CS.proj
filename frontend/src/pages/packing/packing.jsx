// หน้า Packing: ตารางใบแพ็คต่อ PO กางดูราย SO และเลือกแพ็ครวม
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useAfterDelay from "../../hooks/use-after-delay";
import useDelayedFlag from "../../hooks/use-delayed-flag";
import useFilterFade from "../../hooks/use-filter-fade";
import useModalExit from "../../hooks/use-modal-exit";
import { createPortal } from "react-dom";
import { CalendarRange, ChevronDown, Layers, CircleDollarSign, Info, ChevronUp, ChevronsUpDown, FileText, FileX, FolderUp, PackageCheck, SearchX, TriangleAlert } from "lucide-react";
import Highlight from "../../components/highlight";
import TableCount from "../../components/table-count";
import { getErrorMessage, getOrderSheet, getOrderSheets, getPackingSummaries, peekPackingSummaries, watchOrderVersion } from "../../services/api";
import StatusTabs from "../../components/status-tabs";
import { ORDER_TYPES, getParam, getSearchParam, setParams } from "../../utils/route";
import {
  extractWeekNumber,
  findSheetForCategory,
  parseOrdersFromPreview,
  cachedOrdersFor,
} from "../../services/orders";
import Dropdown from "../../components/dropdown";
import LoadingCenter from "../../components/loading-center";
import EmptyState from "../../components/empty-state";
import ResetFilterButton from "../../components/reset-filter";
import { openPackingList } from "./open-packing-list";
import PackingWorkstation from "./station/packing-station";
import PackingPricePage from "./price/packing-price";

import "../../styles/components/dropdown.css";
import "../../styles/pages/packing.css";
import "../../styles/pages/orders.css";
import Pager from "../../components/pager";
import PackingInfo from "./packing-info";
import PackingRowMenu from "./packing-menu";
import { groupOrdersForPacking, poKeyOf, soLooksWrong, groupByPo, buildCombo, packedProgress } from "./packing-groups";
import { AGING_CLASS } from "../orders/orders-display";
import { canOpenMenu, packingTableTitle, MENU_ANIM_MS, TABLE_PAGE_SIZE as PAGE } from "../../config";

// ---------- ค่าคงที่ของหน้า ----------
// ใบย่อย (หน่วยที่แพ็ค) = 1 ลูกค้า / 1 SO / 1 PO ในสัปดาห์นั้น แล้วตารางรวมใบย่อยเป็น 1 แถวต่อ PO (กางดูได้)
const NO_GROUPS = [];


// คอลัมน์ที่เรียงได้ (เฉพาะที่หน้า Orders เรียงได้เหมือนกัน)
const SORT_VALUE = {
  week: (g) => g.weekNum || null,
  aging: (g) => g.agingDays ?? null,
};

// คีย์ใบรวมใหม่ (ไม่ซ้ำกันด้วยเวลา) หลาย PO ใช้ชื่อ PO แรก สมาชิกจริงดูจากรายการในใบ
const newComboKey = (subs) => `combo__${poKeyOf(subs[0])}__${Date.now()}`;

export default function PackingPage({ currentUser, onNavigate }) {
  // หมวดหมู่เลือกจากเมนูย่อยใน Navbar (?type=spare|door) หน้าจะโหลดใหม่ทุกครั้งที่เปลี่ยน
  // "normal" (Spare Part - Sheet Planning) | "job_door" (Door Foam - Sheet Door)
  const [orderCategory] = useState(() =>
    getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) === "door" ? "job_door" : "normal"
  );
  const [searchText, setSearchText] = useState(getSearchParam);
  // แก้คำค้นหาแล้ว เอา ?q= ออกจาก URL กด F5 จะได้ไม่กลับไปค้นหาคำเดิม
  useEffect(() => {
    if (searchText !== getSearchParam()) setParams({ q: null });
  }, [searchText]);
  const [selectedWeek, setSelectedWeek] = useState("all");
  const defaultWeek = "all"; // เริ่มต้น/รีเซ็ต = ทุกสัปดาห์
  // แท็บบน: todo = ยังไม่ทำ / done = ทำแล้ว (ฝ่ายแพ็ค = แพ็ค, ฝ่ายขาย = ทำราคา)
  const [statusFilter, setStatusFilter] = useState(() => getParam("tab", [{ id: "todo" }, { id: "done" }, { id: "priced" }], "todo"));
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
  const [priceTarget, setPriceTarget] = useState(null); // { group }
  const [packingMap, setPackingMap] = useState(() => Object.fromEntries((peekPackingSummaries() ?? []).map((r) => [r.key, r]))); // key -> สรุปสถานะ (draft/confirmed) จากฐานข้อมูล
  const [packingError, setPackingError] = useState("");
  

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

  // เปิดหน้าราคา (หน้านั้นโหลดรายการจากใบ Packing List ที่บันทึกไว้เอง)
  const handleOpenPrice = (group) => {
    rememberScroll();
    setPriceTarget({ group: packTarget(group) });
  };

  // silent = รีเฟรชเบื้องหลังเพราะมีข้อมูลใหม่: พลาดก็เก็บตารางเดิมไว้
  const fetchRealOrders = async (category, silent = false) => {
    try {
      // มีข้อมูลที่จำไว้ = ไม่ต้องขึ้นหน้าโหลด ตารางยังแสดงอยู่ระหว่างเช็กของใหม่
      if (!cached) setLoading(true);
      setError("");
      setNoFile(false);

      // 1. ชีตที่มีข้อมูลในระบบ (DB) ว่าง = ยังไม่เคยนำเข้าไฟล์
      const { sheets, version } = await getOrderSheets();
      if (!Array.isArray(sheets) || sheets.length === 0) {
        setNoFile(true);
        setOrders([]);
        return;
      }

      // 2. เลือกชีตของหมวดนี้
      const targetSheet = findSheetForCategory(sheets, category);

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
  // เลขชุดแพ็ครวม (คีย์ใบย่อย -> 1, 2, ...) เลขเดียวกัน = แพ็คด้วยกัน ไม่ซ้ำกันทั้งตารางเพราะชุดเดียวมีได้หลาย PO (ไม่นับชุดที่ส่งแล้ว)
  const comboNo = useMemo(() => {
    const no = new Map(), byRec = new Map();
    groupedOrders.forEach((g) => {
      const rec = memberOf.get(g.key);
      if (!rec || rec.shipDate) return;
      if (!byRec.has(rec)) byRec.set(rec, byRec.size + 1);
      no.set(g.key, byRec.get(rec));
    });
    return no;
  }, [groupedOrders, memberOf]);
  // สถานะการแพ็คของใบย่อย = ใบของตัวเอง หรือใบรวมที่อยู่
  const recFor = (g) => packingMap[g.key] || memberOf.get(g.key);
  // ใบที่จะเปิดแพ็ค/ดู: ใบย่อยที่อยู่ในใบรวม = เปิดใบรวม
  const packTarget = (g) => {
    const combo = memberOf.get(g.key);
    if (!combo) return g;
    const subs = combo.members.map((k) => subByKey.get(k)).filter(Boolean);
    return subs.length ? buildCombo(subs, combo.key) : g;
  };

  const canPack = currentUser?.role !== "sales";
  // แอดมิน: ปุ่มหลักในแถว SO = ดูใบ Packing List (แพ็ค/ดูโต๊ะแพ็ค ย้ายไปเมนู ⋯)
  const isAdmin = ["superadmin", "admin"].includes(currentUser?.role);
  const canPrice = ["superadmin", "admin", "sales"].includes(currentUser?.role);
  const priceView = currentUser?.role === "sales";
  // SO ที่ยกเลิก/ส่งแล้วไม่แสดง / ฝ่ายขายเห็นเฉพาะงานที่แพ็คเสร็จแล้ว (แท็บ ยังไม่ทำราคา / ทำราคาแล้ว)
  const tabOf = (group) => {
    if (group.statusTone === "cancel") return null;
    // ส่งแล้ว = จบงานในหน้านี้ ไปอยู่หน้า Shipment (Shipped) ที่เดียว
    if (recFor(group)?.shipDate) return null;
    if (priceView) {
      if (group.statusTone !== "done") return null;
      return recFor(group)?.priceStatus === "confirmed" ? "done" : "todo";
    }
    // แอดมิน: ดูทั้งสายงาน ยังไม่แพ็ค -> แพ็คแล้วรอทำราคา -> ทำราคาแล้ว
    if (isAdmin) {
      if (group.statusTone !== "done") return "todo";
      return recFor(group)?.priceStatus === "confirmed" ? "priced" : "done";
    }
    return group.statusTone === "done" ? "done" : "todo";
  };
  const TABS = priceView
    ? [{ id: "todo", label: "No Price" }, { id: "done", label: "Priced" }]
    : isAdmin
      ? [{ id: "todo", label: "Not Packed" }, { id: "done", label: "Packed" }, { id: "priced", label: "Priced" }]
      : [{ id: "todo", label: "Not Packed" }, { id: "done", label: "Packed" }];

  // เปิดแก้ใหม่ (ย้อนสถานะ) ในหน้าแพ็ค/ราคา แล้วย้อนกลับมา: ตามไปแท็บที่แถวนั้นย้ายไปอยู่ (งานปกติอยู่แท็บเดิม)
  const followRef = useRef(null);
  const markFollow = (g) => { followRef.current = g ? [g.key, ...(g.members || [])] : null; };
  useEffect(() => {
    if (selectedGroup || priceTarget || !followRef.current) return;
    const keys = followRef.current;
    followRef.current = null;
    const g = groupedOrders.find((x) => keys.includes(x.key));
    const t = g && tabOf(g);
    if (t && t !== statusFilter) setStatusFilter(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup, priceTarget]);

  // รายการ Week ทั้งหมดที่มีในไฟล์ เรียงจากสัปดาห์ล่าสุด (มากไปน้อย)
  const availableWeeks = useMemo(() => {
    const weeks = new Set(groupedOrders.filter((group) => group.weekNum > 0).map((group) => group.week));
    return [...weeks].sort((a, b) => extractWeekNumber(b) - extractWeekNumber(a));
  }, [groupedOrders]);

  const matchesSearch = (group, q) =>
    !q || [group.customer, group.poNo, group.so, group.week, group.statusLabel, group.aging]
      .some((v) => String(v || "").toLowerCase().includes(q));

  // กรองตาม Week และคำค้นหา
  const matchedGroups = useMemo(() => {
    return groupedOrders.filter((group) => {
      if (selectedWeek && selectedWeek !== "all") {
        if (group.weekNum !== extractWeekNumber(selectedWeek)) return false;
      }
      if (tabOf(group) !== statusFilter) return false;

      return matchesSearch(group, searchText.toLowerCase().trim());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedOrders, selectedWeek, searchText, statusFilter, packingMap, memberOf, priceView]);

  // จำนวนใบย่อยทั้งหมดของแต่ละ PO (ไว้บอกว่ามีสัปดาห์/SO อื่นที่ถูกกรองออก)
  const subsPerPo = useMemo(() => {
    const m = new Map();
    groupedOrders.forEach((g) => { if (g.statusTone !== "cancel") m.set(poKeyOf(g), (m.get(poKeyOf(g)) || 0) + 1); });
    return m;
  }, [groupedOrders]);

  // จำนวนในแต่ละแท็บ
  const tabCounts = useMemo(() => {
    const c = { todo: 0, done: 0, priced: 0 };
    groupedOrders.forEach((g) => { const t = tabOf(g); if (t) c[t] += 1; });
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedOrders, packingMap, memberOf, priceView]);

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
  // SO ที่ติ๊กเลือกไว้แพ็ครวม (คีย์ใบย่อย) เลือกข้าม PO / ข้ามลูกค้าได้
  const [pickedKeys, setPickedKeys] = useState([]);
  // ข้อมูลเปลี่ยนระหว่างเลือก (คนอื่นแพ็คไปแล้ว / แถวหายจากไฟล์) = ตัดออกเอง
  const pickedSubs = pickedKeys.map((k) => subByKey.get(k)).filter((g) => g && !recFor(g) && g.statusTone === "pending");
  const pickedSet = new Set(pickedSubs.map((g) => g.key));
  const pickedPos = new Set(pickedSubs.map(poKeyOf));
  const isPicked = (g) => pickedSet.has(g.key);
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
    setPicks(range, !isPicked(g));
    lastPickRef.current = { po, key: g.key };
  };
  const setPicks = (subs, on) => {
    const keys = new Set(pickedSet);
    subs.forEach((x) => (on ? keys.add(x.key) : keys.delete(x.key)));
    setPickedKeys([...keys]);
  };
  const clearPicks = () => setPickedKeys([]);
  // กด "Pack N SOs" = ถามยืนยันก่อน (แสดง SO ที่จะรวม) ค่อยเปิดโต๊ะแพ็ค
  const [confirmCombo, setConfirmCombo] = useState(null); // { subs, pos }
  const [comboClosing, closeCombo] = useModalExit(() => setConfirmCombo(null));
  const packPicked = () => {
    const subs = [...pickedSubs].sort((a, b) => a.poNo.localeCompare(b.poNo) || a.so.localeCompare(b.so) || (a.weekNum || 0) - (b.weekNum || 0));
    if (!subs.length) return;
    // เลือกใบเดียว = แพ็คเดี่ยวเลย ไม่ต้องยืนยัน
    if (subs.length === 1) {
      clearPicks();
      openStation(subs[0]);
      return;
    }
    setConfirmCombo({ subs, pos: groupByPo(subs, new Map()) });
  };
  const startCombo = () => {
    const { subs } = confirmCombo;
    setConfirmCombo(null);
    clearPicks();
    openStation(buildCombo(subs, newComboKey(subs)));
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
  // ตำแหน่งที่เลื่อนอยู่ตอนเปิดหน้าแพ็ค/ราคา กลับมาแล้วเลื่อนไปที่เดิม
  const savedScrollRef = useRef(null);
  const rememberScroll = () => {
    const box = tableScrollRef.current;
    savedScrollRef.current = { top: box?.scrollTop ?? 0, left: box?.scrollLeft ?? 0, page: window.scrollY };
  };
  const openStation = (group) => {
    rememberScroll();
    setSelectedGroup(group);
  };
  const inDetail = !!selectedGroup || !!priceTarget;
  // ตัวกรอง/เรียงเปลี่ยน → กลับหน้าแรกและเลื่อนขึ้นบนสุด
  useLayoutEffect(() => {
    setPageStart(0);
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
    // ดูเฉพาะตัวกรอง/เรียง: ข้อมูลโหลดใหม่ (เช่น กลับจากหน้าแพ็ค) ไม่เด้งไปหน้าแรก
  }, [searchText, selectedWeek, statusFilter, urgentOnly, sort]);
  // ข้อมูลใหม่มีน้อยลงจนหน้าที่เปิดอยู่ว่าง = ถอยไปหน้าสุดท้าย
  if (pageStart > 0 && filteredGroups.length > 0 && pageStart >= filteredGroups.length) {
    setPageStart(Math.floor((filteredGroups.length - 1) / PAGE) * PAGE);
  }
  const goPage = (start) => {
    setPageStart(start);
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
  };
  const pageGroups = useMemo(() => filteredGroups.slice(pageStart, pageStart + PAGE), [filteredGroups, pageStart]);
  // เปิดหน้า: รอเมนูย่อยหดเสร็จ + สถานะการแพ็คมาก่อน ค่อยวาดรายการ (เมนูลื่น ตารางไม่ขยับ) หลังจากนั้นวาดตามปกติ
  const afterMenuAnim = useAfterDelay(MENU_ANIM_MS);
  const packingKnown = packingReady || !!packingError;
  const filterKey = [selectedWeek, urgentOnly, sort.key, sort.dir, pageStart].join("|");
  // แท็บกับแถวไปด้วยกัน: การ์ดตารางสลับ (เล่น transition) ตอนแถวของแท็บใหม่พร้อมแล้ว ไม่ใช่ตอนยังเป็นแถวเดิม
  const tableView = useMemo(
    () => ({ tab: statusFilter, groups: afterMenuAnim && packingKnown ? pageGroups : NO_GROUPS, filterKey }),
    [statusFilter, afterMenuAnim, packingKnown, pageGroups, filterKey]
  );
  const { tab: shownTab, groups: shownGroups, filterKey: shownFilterKey } = useDeferredValue(tableView, { tab: statusFilter, groups: NO_GROUPS, filterKey: null });
  const tbodyRef = useRef(null);
  useFilterFade(tbodyRef, shownFilterKey);
  // ยังวาดหน้าใหม่ไม่เสร็จ (ชุดเดิมยังโชว์) / เกิน 300ms ค่อยขึ้นโหลด เร็วกว่านั้นสลับเลย
  const showBusy = useDelayedFlag(afterMenuAnim && packingKnown && shownGroups !== pageGroups, 300);
  // กรอบ Q'TY กว้างเท่ากันทุกแถว พอดีกับตัวเลขที่ยาวสุดที่แสดงอยู่: วัดความกว้างจริงของเลข แล้วตั้ง --qty-w ให้ทั้งตาราง
  useLayoutEffect(() => {
    const box = tableScrollRef.current;
    if (!box) return;
    let side = 0, slash = 0;
    box.querySelectorAll(`.packing-qty-progress .packing-qty-packed, .packing-qty-progress .packing-qty-total`).forEach((el) => { side = Math.max(side, el.offsetWidth); });
    box.querySelectorAll(`.packing-qty-progress .packing-qty-slash`).forEach((el) => { slash = Math.max(slash, el.offsetWidth); });
    // เลขซ้าย/ขวาช่องเท่ากัน (/ อยู่กลาง) + ช่องไฟ 3px×2 + padding กรอบหลาย SO 8px×2 + เผื่อ 2px
    if (side) box.style.setProperty("--qty-w", `${side * 2 + slash + 6 + 16 + 2}px`);
  }, [shownGroups, expanded, inDetail]);

  // กลับมาที่ตาราง: เลื่อนไปตำแหน่งเดิม (รอจนมีแถวแล้ว)
  useLayoutEffect(() => {
    const saved = savedScrollRef.current;
    const box = tableScrollRef.current;
    if (!saved || inDetail || loading || !box || !shownGroups.length) return;
    box.scrollTop = saved.top;
    box.scrollLeft = saved.left;
    window.scrollTo(0, saved.page);
    savedScrollRef.current = null;
  }, [inDetail, loading, shownGroups]);

  const filtersDirty = !!searchText || selectedWeek !== defaultWeek || urgentOnly || !!sort.key;
  const resetFilters = () => {
    setSearchText("");
    setSelectedWeek(defaultWeek);
    setUrgentOnly(false);
    setSort({ key: null, dir: "asc" });
  };

  const sortTh = (key, label, widthClass) => {
    const active = sort.key === key;
    const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
    return (
      <th
        className={`packing-th-sort ${widthClass}`}
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          className={`orders-sort-btn ${active ? "orders-sort-btn-on" : ""}`}
          onClick={() => toggleSort(key)}
          title="Sort"
        >
          {label}
          <Icon className="orders-sort-icon" />
        </button>
      </th>
    );
  };

  // ช่องติ๊กมีเฉพาะแท็บ Not Packed แท็บอื่นเว้นที่ไว้ คอลัมน์ตรงกันทุกแท็บ
  const showPick = canPack && shownTab === "todo";
  const pickOpen = showPick && pickedSubs.length > 0;
  // เลขบนแถบแพ็ครวม: ตอนแถบกำลังหุบค้างเลขล่าสุดไว้ ไม่กระพริบเป็น 0
  const [pickCount, setPickCount] = useState({ pos: 0, subs: 0 });
  if (pickOpen && (pickCount.pos !== pickedPos.size || pickCount.subs !== pickedSubs.length)) {
    setPickCount({ pos: pickedPos.size, subs: pickedSubs.length });
  }
  // ช่องติ๊กหน้าแถว PO = เลือก/ยกเลิกทุก SO ของ PO ที่แสดงอยู่และยังไม่มีใบแพ็ค
  const poPick = (subs) => {
    if (!showPick) return null;
    const free = subs.filter(canPickSub);
    const on = free.filter(isPicked).length;
    const all = free.length > 0 && on === free.length;
    const title = free.length
      ? "Select this PO to pack. Tick more POs to pack them together"
      : "Already packed, or has its own packing list";
    return (
      <label className="packing-po-pick" title={title} onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          className="packing-sub-pick"
          ref={(el) => { if (el) el.indeterminate = on > 0 && !all; }}
          checked={all}
          disabled={!free.length}
          onChange={() => setPicks(free, !all)}
          aria-label={`Select PO ${subs[0].poNo}`}
        />
      </label>
    );
  };

  // แท็กเลขชุดแพ็ครวม (วาดเลขใน SVG ให้อยู่กลางวงพอดี ไม่ขึ้นกับความสูงบรรทัดของฟอนต์)
  const comboTag = (g) => {
    const no = comboNo.get(g.key);
    if (!no) return null;
    const members = memberOf.get(g.key).members.map((k) => subByKey.get(k)).filter(Boolean);
    return (
      <span
        className={`packing-combo-num ${["packing-combo-c1", "packing-combo-c2", "packing-combo-c3", "packing-combo-c4"][(no - 1) % 4]}`}
        title={`Combined set ${no}\n${members.map((m) => `PO ${m.poNo} · SO ${m.so}`).join("\n")}`}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <text x="8" y="8" dy="0.36em" textAnchor="middle">{no}</text>
        </svg>
      </span>
    );
  };

  // แถวใบย่อย (1 SO + 1 Week) = หน่วยที่แพ็ค / child = แสดงใต้แถว PO ที่กางอยู่
  const renderSubRow = (group, child = false, leaving = false, last = false) => (
                        <tr key={group.key} className={`packing-row ${child ? "packing-subRow" : ""} ${child && last ? "packing-subRowLast" : ""} ${leaving ? "packing-subRowOut" : ""} ${child && soHit(group) ? "packing-subRowHit" : ""} ${isPicked(group) ? "packing-subRowPicked" : ""} ${group.statusTone === "cancel" ? "packing-rowCancel" : ""}`}>
                          {child ? (
                            /* แถว SO ใต้ PO: ช่องติ๊ก + เลข SO + ป้าย (Urgent/Combined) + สัปดาห์/วันส่ง */
                            <td className="packing-cell-sub">
                              <label className="packing-subLabel">
                                {/* ช่องติ๊กอยู่หน้าสุด (ตรงกับช่องไอคอนของแถว PO) */}
                                <span className="packing-sub-pick-slot">
                                  {showPick && (() => {
                                    const blocked = !canPickSub(group);
                                    return (
                                      <input
                                        type="checkbox"
                                        className="packing-sub-pick"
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
                                <span className="packing-sub-text">
                                  <span className="packing-sub-so">
                                    <Highlight text={group.so} q={searchQ} />
                                    {group.urgent && <TriangleAlert className="packing-sub-urgent" role="img" aria-label="Urgent" title="Urgent" />}
                                    {comboTag(group)}
                                  </span>
                                  <span className="packing-sub-of" title={`PO ${group.poNo}`}>
                                    <span className="packing-sub-po"><Highlight text={group.poNo} q={searchQ} /></span>
                                  </span>
                                </span>
                              </label>
                            </td>
                          ) : (
                            /* ชื่อผู้สั่ง + รายละเอียดใบสั่งซื้อย่อย (SO + PO) */
                            <td className={`packing-cell-customer ${canPack ? "packing-cell-pick" : ""}`}>
                              {poPick([group])}
                              {/* ช่องหน้าเลข PO กว้างตายตัว (มี/ไม่มีไอคอนด่วน เลข PO ก็ตรงแนว) เหมือนหน้า Orders */}
                              <span className="orders-order-po packing-po-number">
                                <span className="orders-order-dot-slot">
                                  {group.urgent && (
                                    <TriangleAlert className="orders-order-urgent-mark" role="img" aria-label="Urgent" title="Urgent" />
                                  )}
                                </span>
                                <span className="packing-po-text" title={group.poNo}><Highlight text={group.poNo} q={searchQ} /></span>
                                {comboTag(group)}
                              </span>
                              <div
                                title={group.customer}
                                className="packing-customer-line packing-customer-line-muted"
                              >
                                <span className="packing-customer-name">
                                 <Highlight text={group.customer} q={searchQ} />
                                </span>
                              </div>
                            </td>
                          )}

                          <td className="packing-cell-so">
                            {soLooksWrong(group.so) ? (
                              <span className="packing-soWarn" title="This SO doesn't look like a valid SO number. Check the Excel file.">
                                <Highlight text={group.so} q={searchQ} />
                              </span>
                            ) : <Highlight text={group.so} q={searchQ} />}
                          </td>

                          <td className="packing-cell-items">
                            {group.itemCount.toLocaleString()}
                          </td>
                          {/* ระหว่างแพ็ค: แสดง ชิ้นที่ลงกล่องแล้ว/ทั้งหมด */}
                          <td className="packing-cell-qty">
                            {(() => {
                              const rec = recFor(group);
                              const prog = packedProgress(rec, group);
                              // ยังไม่เริ่ม / ยกเลิก: แสดงจำนวนรวม  เริ่มลงกล่องแล้ว: แพ็คแล้ว / ทั้งหมด (เสร็จหรือไม่ก็แสดง)
                              if (!prog || group.statusTone === "cancel") {
                                return group.totalQty.toLocaleString();
                              }
                              const full = prog.total > 0 && prog.packed >= prog.total;
                              return (
                                <span className={`packing-qty-progress ${full ? "packing-qty-full" : ""} ${String(prog.packed).length + String(prog.total).length > 6 ? "packing-qty-long" : ""}`} title={`${prog.packed} of ${prog.total} pcs packed`}>
                                  <span className="packing-qty-nums">
                                    <span className="packing-qty-packed">{prog.packed.toLocaleString()}</span>
                                    <span className="packing-qty-slash">/</span>
                                    <span className="packing-qty-total">{prog.total.toLocaleString()}</span>
                                  </span>
                                  <span className="packing-qty-bar">
                                    <span style={{ width: `${prog.total > 0 ? Math.round((prog.packed / prog.total) * 100) : 0}%` }} />
                                  </span>
                                </span>
                              );
                            })()}
                          </td>
                          {/* Week */}
                          <td className="packing-cell-week">
                            <Highlight text={group.week} q={searchQ} />
                          </td>

                          {/* Aging */}
                          <td className="packing-cell-center">
                            {/* แสดงจำนวนวันแบบหน้า Orders (ติดลบ = เลยกำหนด) */}
                            {group.agingLevel === "muted" || group.agingDays == null ? (
                              <span className="orders-dash">-</span>
                            ) : (
                              <span
                                className={`orders-aging-value ${AGING_CLASS[group.agingLevel] || ""}`}
                                title={group.agingDone ? "Packed. Most overdue item (days from the delivery date)" : "Most overdue item (days from the delivery date)"}
                              >
                                {group.agingDays}
                              </span>
                            )}
                          </td>

                          {/* สถานะ + ความคืบหน้าการแพ็ค */}
                          <td className="packing-cell-center">
                            <div className="packing-status-inline">
                              <span className={`packing-status-tag ${{ pending: "packing-status-tag-pending", done: "packing-status-tag-done", cancel: "packing-status-tag-cancel" }[group.statusTone] || ""} ${packedProgress(recFor(group)) && recFor(group).status !== "confirmed" && group.statusTone === "pending" ? "packing-status-tag-working" : ""}`}
                                title={packedProgress(recFor(group)) && recFor(group).status !== "confirmed" && group.statusTone === "pending" ? "Packing in progress" : undefined}>
                                {group.statusLabel}
                              </span>
                              <PackingInfo rec={recFor(group)} sub={group} />
                            </div>
                          </td>

                          {/* ปุ่มหลัก + เมนู ⋯ อยู่กลางช่องทุกแถว */}
                          <td className="packing-cell-actions">
                            {(() => {
                              const savedRec = recFor(group);
                              const hasSaved = Boolean(savedRec && savedRec.boxCount > 0);
                              const confirmed = savedRec?.status === "confirmed";
                              const showPrice = canPrice && group.statusTone === "done";
                              // ยืนยันราคาแล้ว = ปุ่ม Price เปลี่ยนเป็น View (แบบเดียวกับ Pack)
                              const priced = savedRec?.priceStatus === "confirmed";
                              return (
                                <div className="packing-action-group">
                                  {/* ปุ่มหลักอยู่กลางช่องเสมอ ปุ่ม ⋯ ลอยต่อทางขวา (มี/ไม่มี ปุ่มหลักก็ไม่ขยับ) */}
                                  <span className="packing-action-anchor">
                                  {/* ปุ่มหลัก = งานของ role: ฝ่ายแพ็ค → Pack/View, ฝ่ายขาย → Price */}
                                  {canPack && isPicked(group) && pickedSubs.length >= 2 ? (
                                    /* ติ๊กไว้แพ็ครวมแล้ว: แพ็คเดี่ยวไม่ได้ (เอาติ๊กออกก่อน) */
                                    <button type="button" className="packing-action-main packing-action-main-picked" disabled title="Untick to pack this SO alone">
                                      <Layers className="packing-icon-sm" />
                                      <span>Selected</span>
                                    </button>
                                  ) : canPack && !(isAdmin && group.statusTone === "done") ? (
                                    <button
                                      type="button"
                                      className={`packing-action-main ${confirmed ? "packing-action-main-view" : ""}`}
                                      onClick={() => openStation(packTarget(group))}
                                    >
                                      <PackageCheck className="packing-icon-sm" />
                                      <span>{confirmed ? "View" : "Pack"}</span>
                                    </button>
                                  ) : canPrice ? (
                                    <button
                                      type="button"
                                      className={`packing-action-main ${priced ? "packing-action-main-view" : "packing-action-main-price"}`}
                                      disabled={!showPrice}
                                      title={!showPrice ? "Available once packing is finished" : priced ? "View price" : "Set price"}
                                      onClick={() => handleOpenPrice(group)}
                                    >
                                      <CircleDollarSign className="packing-icon-sm" />
                                      <span>{priced ? "View" : "Price"}</span>
                                    </button>
                                  ) : null}
                                  {/* งานรอง (ดูใบ Packing List / ราคา) อยู่ในเมนู ⋯ ไม่มีก็เว้นช่องไว้ ปุ่มหลักตรงแนวทุกแถว */}
                                  <PackingRowMenu
                                    items={[
                                      hasSaved && { label: "Packing list", icon: FileText, onClick: () => openPackingList(packTarget(group).key) },
                                      // แอดมิน แถวที่แพ็คเสร็จแล้ว: ปุ่มหลักเป็นราคา ดูโต๊ะแพ็คอยู่ในเมนู ⋯
                                      isAdmin && group.statusTone === "done" && !(isPicked(group) && pickedSubs.length >= 2) && { label: "View packing", icon: PackageCheck, onClick: () => openStation(packTarget(group)) },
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
    const tone = { pending: "packing-status-tag-pending", done: "packing-status-tag-done", cancel: "packing-status-tag-cancel" }[po.statusTone] || "";
    const head = (
      <tr
        key={po.key}
        className={`packing-row packing-poRow ${open ? "packing-poRowOpen" : ""}`}
        onClick={() => toggleExpand(po.key)}
      >
        <td className={`packing-cell-customer ${canPack ? "packing-cell-pick" : ""}`}>
          {poPick(po.subs)}
          <span className="orders-order-po packing-po-number">
            <span className="orders-order-dot-slot">
              {po.urgent && <TriangleAlert className="orders-order-urgent-mark" role="img" aria-label="Has urgent SO" title="Has urgent SO" />}
            </span>
            <span className="packing-po-text" title={po.poNo}><Highlight text={po.poNo} q={searchQ} /></span>
          </span>
          <div
            title={po.customer}
            className="packing-customer-line"
          >
            <span className="packing-customer-name"><Highlight text={po.customer} q={searchQ} /></span>
          </div>
        </td>
        <td className="packing-cell-so">
          {/* หลาย SO: บอกจำนวน (ชี้ดูเลข SO ทั้งหมด / กางดูราย SO) */}
          {po.sos.length === 1 ? po.sos[0] : (
            <span className="packing-multi-val" title={`${po.sos.length} SOs in this PO\n${po.subs.map((g) => `${g.urgent ? "⚠ " : ""}${g.so} · ${g.week}`).join("\n")}`}>
              {po.sos.length} SOs
            </span>
          )}
        </td>
        <td className="packing-cell-items">
          <span className="packing-multi-val packing-multi-num" title={`Total of ${po.subs.length} SO/week`}>{po.itemCount.toLocaleString()}</span>
        </td>
        <td className="packing-cell-qty">
          {(() => {
            // ยอดแพ็ครวมทั้ง PO: ไม่นับ SO ที่ยกเลิก
            const live = po.subs.filter((g) => g.statusTone !== "cancel");
            const total = live.reduce((n, g) => n + g.totalQty, 0);
            // นับเฉพาะส่วนของแต่ละ SO (ใบรวมอาจมี PO อื่นอยู่ด้วย)
            const progs = live.map((g) => packedProgress(recFor(g), g)).filter(Boolean);
            if (!progs.length) {
              return <span className="packing-multi-val packing-multi-num" title={`Total pcs of ${live.length} SO/week`}>{total.toLocaleString()}</span>;
            }
            const packed = Math.min(progs.reduce((n, p) => n + p.packed, 0), total);
            const full = total > 0 && packed >= total;
            return (
              <span className={`packing-qty-progress packing-qty-roll ${full ? "packing-qty-full" : ""} ${String(packed).length + String(total).length > 6 ? "packing-qty-long" : ""}`} title={`Whole PO: ${packed.toLocaleString()} of ${total.toLocaleString()} pcs packed (${total > 0 ? Math.floor((packed / total) * 100) : 0}%, ${live.length} SO/week)`}>
                <span className="packing-qty-nums">
                  <span className="packing-qty-packed">{packed.toLocaleString()}</span>
                  <span className="packing-qty-slash">/</span>
                  <span className="packing-qty-total">{total.toLocaleString()}</span>
                </span>
                <span className="packing-qty-bar">
                  <span style={{ width: `${total > 0 ? Math.round((packed / total) * 100) : 0}%` }} />
                </span>
              </span>
            );
          })()}
        </td>
        <td className="packing-cell-week packing-cell-relative">
          {/* หลายสัปดาห์: แสดงสัปดาห์ที่ค้างนานสุด (ใบที่ยังไม่เสร็จ) ชี้ดูทุกสัปดาห์ */}
          {po.weekNums.length > 1 ? (
            /* ค่าอยู่กลางช่อง ⓘ ลอยติดด้านขวาของค่า (ไม่ดันค่าออกจากกลาง) */
            <span className="packing-hint-anchor">
              <span className="packing-multi-val" title={`Oldest pending week shown\nAll weeks: ${po.weekTitle}`}>
                {po.focusWeekLabel}
              </span>
              <span className="packing-hint-edge" title={`Oldest pending week shown\nAll weeks: ${po.weekTitle}`}>
                <Info />
              </span>
            </span>
          ) : po.weekLabel}
        </td>
        <td className="packing-cell-center packing-cell-relative">
          {po.agingDays == null ? (
            <span className="orders-dash">-</span>
          ) : (
            /* แสดงค่าที่ด่วนที่สุด (แบบเดียวกับที่ใช้เรียง) ชี้ดูช่วงของทุก SO / ⓘ ลอยติดด้านขวา */
            <span className="packing-hint-anchor">
            <span
              className={`orders-aging-value ${AGING_CLASS[po.agingLevel] || ""} ${po.agingMin !== po.agingMaxAll ? "packing-multi-val" : ""}`}
              title={po.agingMin !== po.agingMaxAll ? `Most overdue shown\nAll SOs: ${po.agingMin} to ${po.agingMaxAll} days` : undefined}
            >
              {po.agingDays}
            </span>
              {po.agingMin !== po.agingMaxAll && (
                <span className="packing-hint-edge" title={`Most overdue shown\nAll SOs: ${po.agingMin} to ${po.agingMaxAll} days`}>
                  <Info />
                </span>
              )}
            </span>
          )}
        </td>
        <td className="packing-cell-center">
          <div className="packing-status-inline">
            {/* แพ็คเสร็จแค่บาง SO = บอกจำนวนที่เสร็จแทนคำว่า Pending */}
            {po.statusTone === "pending" && po.doneSubs > 0 ? (
              <span className="packing-status-tag packing-status-tag-pending packing-status-tag-working" title={`${po.doneSubs} of ${po.activeSubs} SO/week finished`}>
                <span className="packing-status-count">{po.doneSubs}/{po.activeSubs}</span>
                <span>Finish</span>
              </span>
            ) : (
              /* ยังไม่มี SO ไหนเสร็จแต่เริ่มแพ็คแล้ว = Pending เส้นประ */
              (() => {
                const working = po.statusTone === "pending" && po.subs.some((g) => g.statusTone === "pending" && packedProgress(recFor(g)) && recFor(g).status !== "confirmed");
                return (
                  <span className={`packing-status-tag ${tone} ${working ? "packing-status-tag-working" : ""}`} title={working ? "Packing in progress" : undefined}>{po.statusLabel}</span>
                );
              })()
            )}
            <span className="packing-info-slot" aria-hidden="true" />
          </div>
        </td>
        <td className="packing-cell-actions">
          <div className="packing-action-group">
            {/* ปุ่มแพ็คที่เลือกอยู่ที่แถบล่างที่เดียว แถว PO กางดู SO ได้เสมอ */}
            <button
              type="button"
              className="packing-po-expand"
              title={open ? "Hide SOs of this PO" : "Show SOs of this PO"}
              aria-expanded={open}
              onClick={(e) => { e.stopPropagation(); toggleExpand(po.key); }}
            >
              <span>{open ? "Hide" : "Show"}</span>
              <ChevronDown className={`packing-po-expand-icon ${open ? "packing-po-expand-open" : ""}`} />
            </button>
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
        <tr key={`${po.key}__hidden`} className={`packing-subRow packing-subHiddenRow ${leaving ? "packing-subRowOut" : ""}`}>
          <td colSpan={8} className="packing-subHidden">
            +{po.hiddenSubs} more SO/week not in this filter
          </td>
        </tr>
      );
    }
    return rows;
  };

  return (
    <div className="app-container page-fit">
      {/* key ตามหน้าที่แสดง: เข้าโต๊ะแพ็ค / ราคา และย้อนกลับ เล่นแอนิเมชันเข้าเหมือนหน้าอื่น */}
      <main key={selectedGroup ? "station" : priceTarget ? "price" : "list"} className="main-content fit-grow">
        {!selectedGroup && !priceTarget ? (
          /* ============================================================== */
          /* 1. หน้ารายการ Packing (รูปทรงเหมือนหน้า Order — รวมตามใบสั่งซื้อ) */
          /* ============================================================== */
          <>
            <section className="file-section fit-grow fit-fill">
              <div className="section-header">
                <div>
                  <h1 className="orders-page-title">
                    {packingTableTitle(currentUser?.role)}
                    {selectedWeek && selectedWeek !== "all" && (
                      <span className="orders-week-badge">
                        Week {selectedWeek}
                      </span>
                    )}
                  </h1>
                </div>

                <div className="filter-bar packing-toolbar">
                  {/* ช่องค้นหา */}
                  <div className="filter-search packing-file-search">
                    <input
                      className="search-input"
                      type="text"
                      placeholder="Search customer, PO, SO..."
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                  </div>

                  {/* Dropdown ตัวกรองเลือก Week (เหมือนหน้า Orders) */}
                  <div className="filter-group packing-week-filter">
                    <Dropdown
                      filter="sm"
                      prefix="Week:"
                      icon={CalendarRange}
                      value={selectedWeek}
                      onChange={setSelectedWeek}
                      title="Select week"
                      options={[
                        { value: "all", valueLabel: "All", label: <><span className="dropdown-mark" />All</> },
                        ...availableWeeks.map((week, idx) => ({
                          value: week,
                          valueLabel: week,
                          label: (
                            <>
                              <span
                                className={`dropdown-mark ${idx === 0 ? "dropdown-mark-on" : ""}`}
                                title={idx === 0 ? "Latest week" : undefined}
                              />
                              {week}
                            </>
                          ),
                        })),
                      ]}
                    />
                  </div>

                  <button
                    type="button"
                    className={`order-urgent-filter ${urgentOnly ? "orders-order-urgent-filter-on" : ""}`}
                    aria-pressed={urgentOnly}
                    disabled={loading || noFile || !!error || groupedOrders.length === 0}
                    title={urgentOnly ? "Show all" : "Show urgent only"}
                    onClick={() => setUrgentOnly((v) => !v)}
                  >
                    <TriangleAlert className="orders-order-urgent-icon" />
                    <span className="filter-text">Urgent</span>
                    <strong className="orders-urgent-count">{urgentCount.toLocaleString()}</strong>
                  </button>

                  <ResetFilterButton active={filtersDirty} onClick={resetFilters} title="Reset filters" />
                </div>
              </div>

              {/* ดูเฉพาะ Urgent: ขอบ/พื้นตารางโทนแดงแบบหน้า Orders */}
              <StatusTabs
                tabs={TABS.map((t) => ({ ...t, count: tabCounts[t.id] }))}
                value={statusFilter}
                onChange={setStatusFilter}
                loading={loading}
              />

              <div key={shownTab} className={`table-card fit-fill tab-swap ${urgentOnly ? `orders-urgent-view packing-urgent-rows` : ""} orders-table-card`}>
              {showBusy && <LoadingCenter local>Updating...</LoadingCenter>}
              <div ref={tableScrollRef} className={`table-scroll packing-scroll ${showBusy ? "orders-no-pointer" : ""}`}>
                {/* ความกว้างคอลัมน์ตายตัว (CSS) ไม่ขึ้นกับแถวที่แสดง ค้นหา/กรองแล้วตารางไม่ขยับ */}
                <table className="packing-table">
                  <colgroup>
                    {["packing-col-customer", "packing-col-so", "packing-col-items", "packing-col-qty", "packing-col-week", "packing-col-aging", "packing-col-status", "packing-col-actions"].map((c) => (
                      <col key={c} className={c} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <th className={`packing-th-customer ${canPack ? "packing-cell-pick" : ""}`}>
                        <span className="orders-order-dot-slot" />Customer
                      </th>
                      <th className="packing-th-so">SO</th>
                      <th className="packing-th-sort packing-th-min-90" title="Number of different parts in this order">Items</th>
                      <th className="packing-th-sort packing-th-min-90">Q'TY</th>
                      {sortTh("week", "Week", "packing-th-min-90")}
                      {sortTh("aging", "Aging (days)", "packing-th-min-110")}
                      <th className="packing-th-sort packing-th-min-140">Status Packed</th>
                      <th className="packing-th-sort packing-th-min-180">Actions</th>
                    </tr>
                  </thead>

                  <tbody ref={tbodyRef}>
                    {/* มีข้อมูลแล้วแต่รายการยังวาดไม่เสร็จ (ตอนเปิดหน้า) = โชว์โหลดหมุนแทนตารางว่าง */}
                    {loading || (filteredGroups.length > 0 && shownGroups.length === 0) ? (
                      <tr>
                        <td colSpan={8} className="empty-state orders-empty-cell">
                          <LoadingCenter>Loading orders...</LoadingCenter>
                        </td>
                      </tr>
                    ) : noFile || error || filteredGroups.length === 0 ? (
                      // ข้อความจริงอยู่ใน overlay ด้านล่าง (เหมือนหน้า Orders) แถวนี้แค่กันความสูง
                      <tr className="orders-empty-row">
                        <td colSpan={8} />
                      </tr>
                    ) : (
                      shownGroups.flatMap(renderPo)
                    )}
                  </tbody>
                </table>
              </div>
              {!loading && (noFile || error || filteredGroups.length === 0) && (
                <div className={`orders-empty-overlay ${error ? "orders-empty-overlay-error" : ""}`}>
                  {noFile ? (
                    <EmptyState
                      icon={FileX}
                      title="No file uploaded yet"
                      desc="Upload an Excel file on the Files page first."
                      action={onNavigate && canOpenMenu(currentUser?.role, "file") && { label: "Go to Files", icon: FolderUp, onClick: () => onNavigate("file") }}
                    />
                  ) : error ? (
                    <EmptyState icon={TriangleAlert} title="Couldn't load packing data" desc={error} />
                  ) : (
                    <EmptyState icon={SearchX} title="No orders found" desc="Try a different search or filter" />
                  )}
                </div>
              )}
              {/* เลือกไว้แล้ว: แถบแพ็ครวม (จำนวนรวมที่ถูกค้นหา/กรองซ่อนอยู่) อยู่ใต้ตาราง แถวที่กำลังติ๊กไม่ขยับ */}
              {canPack && (
                <div className="packing-pick-wrap" data-open={pickOpen || undefined} inert={!pickOpen}>
                  <div className="packing-pick-bar">
                    <span role="status">
                      <strong key={`po${pickCount.pos}`}>{pickCount.pos}</strong> PO{pickCount.pos === 1 ? "" : "s"} · <strong key={`so${pickCount.subs}`}>{pickCount.subs}</strong> SO{pickCount.subs === 1 ? "" : "s"} selected
                    </span>
                    <button type="button" className="packing-pick-clear" onClick={clearPicks}>Clear</button>
                    <button type="button" className="packing-combo-btn" onClick={packPicked}>
                      {pickCount.subs > 1 ? <Layers className="packing-icon-sm" /> : <PackageCheck className="packing-icon-sm" />}
                      {pickCount.subs > 1 ? "Combine" : "Pack"}
                    </button>
                  </div>
                </div>
              )}
              <div className="table-footer">
                {!loading && !error && !noFile && <TableCount shown={filteredGroups.length} total={totalPos} unit="POs">{urgentOnly && "Urgent only"}</TableCount>}
                {packingError && <span className="packing-footer-error">{packingError}</span>}
                {!loading && !error && !noFile && filteredGroups.length > PAGE && (
                  <Pager from={pageStart + 1} to={Math.min(pageStart + PAGE, filteredGroups.length)} total={filteredGroups.length}
                    onPrev={() => goPage(Math.max(pageStart - PAGE, 0))} prevDisabled={pageStart === 0}
                    onNext={() => goPage(pageStart + PAGE)} nextDisabled={pageStart + PAGE >= filteredGroups.length} />
                )}
              </div>
              </div>
            </section>
          </>
        ) : priceTarget ? (
          /* ============================================================== */
          /* 2. หน้าตารางราคาหน้าส้ม 12 คอลัมน์ (เก็บราคาใน localStorage)    */
          /* ============================================================== */
          <PackingPricePage
            group={priceTarget.group}
            onSaved={(reopened) => { if (reopened) markFollow(priceTarget.group); return refreshPacking(); }}
            onDone={async () => {
              // ยืนยันราคาแล้ว: โหลดสถานะใหม่ให้เสร็จก่อนค่อยกลับหน้ารายการ (เหมือนยืนยันแพ็ค)
              await refreshPacking();
              setPriceTarget(null);
            }}
            onBack={() => {
              setPriceTarget(null);
              refreshPacking(); // สถานะราคาอาจเปลี่ยน ปุ่มในตารางต้องตาม
            }}
          />
        ) : (
          /* ============================================================== */
          /* 3. โต๊ะแพ็คสินค้า (Pending Items ฝั่งซ้าย | Carton Manager ฝั่งขวา) */
          /* ============================================================== */
          <PackingWorkstation
            group={selectedGroup}
            currentUser={currentUser}
            onBack={() => {
              setSelectedGroup(null);
              // หลังยืนยันค่า Finshed ในไฟล์เปลี่ยน ต้องโหลดสถานะใหม่
              fetchRealOrders(orderCategory);
              refreshPacking();
            }}
            onDone={async () => {
              // ออกใบเสร็จแล้ว: โหลดสถานะใหม่ให้เสร็จก่อนค่อยกลับหน้ารายการ แถวจะอยู่แท็บ Packed ทันที ไม่เด้งทีหลัง
              await Promise.all([fetchRealOrders(orderCategory, true), refreshPacking()]);
              setSelectedGroup(null);
            }}
            onSaved={() => { markFollow(selectedGroup); return Promise.all([fetchRealOrders(orderCategory, true), refreshPacking()]); }}
          />
        )}

        {/* ยืนยันก่อนแพ็ครวมหลาย SO */}
        {confirmCombo && createPortal(
          <div className="packing-confirm-backdrop" data-anim="" data-closing={comboClosing || undefined} onMouseDown={(e) => e.target === e.currentTarget && closeCombo()}>
            <div className="packing-confirm-box" role="dialog" aria-modal="true" aria-labelledby="combo-confirm-title">
              <div className="packing-confirm-icon"><Layers /></div>
              <h3 id="combo-confirm-title">Pack {confirmCombo.pos.length > 1 ? `${confirmCombo.pos.length} POs` : `${confirmCombo.subs.length} SOs`} together?</h3>
              <p>{confirmCombo.pos.length === 1 && <>PO <strong>{confirmCombo.pos[0].poNo}</strong> · </>}{[...new Set(confirmCombo.pos.map((p) => p.customer))].join(", ")}</p>
              <ul className="packing-confirm-list">
                {confirmCombo.subs.map((g) => (
                  <li key={g.key}>
                    <span>
                      {confirmCombo.pos.length > 1 && <small className="packing-confirm-po">PO {g.poNo}</small>}
                      SO {g.so}
                    </span>
                    <span>{g.week} · {g.itemCount.toLocaleString()} items · {g.totalQty.toLocaleString()} pcs</span>
                  </li>
                ))}
              </ul>
              <p className="packing-confirm-note">They share one packing list. You can split it while it's a draft.</p>
              <div className="packing-confirm-actions">
                <button type="button" className="packing-confirm-cancel" onClick={closeCombo}>Cancel</button>
                <button type="button" className="packing-combo-btn" onClick={startCombo} disabled={comboClosing} autoFocus>
                  <Layers className="packing-icon-sm" />
                  Combine
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </main>
    </div>
  );
}
