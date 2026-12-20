// popup อัปไฟล์ไม่ผ่าน (ยกเลิกแล้ว): แบบ file = ไฟล์ใช้ไม่ได้ทั้งไฟล์ / แบบ rows = บางแถวผิดรูปแบบ
import { useState } from "react";
import { ChevronDown, FileX, Rows3 } from "lucide-react";
import ConfirmDialog from "../../components/confirm-dialog";

import "../../styles/pages/files-upload-problem.css";

// ---------- แบบ file: ข้อความจาก reader.py -> ข้อความสั้น + ตัวอย่างที่ถูก ----------
const FILE_MSGS = [
  [/^No visible DOOR FOAM or Planning SP sheet/, () => ({ text: "No DOOR FOAM / Planning SP sheet", fix: "Sheet name e.g. DOOR FOAM 2026, Planning SP 2026" })],
  [/duplicate sheets of the same type/, () => ({ text: "Duplicate sheet type", fix: "Keep one DOOR FOAM and one Planning SP" })],
  [/header row not found/, () => ({ text: "Header row not found", fix: "Header row must have Item and WEEK" })],
  [/^Missing column (.+)$/, (m) => ({ text: "Missing column", key: m[1] })],
  [/^Column (.+?) appears (\d+) times/, (m) => ({ text: `Column appears ${m[2]} times`, key: m[1], fix: "Keep one" })],
  [/select the plan year/, () => ({ text: "No year in sheet name", fix: "e.g. Planning SP 2026" })],
  [/Unable to open the Excel file/, () => ({ text: "Cannot open file", fix: "Re-save as .xlsx" })],
  [/rows read do not match/, () => ({ text: "Rows could not be read", fix: "Re-save as .xlsx" })],
  [/has no data|no items/, () => ({ text: "No data", fix: "Add order rows under the header" })],
  [/has more than \d+ rows/, () => ({ text: "Too many rows", fix: "Delete empty rows at the end" })],
  [/has more than \d+ columns/, () => ({ text: "Too many columns", fix: "Delete empty columns at the end" })],
];

// "Sheet DOOR FOAM 2026: Missing column X" -> { sheet, text, key, fix }
const parseFileMsg = (message) => {
  const s = /^Sheet (.+?): (.+)$/.exec(message);
  const sheet = s ? s[1] : null;
  const body = s ? s[2] : message;
  for (const [pattern, make] of FILE_MSGS) {
    const m = pattern.exec(body);
    if (m) return { sheet, ...make(m) };
  }
  return { sheet, text: body };
};

function FileProblems({ errors }) {
  return (
    <ul className="files-upload-problem-list">
      {errors.map((message, i) => {
        const p = parseFileMsg(message);
        return (
          <li key={i} className="files-upload-problem-item">
            <span className="files-upload-problem-text">
              {p.text}
              {p.key && <> <b className="files-upload-problem-key">{p.key}</b></>}
            </span>
            {p.sheet && <span className="files-upload-problem-where">Sheet {p.sheet}</span>}
            {p.fix && <span className="files-upload-problem-fix">{p.fix}</span>}
          </li>
        );
      })}
    </ul>
  );
}

// ---------- แบบ rows: แยกหมวด ข้อมูลหาย / รูปแบบผิด / Item ซ้ำ ----------
const CATS = {
  missing: { title: "Missing data", desc: "Required cell is empty." },
  format: { title: "Wrong format", desc: "Value does not match the column type." },
  duplicate: { title: "Duplicate Item", desc: "Same Item number used twice." },
  other: { title: "Other", desc: "" },
};

const unquote = (v) => v.replace(/^'(.*)'$/, "$1");
const exampleFor = (col) => (/date/i.test(col) ? "e.g. 2026-01-15"
  : /week/i.test(col) ? "e.g. W02"
  : /item|pending|qty|quantity/i.test(col) ? "e.g. 12"
  : "Fill a value");

// ข้อความจาก reader.py -> { cat, col, problem, fix }
const ROW_MSGS = [
  [/^Item (\d+) is duplicated in the file \(rows (.+)\)$/, (m) => ({ cat: "duplicate", col: "Item", problem: `Also in rows ${m[2]}`, fix: "Use another number" })],
  [/^Missing or invalid (.+)$/, (m) => ({ cat: "missing", col: m[1], problem: "Empty or invalid", fix: exampleFor(m[1]) })],
  [/^Missing (.+)$/, (m) => ({ cat: "missing", col: m[1], problem: "Empty", fix: exampleFor(m[1]) })],
  [/^Column (.+) contains an Excel error value \((.+)\)$/, (m) => ({ cat: "format", col: m[1], problem: `Excel error ${m[2]}`, fix: exampleFor(m[1]) })],
  [/^(.+) is not a whole number \((.+)\)$/, (m) => ({ cat: "format", col: m[1], problem: `"${unquote(m[2])}" not a number`, fix: "e.g. 12" })],
  [/^(.+) is not a date \((.+)\)$/, (m) => ({ cat: "format", col: m[1], problem: `"${unquote(m[2])}" not a date`, fix: "e.g. 2026-01-15" })],
  [/^(.+) must be W01-W53$/, (m) => ({ cat: "format", col: m[1], problem: "Invalid week", fix: "e.g. W02" })],
  [/^(.+) must be a whole number$/, (m) => ({ cat: "format", col: m[1], problem: "Not a whole number", fix: "e.g. 12" })],
  [/^Item must be a positive whole number/, () => ({ cat: "format", col: "Item", problem: "Invalid number", fix: "e.g. 12" })],
  [/^Pending must be/, () => ({ cat: "format", col: "Pending", problem: "Invalid qty", fix: "e.g. 0, 20" })],
];

const parseRowMsg = (message) => {
  for (const [pattern, make] of ROW_MSGS) {
    const m = pattern.exec(message);
    if (m) return make(m);
  }
  return { cat: "other", col: "—", problem: message, fix: "" };
};

const sheetLabel = (source) => (source === "DOOR" ? "Door Foam" : "Spare Part");

// "Spare Part row 162, 163" (แสดงไม่เกิน 6 เลขต่อชีต)
const whereLines = (items) => {
  const bySheet = new Map();
  items.forEach(({ row }) => {
    const label = sheetLabel(row.source);
    const nums = bySheet.get(label) || [];
    if (!nums.includes(row.row_no)) nums.push(row.row_no);
    bySheet.set(label, nums);
  });
  return [...bySheet].map(([label, nums]) =>
    `${label} row ${nums.slice(0, 6).join(", ")}${nums.length > 6 ? ` +${nums.length - 6}` : ""}`);
};

function RowProblems({ rows }) {
  const [open, setOpen] = useState(false);

  // หนึ่งแถวมีได้หลายปัญหา: แตกเป็นรายการละหนึ่งปัญหา
  const items = rows.flatMap((row) => (row.messages?.length ? row.messages : ["Invalid row"])
    .map((message, i) => ({ key: `${row.id}-${i}`, row, ...parseRowMsg(message) })));
  const groups = Object.keys(CATS)
    .map((cat) => ({ cat, items: items.filter((it) => it.cat === cat) }))
    .filter((g) => g.items.length);

  return (
    <>
      {!open && <ul className="files-upload-problem-list">
        {groups.map((g) => (
          <li key={g.cat} className="files-upload-problem-item">
            <span className="files-upload-problem-cause">
              <span className="files-upload-problem-cat">{CATS[g.cat].title}</span>
              <span className="files-upload-problem-count">{g.items.length}</span>
            </span>
            {CATS[g.cat].desc && <span className="files-upload-problem-fix">{CATS[g.cat].desc}</span>}
            {whereLines(g.items).map((line) => (
              <span key={line} className="files-upload-problem-where">{line}</span>
            ))}
          </li>
        ))}
      </ul>}

      <button type="button" className="files-upload-problem-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{open ? "Hide rows" : "View rows"}</span>
        <ChevronDown size={16} className={open ? "files-upload-problem-chevron-open" : ""} />
      </button>

      {open && (
        <div className="files-upload-problem-rows">
          {/* แยกตามหมวด + ชีต: หนึ่งบรรทัดต่อปัญหา = แถว | คอลัมน์ | ปัญหา · ตัวอย่าง */}
          {groups.flatMap((g) => [...new Set(g.items.map((it) => it.row.source))].map((source) => (
            <section key={`${g.cat}-${source}`} className="files-upload-problem-rows-group">
              <p className="files-upload-problem-rows-head">
                <span className="files-upload-problem-cat">{CATS[g.cat].title}</span> · {sheetLabel(source)}
              </p>
              {g.items.filter((it) => it.row.source === source).map((it) => (
                <div key={it.key} className="files-upload-problem-line" title={`Item ${it.row.item_no ?? "—"}`}>
                  <span className="files-upload-problem-line-row">Row {it.row.row_no}</span>
                  <b className="files-upload-problem-line-col">{it.col}</b>
                  <span>
                    <span className="files-upload-problem-key">{it.problem}</span>
                    {it.fix && <span className="files-upload-problem-line-eg">{it.fix}</span>}
                  </span>
                </div>
              ))}
            </section>
          )))}
        </div>
      )}
    </>
  );
}

// problem = { kind: "file", errors: [...] } | { kind: "rows", rows: [...] }
export default function FilesUploadProblem({ problem, onClose }) {
  const isFile = problem?.kind === "file";
  const count = isFile ? problem?.errors?.length : problem?.rows?.length;
  // ไฟล์เดิมเป๊ะ (hash ตรง) ไม่ใช่ข้อผิดพลาด: แจ้งสีฟ้า ไม่ต้องแสดงรายการปัญหา
  const same = isFile && count === 1 && /already been uploaded/.test(problem.errors[0]);
  return (
    <ConfirmDialog
      open={!!problem}
      tone={same ? "primary" : "danger"}
      // แบบ 1 (ทั้งไฟล์) = ไอคอนไฟล์ / แบบ 2 (บางแถว) = ไอคอนแถว ให้รู้ว่าเป็นปัญหาแบบไหน
      icon={same ? undefined : isFile ? FileX : Rows3}
      title={same ? "File already uploaded" : isFile ? "Upload failed" : `${count} row${count > 1 ? "s" : ""} with errors`}
      message={same ? "This file is already in the system. Nothing to update."
        : isFile ? "Nothing saved. Fix the file, upload again." : "Nothing saved. Fix rows, upload again."}
      confirmLabel="OK"
      cancelLabel={null}
      onConfirm={onClose}
      onCancel={onClose}
    >
      {problem && !same && (
        <div className="files-upload-problem">
          {isFile ? <FileProblems errors={problem.errors} /> : <RowProblems rows={problem.rows} />}
        </div>
      )}
    </ConfirmDialog>
  );
}
