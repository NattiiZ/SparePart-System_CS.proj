// หน้าเต็มตารางราคาหน้าส้ม 12 คอลัมน์ (เก็บราคาชั่วคราวใน localStorage ยังไม่เพิ่มตาราง DB)
// ดึงรายการ + Pending/Finshed สดจาก PL (ถ้ามี) เพื่อให้แก้ใน PL แล้วอัปเดตตามทันที
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, CircleDollarSign, FileSpreadsheet, Save, Search } from "lucide-react";
import { downloadPriceTable, getErrorMessage } from "../../../services/api";
import { orderState } from "../../../services/orders";
import wsStyles from "../../../styles/pages/packing-station.module.css";
import styles from "../../../styles/pages/packing-price.module.css";

const STORAGE_PREFIX = "sp_price_usd_v1:";

function loadStored(groupKey) {
  if (!groupKey) return { prices: {}, updatedAt: null, updatedBy: "" };
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${groupKey}`);
    if (!raw) return { prices: {}, updatedAt: null, updatedBy: "" };
    const parsed = JSON.parse(raw);
    return {
      prices: parsed?.prices && typeof parsed.prices === "object" ? parsed.prices : {},
      updatedAt: parsed?.updatedAt || null,
      updatedBy: parsed?.updatedBy || "",
    };
  } catch {
    return { prices: {}, updatedAt: null, updatedBy: "" };
  }
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// แปลงรายการจาก PL (rec.lines) หรือ fallback จาก group.items เป็น 12 คอลัมน์มาตรฐาน
function buildPriceRows(group, plLines) {
  if (Array.isArray(plLines) && plLines.length > 0) {
    return plLines.map((ln, idx) => {
      const pending = Number(ln.pending) || 0;
      const finished = Number(ln.packed) || 0;
      return {
        itemKey: ln.itemKey || `${ln.item ?? idx}-${ln.haierPartNo || ln.customerPartNo || idx}`,
        item: ln.item ?? "-",
        name: ln.customer || group?.customer || "-",
        salesDoc: ln.so || group?.so || "-",
        poNo: ln.poNo || group?.poNo || "-",
        customerPartNo: ln.customerPartNo || "-",
        materialCode: ln.haierPartNo || "-",
        materialDesc: ln.description || "-",
        pending,
        finished,
        balance: pending - finished,
      };
    });
  }

  return (group?.items || [])
    .filter((row) => orderState(row.statusPacked || row.status) !== "cancel")
    .map((row, idx) => {
      const pending = Math.max(Number(row.qty) || 0, 0);
      const isDone = orderState(row.statusPacked || row.status) === "done";
      const finished = isDone ? pending : 0;
      return {
        itemKey: `${row.item ?? idx}-${row.haierPartNo || row.customerPartNo || idx}`,
        item: row.item ?? "-",
        name: row.customer || group?.customer || "-",
        salesDoc: row.so || group?.so || "-",
        poNo: row.poNo || group?.poNo || "-",
        customerPartNo: row.customerPartNo || "-",
        materialCode: row.haierPartNo || "-",
        materialDesc: row.partDescription || "-",
        pending,
        finished,
        balance: pending - finished,
      };
    });
}

export default function PackingPricePage({ group, lines, loading = false, categoryBadge, currentUser, onBack }) {
  const [prices, setPrices] = useState({});
  const [meta, setMeta] = useState({ updatedAt: null, updatedBy: "" });
  const [savedNotice, setSavedNotice] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [query, setQuery] = useState("");

  // โหลดราคาที่บันทึกไว้ในเบราว์เซอร์เมื่อเปิดใบใหม่
  useEffect(() => {
    if (!group?.key) return;
    const stored = loadStored(group.key);
    setPrices(stored.prices);
    setMeta({ updatedAt: stored.updatedAt, updatedBy: stored.updatedBy });
    setSavedNotice(false);
    setExportError("");
    setQuery("");
  }, [group?.key]);

  const rows = useMemo(() => buildPriceRows(group, lines), [group, lines]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.item, r.name, r.salesDoc, r.poNo, r.customerPartNo, r.materialCode, r.materialDesc]
        .some((v) => String(v || "").toLowerCase().includes(q))
    );
  }, [rows, query]);

  const totals = useMemo(() => {
    let pending = 0;
    let finished = 0;
    let balance = 0;
    let amount = 0;
    let pricedCount = 0;

    rows.forEach((r) => {
      pending += r.pending;
      finished += r.finished;
      balance += r.balance;
      const raw = prices[r.itemKey];
      const unit = parseFloat(raw);
      if (raw !== undefined && raw !== "" && Number.isFinite(unit) && unit >= 0) {
        pricedCount += 1;
        amount += r.finished * unit;
      }
    });

    return { pending, finished, balance, amount, pricedCount };
  }, [rows, prices]);

  if (!group) return null;

  const handlePriceChange = (itemKey, value) => {
    setPrices((prev) => ({ ...prev, [itemKey]: value }));
    setSavedNotice(false);
  };

  const handleSave = () => {
    const updatedAt = new Date().toISOString();
    const updatedBy = currentUser?.full_name || currentUser?.name || currentUser?.id || "";
    try {
      localStorage.setItem(
        `${STORAGE_PREFIX}${group.key}`,
        JSON.stringify({ prices, updatedAt, updatedBy })
      );
      setMeta({ updatedAt, updatedBy });
      setSavedNotice(true);
    } catch {
      // ignore storage quota errors
    }
  };

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      setExportError("");
      await downloadPriceTable({
        poNo: group.poNo,
        week: group.week,
        rows: rows.map((r) => {
          const raw = prices[r.itemKey];
          const unit = parseFloat(raw);
          const hasPrice = raw !== undefined && raw !== "" && Number.isFinite(unit) && unit >= 0;
          return {
            item: r.item,
            name: r.name,
            salesDoc: r.salesDoc,
            poNo: r.poNo,
            customerPartNo: r.customerPartNo,
            materialCode: r.materialCode,
            materialDesc: r.materialDesc,
            pending: r.pending,
            finished: r.finished,
            priceUsd: hasPrice ? unit : null,
          };
        }),
      });
    } catch (err) {
      setExportError(getErrorMessage(err, "Couldn't export Excel file"));
    } finally {
      setExporting(false);
    }
  };

  const savedText = formatDateTime(meta.updatedAt);

  return (
    <div className={styles.page}>
      {/* หัวหน้าแบบเดียวกับ PackingWorkstation พร้อมปุ่มย้อนกลับ */}
      <header className={wsStyles.head}>
        <button type="button" className={wsStyles.backBtn} onClick={onBack}>
          <ArrowLeft className={wsStyles.icon} />
          <span>Back to Packing</span>
        </button>

        <div className={wsStyles.headMain}>
          <div className={wsStyles.headTitle}>
            <h1>PO {group.poNo}</h1>
            {categoryBadge}
            <span className={styles.priceBadge}>
              <CircleDollarSign className={styles.priceBadgeIcon} />
              Price (USD)
            </span>
          </div>
          <p className={wsStyles.headCustomer} title={group.customer}>{group.customer}</p>
        </div>

        <div className={wsStyles.headSide}>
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

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.headLeft}>
            <h2 className={styles.title}>Price Table (USD)</h2>
            {(meta.updatedBy || savedText) && (
              <p className={styles.metaNote}>
                Last saved in browser{meta.updatedBy ? ` by ${meta.updatedBy}` : ""}
                {savedText ? ` • ${savedText}` : ""}
              </p>
            )}
          </div>

          <div className={styles.headRight}>
            <div className={styles.searchWrap}>
              <Search className={styles.searchIcon} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter item, SO, part..."
                className={styles.searchInput}
              />
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || rows.length === 0}
              className={styles.exportBtn}
              title="Download Excel (.xlsx)"
            >
              <FileSpreadsheet className={styles.icon} />
              <span>{exporting ? "Generating Excel..." : "Export Excel (.xlsx)"}</span>
            </button>
          </div>
        </div>

        {exportError && (
          <div className={styles.errorBanner}>{exportError}</div>
        )}

        <div className={styles.sheetScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Item</th>
                <th>Name</th>
                <th>Sales Document</th>
                <th>Customer purchase order</th>
                <th>CUSTOMER PART NO.</th>
                <th>Material Code</th>
                <th>Material Description</th>
                <th>Pending</th>
                <th>Finshed</th>
                <th>Balance</th>
                <th>Price USD</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} className={styles.empty}>Loading packing items...</td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className={styles.empty}>No items found</td>
                </tr>
              ) : (
                <>
                  {filteredRows.map((r) => {
                    const raw = prices[r.itemKey] ?? "";
                    const unit = parseFloat(raw);
                    const hasPrice = raw !== "" && Number.isFinite(unit) && unit >= 0;
                    const amount = hasPrice ? r.finished * unit : null;

                    return (
                      <tr key={r.itemKey}>
                        <td className={`${styles.center} ${styles.nowrap}`}>{r.item}</td>
                        <td className={`${styles.left} ${styles.nameCell}`} title={r.name}>{r.name}</td>
                        <td className={`${styles.center} ${styles.mono} ${styles.nowrap}`}>{r.salesDoc}</td>
                        <td className={`${styles.center} ${styles.nowrap}`}>{r.poNo}</td>
                        <td className={`${styles.left} ${styles.mono} ${styles.nowrap}`}>{r.customerPartNo}</td>
                        <td className={`${styles.left} ${styles.mono} ${styles.nowrap}`}>{r.materialCode}</td>
                        <td className={`${styles.left} ${styles.descCell}`} title={r.materialDesc}>{r.materialDesc}</td>
                        <td className={`${styles.center} ${styles.nowrap}`}>{r.pending.toLocaleString()}</td>
                        <td className={`${styles.center} ${styles.nowrap}`}>{r.finished.toLocaleString()}</td>
                        <td className={`${styles.balanceCell} ${r.balance !== 0 ? styles.balanceWarn : ""}`}>
                          {r.balance.toLocaleString()}
                        </td>
                        <td className={styles.priceCell}>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={raw}
                            onChange={(e) => handlePriceChange(r.itemKey, e.target.value)}
                            className={styles.priceInput}
                            aria-label={`Price USD for ${r.materialCode}`}
                          />
                        </td>
                        <td className={`${styles.amountCell} ${!hasPrice ? styles.amountMuted : ""}`}>
                          {hasPrice ? formatMoney(amount) : "-"}
                        </td>
                      </tr>
                    );
                  })}

                  <tr className={styles.totalRow}>
                    <td colSpan={7} className={styles.right}>TOTAL</td>
                    <td className={styles.center}>{totals.pending.toLocaleString()}</td>
                    <td className={styles.center}>{totals.finished.toLocaleString()}</td>
                    <td className={styles.center}>{totals.balance.toLocaleString()}</td>
                    <td className={styles.center}>USD</td>
                    <td className={`${styles.right} ${styles.totalAmount}`}>{formatMoney(totals.amount)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        <div className={styles.footer}>
          <div className={styles.summary}>
            <span className={styles.localPill}>Browser Storage Only</span>
            <span className={styles.summaryMeta}>
              Priced <strong>{totals.pricedCount}/{rows.length}</strong> items
            </span>
            <span className={styles.grandTotal}>
              <span>Total Amount:</span>
              <strong className={styles.grandTotalVal}>${formatMoney(totals.amount)}</strong>
            </span>
          </div>

          <div className={styles.actions}>
            {savedNotice && (
              <span className={styles.savedBadge}>
                <Check className={styles.icon} /> Saved
              </span>
            )}
            <button type="button" onClick={handleSave} className={styles.saveBtn}>
              <Save className={styles.icon} />
              <span>Save Price</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
