// คำเตือนของไฟล์: หนึ่งบรรทัดสั้นๆ ต่อเรื่อง รายการตัวอย่างซ่อนไว้ให้กดดู
import { ChevronDown } from "lucide-react";

import styles from "../../styles/pages/files-notes.module.css";

// ข้อความจาก importer.py (_system_owned_notes) ถ้ารูปแบบไม่ตรงจะแสดงข้อความเดิมทั้งประโยค
const FINISHED = /^(\d+) item\(s\) have a different Finshed in the file\. The system values are kept: (.+)$/;
const SAMPLE = /^Item (.+?): Finshed (\S+) \(file (\S+)\)$/;

const parseFinished = (message) => {
  const match = FINISHED.exec(message);
  if (!match) return null;
  const samples = match[2].split("; ").map((part) => SAMPLE.exec(part)).filter(Boolean);
  if (!samples.length) return null;
  return {
    total: Number(match[1]),
    samples: samples.map(([, item, system, file]) => ({ item, system, file })),
  };
};

export default function FileNotes({ notes }) {
  return (
    <ul className={styles.list}>
      {notes.map((note, i) => {
        const finished = parseFinished(note.message);
        if (!finished) {
          return (
            <li key={i} className={styles.line}>
              <b className={styles.sheet}>{note.sheet}</b>
              <span className={styles.text}>{note.message}</span>
            </li>
          );
        }
        const { total, samples } = finished;
        const more = total - samples.length;
        return (
          <li key={i}>
            <details className={styles.details}>
              <summary className={styles.line}>
                <b className={styles.sheet}>{note.sheet}</b>
                <span className={styles.text}>
                  <b>{total.toLocaleString()}</b> {total === 1 ? "item has" : "items have"} a different Finshed. System values are kept.
                </span>
                <span className={styles.toggle}>{more > 0 ? "Examples" : "Details"} <ChevronDown size={14} /></span>
              </summary>
              <div className={styles.samples}>
                {samples.map((s) => (
                  <span key={s.item} className={styles.sample}>
                    <b>Item {s.item}</b> System {s.system} · File {s.file}
                  </span>
                ))}
                {more > 0 && <span className={styles.more}>and {more.toLocaleString()} more</span>}
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
