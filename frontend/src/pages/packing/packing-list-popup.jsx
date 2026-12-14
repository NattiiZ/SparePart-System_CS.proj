// popup ใบ Packing List กลาง: หน้าไหนก็เรียก openPackingList() ได้ โดยไม่ต้องย้ายหน้า
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info, Loader2 } from "lucide-react";
import { getErrorMessage, getPackingRecord, getPackingSummaries, peekPackingSummaries } from "../../services/api";
import PackingListModal from "./packing-list";
import { OPEN_EVENT } from "./open-packing-list";
import useModalExit from "../../hooks/use-modal-exit";
import useDelayedFlag from "../../hooks/use-delayed-flag";
import dialogStyles from "../../styles/components/confirm-dialog.module.css";
import wsStyles from "../../styles/pages/packing-station.module.css";

// คีย์อยู่ในใบรวม = เปิดใบรวม (ใบย่อยนั้นไม่มีใบของตัวเอง)
const comboKeyOf = (list, key) => list?.find((r) => r.members?.includes(key))?.key;

async function loadRecord(key) {
  const cached = comboKeyOf(peekPackingSummaries(), key);
  const rec = await getPackingRecord(cached || key);
  if (rec) return rec;
  // ไม่เจอ = รายการที่จำไว้อาจเก่า ดึงใหม่แล้วลองอีกรอบ
  const combo = comboKeyOf(await getPackingSummaries(), key);
  return combo || cached ? getPackingRecord(combo || key) : null;
}

const toPreview = (rec) => ({
  group: { key: rec.key, customer: rec.customer, poNo: rec.poNo, so: rec.so, week: rec.week },
  boxes: rec.boxes,
  lines: rec.lines,
  savedAt: rec.confirmedAt || rec.savedAt,
  canExport: rec.status === "confirmed",
  updatedBy: (rec.confirmedBy?.name ? rec.confirmedBy : rec.updatedBy) || null,
});

// วางไว้ใน App ตัวเดียว
export default function PackingListViewer() {
  // null = ปิด / { loading } / { preview } / { message }
  const [state, setState] = useState(null);
  const request = useRef(0);
  // กล่องโหลดขึ้นจริงแล้วหรือยัง (ใบ PL ที่ตามมาจะได้ไม่จางฉากหลังซ้ำ)
  const boxShown = useRef(false);

  const close = () => {
    request.current += 1;
    setState(null);
  };

  const [closing, exit] = useModalExit(close);
  // ปิดกล่องโหลด/ข้อความ: ทิ้งคำขอก่อน ผลที่มาช้าจะได้ไม่เด้งเปิดระหว่างกำลังปิด
  const dismiss = () => {
    request.current += 1;
    exit();
  };

  // โหลดเร็ว = เปิดใบเลย ไม่โชว์กล่องโหลดให้จอวูบ
  const slow = useDelayedFlag(Boolean(state?.loading));
  useEffect(() => { if (slow) boxShown.current = true; }, [slow]);

  useEffect(() => {
    const onOpen = async (e) => {
      const id = ++request.current;
      boxShown.current = false;
      setState({ loading: true });
      let next;
      try {
        const rec = await loadRecord(e.detail);
        next = rec ? { preview: toPreview(rec), swap: boxShown.current } : { message: "No packing list has been saved for this order yet." };
      } catch (err) {
        next = { message: getErrorMessage(err, "Couldn't open the packing list") };
      }
      // กดปิดหรือเปิดใบอื่นระหว่างรอ = ทิ้งผลนี้
      if (request.current === id) setState(next);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener("popstate", close);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener("popstate", close);
    };
  }, []);

  const waiting = Boolean(state && !state.preview);
  useEffect(() => {
    if (!waiting) return undefined;
    const onKey = (e) => e.key === "Escape" && dismiss();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state || (state.loading && !slow)) return null;
  if (state.preview) return <PackingListModal open {...state.preview} swap={state.swap} onClose={close} />;

  return createPortal(
    <div className={dialogStyles.overlay} data-anim="" data-closing={closing || undefined} onMouseDown={(e) => e.target === e.currentTarget && dismiss()}>
      <div role="dialog" aria-modal="true" className={dialogStyles.dialog}>
        <div className={`${dialogStyles.iconWrap} ${dialogStyles.iconPrimary}`}>
          {state.loading
            ? <Loader2 className={`${dialogStyles.icon} ${wsStyles.spin}`} />
            : <Info className={dialogStyles.icon} />}
        </div>
        <h2 className={dialogStyles.title}>Packing List</h2>
        <p className={dialogStyles.message}>{state.loading ? "Loading…" : state.message}</p>
        <div className={dialogStyles.actions}>
          <button type="button" onClick={dismiss} className={dialogStyles.cancelButton}>Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
