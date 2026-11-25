
import axios from "axios";


const api = axios.create({
  baseURL: "http://127.0.0.1:8080",
  timeout: 30000,
});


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

export const deleteFile = async (fileId) => {
  const response = await api.delete(`/files/${fileId}`);
  return response.data;
};

export default api;
