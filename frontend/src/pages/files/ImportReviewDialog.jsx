// หน้าต่างตรวจรายการที่เปลี่ยนก่อนนำเข้าไฟล์
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { getImportRows, importErrorText } from "../../services/orderImport";
import LoadingCenter from "../../components/LoadingCenter/LoadingCenter";

import styles from "./ImportReviewDialog.module.css";

// หน้าต่างตรวจผลก่อนบันทึก: เลือกต่อรายการว่า คงตามระบบ / ใช้ค่าจากไฟล์ / กรอกเอง (หรือลบ สำหรับรายการที่หาย)
const TABS = [
  {
    id: "changed", label: "Changed values",
    hint: "Values in the file differ from the system.",
    actions: [["keep", "Keep system"], ["apply", "Use file"], ["edit", "Edit"]],
    fallback: "keep",
  },
  {
    id: "conflict", label: "Sales Doc / Material mismatch",
    hint: "The Item number exists, but its Sales Document or Material Code is different. It may be a different order.",
    actions: [["keep", "Keep system"], ["apply", "Use file"], ["edit", "Edit"]],
    fallback: "keep",
  },
  {
    id: "missing", label: "Missing from file",
    hint: "These items are in the system but not in the file. Items that were already packed cannot be deleted.",
    actions: [["keep", "Keep"], ["delete", "Delete"]],
    fallback: "keep",
  },
];

const show = (v) => (v === null || v === undefined || v === "" ? "—" : String(v));

// คอลัมน์ที่เทียบให้เห็นในแถบ conflict (Sales Document / Material Code อยู่บนสุดเสมอ)
const conflictColumns = (row) => {
  const names = Object.keys(row.diff || {});
  const key = ["Sales Document", "Material Code"];
  return [...key.filter((n) => names.includes(n)), ...names.filter((n) => !key.includes(n))];
};

export default function ImportReviewDialog({ batch, busy, error, onCommit, onCancel }) {
  const counts = batch.summary?.total || {};
  const tabs = TABS.filter((t) => counts[t.id] > 0);
  const [tab, setTab] = useState(tabs[0]?.id);
  const [rows, setRows] = useState({});
  const [loadError, setLoadError] = useState("");
  const [choice, setChoice] = useState({}); // { [rowId]: { action, values } }
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all(tabs.map((t) => getImportRows(batch.id, t.id).then((list) => [t.id, list])))
      .then((pairs) => !cancelled && setRows(Object.fromEntries(pairs)))
      .catch((err) => !cancelled && setLoadError(importErrorText(err, "Couldn't load the review list")));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch.id]);

  const loaded = tabs.every((t) => rows[t.id]);
  const actionOf = (row) => choice[row.id]?.action || row.decision || TABS.find((t) => t.id === row.result).fallback;

  const setAction = (row, action) => setChoice((prev) => ({
    ...prev,
    [row.id]: {
      action,
      // กรอกเอง: เริ่มจากค่าในระบบ
      values: prev[row.id]?.values || Object.fromEntries(Object.entries(row.diff || {}).map(([k, [oldV]]) => [k, oldV ?? ""])),
    },
  }));

  const setValue = (row, key, value) => setChoice((prev) => ({
    ...prev, [row.id]: { ...prev[row.id], values: { ...prev[row.id].values, [key]: value } },
  }));

  const setAll = (tabId, action) => setChoice((prev) => {
    const next = { ...prev };
    (rows[tabId] || []).forEach((r) => { next[r.id] = { action, values: prev[r.id]?.values }; });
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
      const action = actionOf(r);
      body.rows.push(action === "edit" ? { id: r.id, action, values: choice[r.id].values } : { id: r.id, action });
    }));
    onCommit(body);
  };

  const current = TABS.find((t) => t.id === tab);
  const list = rows[tab] || [];
  const total = counts;

  // แสดงที่ body ให้อยู่เหนือแถบด้านบนเสมอ
  return createPortal(
    <div className={styles.overlay}>
      <div role="dialog" aria-modal="true" className={styles.dialog}>
        <header className={styles.head}>
          <div>
            <h2 className={styles.title}>Review upload</h2>
            <p className={styles.sub}>{batch.filename}</p>
          </div>
          <div className={styles.stats}>
            <span>New <b>{total.new || 0}</b></span>
            <span>Unchanged <b>{total.same || 0}</b></span>
            <span>Changed <b>{total.changed || 0}</b></span>
            <span>Mismatch <b>{total.conflict || 0}</b></span>
            <span>Missing <b>{total.missing || 0}</b></span>
            {total.warning > 0 && <span className={styles.warn}>Warnings <b>{total.warning}</b></span>}
          </div>
        </header>

        {(batch.summary?.file_warnings || []).length > 0 && (
          <ul className={styles.notes}>
            {batch.summary.file_warnings.map((w, i) => <li key={i}><b>{w.sheet}:</b> {w.message}</li>)}
          </ul>
        )}

        <nav className={styles.tabs}>
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`${styles.tab} ${tab === t.id ? styles.tabOn : ""}`}>
              {t.label} <span className={styles.count}>{counts[t.id]}</span>
            </button>
          ))}
        </nav>

        {current && (
          <div className={styles.bar}>
            <span className={styles.hint}>{current.hint}</span>
            <span className={styles.bulk}>
              Set all:
              {current.actions.filter(([a]) => a !== "edit").map(([a, label]) => (
                <button key={a} type="button" className={styles.small} onClick={() => setAll(current.id, a)}>{label}</button>
              ))}
            </span>
          </div>
        )}

        <div className={styles.body}>
          {loadError ? <p className={styles.error}>{loadError}</p>
            : !loaded ? <LoadingCenter>Loading...</LoadingCenter>
            : list.map((row) => {
              const action = actionOf(row);
              const columns = row.result === "conflict" ? conflictColumns(row) : Object.keys(row.diff || {});
              return (
                <div key={row.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <span className={styles.item}>{row.source === "DOOR" ? "Door Foam" : "Spare Part"} · Item {row.item_no}</span>
                    <span className={styles.meta}>
                      {row.row_no ? `Row ${row.row_no} · ` : ""}
                      SO {show(row.label?.sales_doc || row.system?.sales_doc)} · {show(row.label?.material_code || row.system?.material_code)}
                    </span>
                    <span className={styles.choices}>
                      {current.actions.map(([a, label]) => (
                        <button key={a} type="button" onClick={() => setAction(row, a)}
                          className={`${styles.choice} ${action === a ? (a === "delete" ? styles.choiceDanger : styles.choiceOn) : ""}`}>
                          {label}
                        </button>
                      ))}
                    </span>
                  </div>

                  {row.result === "missing" ? (
                    row.system?.finished_qty > 0 && (
                      <p className={styles.warnLine}><AlertTriangle size={14} /> Already packed ({row.system.finished_qty}). It will be kept even if Delete is selected.</p>
                    )
                  ) : (
                    <table className={styles.diff}>
                      <thead><tr><th>Column</th><th>System</th><th>File</th>{action === "edit" && <th>New value</th>}</tr></thead>
                      <tbody>
                        {columns.map((key) => {
                          const [oldV, newV] = row.diff[key];
                          return (
                            <tr key={key}>
                              <td className={styles.col}>{key}</td>
                              <td className={action === "keep" ? styles.picked : ""}>{show(oldV)}</td>
                              <td className={action === "apply" ? styles.picked : ""}>{show(newV)}</td>
                              {action === "edit" && (
                                <td>
                                  <input className={styles.input} value={choice[row.id]?.values?.[key] ?? ""}
                                    onChange={(e) => setValue(row, key, e.target.value)} />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                  {row.result === "conflict" && action === "apply" && row.system?.finished_qty > 0 && (
                    <p className={styles.warnLine}><AlertTriangle size={14} /> The system has {row.system.finished_qty} packed for this item. Using the file resets it to the file value.</p>
                  )}
                  {(row.messages || []).length > 0 && <p className={styles.msg}>{row.messages.join(" · ")}</p>}
                </div>
              );
            })}
        </div>

        {(error || confirmDelete) && (
          <p className={confirmDelete ? styles.confirmLine : styles.error}>
            {confirmDelete
              ? `${deleting.length} item(s) will be permanently deleted from the system. Press Save again to confirm.`
              : error}
          </p>
        )}

        <footer className={styles.foot}>
          <span className={styles.footNote}>Dates as YYYY-MM-DD. The stored file is updated to match your choices.</span>
          <button type="button" className={styles.cancel} disabled={busy} onClick={onCancel}>Cancel upload</button>
          <button type="button" className={confirmDelete ? styles.saveDanger : styles.save} disabled={busy || !loaded} onClick={submit}>
            {busy ? <><span className="spinner" />Saving...</> : confirmDelete ? `Delete ${deleting.length} & save` : "Save"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
