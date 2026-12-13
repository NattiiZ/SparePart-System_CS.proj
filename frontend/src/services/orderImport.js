// อัปไฟล์แบบตรวจก่อนบันทึก: preview -> (เลือกรายการ) -> commit / cancel
import api, { uploadFile } from "./api";
import { IMPORT_FETCH_SIZE as PAGE } from "../config";

// คืน null = ระบบยังไม่มีตารางนำเข้า (อัปแบบเดิมให้แล้ว)
export async function previewUpload(file) {
  const form = new FormData();
  form.append("file", file);

  try {
    return (await api.post("/imports/preview", form)).data;
  } catch (err) {
    if (err.response?.status !== 503) throw err;
    await uploadFile(file);
    return null;
  }
}

export async function getImportRows(batchId, result) {
  const rows = [];
  let total = 1;

  while (rows.length < total) {
    const { data } = await api.get(`/imports/${batchId}/rows`, {
      params: { result, offset: rows.length, limit: PAGE },
    });
    total = data.total;
    if (!data.rows.length) break;
    rows.push(...data.rows);
  }

  return rows;
}

export const commitImport = async (batchId, body = { bulk: {}, rows: [] }) =>
  (await api.post(`/imports/${batchId}/commit`, body)).data;

export const cancelImport = async (batchId) => {
  await api.post(`/imports/${batchId}/cancel`);
};

// ข้อความผิดพลาดของ /imports อาจเป็นข้อความ หรือ { message, errors }
export function importErrorText(err, fallback) {
  const detail = err.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail?.errors) return detail.errors.join("; ");
  return fallback;
}
