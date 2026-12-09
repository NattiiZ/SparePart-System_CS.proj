// เก็บ/อ่านข้อมูลการจัดกล่อง (Packing List) แยกตามใบสั่งซื้อ (localStorage)

export function getPackingStorageKey(groupKey) {
  return `sp_packing_v1_${groupKey}`;
}

// คืน { boxes: [...], savedAt: ISO string | null, updatedBy: { name, id } | null } หรือ null
export function loadPackingRecord(groupKey) {
  try {
    const raw = localStorage.getItem(getPackingStorageKey(groupKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    // รองรับรูปแบบเก่า (เก็บเป็น Array ของ boxes ตรงๆ)
    if (Array.isArray(parsed)) {
      return parsed.length > 0 ? { boxes: parsed, savedAt: null, updatedBy: null } : null;
    }

    if (parsed && Array.isArray(parsed.boxes) && parsed.boxes.length > 0) {
      return {
        boxes: parsed.boxes,
        savedAt: parsed.savedAt || null,
        updatedBy: parsed.updatedBy || null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePackingRecord(groupKey, boxes, updatedBy = null) {
  const editor =
    updatedBy && (updatedBy.name || updatedBy.id)
      ? { name: updatedBy.name || "", id: updatedBy.id || "" }
      : null;

  const record = {
    boxes,
    savedAt: new Date().toISOString(),
    updatedBy: editor,
  };
  localStorage.setItem(getPackingStorageKey(groupKey), JSON.stringify(record));
  return record;
}

export function hasSavedPackingList(groupKey) {
  const rec = loadPackingRecord(groupKey);
  if (!rec) return false;
  return rec.boxes.some((b) => Array.isArray(b.items) && b.items.length > 0);
}

export function formatEditorLabel(updatedBy) {
  if (!updatedBy) return "";
  const name = String(updatedBy.name || "").trim();
  const id = String(updatedBy.id || "").trim();
  if (name && id) return `${name} (${id})`;
  return name || id || "";
}
