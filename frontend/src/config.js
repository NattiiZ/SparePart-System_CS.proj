// =====================================================================
// ค่าตั้งค่าของฝั่ง frontend รวมไว้ที่เดียว (ปรับตัวเลขที่นี่ ไม่ต้องไล่หาในหน้า)
// =====================================================================

// ---------- API ----------
// URL ของ backend (ตั้งผ่าน VITE_API_URL ได้ ไม่ตั้ง = ใช้ /api ผ่าน proxy ของ vite)
export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";
export const API_TIMEOUT_MS = 30000;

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

// เมนูที่แต่ละฝ่ายเห็น (id ตาม MENU_PATHS ใน utils/route.js) แอดมินเห็นทุกเมนูไว้ช่วยตรวจปัญหา
// สิทธิ์จริงตรวจซ้ำที่ backend (require_roles ใน routers) แก้ที่นี่แล้วแก้ที่นั่นให้ตรงกันด้วย
const ALL_MENUS = ["overview", "order", "packing", "shipment", "file", "dashboard", "accounts"];
const ROLE_MENUS = {
  superadmin: ALL_MENUS,
  admin: ALL_MENUS,
  sales: ["overview", "order", "packing", "shipment", "file"],
  packer: ["overview", "order", "packing"],
};
export const canOpenMenu = (role, menu) => (ROLE_MENUS[role] || ["overview"]).includes(menu);

// ---------- Orders ----------
// ปุ่ม Select (เลือกหลายแถว) ปิดชั่วคราว เปลี่ยนเป็น true เพื่อเปิดใช้อีกครั้ง ปุ่มจะกลับมาอยู่ใต้ชื่อตารางที่เดิม
export const ORDER_SELECT_ENABLED = false;
// ปุ่มรูปตาหน้าแถว ปิดชั่วคราว (คลิกที่แถวเพื่อดูรายละเอียดแทน) เปลี่ยนเป็น true = กลับมาอยู่ช่องแรกที่เดิม
export const ORDER_EYE_ENABLED = false;
// ช่องแรกของตารางใช้ร่วมกันทั้งปุ่มตาและช่องติ๊ก ปิดทั้งคู่ = ไม่มีช่องนี้ ตารางชิดซ้าย
export const ORDER_FIRST_COL = ORDER_EYE_ENABLED || ORDER_SELECT_ENABLED;

// ---------- Navbar ----------
// สัปดาห์ + วันที่มุมขวาบน ปิดชั่วคราว เปลี่ยนเป็น true = กลับมาที่เดิม
export const TOPBAR_DATE_ENABLED = false;

// ---------- Polling / refresh ----------
// เช็คการแจ้งเตือนใหม่ใน Navbar
export const NOTIFY_POLL_MS = 60 * 1000;
// จำนวน PO ในรายการ Overdue ของ Dashboard
export const DASHBOARD_OVERDUE_ROWS = 20;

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

// ชื่อเมนู / ชื่อตารางของหน้า Packing ตาม role (ฝ่ายแพ็ค = แพ็ค, ฝ่ายขาย = ราคา, แอดมิน = ดูทั้งสายงาน)
export const packingMenuLabel = (role) =>
  role === "sales" ? "Pricing" : role === "superadmin" || role === "admin" ? "Pack & Price" : "Packing";
export const packingTableTitle = (role) => `${packingMenuLabel(role)} Table`;
