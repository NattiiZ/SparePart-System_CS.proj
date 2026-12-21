// สถานะงานที่กำลังทำกับข้อมูล (บันทึก / ยืนยัน / ลบ ฯลฯ): ขึ้นวงหมุนกลางจอ จบแล้วขึ้น Success สั้นๆ
// ใช้: await runAction("Saving...", async () => { ... })  พลาด = ปิดวงหมุนแล้วโยน error ให้หน้าจัดการเอง
let state = null; // null | { phase: "busy" | "success", label }
const listeners = new Set();
let timer = null;

const emit = (next) => {
  state = next;
  listeners.forEach((fn) => fn());
};

export const subscribeAction = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getActionState = () => state;

// success: null = ไม่ขึ้น Success ปิดวงหมุนทันที (ใช้เมื่อมีป็อปอัพผลลัพธ์ขึ้นต่อ จะได้ไม่ซ้อนกัน)
export async function runAction(label, task, { success = "Success", holdMs = 900 } = {}) {
  clearTimeout(timer);
  emit({ phase: "busy", label });
  try {
    const result = await task();
    if (success) {
      emit({ phase: "success", label: success });
      timer = setTimeout(() => emit(null), holdMs);
    } else {
      emit(null);
    }
    return result;
  } catch (err) {
    emit(null);
    throw err;
  }
}
