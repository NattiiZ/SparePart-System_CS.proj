// รายละเอียดของแถว (เมนู ⋯ > Status detail): ตอนนี้อยู่ขั้นตอนไหน (แพ็ค / ราคา) ใครทำ เวลาไหน
import { formatEditorLabel } from "./packing-storage";
import { formatWhen, packedProgress } from "./packing-groups";
import "../../styles/pages/packing.css";

export default function PackingInfo({ rec, sub }) {
  const prog = packedProgress(rec, sub);
  if (!prog) return null;
  const issued = rec.status === "confirmed";
  // ถึงขั้นราคาแล้วบอกแค่ราคา / ใบที่เปิดกลับมาแพ็คใหม่ (ยังเป็นร่าง) นับเป็นขั้นแพ็ค แม้เคยใส่ราคาไว้แล้ว
  const step = issued && rec.priceStatus
    ? {
      title: rec.priceStatus === "confirmed" ? "Priced" : "Pricing",
      by: rec.priceBy,
      at: rec.priceAt,
    }
    : {
      title: `${issued ? "Packed" : "Packing"} · ${prog.packed.toLocaleString()}/${prog.total.toLocaleString()} pcs`,
      by: issued ? rec.confirmedBy : rec.updatedBy,
      at: issued ? rec.confirmedAt : rec.savedAt,
    };

  return (
    <>
      <strong>{step.title}</strong>
      <dl>
        <dt>By</dt>
        <dd>{formatEditorLabel(step.by) || "-"}</dd>
        <dt>At</dt>
        <dd>{formatWhen(step.at) || "-"}</dd>
      </dl>
    </>
  );
}
