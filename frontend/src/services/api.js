
import axios from "axios";


const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000,
});


// detail ของ 422 เป็น array จึงใช้เฉพาะที่เป็นข้อความ
export const getErrorMessage = (error, fallback) => {
  const detail = error.response?.data?.detail;

  if (typeof detail === "string") return detail;
  if (!error.response) return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่อีกครั้ง";

  return fallback;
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

export const getFilePreview = async (fileId, sheet, offset = 0) => {
  const response = await api.get(`/files/${fileId}/preview`, {
    params: sheet ? { sheet, offset } : { offset },
  });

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

// โหลดผ่าน axios แล้วสั่ง browser บันทึก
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
