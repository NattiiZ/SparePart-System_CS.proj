// ตัวช่วยจัดการกล่องในโต๊ะแพ็ค (สร้างกล่อง นับจำนวน แปลงเวลา)

export function createBox(number) {
  return {
    id: `box-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    boxNo: number,
    items: [], // { itemKey, itemPlan, poNo, partNo, customerPartNo, haierPartNo, description, qty }
    width: "",
    length: "",
    height: "",
    netWeight: "",
    grossWeight: "",
    cartonCount: 1,
  };
}

export const renumber = (list) => list.map((b, idx) => ({ ...b, boxNo: idx + 1 }));
export const toInt = (v) => Math.floor(Number(v) || 0);
export const sumQty = (items) => items.reduce((s, i) => s + (Number(i.qty) || 0), 0);
// จำนวนกล่องที่แพ็คเหมือนกัน (ในข้อมูล qty ของแต่ละรายการ = รวมทุกกล่อง จึงต้องหารได้ลงตัว)
export const cartonsOf = (box) => Math.max(toInt(box?.cartonCount), 1);
export const perCarton = (it, box) => (Number(it.qty) || 0) / cartonsOf(box);

export function formatDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
