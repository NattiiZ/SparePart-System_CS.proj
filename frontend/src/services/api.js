// เรียก API ของ backend ทั้งหมด + token, session และ cache ในเครื่อง

import axios from "axios";
import { API_BASE_URL, API_TIMEOUT_MS, DISPLAY_API_TIMEOUT_MS, IDLE_MS, MAX_NAME } from "../config";


const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
});


// ---------- Token ----------
const TOKEN_KEY = "accessToken";
const ACTIVITY_KEY = "lastActivity";
const LOGIN_AT_KEY = "loginAt";

export const getToken = () =>
  localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);

export const clearToken = () => {
  // ออกจากระบบแล้วไม่เก็บข้อมูลของผู้ใช้ก่อนหน้าไว้ (ทั้งในหน่วยความจำและในเครื่อง)
  clearDataCache();
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(ACTIVITY_KEY);
    storage.removeItem(LOGIN_AT_KEY);
  }
};

// จดจำ = เก็บใน localStorage, ไม่จดจำ = หายเมื่อปิดแท็บ
const saveToken = (token, remember) => {
  clearToken();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(TOKEN_KEY, token);
  storage.setItem(LOGIN_AT_KEY, String(Date.now()));
  markActivity();
};

// ---------- Idle ----------
// ต้องตรงกับ IDLE_TIMEOUT ใน backend
export { IDLE_MS };

// เก็บเวลาใช้งานล่าสุดไว้ที่เดียวกับ token แบบจดจำทุกแท็บจึงใช้เวลาร่วมกัน
const tokenStorage = () => (localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage);

export const markActivity = () => tokenStorage().setItem(ACTIVITY_KEY, String(Date.now()));

export const getLastActivity = () => Number(tokenStorage().getItem(ACTIVITY_KEY)) || 0;

// เวลาที่เข้าสู่ระบบรอบนี้ (0 = ไม่ทราบ เช่น ล็อกอินไว้ก่อนมีค่านี้)
export const getLoginAt = () => Number(tokenStorage().getItem(LOGIN_AT_KEY)) || 0;

// แนบ token ไปกับทุก request
api.interceptors.request.use((config) => {
  const token = getToken();

  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// token หมดอายุหรือใช้ไม่ได้ ให้กลับไปหน้า login
api.interceptors.response.use(undefined, (error) => {
  const token = getToken();

  if (
    error.response?.status === 401 &&
    token &&
    error.config?.headers?.Authorization === `Bearer ${token}`
  ) {
    clearToken();
    window.dispatchEvent(new Event("auth:expired"));
  }

  return Promise.reject(error);
});

// ---------- ปัญหาการเชื่อมต่อ ----------
// "offline" = เครื่องผู้ใช้ไม่มีเน็ต (ไม่ได้คำตอบเลย)
// "server"  = หน้าเว็บติดต่อได้ แต่ backend ไม่พร้อม (proxy / Cloudflare ตอบ 502-504, 52x แทน) หรือไม่ตอบ
export const getConnectionProblem = (error) => {
  if (!error.response) return navigator.onLine ? "server" : "offline";

  const { status } = error.response;
  return (status >= 502 && status <= 504) || (status >= 520 && status <= 530) ? "server" : null;
};

export const CONNECTION_MESSAGES = {
  offline: "No internet connection. Please check your network.",
  server: "Couldn't connect to the system. Please try again.",
};

// ตรวจปัญหาการเชื่อมต่อก่อน เพราะ Cloudflare ตอบ 502 พร้อม detail ภาษาอังกฤษของตัวเอง
// detail ของ 422 เป็น array จึงใช้เฉพาะที่เป็นข้อความ
export const getErrorMessage = (error, fallback) => {
  const problem = getConnectionProblem(error);
  if (problem) return CONNECTION_MESSAGES[problem];

  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;

  return fallback;
};

// ---------- ตรวจข้อมูลในฟอร์ม (ต้องตรงกับ backend auth_service) ----------
export { MAX_NAME };
// ชื่อ@โดเมน.นามสกุล เช่น name@company.co.th
const EMAIL_PATTERN = /^[^\s@]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const isValidEmail = (email) => email.length <= 255 && EMAIL_PATTERN.test(email);


// ---------- Auth ----------
// role ที่เข้าหน้าจัดการผู้ใช้ได้
export const isAdminRole = (role) => role === "superadmin" || role === "admin";

const toUser = (data) => ({
  id: data.id, // รหัสผู้ใช้งาน
  name: data.full_name,
  role: data.role,
  roleNameTh: data.role_name_th,
  is_superadmin: !!data.is_superadmin,
  email: data.email || "",
});

export const login = async (userId, password, remember) => {
  // ไม่แนบ token เก่าไปกับการ login
  clearToken();

  const response = await api.post("/auth/login", { user_id: userId, password, remember });
  // admin / superadmin ใช้แบบจดจำไม่ได้ (backend ก็ตั้งอายุแบบไม่จดจำให้)
  saveToken(response.data.access_token, remember && !isAdminRole(response.data.user.role));

  return toUser(response.data.user);
};

// ---------- คำขอสร้างบัญชี / ตั้งรหัสผ่าน ----------
// ทุก role (รวม admin) สำหรับหน้าแอดมิน
export const getAllRoles = async () => {
  const response = await api.get("/admin/roles");
  return response.data;
};

export const getRegisterRoles = async () => {
  const response = await api.get("/auth/roles");
  return response.data;
};

export const submitRegisterRequest = async ({ employeeId, firstName, lastName, email, role }) => {
  const response = await api.post("/auth/register-requests", {
    employee_id: employeeId,
    first_name: firstName,
    last_name: lastName,
    email,
    role,
  });
  return response.data;
};

export const submitPasswordResetRequest = async ({ employeeId, email, firstName, lastName }) => {
  const response = await api.post("/auth/password-reset-requests", {
    employee_id: employeeId,
    email,
    first_name: firstName,
    last_name: lastName,
  });
  return response.data;
};

export const getPasswordResetRequests = async (status) => {
  const response = await api.get("/admin/password-reset-requests", {
    params: status ? { status } : {},
  });
  return response.data;
};

export const approvePasswordResetRequest = async (id) => {
  const response = await api.post(`/admin/password-reset-requests/${id}/approve`);
  return response.data;
};

export const rejectPasswordResetRequest = async (id, reason) => {
  const response = await api.post(`/admin/password-reset-requests/${id}/reject`, { reason: reason || null });
  return response.data;
};

export const checkSetupToken = async (token) => {
  const response = await api.post("/auth/setup-password/check", { token });
  return response.data;
};

export const setupPassword = async (token, password) => {
  const response = await api.post("/auth/setup-password", { token, password });
  return toUser(response.data);
};


// ---------- Admin ----------
export const getRegisterRequests = async (status) => {
  const response = await api.get("/admin/register-requests", {
    params: status ? { status } : {},
  });
  return response.data;
};

export const approveRegisterRequest = async (id, { role } = {}) => {
  const response = await api.post(`/admin/register-requests/${id}/approve`, {
    role: role || null,
  });
  return response.data;
};

export const rejectRegisterRequest = async (id, reason) => {
  const response = await api.post(`/admin/register-requests/${id}/reject`, { reason: reason || null });
  return response.data;
};

export const reissueSetupLink = async (userId) => {
  const response = await api.post(`/admin/users/${encodeURIComponent(userId)}/setup-link`);
  return response.data;
};

export const getUsers = async () => {
  const response = await api.get("/admin/users");
  return response.data;
};

export const updateUser = async (userId, data) => {
  const response = await api.patch(`/admin/users/${encodeURIComponent(userId)}`, data);
  return response.data;
};

export const createUser = async ({ employeeId, firstName, lastName, email, role }) => {
  const response = await api.post("/admin/users", {
    employee_id: employeeId.trim(),
    first_name: firstName.trim(),
    last_name: lastName.trim(),
    email: email.trim(),
    role,
  });
  return response.data;
};

export const deleteUser = async (userId) => {
  const response = await api.delete(`/admin/users/${encodeURIComponent(userId)}`);
  return response.data;
};

export const getCurrentUser = async () => {
  const response = await api.get("/auth/me");
  return toUser(response.data);
};

export const logout = async () => {
  const token = getToken();
  clearToken();

  if (token) {
    await api.post("/auth/logout", null, {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
};


// ---------- Files ----------

export const getFiles = async () => {
  const response = await api.get("/files/");
  return response.data;
};

export const uploadFile = async (file) => {
  const formData = new FormData();
  formData.append("file", file);

  const response = await api.post("/files/upload", formData);
  return response.data;
};

export const getFilePreview = async (fileId, sheet, offset = 0, limit = 500) => {
  const params = { offset, limit };
  if (sheet) params.sheet = sheet;

  const response = await api.get(`/files/${fileId}/preview`, { params });
  return response.data;
};

// ---------- ข้อมูลคำสั่งซื้อปัจจุบัน (อ่านจาก DB ไม่ใช่จากไฟล์) ----------
// { sheets: [ชื่อชีต], file: การนำเข้าล่าสุด | null, version }
// จำข้อมูลที่โหลดแล้วไว้ในหน่วยความจำ: สลับหน้ากลับมาแสดงได้ทันที แล้วค่อยเช็กของใหม่เบื้องหลัง
// ตารางของชีตผูกกับ version จาก /orders/sheets (เปลี่ยนเมื่อมีนำเข้า/แพ็ค/ลบ) ถ้าไม่เปลี่ยนไม่ต้องดึงซ้ำ
const memo = new Map();

// เก็บสำเนาไว้ใน IndexedDB ด้วย: เปิดเว็บใหม่ / รีเฟรช ตารางขึ้นทันทีจากของเดิม แล้วค่อยเช็ก version กับ server
// (ข้อมูลถูกต้องเสมอ เพราะทุกหน้ายังเช็ก version ใหม่ทุกครั้ง ของเก่าแค่โชว์ระหว่างรอ)
const IDB_NAME = "sparepart-cache";
const IDB_STORE = "kv";
let idbPromise = null;
const openIdb = () =>
  (idbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
const idbRun = (mode, fn) =>
  openIdb().then(
    (db) =>
      db &&
      new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, mode);
        const out = fn(tx.objectStore(IDB_STORE));
        tx.oncomplete = () => resolve(out);
        tx.onerror = tx.onabort = () => resolve(null);
      }),
  ).catch(() => null);
const remember = (key, value) => {
  memo.set(key, value);
  idbRun("readwrite", (st) => st.put(value, key));
};

// เรียกครั้งเดียวก่อนวาดหน้า: ดึงข้อมูลที่เก็บในเครื่องกลับมาไว้ในหน่วยความจำ
// ไม่มี token (ออกจากระบบ / ปิดแท็บแบบไม่จดจำ) = ลบทิ้ง ไม่ให้ข้อมูลค้างในเครื่อง
export const hydrateDataCache = async () => {
  if (!getToken()) {
    await idbRun("readwrite", (st) => st.clear());
    return;
  }
  const res = await idbRun("readonly", (st) => ({ keys: st.getAllKeys(), values: st.getAll() }));
  if (!res) return;
  res.keys.result.forEach((k, i) => {
    if (!memo.has(k)) memo.set(k, res.values.result[i]);
  });
};
export const peekOrderSheets = () => memo.get("sheets") ?? null;
export const peekOrderSheet = (sheet) => {
  const hit = memo.get(`sheet:${sheet || ""}`);
  return hit && hit.version === peekOrderSheets()?.version ? hit.data : null;
};
export const peekPackingSummaries = () => memo.get("packing") ?? null;
export const clearDataCache = () => {
  memo.clear();
  idbRun("readwrite", (st) => st.clear());
};

// เช็กว่ามีข้อมูลใหม่หรือไม่ (เรียก /orders/sheets ซึ่งเล็กมาก) ทุก 1 นาที และทันทีที่กลับมาที่แท็บ
// version เปลี่ยน (มีนำเข้า/แพ็ค/ลบ) จึงเรียก onChange ให้หน้าโหลดข้อมูลใหม่ / แท็บซ่อนอยู่ไม่เช็ก
export const watchOrderVersion = (onChange, intervalMs = 60000) => {
  let last = peekOrderSheets()?.version;
  let busy = false;
  const check = async () => {
    if (document.hidden || busy) return;
    busy = true;
    try {
      const { version } = await getOrderSheets();
      if (last !== undefined && version !== last) onChange();
      last = version;
    } catch {
      // เน็ตหลุดชั่วคราว รอบหน้าค่อยลองใหม่
    } finally {
      busy = false;
    }
  };
  const onVisible = () => !document.hidden && check();
  const timer = setInterval(check, intervalMs);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
};

export const getOrderSheets = async () => {
  const data = (await api.get("/orders/sheets")).data;
  remember("sheets", data);
  return data;
};

// รูปแบบเดียวกับ getFilePreview (ใช้กับ parseOrdersFromPreview ได้เลย)
// version: ส่งมาจะคืนข้อมูลที่จำไว้ถ้ายังเป็นเวอร์ชันเดียวกัน (เฉพาะโหลดทั้งชีตจากแถวแรก)
// ชีตเดียวกันเวอร์ชันเดียวกันที่กำลังโหลดอยู่ (เช่น โหลดล่วงหน้าเบื้องหลัง + เปิดหน้าพอดี) ใช้คำขอเดียวกัน ไม่ดึงซ้ำ
const inflight = new Map();
export const getOrderSheet = async (sheet, offset = 0, limit = 10000, version) => {
  const key = `sheet:${sheet || ""}`;
  const full = offset === 0 && limit === 10000;
  const hit = memo.get(key);
  if (full && version && hit?.version === version) return hit.data;
  const params = { offset, limit };
  if (sheet) params.sheet = sheet;
  if (!(full && version)) return (await api.get("/orders/sheet", { params })).data;

  const flightKey = `${key}|${version}`;
  if (!inflight.has(flightKey)) {
    const req = api
      .get("/orders/sheet", { params })
      .then((res) => {
        remember(key, { version, data: res.data });
        return res.data;
      })
      .finally(() => inflight.delete(flightKey));
    inflight.set(flightKey, req);
  }
  return inflight.get(flightKey);
};

// ใช้กับ loadAllOrders (Overview / Dashboard / โหลดล่วงหน้า): ผูกกับ version ล่าสุดจาก getOrderSheets ที่เพิ่งเรียก
// ทำให้ทุกหน้าใช้ข้อมูลที่จำไว้ชุดเดียวกัน เปิดหน้าไหนก่อนก็ช่วยให้หน้าอื่นขึ้นทันที
export const getLatestOrderSheet = (sheet) => getOrderSheet(sheet, 0, 10000, peekOrderSheets()?.version);

// ลิงก์ธรรมดาแนบ token ไม่ได้ จึงโหลดผ่าน axios แล้วสั่ง browser บันทึก
const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// version: "working" = ไฟล์ล่าสุด + ข้อมูลปัจจุบันของระบบ, "original" = ไฟล์ตามที่อัปโหลดมา
export const downloadFile = async (fileId, filename, version = "working") => {
  try {
    const response = await api.get(`/files/${fileId}/download`, {
      params: { version },
      responseType: "blob",
    });
    saveBlob(response.data, filename);
  }
  catch (error) {
    // responseType blob ทำให้ข้อความ error เป็น Blob แปลงกลับเป็น JSON ให้ getErrorMessage อ่านได้
    const data = error.response?.data;
    if (data instanceof Blob) {
      try { error.response.data = JSON.parse(await data.text()); } catch { /* ไม่ใช่ JSON */ }
    }
    throw error;
  }
};

export const downloadTemplate = async () => {
  try {
    const response = await api.get("/files/template", { responseType: "blob" });
    saveBlob(response.data, "template.xlsx");
  }
  catch (error) {
    // responseType blob ทำให้ข้อความ error เป็น Blob แปลงกลับเป็น JSON ให้ getErrorMessage อ่านได้
    const data = error.response?.data;
    if (data instanceof Blob) {
      try { error.response.data = JSON.parse(await data.text()); } catch { /* ไม่ใช่ JSON */ }
    }
    throw error;
  }
};

export const exportPackingListExcel = async (payload, fallbackFilename = "Packing_List.xlsx") => {
  try {
    const response = await api.post("/files/export-packing-list", payload, { responseType: "blob" });
    const cd = response.headers?.["content-disposition"] || "";
    const utf8Match = cd.match(/filename\*=UTF-8''([^;]+)/i);
    const filename = utf8Match ? decodeURIComponent(utf8Match[1]) : fallbackFilename;
    saveBlob(response.data, filename);
  }
  catch (error) {
    const data = error.response?.data;
    if (data instanceof Blob) {
      try { error.response.data = JSON.parse(await data.text()); } catch { /* ไม่ใช่ JSON */ }
    }
    throw error;
  }
};


// ---------- Packing List (เก็บในฐานข้อมูล ใช้ร่วมกันทุกเครื่อง) ----------
export const getPackingSummaries = async () => {
  const data = (await api.get("/packing/")).data;
  remember("packing", data);
  return data;
};

export const getPackingRecord = async (key) => {
  try {
    return (await api.get("/packing/record", { params: { key } })).data;
  } catch (error) {
    if (error.response?.status === 404) return null;
    throw error;
  }
};

export const savePackingDraft = async (body) => (await api.put("/packing/record", body)).data;
export const confirmPacking = async (body) => (await api.post("/packing/confirm", body)).data;
export const reopenPacking = async (key) => (await api.post("/packing/reopen", { key })).data;

// ดาวน์โหลดใบ Packing List (.xlsx) ของใบที่บันทึกไว้
export const downloadPackingList = async (key, fallbackFilename = "Packing_List.xlsx") => {
  try {
    const response = await api.get("/packing/export", { params: { key }, responseType: "blob" });
    const cd = response.headers?.["content-disposition"] || "";
    const utf8Match = cd.match(/filename\*=UTF-8''([^;]+)/i);
    saveBlob(response.data, utf8Match ? decodeURIComponent(utf8Match[1]) : fallbackFilename);
  } catch (error) {
    const data = error.response?.data;
    if (data instanceof Blob) {
      try { error.response.data = JSON.parse(await data.text()); } catch { /* ไม่ใช่ JSON */ }
    }
    throw error;
  }
};

// ดาวน์โหลดตารางราคาหน้าส้ม (.xlsx) จากรายการ + ราคาที่กรอกในหน้าเว็บ
export const downloadPriceTable = async (payload, fallbackFilename = "Price_Table.xlsx") => {
  try {
    const response = await api.post("/packing/price-export", payload, { responseType: "blob" });
    const cd = response.headers?.["content-disposition"] || "";
    const utf8Match = cd.match(/filename\*=UTF-8''([^;]+)/i);
    saveBlob(response.data, utf8Match ? decodeURIComponent(utf8Match[1]) : fallbackFilename);
  } catch (error) {
    const data = error.response?.data;
    if (data instanceof Blob) {
      try { error.response.data = JSON.parse(await data.text()); } catch { /* ไม่ใช่ JSON */ }
    }
    throw error;
  }
};

export const deleteFile = async (fileId) => {
  const response = await api.delete(`/files/${fileId}`);
  return response.data;
};

// ---------- หน้าจอแสดงผล (/monitor) ไม่ใช้ login ใช้กุญแจของจอแทน ----------
// แยก instance ไม่แนบ token ผู้ใช้ และ 401 ไม่ทำให้ใครถูกออกจากระบบ
const DISPLAY_KEY = "displayKey";
const displayApi = axios.create({ baseURL: API_BASE_URL, timeout: DISPLAY_API_TIMEOUT_MS });

export const getDisplayKey = () => localStorage.getItem(DISPLAY_KEY) || "";
export const setDisplayKey = (key) =>
  key ? localStorage.setItem(DISPLAY_KEY, key) : localStorage.removeItem(DISPLAY_KEY);

displayApi.interceptors.request.use((config) => {
  config.headers["X-Display-Key"] = getDisplayKey();
  return config;
});

// รูปแบบเดียวกับ getOrderSheets / getOrderSheet (ใช้กับ loadAllOrders ได้เลย) แต่มีเฉพาะคอลัมน์ที่ใช้นับงาน
export const getDisplaySheets = async () => (await displayApi.get("/display/orders/sheets")).data;

export const getDisplaySheet = async (sheet) =>
  (await displayApi.get("/display/orders/sheet", { params: sheet ? { sheet } : {} })).data;

export default api;
