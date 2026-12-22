// ไฮไลต์ส่วนของข้อความที่ตรงกับคำค้น (ไม่สนตัวพิมพ์เล็ก/ใหญ่) ใช้ร่วมกันทุกตารางที่มีช่องค้นหา
// q ว่าง / ไม่เจอ = คืนข้อความเดิม
// words = ช่องค้นหาที่แยกคำด้วยเว้นวรรค ไฮไลต์ทุกคำ (ไม่ใส่ = ไฮไลต์คำค้นทั้งประโยค)
export default function Highlight({ text, q, words = false }) {
  const s = text == null ? "" : String(text);
  const needle = (q || "").trim().toLowerCase();
  if (!needle || !s) return s;
  const lower = s.toLowerCase();
  const needles = words ? needle.split(/\s+/) : [needle];
  if (!needles.some((n) => lower.includes(n))) return s;
  // คำที่เจอก่อนสุดนับจาก from (เริ่มที่เดียวกัน = เอาคำที่ยาวกว่า)
  const nextHit = (from) =>
    needles
      .map((n) => ({ at: lower.indexOf(n, from), length: n.length }))
      .filter((hit) => hit.at !== -1)
      .sort((a, b) => a.at - b.at || b.length - a.length)[0];
  const parts = [];
  let i = 0;
  while (i < s.length) {
    const hit = nextHit(i);
    if (!hit) { parts.push(s.slice(i)); break; }
    const { at, length } = hit;
    if (at > i) parts.push(s.slice(i, at));
    parts.push(<mark key={at} className="hl-mark">{s.slice(at, at + length)}</mark>);
    i = at + length;
  }
  return parts;
}
