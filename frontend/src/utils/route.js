// หน้าและแท็บที่เปิดอยู่เก็บใน URL ให้กด F5 / Back / Forward แล้วอยู่หน้าเดิม
export const MENU_PATHS = {
  overview: "/",
  order: "/orders",
  packing: "/packing",
  file: "/files",
  dashboard: "/dashboard",
  shipment: "/shipment",
  accounts: "/users",
};

// เมนูย่อยของ Orders (/orders?type=...) และ Packing (/packing?type=...) — ตัวแรกคือค่าเริ่มต้น
// spare = ชีต Planning (อะไหล่ทั่วไป), door = ชีต Door Foam
export const ORDER_TYPES = [
  { id: "spare", label: "Spare Part" },
  { id: "door", label: "Door Foam" },
];

// เมนูย่อยของ Shipment (/shipment?type=...) — pending = ยังไม่ส่ง (ค่าเริ่มต้น), sent = ส่งแล้ว
export const SHIPMENT_TYPES = [
  { id: "pending", label: "Not Shipped" },
  { id: "sent", label: "Shipped" },
];

// path ที่ไม่รู้จัก = overview
export const menuFromPath = () =>
  Object.keys(MENU_PATHS).find((menu) => MENU_PATHS[menu] === window.location.pathname) || "overview";

// ค่าใน query ที่อยู่ในรายการ options ({ id }) เท่านั้น ไม่งั้นใช้ค่าเริ่มต้น
export const getParam = (key, options, fallback) => {
  const value = new URLSearchParams(window.location.search).get(key);
  return options.some((o) => o.id === value) ? value : fallback;
};

// คำค้นหาที่หน้าอื่นส่งมา (?q=เลข SO จาก Overview)
export const getSearchParam = () => new URLSearchParams(window.location.search).get("q") || "";

// เปลี่ยนแท็บย่อยใน URL โดยไม่เพิ่มประวัติ Back (null = ลบออก)
export const setParams = (params) => {
  const query = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
    else query.delete(key);
  }
  const search = query.toString();
  window.history.replaceState(window.history.state, "", window.location.pathname + (search ? `?${search}` : ""));
};
