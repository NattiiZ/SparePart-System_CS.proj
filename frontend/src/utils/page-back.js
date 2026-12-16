// หน้าที่ต้องทำอะไรก่อนย้อนกลับ (เช่น บันทึกก่อนออก) ลงทะเบียนตัวจัดการไว้ที่นี่ ปุ่มย้อนกลับบนแถบหัวจะเรียกใช้แทน
let handler = null;
export const setPageBack = (fn) => { handler = fn; };
export const getPageBack = () => handler;
