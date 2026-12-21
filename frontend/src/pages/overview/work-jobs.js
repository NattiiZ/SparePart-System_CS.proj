// จัด order เป็น "งาน" ราย SO แยกตามขั้นงาน สำหรับหน้า Overview
// หน่วยงาน = ใบย่อยเดียวกับหน้า Packing (สัปดาห์ + PO + SO + ลูกค้า) สถานะแพ็คจึงตรงกัน
import { CATEGORIES, isOpen, orderState } from "../../services/orders";
import { packedProgress, subKeyOf, weekLabelOf } from "../packing/packing-groups";

const packedState = (o) => orderState(o.statusPacked || o.status);
const isCancelled = (o) => o.state === "cancel" || packedState(o) === "cancel";

// ยังต้องแพ็ค: ดู Status Packed ด้วย เพราะ o.state ใช้ Status Sent ก่อน (แพ็คเสร็จแล้วแต่ยังไม่ส่ง = ยัง pending)
const needsPacking = (o) => isOpen(o) && packedState(o) !== "done";

const typeOf = (category) => CATEGORIES.find((c) => c.id === category)?.type || CATEGORIES[0].type;

// สัปดาห์นี้ จันทร์-อาทิตย์ (ตรงกับเลขสัปดาห์ ISO) end = จันทร์ถัดไป / from, to = จำนวนวันนับจากวันนี้
export function thisWeek(now = new Date()) {
  const from = -((now.getDay() + 6) % 7);
  const day = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  return { from, to: from + 6, start: day(from), last: day(from + 6), end: day(from + 7) };
}
export function isThisWeek(iso) {
  const d = new Date(iso || "");
  const { start, end } = thisWeek();
  return d >= start && d < end;
}

// ขั้นงานของ SO (อยู่ได้ขั้นเดียว): รอแพ็ค → กำลังแพ็ค → รอราคา → รอจัดส่ง → ส่งแล้ว
function stageOf(items, rec) {
  if (rec?.status === "draft") return "packing";
  if (rec?.status === "confirmed" && rec.priceStatus !== "confirmed") return "price";
  if (items.some(needsPacking)) return "pack";
  return items.some(isOpen) ? "ship" : "sent";
}

// ใกล้วันนี้สุดก่อน แล้วงานด่วน (ไม่มีวันส่ง = ท้ายสุด)
const byDue = (a, b) => Math.abs(a.days ?? Infinity) - Math.abs(b.days ?? Infinity) || b.urgent - a.urgent || b.qty - a.qty;
// ค้างนานสุดก่อน
const byWait = (a, b) => new Date(a.at || 0) - new Date(b.at || 0);

// คืน { pack, packing, price, ship, sent } แต่ละขั้นเป็นรายการ SO (ไม่รวมรายการที่ยกเลิก)
export function buildStages(orders, packing) {
  const recOf = new Map();
  packing.forEach((r) => (r.members || [r.key]).forEach((k) => recOf.set(k, r)));

  const groups = new Map();
  orders.forEach((o) => {
    if (isCancelled(o)) return;
    const sub = subKeyOf(o);
    const id = `${o.category}|${sub}`;
    const group = groups.get(id);
    if (group) group.items.push(o);
    else groups.set(id, { id, sub, items: [o] });
  });

  const week = thisWeek();
  const stages = { pack: [], packing: [], price: [], ship: [], sent: [] };
  groups.forEach(({ id, sub, items }) => {
    const rec = recOf.get(sub);
    const stage = stageOf(items, rec);
    const first = items[0];
    // วันส่งของ SO = วันที่ใกล้สุดของรายการที่ยังค้างอยู่
    const waiting = stage === "sent" ? items : items.filter(stage === "pack" ? needsPacking : isOpen);
    const dueThisWeek = items.some((o) => o.daysLeft !== null && o.daysLeft >= week.from && o.daysLeft <= week.to);
    const next = waiting.filter((o) => o.daysLeft !== null).sort((a, b) => a.daysLeft - b.daysLeft)[0];
    const progress = packedProgress(rec, { poNo: String(first.poNo || "-").trim() || "-", so: String(first.so).trim() || "-", week: weekLabelOf(first.week) });
    stages[stage].push({
      key: id,
      stage,
      so: first.so,
      poNo: first.poNo,
      type: typeOf(first.category),
      qty: (stage === "pack" ? waiting : items).reduce((n, o) => n + (o.qty || 0), 0),
      days: next ? next.daysLeft : null,
      due: next ? next.targetDelivery : "",
      urgent: waiting.some((o) => /urgent/i.test(String(o.orderType))),
      dueThisWeek, // มีรายการครบกำหนดในสัปดาห์นี้ (ทั้ง SO)
      openThisWeek: waiting.some((o) => o.daysLeft !== null && o.daysLeft >= week.from && o.daysLeft <= week.to),
      carriedOver: next !== undefined && next.daysLeft < week.from, // ค้างมาจากสัปดาห์ก่อน
      percent: progress?.total ? Math.round((progress.packed / progress.total) * 100) : 0,
      by: rec?.updatedBy?.name || "",
      at: rec ? rec.confirmedAt || rec.savedAt : null,
      confirmedAt: rec?.status === "confirmed" ? rec.confirmedAt : null,
      priceStarted: rec?.priceStatus === "draft",
    });
  });

  stages.pack.sort(byDue);
  stages.ship.sort(byDue);
  stages.packing.sort(byWait);
  stages.price.sort(byWait);
  return stages;
}

export function isToday(iso) {
  const d = new Date(iso || "");
  return !Number.isNaN(d.getTime()) && d.toDateString() === new Date().toDateString();
}

// query ไปตาราง Orders / Packing พร้อมค้นหางานนั้นให้ (ไม่มีเลข SO ใช้ PO)
export const jobSearch = (type, so, poNo) => `?type=${type}&q=${encodeURIComponent(so && so !== "-" ? so : poNo)}`;
