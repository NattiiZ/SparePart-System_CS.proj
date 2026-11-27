
import axios from "axios";


const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000,
});


// ---------- Token ----------
const TOKEN_KEY = "accessToken";

export const getToken = () =>
  localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);

export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
};

// จดจำ = เก็บใน localStorage, ไม่จดจำ = หายเมื่อปิดแท็บ
const saveToken = (token, remember) => {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
};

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

// detail ของ 422 เป็น array จึงใช้เฉพาะที่เป็นข้อความ
export const getErrorMessage = (error, fallback) => {
  const detail = error.response?.data?.detail;

  if (typeof detail === "string") return detail;
  if (!error.response) return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่อีกครั้ง";

  return fallback;
};


// ---------- Auth ----------
const toUser = (data) => ({
  id: data.id,
  username: data.username,
  name: data.full_name,
  role: data.role,
});

export const login = async (username, password, remember) => {
  // ไม่แนบ token เก่าไปกับการ login
  clearToken();

  const response = await api.post("/auth/login", { username, password, remember });
  saveToken(response.data.access_token, remember);

  return toUser(response.data.user);
};

export const register = async ({ username, fullName, password, role }) => {
  const response = await api.post("/auth/register", {
    username,
    full_name: fullName,
    password,
    role,
  });

  return toUser(response.data);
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
export const downloadFile = async (fileId, filename) => {
  const response = await api.get(`/files/${fileId}/download`, {
    responseType: "blob",
  });

  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const deleteFile = async (fileId) => {
  const response = await api.delete(`/files/${fileId}`);
  return response.data;
};

export default api;
