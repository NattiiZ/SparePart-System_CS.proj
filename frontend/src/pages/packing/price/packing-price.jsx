// หน้าใส่ราคา USD ของใบ Packing List ที่ยืนยันแล้ว: บันทึกร่างอัตโนมัติ ยืนยัน (ล็อก) เปิดแก้ใหม่ และ export
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { runAction } from "../../../utils/action-status";
import { setPageBack } from "../../../utils/page-back";
import { AlertCircle, CheckCircle2, CloudCheck, CloudOff, FileSpreadsheet, Loader2, Lock, RefreshCw, RotateCcw, Search } from "lucide-react";
import { confirmPrice, getErrorMessage, getPriceRecord, reopenPrice, savePrice } from "../../../services/api";
import ConfirmSheetModal from "./confirm-sheet";
import ConfirmDialog from "../../../components/confirm-dialog";
import Highlight from "../../../components/highlight";
import LoadingCenter from "../../../components/loading-center";
import { PACKING_AUTOSAVE_MS as AUTOSAVE_MS } from "../../../config";
import "../../../styles/pages/packing-station.css";
import "../../../styles/pages/packing-price.css";

function formatMoney(value) {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateTime(iso) {
  const d = new Date(iso || "");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// ช่องว่าง/ค่าติดลบ = ยังไม่ใส่ราคา
function toPrice(raw) {
  const n = parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function cleanPrices(prices) {
  return Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, toPrice(v)]).filter(([, v]) => v !== null));
}

// เฉพาะรายการที่แพ็คจริง
function buildPriceRows(group, lines) {
  return lines
    .filter((ln) => Number(ln.packed) > 0)
    .map((ln) => ({
      itemKey: ln.itemKey,
      salesDoc: ln.so || group.so || "-",
      poNo: ln.poNo || group.poNo || "-",
      customerPartNo: ln.customerPartNo || "-",
      materialCode: ln.haierPartNo || "-",
      materialDesc: ln.description || "-",
      pending: Number(ln.pending) || 0,
      finished: Number(ln.packed) || 0,
    }));
}

export default function PackingPricePage({ group, onBack, onSaved, onDone }) {
  const [lines, setLines] = useState([]);
  const [boxes, setBoxes] = useState([]); // ใช้ระบายสีแถวในชีตราคา
  const [sheetOpen, setSheetOpen] = useState(false);
  const [prices, setPrices] = useState({});
  const [record, setRecord] = useState(null); // ราคาที่อยู่ในฐานข้อมูล (สถานะ / ใคร / เมื่อไหร่)
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState(""); // "" | confirm | reopen
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");

  const locked = record?.status === "confirmed";
  const pricesRef = useRef(prices);
  const versionRef = useRef(0);
  const savedRef = useRef(0);
  const chainRef = useRef(Promise.resolve()); // บันทึกทีละคำขอตามลำดับ

  useEffect(() => {
    let alive = true;
    getPriceRecord(group.key)
      .then((data) => {
        if (!alive) return;
        setLines(data.lines || []);
        setBoxes(data.boxes || []);
        setRecord(data.price);
        const stored = data.price?.prices || {};
        pricesRef.current = stored;
        setPrices(stored);
      })
      .catch((err) => { if (alive) setLoadError(getErrorMessage(err, "Couldn't load the price")); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [group.key]);

  const flush = useCallback(() => {
    chainRef.current = chainRef.current.catch(() => {}).then(async () => {
      const v = versionRef.current;
      if (savedRef.current >= v) return;
      setSaveState("saving");
      try {
        const data = await savePrice(group.key, cleanPrices(pricesRef.current));
        savedRef.current = v;
        setRecord(data.price);
        setSaveState("saved");
        setErrorMsg("");
      } catch (err) {
        setSaveState("error");
        setErrorMsg(getErrorMessage(err, "Couldn't save the price"));
        throw err;
      }
    });
    return chainRef.current;
  }, [group.key]);

  useEffect(() => {
    if (version === 0 || locked) return undefined;
    const t = setTimeout(() => { flush().catch(() => {}); }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [version, locked, flush]);

  // ยังมีราคาที่ไม่ได้บันทึก: เตือนก่อนปิดแท็บ และพยายามบันทึกตอนออกจากหน้า
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (savedRef.current < versionRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush().catch(() => {});
    };
  }, [flush]);

  const rows = useMemo(() => buildPriceRows(group, lines), [group, lines]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.salesDoc, r.customerPartNo, r.materialCode, r.materialDesc].some((v) => String(v).toLowerCase().includes(q))
    );
  }, [rows, query]);

  const totals = useMemo(() => {
    let amount = 0;
    let pricedCount = 0;
    rows.forEach((r) => {
      const unit = toPrice(prices[r.itemKey]);
      if (unit === null) return;
      pricedCount += 1;
      amount += r.finished * unit;
    });
    return { amount, pricedCount };
  }, [rows, prices]);

  const pricedPercent = rows.length > 0 ? Math.round((totals.pricedCount / rows.length) * 100) : 0;
  const remaining = rows.length - totals.pricedCount;

  const handlePriceChange = (itemKey, value) => {
    const next = { ...pricesRef.current, [itemKey]: value };
    pricesRef.current = next;
    setPrices(next);
    versionRef.current += 1;
    setVersion(versionRef.current);
  };

  const runDialog = async () => {
    const mode = dialog;
    try {
      setBusy(true);
      setErrorMsg("");
      setDialog(""); // ปิดกล่องยืนยันก่อน ไม่ให้ซ้อนกับวงหมุนกลางจอ
      const data = await runAction(mode === "confirm" ? "Confirming price..." : "Reopening price...", async () => {
        await chainRef.current.catch(() => {});
        const res = mode === "confirm"
          ? await confirmPrice(group.key, cleanPrices(pricesRef.current))
          : await reopenPrice(group.key);
        // ยืนยันแล้ว = เหมือนหน้าแพ็ค: โหลดสถานะใหม่แล้วกลับหน้ารายการเลย / เปิดแก้ใหม่ = อยู่หน้าเดิม
        if (mode === "confirm" && onDone) {
          await onDone();
          return null;
        }
        await onSaved?.(mode !== "confirm"); // ตารางรายการโหลดสถานะราคาใหม่ (true = เปิดแก้ใหม่)
        return res;
      });
      if (!data) return; // ออกจากหน้านี้แล้ว
      savedRef.current = versionRef.current;
      setRecord(data.price);
      setSaveState("idle");
    } catch (err) {
      setErrorMsg(getErrorMessage(err, mode === "confirm" ? "Couldn't confirm the price" : "Couldn't reopen the price"));
    } finally {
      setBusy(false);
    }
  };

  const handleBack = async () => {
    try {
      await flush();
    } catch {
      return; // บันทึกไม่ได้ อยู่หน้านี้ต่อ ข้อความแจ้งอยู่ด้านบน
    }
    onBack();
  };
  // ปุ่มย้อนกลับอยู่บนแถบหัวของเว็บ (บันทึกก่อนออกเสมอ)
  useEffect(() => {
    setPageBack(handleBack);
    return () => setPageBack(null);
  });

  const savedBy = record?.savedBy?.name;
  const savedText = formatDateTime(record?.savedAt);

  return (
    <div className="packing-station-ws">
      {/* หัวหน้าแบบเดียวกับ PackingWorkstation พร้อมปุ่มย้อนกลับ */}
      <header className="packing-station-head">
        <div className="packing-station-head-main">
          <div className="packing-station-head-title">
            <h1>PO {group.poNo}</h1>
            <span className="packing-station-active-tag">Price (USD)</span>
          </div>
          <p className="packing-station-head-customer" title={group.customer}>{group.customer}</p>
        </div>

        <div className="packing-station-head-side">
          {!locked && saveState === "error" && (
            <button type="button" className="packing-station-save-chip packing-station-save-chip-error" onClick={() => flush().catch(() => {})}>
              <CloudOff className="packing-station-icon-xs" /> Not saved · Retry
            </button>
          )}
          {!locked && saveState === "saving" && (
            <span className="packing-station-save-chip packing-station-save-chip-saving" role="status">
              <RefreshCw className="packing-station-icon-xs packing-station-spin" /> Saving…
            </span>
          )}
          {!locked && saveState === "saved" && (
            <span className="packing-station-save-chip packing-station-save-chip-saved" role="status">
              <CloudCheck className="packing-station-icon-xs" /> Saved
            </span>
          )}
          <span className="packing-station-meta-tag" title={group.so}>
            <small>{group.members ? `${group.members.length} SO` : "SO"}</small>
            {group.so}
          </span>
          <span className="packing-station-meta-tag">
            <small>Week</small>
            {group.week}
          </span>
        </div>
      </header>

      {(loadError || errorMsg) && (
        <div className="packing-station-alert-error" role="alert">
          <AlertCircle className="packing-station-icon" />
          <span>{loadError || errorMsg}</span>
        </div>
      )}

      {locked && (
        <div className="packing-station-alert-locked">
          <Lock className="packing-station-icon" />
          <span>
            Price confirmed
            {record.confirmedAt ? ` on ${formatDateTime(record.confirmedAt)}` : ""}
            {record.confirmedBy?.name ? ` by ${record.confirmedBy.name}` : ""}. Prices are locked
          </span>
          {record.shipped ? (
            <span> (shipped)</span>
          ) : (
            <button type="button" className="packing-station-link-btn" onClick={() => setDialog("reopen")}>
              <RotateCcw className="packing-station-icon-xs" /> Reopen
            </button>
          )}
        </div>
      )}

      <section className="packing-station-panel packing-price-panel-fill">
        <div className="packing-station-panel-head">
          <div>
            <h2 className="packing-station-panel-title">Items</h2>
            {(savedBy || savedText) && (
              <p className="packing-station-panel-sub">
                Last saved{savedBy ? ` by ${savedBy}` : ""}{savedText ? ` • ${savedText}` : ""}
              </p>
            )}
          </div>

          <div className="filter-search packing-price-search-wrap">
            <Search className="packing-price-search-icon" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter item, SO, part..."
              className="packing-price-search-input"
            />
          </div>
        </div>

        {loading ? (
          <LoadingCenter />
        ) : filteredRows.length === 0 ? (
          <p className="packing-station-empty-note">No items found</p>
        ) : (
          <ul className="packing-station-item-list packing-price-list">
            <li className="packing-price-row packing-price-head" aria-hidden="true">
              <span>Haier Part No.</span>
              <span>Customer Part No.</span>
              <span>Description</span>
              <span className="packing-price-center">Qty (pcs)</span>
              <span className="packing-price-end">Unit price (USD)</span>
              <span className="packing-price-end">Amount</span>
            </li>
            {filteredRows.map((r) => {
              const raw = prices[r.itemKey] ?? "";
              const unit = parseFloat(raw);
              const hasPrice = raw !== "" && Number.isFinite(unit) && unit >= 0;

              return (
                <li key={r.itemKey} className="packing-price-row">
                  <div className="packing-station-item-info">
                    <span className="packing-station-item-code">
                      <Highlight text={r.materialCode} q={query} />
                    </span>
                    {/* ใบรวมหลาย SO: เลข SO อยู่บรรทัดของตัวเอง ไม่โดนตัด */}
                    {group.members && <small className="packing-price-so">{group.poCount > 1 ? `PO ${r.poNo} · ` : ""}SO <Highlight text={r.salesDoc} q={query} /></small>}
                  </div>

                  <span className="packing-price-customer-part" data-label="Customer: "><Highlight text={r.customerPartNo} q={query} /></span>

                  <span className="packing-station-item-desc packing-price-desc" title={r.materialDesc}><Highlight text={r.materialDesc} q={query} /></span>

                  {/* หน้าราคาเปิดได้เมื่อแพ็คเสร็จ จึงใช้จำนวนที่แพ็คแล้ว (Finished) ตัวเดียว */}
                  <span className="packing-price-qty">
                    <strong>{r.finished.toLocaleString()}</strong>
                    {r.finished !== r.pending && <small>of {r.pending.toLocaleString()} ordered</small>}
                  </span>

                  <label className="packing-price-price">
                    <span>$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={raw}
                      disabled={locked}
                      onChange={(e) => handlePriceChange(r.itemKey, e.target.value)}
                      aria-label={`Price USD for ${r.materialCode}`}
                    />
                  </label>

                  <strong className={`packing-price-amount ${!hasPrice ? "packing-price-amount-muted" : ""}`}>
                    {hasPrice ? `$${formatMoney(r.finished * unit)}` : "-"}
                  </strong>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <footer className="packing-station-foot packing-price-foot-wrap">
        <div className="packing-station-foot-stats">
          <div className="packing-station-foot-line">
            <strong>{totals.pricedCount}</strong>
            <span> / {rows.length} items priced</span>
          </div>
          <div className="packing-station-foot-bar">
            <div
              className={`packing-station-foot-bar-fill ${pricedPercent === 100 ? "packing-station-foot-bar-done" : ""}`}
              style={{ width: `${pricedPercent}%` }}
            />
          </div>
        </div>

        <div className="packing-price-grand-total">
          <span>Total amount (USD)</span>
          <strong>${formatMoney(totals.amount)}</strong>
        </div>

        <div className="packing-station-foot-actions">
          {/* ดูชีต confirm พร้อมราคา ได้ทุกสถานะ */}
          <button type="button" disabled={loading || !!loadError} onClick={() => setSheetOpen(true)} className={locked ? "packing-station-primary-btn" : "packing-station-secondary-btn"}>
            <FileSpreadsheet className="packing-station-icon" />
            <span>View prices</span>
          </button>
          {!locked && (
            <button
              type="button"
              className="packing-station-primary-btn"
              disabled={loading || !!loadError || rows.length === 0 || remaining > 0}
              title={remaining > 0 ? `${remaining} item(s) have no price yet` : undefined}
              onClick={() => setDialog("confirm")}
            >
              {busy ? <Loader2 className="packing-station-icon packing-station-spin" /> : <CheckCircle2 className="packing-station-icon" />}
              <span>Confirm price</span>
            </button>
          )}
        </div>
      </footer>

      {sheetOpen && (
        <ConfirmSheetModal group={group} lines={lines} boxes={boxes} prices={prices} onClose={() => setSheetOpen(false)} />
      )}

      <ConfirmDialog
        open={dialog === "confirm"}
        title="Confirm this price?"
        message={`${rows.length} item(s), total $${formatMoney(totals.amount)}. Prices will be locked.`}
        confirmLabel="Confirm price"
        busy={busy}
        onConfirm={runDialog}
        onCancel={() => setDialog("")}
      />
      <ConfirmDialog
        open={dialog === "reopen"}
        tone="danger"
        title="Reopen this price?"
        message="Prices will be unlocked. Confirm again to include them in Excel."
        confirmLabel="Reopen"
        busy={busy}
        onConfirm={runDialog}
        onCancel={() => setDialog("")}
      />
    </div>
  );
}
