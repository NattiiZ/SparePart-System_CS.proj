// วันที่ การเรียง และการค้นหาของรายการคำขอ (ใช้ร่วม Account requests และ Password resets)
export const SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
];

// Pending = วันที่ส่งคำขอ, Approved = วันที่สร้างลิงก์ล่าสุด (ไม่เคยมีลิงก์ = วันที่ของรายการเอง)
export const rowDate = (row, tab) => (tab === "approved" ? row.link_created_at ?? row.created_at : row.created_at);

export const sortRows = (rows, tab, sort) => {
  const direction = sort === "oldest" ? 1 : -1;
  return [...rows].sort((a, b) => direction * (new Date(rowDate(a, tab)) - new Date(rowDate(b, tab))));
};

// ค้นหาคำขอด้วยรหัสพนักงาน / ชื่อ / อีเมล (ชื่อเต็มพิมพ์ติดกันได้ เช่น "somchai jai")
// คำขอรีเซ็ตค้นทั้งค่าที่ผู้ใช้กรอกและข้อมูลในระบบ
export const searchRows = (rows, query) => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((row) => {
    const text = [row, row.submitted, row.account]
      .filter(Boolean)
      .flatMap((p) => [p.employee_id, p.first_name, p.last_name, p.email])
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
};

// จำนวนที่ค้นเจอของแต่ละแท็บ (ไม่ได้ค้นหา = null ไม่ต้องโชว์เลข)
export const searchCounts = (lists, query) =>
  query.trim()
    ? Object.fromEntries(Object.entries(lists).map(([id, rows]) => [id, rows && searchRows(rows, query).length]))
    : null;
