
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

export const getFilePreview = async (fileId, sheet) => {
  const response = await api.get(`/files/${fileId}/preview`, {
    params: sheet ? { sheet } : {},
  });

  return response.data;
};

export const deleteFile = async (fileId) => {
  const response = await api.delete(`/files/${fileId}`);
  return response.data;
};

export default api;
