
import axios from "axios";


const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000,
});


// ---------- Token ----------
const TOKEN_KEY = "accessToken";
const ACTIVITY_KEY = "lastActivity";

export const getToken = () =>
  localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);

export const clearToken = () => {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(ACTIVITY_KEY);
  }
};

// จดจำ = เก็บใน localStorage, ไม่จดจำ = หายเมื่อปิดแท็บ
const saveToken = (token, remember) => {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  markActivity();
};

// ---------- Idle ----------
// ต้องตรงกับ IDLE_TIMEOUT ใน backend
export const IDLE_MS = 30 * 60 * 1000;

// เก็บเวลาใช้งานล่าสุดไว้ที่เดียวกับ token แบบจดจำทุกแท็บจึงใช้เวลาร่วมกัน
const tokenStorage = () => (localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage);

export const markActivity = () => tokenStorage().setItem(ACTIVITY_KEY, String(Date.now()));

export const getLastActivity = () => Number(tokenStorage().getItem(ACTIVITY_KEY)) || 0;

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
  offline: "ไม่มีการเชื่อมต่ออินเทอร์เน็ต กรุณาตรวจสอบเครือข่ายของคุณ",
  server: "ไม่สามารถเชื่อมต่อระบบได้ กรุณาลองใหม่อีกครั้ง",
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
export const MAX_NAME = 50;
// ชื่อ@โดเมน.นามสกุล เช่น name@company.co.th
const EMAIL_PATTERN = /^[^\s@]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const isValidEmail = (email) => email.length <= 255 && EMAIL_PATTERN.test(email);


// ---------- Auth ----------
// role ที่เข้าหน้าจัดการผู้ใช้ได้
export const isAdminRole = (role) => role === "superadmin" || role === "admin";

const toUser = (data) => ({
  id: data.id, // รหัสพนักงาน
  name: data.full_name,
  role: data.role,
  roleNameTh: data.role_name_th,
  is_superadmin: !!data.is_superadmin,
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

export const getFilePreview = async (fileId, sheet, offset = 0, limit = 10000) => {
  const params = { offset, limit };
  if (sheet) params.sheet = sheet;

  const response = await api.get(`/files/${fileId}/preview`, { params });
  return response.data;
};

export const updateRowStatus = async (fileId, sheet, row, status) => {
  const response = await api.patch(`/files/${fileId}/status`, {
    sheet,
    row,
    status,
  });
  return response.data;
};

export const addStatusColumn = async (fileId, sheet) => {
  const response = await api.post(`/files/${fileId}/status-column`, { sheet });
  return response.data;
};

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

// version: "working" = ไฟล์ที่ผ่านการแก้ไขในระบบ, "original" = ไฟล์ตามที่อัปโหลดมา
export const downloadFile = async (fileId, filename, version = "working") => {
  const response = await api.get(`/files/${fileId}/download`, {
    params: { version },
    responseType: "blob",
  });
  saveBlob(response.data, filename);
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

export const deleteFile = async (fileId) => {
  const response = await api.delete(`/files/${fileId}`);
  return response.data;
};

export default api;
