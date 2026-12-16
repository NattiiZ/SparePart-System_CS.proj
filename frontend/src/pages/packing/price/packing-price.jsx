// หน้าใส่ราคา USD ของใบ Packing List ที่ยืนยันแล้ว: บันทึกร่างอัตโนมัติ ยืนยัน (ล็อก) เปิดแก้ใหม่ และ export
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { runAction } from "../../../utils/action-status";
import { setPageBack } from "../../../utils/page-back";
import { AlertCircle, CheckCircle2, CloudCheck, CloudOff, FileSpreadsheet, Loader2, Lock, RefreshCw, RotateCcw, Search } from "lucide-react";
import { confirmPrice, getErrorMessage, getPriceRecord, reopenPrice, savePrice } from "../../../services/api";
import ConfirmSheetModal from "./confirm-sheet";
import ConfirmDialog from "../../../components/confirm-dialog";
import LoadingCenter from "../../../components/loading-center";
import { PACKING_AUTOSAVE_MS as AUTOSAVE_MS } from "../../../config";
import wsStyles from "../../../styles/pages/packing-station.module.css";
import styles from "../../../styles/pages/packing-price.module.css";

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
      customerPartNo: ln.customerPartNo || "-",
      materialCode: ln.haierPartNo || "-",
      materialDesc: ln.description || "-",
      pending: Number(ln.pending) || 0,
      finished: Number(ln.packed) || 0,
    }));
}

export default function PackingPricePage({ group, onBack, onSaved }) {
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
        await onSaved?.(mode !== "confirm"); // ตารางรายการโหลดสถานะราคาใหม่ (true = เปิดแก้ใหม่)
        return res;
      });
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
    <div className={wsStyles.ws}>
      {/* หัวหน้าแบบเดียวกับ PackingWorkstation พร้อมปุ่มย้อนกลับ */}
      <header className={wsStyles.head}>
        <div className={wsStyles.headMain}>
          <div className={wsStyles.headTitle}>
            <h1>PO {group.poNo}</h1>
            <span className={wsStyles.activeTag}>Price (USD)</span>
          </div>
          <p className={wsStyles.headCustomer} title={group.customer}>{group.customer}</p>
        </div>

        <div className={wsStyles.headSide}>
          {!locked && saveState === "error" && (
            <button type="button" className={`${wsStyles.saveChip} ${wsStyles.saveChipError}`} onClick={() => flush().catch(() => {})}>
              <CloudOff className={wsStyles.iconXs} /> Not saved · Retry
            </button>
          )}
          {!locked && saveState === "saving" && (
            <span className={`${wsStyles.saveChip} ${wsStyles.saveChipSaving}`} role="status">
              <RefreshCw className={`${wsStyles.iconXs} ${wsStyles.spin}`} /> Saving…
            </span>
          )}
          {!locked && saveState === "saved" && (
            <span className={`${wsStyles.saveChip} ${wsStyles.saveChipSaved}`} role="status">
              <CloudCheck className={wsStyles.iconXs} /> Saved
            </span>
          )}
          <span className={wsStyles.metaTag} title={group.so}>
            <small>{group.members ? `${group.members.length} SO` : "SO"}</small>
            {group.so}
          </span>
          <span className={wsStyles.metaTag}>
            <small>Week</small>
            {group.week}
          </span>
        </div>
      </header>

      {(loadError || errorMsg) && (
        <div className={wsStyles.alertError} role="alert">
          <AlertCircle className={wsStyles.icon} />
          <span>{loadError || errorMsg}</span>
        </div>
      )}

      {locked && (
        <div className={wsStyles.alertLocked}>
          <Lock className={wsStyles.icon} />
          <span>
            Price confirmed
            {record.confirmedAt ? ` on ${formatDateTime(record.confirmedAt)}` : ""}
            {record.confirmedBy?.name ? ` by ${record.confirmedBy.name}` : ""}. Prices are locked
          </span>
          <button type="button" className={wsStyles.linkBtn} onClick={() => setDialog("reopen")}>
            <RotateCcw className={wsStyles.iconXs} /> Reopen
          </button>
        </div>
      )}

      <section className={`${wsStyles.panel} ${styles.panelFill}`}>
        <div className={wsStyles.panelHead}>
          <div>
            <h2 className={wsStyles.panelTitle}>Items</h2>
            {(savedBy || savedText) && (
              <p className={wsStyles.panelSub}>
                Last saved{savedBy ? ` by ${savedBy}` : ""}{savedText ? ` • ${savedText}` : ""}
              </p>
            )}
          </div>

          <div className={`filter-search ${styles.searchWrap}`}>
            <Search className={styles.searchIcon} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter item, SO, part..."
              className={styles.searchInput}
            />
          </div>
        </div>

        {loading ? (
          <LoadingCenter />
        ) : filteredRows.length === 0 ? (
          <p className={wsStyles.emptyNote}>No items found</p>
        ) : (
          <ul className={`${wsStyles.itemList} ${styles.list}`}>
            <li className={`${styles.row} ${styles.head}`} aria-hidden="true">
              <span>Haier Part No.</span>
              <span>Customer Part No.</span>
              <span>Description</span>
              <span className={styles.center}>Qty (pcs)</span>
              <span className={styles.end}>Unit price (USD)</span>
              <span className={styles.end}>Amount</span>
            </li>
            {filteredRows.map((r) => {
              const raw = prices[r.itemKey] ?? "";
              const unit = parseFloat(raw);
              const hasPrice = raw !== "" && Number.isFinite(unit) && unit >= 0;

              return (
                <li key={r.itemKey} className={styles.row}>
                  <div className={wsStyles.itemInfo}>
                    <span className={wsStyles.itemCode}>
                      {r.materialCode}
                    </span>
                    {/* ใบรวมหลาย SO: เลข SO อยู่บรรทัดของตัวเอง ไม่โดนตัด */}
                    {group.members && <small className={styles.so}>SO {r.salesDoc}</small>}
                  </div>

                  <span className={styles.customerPart} data-label="Customer: ">{r.customerPartNo}</span>

                  <span className={`${wsStyles.itemDesc} ${styles.desc}`} title={r.materialDesc}>{r.materialDesc}</span>

                  {/* หน้าราคาเปิดได้เมื่อแพ็คเสร็จ จึงใช้จำนวนที่แพ็คแล้ว (Finished) ตัวเดียว */}
                  <span className={styles.qty}>
                    <strong>{r.finished.toLocaleString()}</strong>
                    {r.finished !== r.pending && <small>of {r.pending.toLocaleString()} ordered</small>}
                  </span>

                  <label className={styles.price}>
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

                  <strong className={`${styles.amount} ${!hasPrice ? styles.amountMuted : ""}`}>
                    {hasPrice ? `$${formatMoney(r.finished * unit)}` : "-"}
                  </strong>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <footer className={`${wsStyles.foot} ${styles.footWrap}`}>
        <div className={wsStyles.footStats}>
          <div className={wsStyles.footLine}>
            <strong>{totals.pricedCount}</strong>
            <span> / {rows.length} items priced</span>
          </div>
          <div className={wsStyles.footBar}>
            <div
              className={`${wsStyles.footBarFill} ${pricedPercent === 100 ? wsStyles.footBarDone : ""}`}
              style={{ width: `${pricedPercent}%` }}
            />
          </div>
        </div>

        <div className={styles.grandTotal}>
          <span>Total amount (USD)</span>
          <strong>${formatMoney(totals.amount)}</strong>
        </div>

        <div className={wsStyles.footActions}>
          {/* ดูชีต confirm พร้อมราคา ได้ทุกสถานะ */}
          <button type="button" disabled={loading || !!loadError} onClick={() => setSheetOpen(true)} className={locked ? wsStyles.primaryBtn : wsStyles.secondaryBtn}>
            <FileSpreadsheet className={wsStyles.icon} />
            <span>View prices</span>
          </button>
          {!locked && (
            <button
              type="button"
              className={wsStyles.primaryBtn}
              disabled={loading || !!loadError || rows.length === 0 || remaining > 0}
              title={remaining > 0 ? `${remaining} item(s) have no price yet` : undefined}
              onClick={() => setDialog("confirm")}
            >
              {busy ? <Loader2 className={`${wsStyles.icon} ${wsStyles.spin}`} /> : <CheckCircle2 className={wsStyles.icon} />}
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
