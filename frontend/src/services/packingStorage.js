// ตัวช่วยของ Packing List (ข้อมูลจริงเก็บในฐานข้อมูลผ่าน services/api.js)

export function formatEditorLabel(updatedBy) {
  if (!updatedBy) return "";
  const name = String(updatedBy.name || "").trim();
  const id = String(updatedBy.id || "").trim();
  if (name && id) return `${name} (${id})`;
  return name || id || "";
}
