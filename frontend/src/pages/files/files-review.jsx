// หน้าต่างตรวจรายการที่เปลี่ยนก่อนนำเข้าไฟล์
import { useEffect, useMemo, useState } from "react";
import popupMotion from "../../utils/popup-motion";
import { createPortal } from "react-dom";
import { AlertTriangle, Check } from "lucide-react";
import ConfirmDialog from "../../components/confirm-dialog";
import { getImportRows, importErrorText } from "../../services/order-import";
import LoadingCenter from "../../components/loading-center";

import "../../styles/pages/files-review.css";

// หน้าต่างตรวจผลก่อนบันทึก: เลือกต่อรายการว่า คงตามระบบ / ใช้ค่าจากไฟล์ (หรือลบ สำหรับรายการที่หาย) ไม่มีกรอกเองในหน้านี้
// ลำดับแท็บ = เรื่องที่ต้องระวังก่อน: ออเดอร์ไม่ตรง -> หายจากไฟล์ -> ค่าเปลี่ยน (ของใหม่/ไม่เปลี่ยน ไม่ต้องตัดสินใจ จึงไม่แสดง)
const TABS = [
  {
    id: "conflict", label: "Order mismatch", tone: "bad",
    hint: "Same Item number, but a different SO or Material Code.",
    actions: [["keep", "Keep system"], ["apply", "Use file"]],
    fallback: "keep",
  },
  {
    id: "missing", label: "Not in file", tone: "warn",
    hint: "In the system but not in this file. Packed items are never deleted.",
    actions: [["keep", "Keep"], ["delete", "Delete"]],
    fallback: "keep",
  },
  {
    id: "changed", label: "Value changes", tone: "info",
    hint: "Some values in the file differ from the system.",
    actions: [["keep", "Keep system"], ["apply", "Use file"]],
    fallback: "keep",
  },
];

// คำเตือนยาวๆ -> หัวข้อสั้น + คำอธิบาย + รายละเอียดเป็นชิป
const splitNote = (message) => {
  const gap = /^Item numbers are not continuous: (\d+) missing \(range ([^;)]+)(?:; missing (.+))?\)$/.exec(message);
  if (gap) {
    // "157 between row 162 and 164" -> { item, where }
    const items = (gap[3] || "").split(/,\s*/).filter(Boolean).map((part) => {
      const m = /^(\d+) between row (\d+) and (\d+)$/.exec(part);
      return m ? { item: m[1], where: `Between row ${m[2]} and ${m[3]}` } : { item: part, where: "" };
    });
    return {
      title: `${gap[1]} Item number${gap[1] > 1 ? "s" : ""} missing`,
      column: "Item",
      details: [`Range ${gap[2]}`],
      items,
      desc: "Check for deleted rows.",
    };
  }
  const skip = /^Rows skipped: (\d+)/.exec(message);
  if (skip) {
    return { title: `Rows skipped (${skip[1]})`, desc: "Not imported. System data unchanged.", details: [] };
  }
  const m = /^([^:]+): (.+)$/.exec(message);
  if (!m) return { title: message, details: [] };
  const rest = m[2].replace(/\(([^)]+)\)/g, ", $1");
  return { title: m[1], details: rest.split(/,\s*/).map((d) => d.trim()).filter(Boolean) };
};

const show = (v) => (v === null || v === undefined || v === "" ? "—" : String(v));

// คอลัมน์ที่เทียบให้เห็นในแถบ conflict (Sales Document / Material Code อยู่บนสุดเสมอ)
const conflictColumns = (row) => {
  const names = Object.keys(row.diff || {});
  const key = ["Sales Document", "Material Code"];
  return [...key.filter((n) => names.includes(n)), ...names.filter((n) => !key.includes(n))];
};

export default function FilesImportReview({ batch, busy, error, onCommit, onCancel }) {
  const counts = batch.summary?.total || {};
  const tabs = TABS.filter((t) => counts[t.id] > 0);
  const [tab, setTab] = useState(tabs[0]?.id);
  const [rows, setRows] = useState({});
  const [loadError, setLoadError] = useState("");
  const [choice, setChoice] = useState({}); // { [rowId]: action }
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all(tabs.map((t) => getImportRows(batch.id, t.id).then((list) => [t.id, list])))
      .then((pairs) => !cancelled && setRows(Object.fromEntries(pairs)))
      .catch((err) => !cancelled && setLoadError(importErrorText(err, "Couldn't load the review list")));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch.id]);

  const loaded = tabs.every((t) => rows[t.id]);
  // ค่า decision เดิม "edit" (ถ้ามี) ไม่มีปุ่มให้เลือกแล้ว: ถือเป็นค่าเริ่มต้นของแท็บ
  const actionOf = (row) => {
    const tabDef = TABS.find((t) => t.id === row.result);
    const a = choice[row.id] || row.decision;
    return tabDef.actions.some(([x]) => x === a) ? a : tabDef.fallback;
  };

  const setAction = (row, action) => setChoice((prev) => ({ ...prev, [row.id]: action }));

  const setAll = (tabId, action) => setChoice((prev) => {
    const next = { ...prev };
    (rows[tabId] || []).forEach((r) => { next[r.id] = action; });
    return next;
  });

  const deleting = useMemo(
    () => (rows.missing || []).filter((r) => actionOf(r) === "delete"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, choice],
  );

  const submit = () => {
    if (deleting.length && !confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    const body = { bulk: {}, rows: [] };
    tabs.forEach((t) => (rows[t.id] || []).forEach((r) => {
      body.rows.push({ id: r.id, action: actionOf(r) });
    }));
    onCommit(body);
  };

  const current = TABS.find((t) => t.id === tab);
  const list = rows[tab] || [];

  // คำเตือน: ของทั้งชีต + แถวที่ข้าม (ผิดรูปแบบ) + แถวที่มีคำเตือน
  const fileNotes = batch.summary?.file_warnings || [];
  const notes = [
    ...(counts.error ? [{ sheet: "", message: `Rows skipped: ${counts.error} rows with errors (system data unchanged)` }] : []),
    ...fileNotes,
  ];
  const warnTotal = notes.length;

  // สรุปสิ่งที่จะเกิดเมื่อกด Save
  const plan = useMemo(() => {
    const n = { apply: 0, keep: 0, delete: 0 };
    tabs.forEach((t) => (rows[t.id] || []).forEach((r) => {
      const a = actionOf(r);
      if (a === "delete") n.delete += 1;
      else if (a === "keep") n.keep += 1;
      else n.apply += 1;
    }));
    return n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, choice]);

  // แสดงที่ body ให้อยู่เหนือแถบด้านบนเสมอ
  return createPortal(
    <div ref={popupMotion} data-anim="" className="files-review-overlay">
      <div role="dialog" aria-modal="true" className="files-review-dialog">
        <header className="files-review-head">
          <div>
            <h2 className="files-review-title">Review upload</h2>
            <p className="files-review-sub">{batch.filename}</p>
          </div>
          {warnTotal > 0 && (
            <button type="button" className={`files-review-warn-btn ${showNotes ? "files-review-warn-btn-on" : ""}`}
              onClick={() => setShowNotes((v) => !v)} aria-expanded={showNotes}>
              <AlertTriangle size={14} /> Warnings <b>{warnTotal}</b>
            </button>
          )}
        </header>

        <ConfirmDialog
          open={showNotes}
          title="Warnings"
          message="Not errors. Saving is still allowed."
          tone="warning"
          icon={AlertTriangle}
          confirmLabel="OK"
          cancelLabel={null}
          onConfirm={() => setShowNotes(false)}
          onCancel={() => setShowNotes(false)}
        >
          {/* คำเตือนเป็นข้อๆ สีเหลืองเหมือนปุ่ม Warnings */}
          <ol className="files-review-notes">
            {notes.map((n, i) => {
              const { title, column, desc, details, items } = splitNote(n.message);
              return (
                <li key={i} className="files-review-note">
                  {n.sheet && <span className="files-review-note-sheet">{n.sheet}</span>}
                  <b className="files-review-note-title">{title}</b>
                  {column && <span className="files-review-note-desc">Column <b>{column}</b></span>}
                  {details.length > 0 && (
                    <span className="files-review-note-details">
                      {details.map((d) => <span key={d} className="files-review-note-chip">{d}</span>)}
                    </span>
                  )}
                  {items?.length > 0 && (
                    <table className="files-review-note-table">
                      <thead><tr><th>Item</th><th>Should be</th></tr></thead>
                      <tbody>
                        {items.map((it) => (
                          <tr key={it.item}><td><b>{it.item}</b></td><td>{it.where}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {desc && <span className="files-review-note-desc">{desc}</span>}
                </li>
              );
            })}
          </ol>
        </ConfirmDialog>

        <nav className="files-review-tabs">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} disabled={!counts[t.id]}
              className={`files-review-tab files-review-tab-${t.tone} ${tab === t.id ? "files-review-tab-on" : ""}`}>
              {t.label} <span className="files-review-count">{counts[t.id] || 0}</span>
            </button>
          ))}
        </nav>

        {current && (
          <div className="files-review-bar">
            <span className="files-review-hint">{current.hint}</span>
            <span className="files-review-bulk">
              All:
              {current.actions.map(([a, label]) => {
                // ทุกรายการในแท็บเลือกแบบนี้อยู่แล้ว = แสดงติ๊กถูก
                const on = list.length > 0 && list.every((r) => actionOf(r) === a);
                return (
                  <button key={a} type="button" aria-pressed={on} onClick={() => setAll(current.id, a)}
                    className={`files-review-small ${on ? "files-review-small-on" : ""}`}>
                    {on && <Check size={13} />}{label}
                  </button>
                );
              })}
            </span>
          </div>
        )}

        <div className="files-review-body">
          {loadError ? <p className="files-review-error">{loadError}</p>
            : !loaded ? <LoadingCenter>Loading...</LoadingCenter>
            : list.map((row) => {
              const action = actionOf(row);
              const columns = row.result === "conflict" ? conflictColumns(row) : Object.keys(row.diff || {});
              return (
                <div key={row.id} className="files-review-card">
                  <div className="files-review-card-head">
                    <span className="files-review-id">
                      <span className="files-review-item">Item {row.item_no}</span>
                      <span className="files-review-meta">
                        {row.source === "DOOR" ? "Door Foam" : "Spare Part"}
                        {row.row_no ? ` · Row ${row.row_no}` : ""}
                        {" · "}SO {show(row.label?.sales_doc || row.system?.sales_doc)}
                      </span>
                    </span>
                    <span className="files-review-choices">
                      {current.actions.map(([a, label]) => (
                        <button key={a} type="button" onClick={() => setAction(row, a)}
                          className={`files-review-choice ${action === a ? (a === "delete" ? "files-review-choice-danger" : "files-review-choice-on") : ""}`}>
                          {label}
                        </button>
                      ))}
                    </span>
                  </div>

                  {row.result === "missing" ? (
                    row.system?.finished_qty > 0 && (
                      <p className="files-review-warn-line"><AlertTriangle size={14} /> Already packed ({row.system.finished_qty}). It will be kept even if Delete is selected.</p>
                    )
                  ) : (
                    <table className="files-review-diff">
                      <thead><tr><th></th><th>System</th><th>File</th></tr></thead>
                      <tbody>
                        {columns.map((key) => {
                          const [oldV, newV] = row.diff[key];
                          return (
                            <tr key={key}>
                              <td className="files-review-col">
                                {key}
                              </td>
                              <td className={action === "keep" ? "files-review-picked" : ""}>{show(oldV)}</td>
                              <td className={action === "apply" ? "files-review-picked" : ""}>{show(newV)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                  {row.result === "conflict" && action === "apply" && row.system?.finished_qty > 0 && (
                    <p className="files-review-warn-line"><AlertTriangle size={14} /> The system has {row.system.finished_qty} packed for this item. Using the file resets it to the file value.</p>
                  )}
                </div>
              );
            })}
        </div>

        {(error || confirmDelete) && (
          <p className={confirmDelete ? "files-review-confirm-line" : "files-review-error"}>
            {confirmDelete
              ? `${deleting.length} item(s) will be permanently deleted from the system. Press Save again to confirm.`
              : error}
          </p>
        )}

        <footer className="files-review-foot">
          {/* สรุปสิ่งที่จะเกิดเมื่อกด Save */}
          <span className="files-review-foot-note">
            <span className="files-review-stat"><b>{counts.new || 0}</b> new</span>
            <span className="files-review-stat"><b>{plan.apply}</b> update</span>
            <span className="files-review-stat"><b>{plan.keep}</b> keep</span>
            {plan.delete > 0 && <span className="files-review-stat files-review-stat-del"><b>{plan.delete}</b> delete</span>}
          </span>
          <button type="button" className="files-review-cancel" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="button" className={confirmDelete ? "files-review-save-danger" : "files-review-save"} disabled={busy || !loaded} onClick={submit}>
            {busy ? <><span className="spinner" />Saving...</> : confirmDelete ? `Delete ${deleting.length} & save` : "Save"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
