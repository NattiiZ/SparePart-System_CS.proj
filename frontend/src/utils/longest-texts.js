// ความกว้างโดยประมาณ: ตัวพิมพ์ใหญ่กว้างกว่าตัวเล็ก ตัวอักษรพิเศษ (เช่น ไทย/จีน) กว้างกว่านั้น
const roughWidth = (text) => {
  let width = text.length;
  for (const ch of text) {
    if (ch > "\u007f") width += 1;
    else if (ch >= "A" && ch <= "Z") width += 0.25;
  }
  return width;
};

// ข้อความไม่ซ้ำที่กว้างสุด limit อันของคอลัมน์ (ใช้คู่กับ ColumnSizer)
export function longestTexts(rows, read, limit = 12) {
  const unique = new Set();
  for (const row of rows) {
    const v = read(row);
    if (v !== null && v !== undefined && v !== "") unique.add(String(v));
  }
  return [...unique]
    .map((text) => [roughWidth(text), text])
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, text]) => text);
}
