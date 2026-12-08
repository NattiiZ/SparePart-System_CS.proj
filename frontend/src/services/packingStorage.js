// เก็บ/อ่านข้อมูลการจัดกล่อง (Packing List) แยกตามใบสั่งซื้อ (localStorage)

export function getPackingStorageKey(groupKey) {
  return `sp_packing_v1_${groupKey}`;
}

// คืน { boxes: [...], savedAt: ISO string | null } หรือ null ถ้ายังไม่เคยบันทึก
export function loadPackingRecord(groupKey) {
  try {
    const raw = localStorage.getItem(getPackingStorageKey(groupKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    // รองรับรูปแบบเก่า (เก็บเป็น Array ของ boxes ตรงๆ)
    if (Array.isArray(parsed)) {
      return parsed.length > 0 ? { boxes: parsed, savedAt: null } : null;
    }

    if (parsed && Array.isArray(parsed.boxes) && parsed.boxes.length > 0) {
      return {
        boxes: parsed.boxes,
        savedAt: parsed.savedAt || null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePackingRecord(groupKey, boxes) {
  const record = {
    boxes,
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem(getPackingStorageKey(groupKey), JSON.stringify(record));
  return record;
}

export function hasSavedPackingList(groupKey) {
  const rec = loadPackingRecord(groupKey);
  if (!rec) return false;
  return rec.boxes.some((b) => Array.isArray(b.items) && b.items.length > 0);
}
