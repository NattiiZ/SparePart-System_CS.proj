// แปลงข้อมูลชีตเป็นรายการ order, สถานะ, สัปดาห์ และสรุปผล
import { peekOrderSheet, peekOrderSheets } from "./api";
// อ่านคำสั่งซื้อจากข้อมูลในระบบ (รูปแบบตารางเหมือนไฟล์ Excel) ใช้ในหน้าคำสั่งซื้อ ภาพรวม และ Dashboard

function cleanHeader(v) {
  return String(v || "").replace(/\r?\n/g, " ").trim().toLowerCase();
}

function findCol(headers, pattern) {
  return headers.findIndex((h) => pattern.test(cleanHeader(h)));
}

// ฟังก์ชันค้นหาชีตตามหมวดหมู่แบบรองรับการเปลี่ยนปีอัตโนมัติ
// ปีจากชื่อชีต เช่น "Planning SP 2026" -> 2026 (ไม่มีปี = null)
export function sheetYear(name) {
  const m = String(name || "").match(/(?:^|\D)(20\d{2})(?!\d)/);
  return m ? Number(m[1]) : null;
}

const CATEGORY_SHEET = { job_door: /door/i, normal: /planning/i };

// ชีตทั้งหมดของหมวดนั้น (ไฟล์อาจมีหลายปี เช่น Planning SP 2025, Planning SP 2026)
export function sheetsForCategory(sheets, category) {
  if (!Array.isArray(sheets)) return [];
  const pattern = CATEGORY_SHEET[category] || CATEGORY_SHEET.normal;
  return sheets.filter((s) => pattern.test(s));
}

// ชีตที่ใช้แสดงผล: ชีตของหมวดนั้นที่เป็นปีล่าสุด (ไม่มีปีในชื่อ = ใช้ชีตแรกที่เจอ)
export function findSheetForCategory(sheets, category) {
  if (!Array.isArray(sheets) || sheets.length === 0) return null;
  const matches = sheetsForCategory(sheets, category);
  if (matches.length === 0) return sheets[0];
  return matches.reduce((best, s) => ((sheetYear(s) || 0) > (sheetYear(best) || 0) ? s : best), matches[0]);
}

// ช่องว่าง = 0 เหมือน Excel
function excelNum(v) {
  if (v === null || v === undefined || String(v).trim() === "") return 0;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isNaN(n) ? NaN : n;
}

// Status Packed คำนวณเองตามสูตรในไฟล์ (ไฟล์ไม่มีค่าที่คำนวณไว้):
// =IF(Pending=0,"Cancel",IF(Balance=0,"Finish","Pending")) โดย Balance = Pending - Finished
function calcStatusPacked(pending, finished) {
  const p = excelNum(pending);
  if (p === 0) return "Cancel";
  if (p - excelNum(finished) === 0) return "Finish";
  return "Pending";
}

// ฟังก์ชันแปลงแถวข้อมูลดิบจาก Excel ให้เป็น Object สำหรับแสดงในตาราง
// ข้อมูลชุดเดียวกัน (object เดิมจาก cache) แปลงครั้งเดียว ได้ array เดิมกลับไป
// หน้าเดิมเลยไม่ต้องจัดกลุ่ม/วาดตารางใหม่ตอนเช็กแล้วพบว่าข้อมูลไม่เปลี่ยน
const parsedCache = new WeakMap();
export function parseOrdersFromPreview(previewData) {
  if (previewData && typeof previewData === "object") {
    const hit = parsedCache.get(previewData);
    if (hit) return hit;
    const parsed = parseOrdersFromPreviewRaw(previewData);
    parsedCache.set(previewData, parsed);
    return parsed;
  }
  return parseOrdersFromPreviewRaw(previewData);
}

function parseOrdersFromPreviewRaw(previewData) {
  if (!previewData || !previewData.rows || previewData.rows.length === 0) {
    return [];
  }

  const headerRowIndex = (previewData.header_row || 1) - 1;
  const rawHeaders = previewData.rows[headerRowIndex] || [];

  // สถานะ 2 คอลัมน์ท้ายตาราง: Status Sent / Status Packed (หาตามชื่อ ใช้คอลัมน์ขวาสุดที่ชื่อตรง
  // คอลัมน์ Status Packed เดิมด้านหน้าจึงไม่ถูกใช้)
  // ถ้ามีหลายคอลัมน์ชื่อตรง เลือกคอลัมน์ขวาสุดที่มีข้อมูลจริง (กันคอลัมน์ว่างที่ชื่อซ้ำ)
  const bodyRows = previewData.rows.slice(previewData.header_row || 1);
  const findLastCol = (pattern) => {
    const cols = rawHeaders.map((h, i) => (pattern.test(cleanHeader(h)) ? i : -1)).filter((i) => i !== -1);
    if (cols.length === 0) return -1;
    // เลือกคอลัมน์ที่มีข้อมูลมากที่สุด (เท่ากันเอาขวาสุด)
    const filled = (c) => bodyRows.filter((r) => r && r[c] !== null && r[c] !== undefined && String(r[c]).trim() !== "").length;
    return cols.reduce((best, c) => (filled(c) >= filled(best) ? c : best), cols[0]);
  };
  // Status Sent (ไฟล์เดิม) / Status (ระบบ): ส่งแล้ว = Finish
  const sentCol = findLastCol(/status[\s_]*sen[dt]|^status$/);
  const pendingCol = findCol(rawHeaders, /^pending$/);
  const finishedCol = findCol(rawHeaders, /^fin(i)?shed$/);
  const itemCol = findCol(rawHeaders, /^item$|^no\.?$|so item/);
  const custIdCol = findCol(rawHeaders, /^customer\s*id$/);
  const custCol = findCol(rawHeaders, /^name$|^customer$|^customer name$/);
  const poCol = findCol(rawHeaders, /customer.*purchase.*order|^po\.?\s*no|^po_number|^order\s*no/);
  // "Order Received / Type" = ช่องทางรับ Order (เช่น Email / FOC)
  const receivedCol = findCol(rawHeaders, /order\s*received/);
  // "Order Type" = ความเร่งด่วน (Normal / Urgent) ถ้ามีคอลัมน์แยก
  const typeCol = findCol(rawHeaders, /^order\s*type$|^type$|urgen|priority/);
  const soCol = findCol(rawHeaders, /sales\s*document|^so\s*no\.?|^so$/);
  const cPartCol = findCol(rawHeaders, /customer\s*part\s*no/);
  const hPartCol = findCol(rawHeaders, /material\s*code|^haier\s*part\s*no|^material\s*no/);
  const descCol = findCol(rawHeaders, /material\s*desc|^part\s*desc|^material\s*desp/);
  const weekCol = findCol(rawHeaders, /^week$/);
  const createCol = findCol(rawHeaders, /create\s*date/);
  const finishDateCol = findCol(rawHeaders, /^finish date \(system\)$/);
  const startCol = findCol(rawHeaders, /start\s*date/);
  const reqDelCol = findCol(rawHeaders, /target\s*delivery|req\.?\s*delivery|cf\.?\s*delivery|delivery\s*date/);
  const agingCol = findCol(rawHeaders, /^aging$/);
  const jobCol = findCol(rawHeaders, /^job$|^job\s*no\.?/);
  const qtyCol = findCol(rawHeaders, /^pending$|^q'?ty$|^order$|^job\s*qty$/);

  const dataRows = previewData.rows.slice(previewData.header_row || 1);
  // id ของรายการในระบบ (order_items) ใช้อ้างอิงตอนแพ็ค / ทำราคา
  const itemIds = previewData.item_ids || [];
  const idOf = new Map(dataRows.map((r, i) => [r, itemIds[(previewData.header_row || 1) + i] ?? null]));

  return dataRows
    .filter((row) => row && row.some((cell) => cell !== null && cell !== ""))
    .map((row, idx) => {
      const itemVal = itemCol !== -1 ? row[itemCol] : null;
      const custIdVal = custIdCol !== -1 ? row[custIdCol] : "";
      const receivedVal = receivedCol !== -1 ? row[receivedCol] : "";
      const customerVal = custCol !== -1 ? row[custCol] : "";
      const poNoVal = poCol !== -1 ? row[poCol] : "";
      const typeVal = typeCol !== -1 ? row[typeCol] : "";
      const soVal = soCol !== -1 ? row[soCol] : "";
      const cPartVal = cPartCol !== -1 ? row[cPartCol] : "";
      const hPartVal = hPartCol !== -1 ? row[hPartCol] : "";
      const descVal = descCol !== -1 ? row[descCol] : "";
      const weekVal = weekCol !== -1 ? row[weekCol] : "";
      const createVal = createCol !== -1 ? row[createCol] : "";
      const finishDateVal = finishDateCol !== -1 ? row[finishDateCol] : "";
      const startVal = startCol !== -1 ? row[startCol] : "";
      const reqDelVal = reqDelCol !== -1 ? row[reqDelCol] : "";
      const agingVal = agingCol !== -1 ? row[agingCol] : "";
      const jobVal = jobCol !== -1 ? row[jobCol] : "";
      const qtyVal = qtyCol !== -1 ? row[qtyCol] : 0;
      const statusPackedVal =
        pendingCol !== -1 ? calcStatusPacked(row[pendingCol], finishedCol !== -1 ? row[finishedCol] : 0) : "";
      const statusSentVal = sentCol !== -1 ? row[sentCol] || "" : "";
      const statusVal = statusSentVal || statusPackedVal;
      // ยังไม่ได้ส่ง = Pending (แสดงเหมือน Status Packed)
      const statusSentShown = statusSentVal || "Pending";
      const cancelled = orderState(statusSentVal) === "cancel" || orderState(statusPackedVal) === "cancel";
      const agingInfo = calcAging(reqDelVal, cancelled ? "cancel" : statusVal, agingVal);

      // ทุกคอลัมน์ที่มีค่าในแถวนี้ (ใช้ในหน้าต่างรายละเอียด)
      const details = rawHeaders
        .map((h, c) => [String(h || "").replace(/\s+/g, " ").trim(), row[c]])
        .filter(([h, v]) => h && v !== null && v !== undefined && String(v).trim() !== "");
      if (pendingCol !== -1) details.push(["Status Packed (calculated)", statusPackedVal]);

      return {
        details,
        id: idOf.get(row),
        item: itemVal !== null && itemVal !== undefined && itemVal !== "" ? itemVal : idx + 1,
        status: statusVal,
        statusPacked: statusPackedVal,
        statusSent: statusSentShown,
        customerId: custIdVal || "-",
        orderReceived: receivedVal || "-",
        customer: customerVal || "Haier Electrical Appliances (Thailand)",
        poNo: poNoVal || "-",
        orderType: typeVal || (/urgent/i.test(String(receivedVal)) ? "Urgent" : "Normal"),
        so: soVal || "-",
        customerPartNo: cPartVal || "-",
        haierPartNo: hPartVal || "-",
        partDescription: descVal || "-",
        week: weekVal || "-",
        // วันที่งานเสร็จ (จากประวัติในระบบ) ยังไม่เสร็จหรือยกเลิก = "-" เหมือน Aging
        submitDate: !cancelled && orderState(statusVal) === "done" && finishDateVal ? finishDateVal : "-",
        startDate: startVal || createVal || "-",
        targetDelivery: reqDelVal || "-",
        aging: agingInfo.text,
        agingDays: agingInfo.daysLeft,
        agingLevel: agingInfo.level,
        jobNo: jobVal || "",
        qty: typeof qtyVal === "number" ? qtyVal : parseInt(String(qtyVal).replace(/,/g, ""), 10) || 0,
      };
    });
}

export function extractWeekNumber(weekStr) {
  if (!weekStr) return 0;
  const match = String(weekStr).match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

// หาว่าในชุดข้อมูลมี Week สูงสุดคือ Week ที่เท่าไหร่
export function getMaxWeekFromOrders(ordersList) {
  let maxWeek = 0;
  if (!Array.isArray(ordersList)) return 0;
  ordersList.forEach((row) => {
    const w = extractWeekNumber(row.week);
    if (w > maxWeek) maxWeek = w;
  });
  return maxWeek;
}

// ---------- ใช้ร่วมกันในหน้าภาพรวม / Dashboard ----------

// เลขสัปดาห์แบบ ISO (สัปดาห์เริ่มวันจันทร์) ให้ตรงกับ week_no ของไฟล์
export function getIsoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

// ไฟล์ล่าสุดเป็นของสัปดาห์ก่อนๆ = ยังไม่มีไฟล์ของสัปดาห์นี้
// ข้ามปี: ต้นปีเลขไฟล์มากกว่าเลขสัปดาห์นี้มาก (W52 กับ W01) = ไฟล์ของปีก่อน
export function isWeekFileMissing(fileWeek, currentWeek = getIsoWeek(new Date())) {
  const week = fileWeek || 0;
  return week < currentWeek || week - currentWeek > 26;
}

// สถานะของแต่ละแถว: done | progress | cancel | pending (ค่าว่าง = ยังไม่เริ่ม)
// รองรับทั้งคอลัมน์ Status Packed (Finished / Prepared / Cancel) และคอลัมน์ Status ของระบบ (Pending / In Progress / Done)
export function orderState(status) {
  const s = String(status || "").trim().toLowerCase();
  if (!s) return "pending";
  if (/cancel/.test(s)) return "cancel";
  if (/finish|prepared|done|packed|complete/.test(s)) return "done";
  if (/progress/.test(s)) return "progress";
  return "pending";
}

export const STATE_LABELS = {
  pending: "Pending",
  progress: "In Progress",
  done: "Completed",
  cancel: "Cancelled",
};

const MONTH_ABBR = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// วันที่จาก Excel: "วว/ดด/ปปปป" หรือข้อความแบบ "16-Dec-25" / "16/Dec/2025" (อาจมีเวลาต่อท้าย)
// คืนค่าเป็นวันที่เที่ยงคืน หรือ null
export function parseDate(value) {
  const m = String(value || "").trim().match(/^(\d{1,2})[/.\s-]([a-z]{3}|\d{1,2})[a-z]*[/.\s-](\d{4}|\d{2})(?!\d)/i);
  if (!m) return null;
  const month = /\d/.test(m[2]) ? Number(m[2]) : MONTH_ABBR.indexOf(m[2].toLowerCase()) + 1;
  if (month < 1) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = new Date(year, month - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

// จำนวนวันจากวันนี้ถึงวันกำหนดส่ง (ติดลบ = เลยกำหนด) หรือ null ถ้าไม่มีวันที่
export function daysUntil(value) {
  const d = parseDate(value);
  if (!d) return null;
  return Math.round((d - startOfToday()) / 86400000);
}
// คำนวณ Aging เทียบกับวันกำหนดส่ง (Target Delivery)
// คืนค่า { text: ข้อความโชว์, daysLeft: ตัวเลขวัน (+เหลือ / -เลยกำหนด), level: ระดับสี }
export function calcAging(targetDelivery, status, rawAging) {
  // งานที่ยกเลิก ไม่แสดง Aging (ใช้ "-" ไม่ว่าไฟล์จะมีค่า Aging มาหรือไม่)
  if (orderState(status) === "cancel") {
    return { text: "-", daysLeft: null, level: "muted" };
  }

  // ถ้าในไฟล์ Excel มีคอลัมน์ Aging ใส่มาอยู่แล้ว ใช้ค่านั้นก่อน
  if (rawAging !== null && rawAging !== undefined && String(rawAging).trim() !== "") {
    return { text: String(rawAging).trim(), daysLeft: daysUntil(targetDelivery), level: "ok" };
  }

  // งานที่เสร็จแล้ว (Prepared/Finish/Done) หรือยกเลิก (Cancel) ไม่ต้องนับค้างแล้ว
  const state = orderState(status);
  if (state === "done" || state === "cancel") {
    return { text: "-", daysLeft: null, level: "muted" };
  }

  const days = daysUntil(targetDelivery);
  if (days === null) {
    return { text: "-", daysLeft: null, level: "muted" };
  }
  if (days < 0) {
    return { text: `${Math.abs(days)}d late`, daysLeft: days, level: "overdue" };
  }
  if (days === 0) {
    return { text: "Today", daysLeft: 0, level: "urgent" };
  }
  if (days <= 3) {
    return { text: `${days}d left`, daysLeft: days, level: "urgent" };
  }
  return { text: `${days}d left`, daysLeft: days, level: "ok" };
}
export const CATEGORIES = [
  { id: "normal", type: "spare", label: "Spare Part" },
  { id: "job_door", type: "door", label: "Door Foam" },
];

// โหลดคำสั่งซื้อทั้ง Spare Part และ Door Foam จากไฟล์ล่าสุด
// คืน { file, orders } โดยแต่ละแถวมี category, state, weekNo และ daysLeft เพิ่ม
// ปี + สัปดาห์ ของแต่ละงาน ใช้เรียงและจัดกลุ่มข้ามปีได้ เช่น 2026 W46 -> 202646
export const yearWeek = (year, week) => (year || 0) * 100 + (week || 0);
export const weekKey = (year, week) => `${year}-W${String(week).padStart(2, "0")}`;
export const weekText = (week) => `W${String(week).padStart(2, "0")}`;

// เดือน (1-12) ของสัปดาห์ ISO: ใช้วันพฤหัสของสัปดาห์นั้น (วันที่กำหนดว่าสัปดาห์เป็นของปีไหน)
export function monthOfWeek(year, week) {
  const jan4 = new Date(year, 0, 4);
  const mondayW1 = new Date(year, 0, 4 - ((jan4.getDay() || 7) - 1));
  const thursday = new Date(mondayW1);
  thursday.setDate(mondayW1.getDate() + (week - 1) * 7 + 3);
  return thursday.getFullYear() === year ? thursday.getMonth() + 1 : week > 26 ? 12 : 1;
}

export const MONTHS_TH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const fileYear = (f) => {
  const d = new Date(f.uploaded_at);
  return Number.isNaN(d.getTime()) ? null : d.getFullYear();
};

// ปีของงาน: ปีในชื่อชีตก่อน ถ้าไม่มีใช้ปีของวันกำหนดส่ง / วันที่เริ่ม แล้วค่อยใช้ปีที่อัปโหลดไฟล์
function rowYear(o, yearOfSheet, yearOfFile) {
  if (yearOfSheet) return yearOfSheet;
  const d = parseDate(o.startDate) || parseDate(o.submitDate) || parseDate(o.targetDelivery);
  return d ? d.getFullYear() : yearOfFile;
}

// โหลดคำสั่งซื้อ Spare Part และ Door Foam จากข้อมูลปัจจุบันของระบบ (DB) ทุกชีตของหมวด ทุกปีที่มี
// getSheets() -> { sheets, file }, getSheet(ชื่อชีต) -> รูปแบบเดียวกับ preview ของไฟล์
// คืน { file, orders, years } แต่ละแถวมี category, state, year, weekNo, yw และ daysLeft เพิ่ม
// file = การนำเข้าล่าสุด (ชื่อไฟล์ / สัปดาห์) หรือ null ถ้ายังไม่มีข้อมูล
export async function loadAllOrders(getSheets, getSheet) {
  const info = await getSheets();
  const sheets = info?.sheets || [];
  if (sheets.length === 0) return { file: null, orders: [], years: [] };

  const file = info.file || null;
  const yearOfFile = file ? fileYear(file) : null;

  const loaded = new Set(); // "หมวด|ปี" ที่โหลดแล้ว
  const jobs = [];
  for (const cat of CATEGORIES) {
    let catSheets = sheetsForCategory(sheets, cat.id);
    if (catSheets.length === 0) catSheets = [findSheetForCategory(sheets, cat.id)];
    for (const sheet of catSheets) {
      const y = sheetYear(sheet) || yearOfFile;
      const tag = `${cat.id}|${y}`;
      if (loaded.has(tag)) continue;
      loaded.add(tag);
      jobs.push({ cat, sheet, yearOfSheet: sheetYear(sheet) });
    }
  }

  const results = await Promise.all(
    jobs.map(async ({ cat, sheet, yearOfSheet }) => {
      const data = await getSheet(sheet);
      return parseOrdersFromPreview(data).map((o) => {
        const weekNo = extractWeekNumber(o.week);
        const year = rowYear(o, yearOfSheet, yearOfFile);
        return {
          ...o,
          category: cat.id,
          categoryLabel: cat.label,
          state: orderState(o.status),
          year,
          weekNo,
          yw: yearWeek(year, weekNo),
          daysLeft: daysUntil(o.targetDelivery),
        };
      });
    })
  );
  const orders = results.flat();

  const years = [...new Set(orders.map((o) => o.year).filter(Boolean))].sort((a, b) => b - a);
  return { file, orders, years };
}

// สรุปจำนวนตามสถานะ (นับงาน และนับจำนวนชิ้น)
export function summarize(rows) {
  const s = { total: 0, pending: 0, progress: 0, done: 0, cancel: 0, qty: 0, qtyDone: 0 };
  for (const o of rows) {
    s.total += 1;
    s[o.state] += 1;
    if (o.state !== "cancel") {
      s.qty += o.qty || 0;
      if (o.state === "done") s.qtyDone += o.qty || 0;
    }
  }
  s.active = s.total - s.cancel;
  s.percent = s.active ? Math.round((s.done / s.active) * 100) : 0;
  return s;
}

export const isOpen = (o) => o.state === "pending" || o.state === "progress";

// ข้อมูลของหมวดนี้ที่จำไว้จากครั้งก่อน (ถ้ามี) ใช้แสดงทันทีตอนเปิดหน้า แล้วค่อยเช็กของใหม่เบื้องหลัง
// คืน { orders, sheet, file } หรือ null ถ้ายังไม่เคยโหลด
export function cachedOrdersFor(category) {
  const info = peekOrderSheets();
  if (!Array.isArray(info?.sheets) || info.sheets.length === 0) return null;
  const sheet = findSheetForCategory(info.sheets, category);
  const data = peekOrderSheet(sheet);
  return data ? { orders: parseOrdersFromPreview(data), sheet: sheet || "", file: info.file ?? null } : null;
}
