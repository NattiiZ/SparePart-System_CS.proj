// =====================================================================
// จัดกลุ่ม order เป็นใบแพ็ค (ใบย่อย = 1 ลูกค้า / 1 SO / 1 PO ในสัปดาห์นั้น)
// แล้วรวมใบย่อยเป็น 1 แถวต่อ PO + ตัวช่วยจัดรูปแบบที่หน้า Packing ใช้
// =====================================================================
import { daysUntil, extractWeekNumber, orderState } from "../../services/orders";

// ระดับสีของ Aging จากจำนวนวัน (เกณฑ์เดียวกับหน้า Orders)
export function agingLevelOf(days) {
  if (days < 0) return "overdue";
  if (days <= 3) return "urgent";
  return "ok";
}

export const weekLabelOf = (week) => {
  const n = extractWeekNumber(week);
  return n > 0 ? `W${String(n).padStart(2, "0")}` : String(week || "-").trim();
};

// คีย์ใบย่อยของ order 1 แถว (ตรงกับคีย์ที่บันทึกใบ Packing List)
export function subKeyOf(row) {
  const text = (v) => String(v || "-").trim() || "-";
  return `${weekLabelOf(row.week)}__${text(row.poNo)}__${text(row.so)}__${text(row.customer)}`;
}

export function groupOrdersForPacking(ordersList) {
  const map = new Map();
  
  ordersList.forEach((row) => {
    const weekNum = extractWeekNumber(row.week);
    const weekLabel = weekLabelOf(row.week);
    const customer = String(row.customer || "-").trim() || "-";
    const poNo = String(row.poNo || "-").trim() || "-";
    const so = String(row.so || "-").trim() || "-";
    const key = subKeyOf(row);
    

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
      // แพ็คเสร็จแล้ว (Packed / Priced / Shipped) นับเฉพาะรายการที่แพ็คจริง ไม่นับรายการที่ยกเลิก
      itemCount: statusTone === "done" ? active : total,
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

export const poKeyOf = (g) => `${g.poNo}__${g.customer}`;

// SO ปกติเป็นตัวเลข 10 หลัก ไม่ใช่แบบนี้ = น่าจะกรอกผิดในไฟล์ (เช่น "Discont", เลขขาดหลัก)
export const soLooksWrong = (so) => so !== "-" && !/^\d{10}$/.test(so);

// รวมใบย่อย (SO + Week) เป็น 1 แถวต่อ PO + ลูกค้า / totalSubs = จำนวนใบย่อยทั้งหมดของ PO ก่อนกรอง
export function groupByPo(subs, totalSubs) {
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

// ใบรวมหลาย SO จะ PO / ลูกค้าเดียวหรือหลายรายก็ได้ (เปิดในโต๊ะแพ็คเหมือนใบปกติ / members = คีย์ใบย่อยที่รวมอยู่)
export function buildCombo(subs, key) {
  // หัวใบแสดงทุก PO / ทุกลูกค้า เช่น "A, B" (เรียงแบบเดียวกับ header_of ใน backend)
  const pos = [...new Set(subs.map((g) => g.poNo))].sort();
  const poNo = pos.join(", ");
  const customer = [...new Set(subs.map((g) => g.customer))].sort().join(", ");
  const [po] = groupByPo(subs.map((g) => ({ ...g, poNo, customer })), new Map());
  return {
    ...po,
    key,
    poCount: pos.length,
    so: po.sos.join(", "),
    // ใบรวม: ช่วงสัปดาห์ เช่น W06–W09 (หัวใบ / ไฟล์ Packing List)
    week: po.weekLabel,
    items: subs.flatMap((g) => g.items),
    members: subs.map((g) => g.key),
  };
}

// วันส่ง (Target Delivery) แสดงแบบเดียวกับคอลัมน์ Target Delivery หน้า Orders (ค่าจากไฟล์)
export function formatDue(value) {
  return String(value ?? "").trim() || null;
}

export function formatWhen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// จำนวนชิ้นที่ลงกล่องแล้ว / ทั้งหมด จากใบ Packing ที่บันทึกไว้ (null = ยังไม่มีใบ)
// ใบรวมหลาย SO: ส่ง sub (ใบย่อย) มาด้วย = นับเฉพาะจำนวนของ PO + SO + สัปดาห์นั้น
export function packedProgress(rec, sub) {
  if (!rec || rec.boxCount <= 0) return null;
  if (sub && rec.members && rec.parts) {
    // ข้อมูลที่จำไว้ในเครื่องจากเวอร์ชันก่อนไม่มี poNo (ตอนนั้นใบรวมมี PO เดียวเสมอ)
    const mine = rec.parts.filter((p) => (p.poNo == null || (p.poNo.trim() || "-") === sub.poNo) && (p.so.trim() || "-") === sub.so && weekLabelOf(p.week) === sub.week);
    const total = mine.reduce((n, p) => n + p.pending, 0);
    return { packed: Math.min(mine.reduce((n, p) => n + p.packed, 0), total), total };
  }
  const total = Number(rec.totalQty) || 0;
  return { packed: Math.min(Number(rec.packedQty) || 0, total), total };
}
