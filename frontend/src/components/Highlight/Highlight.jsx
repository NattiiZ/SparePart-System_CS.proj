// ไฮไลต์ส่วนของข้อความที่ตรงกับคำค้น (ไม่สนตัวพิมพ์เล็ก/ใหญ่) ใช้ร่วมกันทุกตารางที่มีช่องค้นหา
// q ว่าง / ไม่เจอ = คืนข้อความเดิม
export default function Highlight({ text, q }) {
  const s = text == null ? "" : String(text);
  const needle = (q || "").trim().toLowerCase();
  if (!needle || !s) return s;
  const lower = s.toLowerCase();
  if (!lower.includes(needle)) return s;
  const parts = [];
  let i = 0;
  while (i < s.length) {
    const at = lower.indexOf(needle, i);
    if (at === -1) { parts.push(s.slice(i)); break; }
    if (at > i) parts.push(s.slice(i, at));
    parts.push(<mark key={at} className="hl-mark">{s.slice(at, at + needle.length)}</mark>);
    i = at + needle.length;
  }
  return parts;
}
