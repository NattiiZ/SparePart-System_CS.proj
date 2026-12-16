// หน้าที่ต้องทำอะไรก่อนย้อนกลับ (เช่น บันทึกก่อนออก) ลงทะเบียนตัวจัดการไว้ที่นี่ ปุ่มย้อนกลับบนแถบหัวจะเรียกใช้แทน
let handler = null;
export const setPageBack = (fn) => {
  handler = fn;
  // มือถือ/แท็บเล็ตซ่อนปุ่มย้อนกลับบนแถบหัว ยกเว้นหน้าที่ต้องบันทึกก่อนออก (แพ็ค / ราคา)
  document.body.classList.toggle("page-back", Boolean(fn));
};
export const getPageBack = () => handler;
