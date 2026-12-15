// หน้ากลางของ Orders / Packing: เลือกประเภทก่อนเข้าตาราง (กด Back จากตารางก็กลับมาที่นี่)
import { useEffect, useState } from "react";
import { ArrowRight, DoorOpen, Wrench } from "lucide-react";
import { getErrorMessage, getLatestOrderSheet, getOrderSheets } from "../services/api";
import { CATEGORIES, isOpen, loadAllOrders } from "../services/orders";
import { ORDER_TYPES } from "../utils/route";
import styles from "../styles/components/type-chooser.module.css";

// สรุปงานค้าง (ยังไม่เสร็จ ไม่รวมยกเลิก) ของหมวดเดียว
function summarizeOpen(orders, type) {
  const category = CATEGORIES.find((c) => c.type === type)?.id;
  const rows = orders.filter((o) => o.category === category && isOpen(o));
  // นับค่าที่ไม่ซ้ำ ไม่นับช่องว่าง ("-")
  const unique = (key) => new Set(rows.map((o) => String(o[key]).trim()).filter((v) => v && v !== "-")).size;
  return {
    qty: rows.reduce((sum, o) => sum + (o.qty || 0), 0),
    stats: [
      ["Order lines", rows.length],
      ["Part numbers", unique("haierPartNo")],
      ["SO", unique("so")],
      ["PO", unique("poNo")],
    ],
    overdue: rows.filter((o) => o.daysLeft !== null && o.daysLeft < 0).length,
    dueSoon: rows.filter((o) => o.daysLeft !== null && o.daysLeft >= 0 && o.daysLeft <= 3).length,
  };
}

const ICONS = { spare: Wrench, door: DoorOpen };

const format = (n) => n.toLocaleString("en-US");

export default function TypeChooser({ menu, onNavigate }) {
  // null = กำลังโหลด
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    loadAllOrders(getOrderSheets, getLatestOrderSheet)
      .then((res) => !cancelled && setOrders(res.orders))
      .catch((err) => !cancelled && setError(getErrorMessage(err, "Couldn't load order data")));
    return () => {
      cancelled = true;
    };
  }, []);
  // ยังไม่มีข้อมูล (กำลังโหลด / โหลดไม่ได้ / ยังไม่เคยนำเข้าไฟล์)
  const empty = error || (orders && orders.length === 0);
  const show = (n) => (empty ? "-" : orders ? format(n) : "…");

  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <h2 className={styles.title}>Select a category</h2>
        <p className={styles.subtitle}>Summary of open orders</p>
      </header>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.grid}>
        {ORDER_TYPES.map(({ id, label }) => {
          const Icon = ICONS[id];
          const { qty, stats, overdue, dueSoon } = summarizeOpen(orders ?? [], id);
          return (
            <button key={id} type="button" className={styles.card} onClick={() => onNavigate(menu, `?type=${id}`)}>
              <span className={styles.cardHead}>
                <span className={styles.iconBox}>
                  <Icon className={styles.icon} />
                </span>
                <span className={styles.name}>{label}</span>
                <ArrowRight className={styles.arrow} />
              </span>
              <span className={styles.total}>
                <strong>{show(qty)}</strong> pcs
              </span>
              <span className={styles.stats}>
                {stats.map(([name, value]) => (
                  <span key={name} className={styles.stat}>
                    <strong>{show(value)}</strong>
                    <span>{name}</span>
                  </span>
                ))}
              </span>
              <span className={styles.due}>
                <span className={`${styles.chip} ${overdue > 0 ? styles.late : ""}`}>Overdue <strong>{show(overdue)}</strong></span>
                <span className={`${styles.chip} ${dueSoon > 0 ? styles.soon : ""}`}>Due within 3 days <strong>{show(dueSoon)}</strong></span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
