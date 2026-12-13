// =====================================================================
// ค่าตั้งค่าของฝั่ง frontend รวมไว้ที่เดียว (ปรับตัวเลขที่นี่ ไม่ต้องไล่หาในหน้า)
// =====================================================================

// ---------- API ----------
// URL ของ backend (ตั้งผ่าน VITE_API_URL ได้ ไม่ตั้ง = ใช้ /api ผ่าน proxy ของ vite)
export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";
export const API_TIMEOUT_MS = 30000;
// หน้าจอแสดงผล (/monitor) รอได้นานกว่า
export const DISPLAY_API_TIMEOUT_MS = 60000;

// ---------- Session ----------
// ไม่มีการใช้งานนานเท่านี้ = ออกจากระบบอัตโนมัติ
export const IDLE_MS = 30 * 60 * 1000;
// รอข้อมูล cache ในเครื่องก่อนวาดหน้าแรกไม่เกินเท่านี้
export const HYDRATE_WAIT_MS = 300;

// ---------- Users / form ----------
export const MAX_NAME = 50;
export const MAX_PASSWORD = 128;
// ชื่อแผนกภาษาอังกฤษ (แปลงจากรหัส role)
export const ROLE_LABELS = { superadmin: "Super Admin", admin: "Admin", sales: "Sales", packer: "Packer" };

// ---------- Polling / refresh ----------
// เช็คการแจ้งเตือนใหม่ใน Navbar
export const NOTIFY_POLL_MS = 60 * 1000;
// หน้าจอแสดงผล: โหลดข้อมูลใหม่
export const DASHBOARD_REFRESH_MS = 5 * 60 * 1000;
// จำนวนสัปดาห์ในกราฟ Dashboard
export const DASHBOARD_CHART_WEEKS = 8;

// ---------- Tables ----------
// แถวต่อหน้าในตาราง Orders / Packing
export const TABLE_PAGE_SIZE = 100;
// แถวต่อหน้าของตาราง preview ไฟล์ (ชีตกว้างหลายสิบคอลัมน์ วาดทีละ 500 แถวทำให้ค้างตอนเปลี่ยนหน้า)
export const PREVIEW_PAGE_SIZE = 200;
// ดึงรายการตรวจนำเข้าทีละเท่านี้แถว
export const IMPORT_FETCH_SIZE = 2000;

// ---------- Timings ----------
// เวลา animation เปิด/ปิดเมนูด้านข้าง (หน่วงงานหนักไว้จนจบ)
// ยาวกว่าแอนิเมชันเมนูย่อยหดใน Navbar (350ms) นิดหน่อย
export const MENU_ANIM_MS = 380;
// หน่วงบันทึกร่าง Packing อัตโนมัติ
export const PACKING_AUTOSAVE_MS = 800;
