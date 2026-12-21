// โต๊ะแพ็ค: จัดของลงกล่อง บันทึกร่างอัตโนมัติ และยืนยันออกใบ
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { runAction } from "../../../utils/action-status";
import { setPageBack } from "../../../utils/page-back";
import {
  AlertCircle,
  CheckCircle2,
  CloudCheck,
  CloudOff,
  RefreshCw,
  Eye,
  EyeOff,
  FileText,
  Info,
  Loader2,
  Lock,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { confirmPacking, getErrorMessage, getPackingRecord, reopenPacking, savePackingDraft } from "../../../services/api";
import { orderState } from "../../../services/orders";
import { formatEditorLabel } from "../packing-storage";
import ConfirmDialog from "../../../components/confirm-dialog";
import PackingListModal from "../packing-list";

import "../../../styles/pages/packing-station.css";
import { PACKING_AUTOSAVE_MS as AUTOSAVE_MS } from "../../../config";
import { createBox, renumber, toInt, sumQty, cartonsOf, perCarton, formatDateTime } from "./packing-boxes";


export default function PackingWorkstation({ group, onBack, onDone, onSaved }) {
  // รายการพาร์ทที่ต้องแพ็ค (ไม่เอาแถวที่ Cancel)
  const packableItems = useMemo(() => {
    return (group.items || [])
      .filter((row) => orderState(row.status) !== "cancel")
      .map((row, idx) => ({
        // id ของรายการในระบบ (order_items) backend ใช้หารายการจริง
        itemKey: row.id != null ? String(row.id) : `unknown-${idx}`,
        index: idx + 1,
        itemPlan: row.item ?? idx + 1,
        poNo: row.poNo || group.poNo || "-",
        partNo: row.haierPartNo && row.haierPartNo !== "-" ? row.haierPartNo : row.customerPartNo || "-",
        customerPartNo: row.customerPartNo || "-",
        haierPartNo: row.haierPartNo || "-",
        description: row.partDescription || "-",
        qty: Math.max(toInt(row.qty), 0),
        so: row.so,
        customer: row.customer,
        week: row.week,
        reqDate: row.targetDelivery,
        loading: (row.details || []).find(([h]) => /^loading$/i.test(h))?.[1] ?? "",
        // เหตุผลที่ยกเลิก: ยังไม่มีช่องในระบบ เผื่อไว้ก่อน (ถ้ามีคอลัมน์ cancel reason ในไฟล์จะใช้ค่านั้น)
        cancelReason: (row.details || []).find(([h]) => /cancel.*reason/i.test(h))?.[1] ?? "",
      }));
  }, [group]);

  const itemByKey = useMemo(() => new Map(packableItems.map((it) => [it.itemKey, it])), [packableItems]);

  const [boxes, setBoxes] = useState([]);
  const [activeBoxId, setActiveBoxId] = useState("");
  const [savedAt, setSavedAt] = useState(null);
  const [updatedBy, setUpdatedBy] = useState(null);
  const [confirmedBy, setConfirmedBy] = useState(null);
  const [recStatus, setRecStatus] = useState("none"); // none | draft | confirmed
  const [loadingRec, setLoadingRec] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const locked = recStatus === "confirmed";

  // สถานะบันทึกอัตโนมัติ: idle | pending | saving | saved | error
  const [saveState, setSaveState] = useState("idle");
  const [version, setVersion] = useState(0);
  const versionRef = useRef(0);
  const savedVersionRef = useRef(0);
  const inflightRef = useRef(null);
  const boxesRef = useRef(boxes);
  useLayoutEffect(() => { boxesRef.current = boxes; }, [boxes]);

  const [addQty, setAddQty] = useState({}); // itemKey -> ค่าที่พิมพ์ในช่องจำนวน
  const [hint, setHint] = useState(null); // { key, text } ข้อความเตือนตอนใส่เกิน
  const hintTimer = useRef(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [openingReview, setOpeningReview] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [deleteBoxId, setDeleteBoxId] = useState(null);

  const applyRecord = (rec) => {
    const loaded = rec.boxes?.length ? renumber(rec.boxes) : [createBox(1)];
    setBoxes(loaded);
    setActiveBoxId(loaded[0]?.id || "");
    setSavedAt(rec.savedAt || null);
    setUpdatedBy(rec.updatedBy || null);
    setConfirmedBy(rec.confirmedAt ? { ...rec.confirmedBy, at: rec.confirmedAt } : null);
    setRecStatus(rec.status || "draft");
  };

  useEffect(() => {
    let alive = true;
    getPackingRecord(group.key)
      .then((rec) => {
        if (!alive) return;
        if (rec) applyRecord(rec);
        else {
          const first = createBox(1);
          setBoxes([first]);
          setActiveBoxId(first.id);
        }
      })
      .catch((err) => { if (alive) setErrorMsg(getErrorMessage(err, "Couldn't load saved packing data")); })
      .finally(() => { if (alive) setLoadingRec(false); });
    return () => { alive = false; };
  }, [group.key]);

  // ---------- จำนวนที่แพ็คแล้ว / คงเหลือ ----------
  const packedByItem = useMemo(() => {
    const map = {};
    boxes.forEach((box) => box.items.forEach((it) => {
      map[it.itemKey] = (map[it.itemKey] || 0) + (Number(it.qty) || 0);
    }));
    return map;
  }, [boxes]);

  const itemRows = useMemo(() => packableItems.map((it) => {
    const packed = packedByItem[it.itemKey] || 0;
    return {
      ...it,
      packed,
      remaining: Math.max(it.qty - packed, 0),
      over: Math.max(packed - it.qty, 0),
      // จำนวน 0 (ยกเลิก) ไม่มีของให้แพ็ค ถือว่าครบแล้ว ไม่ขวางการออกใบ
      done: it.qty <= 0 || packed >= it.qty,
    };
  }), [packableItems, packedByItem]);

  // รายการที่ยกเลิก (จำนวน 0): ซ่อนจากรายการ แสดงแค่บรรทัดบอกจำนวน กดดูได้
  // ซ่อนแค่ตอนแสดงผล ข้อมูล/รหัสรายการไม่เปลี่ยน ใบที่บันทึกไว้จึงไม่พัง
  const [showCancelled, setShowCancelled] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(null); // itemKey ที่เปิดดูเหตุผลอยู่
  const cancelledCount = itemRows.filter((r) => r.qty <= 0).length;
  // กดแสดง: รายการที่ยกเลิกขึ้นบนสุด ตามด้วยรายการปกติ
  const listRows = showCancelled
    ? [...itemRows.filter((r) => r.qty <= 0), ...itemRows.filter((r) => r.qty > 0)]
    : itemRows.filter((r) => r.qty > 0);

  const rowByKey = useMemo(() => new Map(itemRows.map((r) => [r.itemKey, r])), [itemRows]);

  // รายการในกล่องที่ไม่อยู่ในใบสั่งซื้อแล้ว (ข้อมูลเปลี่ยนหลังบันทึก)
  const unknownKeys = useMemo(() => {
    const set = new Set();
    boxes.forEach((b) => b.items.forEach((it) => { if (!itemByKey.has(it.itemKey)) set.add(it.itemKey); }));
    return set;
  }, [boxes, itemByKey]);

  const summary = useMemo(() => {
    const totalPieces = itemRows.reduce((s, r) => s + r.qty, 0);
    const packedPieces = itemRows.reduce((s, r) => s + Math.min(r.packed, r.qty), 0);
    const doneItems = itemRows.filter((r) => r.done).length;
    const overItems = itemRows.filter((r) => r.over > 0).length;
    const filledBoxes = boxes.filter((b) => b.items.length > 0);
    const cartons = filledBoxes.reduce((s, b) => s + Math.max(toInt(b.cartonCount), 1), 0);
    return {
      totalPieces,
      packedPieces,
      doneItems,
      totalItems: itemRows.length,
      remainingItems: itemRows.length - doneItems,
      overItems,
      cartons,
      percent: totalPieces > 0 ? Math.round((packedPieces / totalPieces) * 100) : 0,
    };
  }, [itemRows, boxes]);

  // ข้อมูลเก่าที่จำนวนหารด้วยจำนวนกล่องไม่ลงตัว
  const unevenBoxes = useMemo(
    () => new Set(boxes.filter((b) => b.items.some((it) => !Number.isInteger(perCarton(it, b)))).map((b) => b.id)),
    [boxes]
  );

  // ข้อมูลกล่องต้องครบและถูกต้องก่อนออกใบ: ขนาด W/L/H > 0, Net > 0, Gross > 0 และ Gross ≥ Net
  const boxIssues = useMemo(() => {
    const map = new Map();
    boxes.filter((b) => b.items.length > 0).forEach((b) => {
      const num = (v) => Number(v);
      const bad = new Set(["width", "length", "height", "netWeight", "grossWeight"].filter((f) => !(num(b[f]) > 0)));
      let msg = bad.size ? "Fill in size and weight" : "";
      if (!bad.size && num(b.grossWeight) < num(b.netWeight)) {
        bad.add("grossWeight");
        msg = "Gross must be ≥ Net";
      }
      if (bad.size) map.set(b.id, { fields: bad, msg });
    });
    return map;
  }, [boxes]);

  const hasProblem = summary.overItems > 0 || unknownKeys.size > 0 || unevenBoxes.size > 0;
  const hasAnyItem = boxes.some((b) => b.items.length > 0);
  // เหตุผลสั้นๆ ที่ยังออกใบไม่ได้ (ว่าง = พร้อมออกใบ)
  const issueHint = !hasAnyItem
    ? "Add items to a box first"
    : hasProblem
      ? "Fix the items marked in red"
      : summary.remainingItems > 0
        ? `Pack all items first · ${summary.remainingItems} left`
        : boxIssues.size > 0
          ? `Fill in size & weight · ${boxIssues.size} box${boxIssues.size === 1 ? "" : "es"}`
          : "";
  const activeBox = boxes.find((b) => b.id === activeBoxId) || boxes[0] || null;

  // ---------- ข้อมูลที่ส่งให้ backend ----------
  const buildBody = useCallback((list, { forConfirm = false } = {}) => {
    const packed = {};
    list.forEach((b) => b.items.forEach((it) => { packed[it.itemKey] = (packed[it.itemKey] || 0) + (Number(it.qty) || 0); }));
    // ร่างเก็บกล่องว่างไว้ด้วย (กล่องที่เพิ่งเพิ่มจะไม่หายตอนเปิดใหม่) ตอนยืนยันเอาเฉพาะกล่องที่มีของ
    const outBoxes = renumber(forConfirm ? list.filter((b) => b.items.length > 0) : list);
    return {
      key: group.key,
      customer: group.customer || "-",
      po_no: group.poNo || "-",
      so: String(group.so || "-"),
      week: group.week || "-",
      // ใบรวมหลาย SO / หลาย PO
      ...(group.members ? { members: group.members } : {}),
      boxes: outBoxes,
      lines: packableItems.map((it) => ({
        itemKey: it.itemKey,
        item: it.itemPlan,
        customer: it.customer,
        so: String(it.so ?? ""),
        poNo: it.poNo,
        customerPartNo: it.customerPartNo,
        haierPartNo: it.haierPartNo,
        description: it.description,
        week: it.week,
        reqDate: String(it.reqDate ?? ""),
        loading: String(it.loading ?? ""),
        pending: it.qty,
        packed: Math.min(packed[it.itemKey] || 0, it.qty),
      })),
    };
  }, [group, packableItems]);

  // รายการทั้งหมดของใบ ให้ใบ Packing List แสดงรายการที่ยังไม่แพ็คและระบายสี
  const plLines = useMemo(() => buildBody(boxes).lines, [buildBody, boxes]);

  // ---------- บันทึกอัตโนมัติ ----------
  // บันทึกทุกการแก้ไขที่ยังไม่ได้ส่ง ทีละคำขอ ผลตอบกลับไม่ทับกล่องที่กำลังแก้อยู่
  const flush = useCallback(async () => {
    while (savedVersionRef.current < versionRef.current) {
      if (inflightRef.current) {
        await inflightRef.current.catch(() => {});
        continue;
      }
      const v = versionRef.current;
      setSaveState("saving");
      // เน็ตไปฐานข้อมูลหลุดเป็นช่วงๆ: ลองใหม่เองสูงสุด 2 ครั้งก่อนแจ้งว่าบันทึกไม่สำเร็จ
      const body = buildBody(boxesRef.current);
      const req = (async () => {
        for (let attempt = 0; ; attempt += 1) {
          try {
            return await savePackingDraft(body);
          } catch (err) {
            const status = err?.response?.status;
            const retryable = !status || status >= 500;
            if (!retryable || attempt >= 2) throw err;
            await new Promise((res) => setTimeout(res, 1200 * (attempt + 1)));
          }
        }
      })();
      inflightRef.current = req;
      try {
        const rec = await req;
        savedVersionRef.current = v;
        setSavedAt(rec.savedAt || null);
        setUpdatedBy(rec.updatedBy || null);
        setRecStatus(rec.status || "draft");
        setErrorMsg("");
      } catch (err) {
        setSaveState("error");
        setErrorMsg(getErrorMessage(err, "Couldn't save your changes"));
        throw err;
      } finally {
        inflightRef.current = null;
      }
    }
    setSaveState((s) => (s === "error" ? s : "saved"));
  }, [buildBody]);

  useEffect(() => {
    if (version === 0 || locked) return undefined;
    const t = setTimeout(() => { flush().catch(() => {}); }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [version, locked, flush]);

  // ยังมีการแก้ไขที่ไม่ได้บันทึก: เตือนก่อนปิดแท็บ และพยายามบันทึกตอนออกจากหน้า
  const flushRef = useRef(flush);
  useLayoutEffect(() => { flushRef.current = flush; }, [flush]);
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (savedVersionRef.current < versionRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (savedVersionRef.current < versionRef.current) flushRef.current().catch(() => {});
    };
  }, []);

  const mutate = (fn) => {
    if (locked) return;
    setBoxes((prev) => fn(prev));
    versionRef.current += 1;
    setVersion(versionRef.current);
    setSaveState("pending");
  };

  const showHint = (key, text) => {
    clearTimeout(hintTimer.current);
    setHint({ key, text });
    hintTimer.current = setTimeout(() => setHint(null), 2600);
  };
  useEffect(() => () => clearTimeout(hintTimer.current), []);

  // ---------- จัดการกล่อง ----------
  const handleAddBox = () => {
    const box = createBox(boxes.length + 1);
    mutate((prev) => renumber([...prev, box]));
    setActiveBoxId(box.id);
  };

  const removeBox = (boxId) => {
    mutate((prev) => renumber(prev.filter((b) => b.id !== boxId)));
    if (activeBoxId === boxId) {
      const rest = boxes.filter((b) => b.id !== boxId);
      setActiveBoxId(rest[rest.length - 1]?.id || "");
    }
    setDeleteBoxId(null);
  };

  const requestDeleteBox = (box) => {
    if (box.items.length > 0) setDeleteBoxId(box.id);
    else removeBox(box.id);
  };

  const updateBoxField = (boxId, field, value) => {
    mutate((prev) => prev.map((b) => (b.id === boxId ? { ...b, [field]: value } : b)));
  };

  // ใส่ของลงกล่องที่เลือก (ไม่มีกล่องก็สร้างให้) ใส่ได้ไม่เกินจำนวนคงเหลือ
  // wanted = จำนวนต่อกล่อง ถ้ากล่องนี้มีหลายใบเหมือนกัน ใช้ของ = wanted × จำนวนกล่อง
  const addToBox = (row, wanted) => {
    const n = cartonsOf(activeBox);
    const maxPer = Math.floor(row.remaining / n);
    if (maxPer < 1) {
      showHint(
        row.itemKey,
        row.remaining === 0
          ? "All pieces are already packed"
          : `Only ${row.remaining.toLocaleString()} left — not enough for ${n} cartons (1 each)`
      );
      return;
    }
    const per = Math.min(toInt(wanted), maxPer);
    if (per <= 0) {
      showHint(row.itemKey, "Enter a quantity of at least 1");
      return;
    }
    const qty = per * n;
    let target = activeBox;
    let newBox = null;
    if (!target) {
      newBox = createBox(1);
      target = newBox;
      setActiveBoxId(newBox.id);
    }
    const entry = {
      itemKey: row.itemKey,
      itemPlan: row.itemPlan,
      poNo: row.poNo,
      partNo: row.partNo,
      customerPartNo: row.customerPartNo,
      haierPartNo: row.haierPartNo,
      description: row.description,
      qty,
    };
    mutate((prev) => {
      const list = newBox ? [...prev, newBox] : prev;
      return renumber(list.map((b) => {
        if (b.id !== target.id) return b;
        const found = b.items.find((i) => i.itemKey === row.itemKey);
        return {
          ...b,
          items: found
            ? b.items.map((i) => (i.itemKey === row.itemKey ? { ...i, qty: (Number(i.qty) || 0) + qty } : i))
            : [...b.items, entry],
        };
      }));
    });
    setAddQty((prev) => { const n = { ...prev }; delete n[row.itemKey]; return n; });
  };

  const addAllRemaining = () => {
    const n = cartonsOf(activeBox);
    const rows = itemRows
      .map((r) => ({ ...r, add: Math.floor(r.remaining / n) * n }))
      .filter((r) => r.add > 0);
    if (rows.length === 0) {
      showHint("__all", `Not enough left to fill ${n} identical cartons`);
      return;
    }
    let target = activeBox;
    let newBox = null;
    if (!target) {
      newBox = createBox(1);
      target = newBox;
      setActiveBoxId(newBox.id);
    }
    mutate((prev) => {
      const list = newBox ? [...prev, newBox] : prev;
      return renumber(list.map((b) => {
        if (b.id !== target.id) return b;
        const items = [...b.items];
        rows.forEach((r) => {
          const i = items.findIndex((x) => x.itemKey === r.itemKey);
          if (i >= 0) items[i] = { ...items[i], qty: (Number(items[i].qty) || 0) + r.add };
          else items.push({
            itemKey: r.itemKey, itemPlan: r.itemPlan, poNo: r.poNo, partNo: r.partNo,
            customerPartNo: r.customerPartNo, haierPartNo: r.haierPartNo, description: r.description, qty: r.add,
          });
        });
        return { ...b, items };
      }));
    });
    setAddQty({});
  };

  // แก้จำนวนต่อกล่อง: รวมทุกกล่องที่เหมือนกันต้องไม่เกิน (ที่อยู่ในกล่องนี้ + ที่ยังไม่ลงกล่อง)
  const setItemQty = (boxId, itemKey, rawPer) => {
    const box = boxes.find((b) => b.id === boxId);
    const n = cartonsOf(box);
    const currentTotal = Number(box?.items.find((i) => i.itemKey === itemKey)?.qty) || 0;
    const row = rowByKey.get(itemKey);
    const maxPer = row ? Math.floor((currentTotal + row.remaining) / n) : currentTotal / n;
    let next = toInt(rawPer);
    if (row && next > maxPer) {
      next = maxPer;
      const available = currentTotal + row.remaining;
      showHint(
        `${boxId}:${itemKey}`,
        n > 1
          ? `Max ${maxPer.toLocaleString()} per carton — ${available.toLocaleString()} pcs available for ${n} cartons`
          : row.packed - currentTotal > 0
            ? `Max ${maxPer.toLocaleString()} pcs here — order is ${row.qty.toLocaleString()}, ${(row.packed - currentTotal).toLocaleString()} already in other boxes`
            : `Max ${maxPer.toLocaleString()} pcs — order is ${row.qty.toLocaleString()} pcs`
      );
    }
    if (next < 1) next = 1;
    const total = next * n;
    if (total === currentTotal) return;
    mutate((prev) => prev.map((b) => (b.id !== boxId ? b : {
      ...b,
      items: b.items.map((i) => (i.itemKey === itemKey ? { ...i, qty: total } : i)),
    })));
  };

  // จำนวนกล่องที่เหมือนกัน: สูงสุดตามของที่ยังเหลือของทุกรายการในกล่อง
  // เช่น A 1/กล่อง เหลือ 3, B 1/กล่อง เหลือ 2 → ได้สูงสุด 2 กล่อง
  const maxCartonsFor = (box) => {
    let max = Infinity;
    let limitBy = null;
    box.items.forEach((it) => {
      const per = perCarton(it, box);
      const row = rowByKey.get(it.itemKey);
      if (!row || per <= 0) return;
      const m = Math.floor((Number(it.qty) + row.remaining) / per);
      if (m < max) { max = m; limitBy = { row, per }; }
    });
    return { max, limitBy };
  };

  const setCartonCount = (boxId, raw) => {
    const box = boxes.find((b) => b.id === boxId);
    if (!box) return;
    const old = cartonsOf(box);
    let next = Math.max(toInt(raw), 1);
    const { max, limitBy } = maxCartonsFor(box);
    if (next > max) {
      next = Math.max(max, 1);
      const left = (Number(box.items.find((i) => i.itemKey === limitBy.row.itemKey)?.qty) || 0) + limitBy.row.remaining;
      showHint(
        `${boxId}:cartons`,
        `Max ${next} cartons — only ${left.toLocaleString()} pcs of ${limitBy.row.partNo} left (${limitBy.per.toLocaleString()} per carton)`
      );
    }
    if (next === old) return;
    mutate((prev) => prev.map((b) => (b.id !== boxId ? b : {
      ...b,
      cartonCount: next,
      // ต่อกล่องเท่าเดิม รวมทุกกล่องเปลี่ยนตามจำนวนกล่อง
      items: b.items.map((i) => (Number.isInteger(perCarton(i, b)) ? { ...i, qty: perCarton(i, b) * next } : i)),
    })));
  };

  const removeItem = (boxId, itemKey) => {
    mutate((prev) => prev.map((b) => (b.id !== boxId ? b : { ...b, items: b.items.filter((i) => i.itemKey !== itemKey) })));
  };

  // ---------- ปุ่มหลัก ----------
  const handleBack = async () => {
    if (savedVersionRef.current < versionRef.current) {
      try {
        await flush();
      } catch {
        return; // บันทึกไม่ได้ อยู่หน้านี้ต่อ ข้อความแจ้งอยู่ด้านบน
      }
    }
    onBack();
  };
  // ปุ่มย้อนกลับอยู่บนแถบหัวของเว็บ (บันทึกก่อนออกเสมอ)
  useEffect(() => {
    setPageBack(handleBack);
    return () => setPageBack(null);
  });

  const handleOpenReview = async () => {
    if (!hasAnyItem || hasProblem) return;
    setOpeningReview(true);
    try {
      await flush();
    } catch {
      return;
    } finally {
      setOpeningReview(false);
    }
    setReviewOpen(true);
  };

  const handleConfirm = async () => {
    try {
      setConfirming(true);
      setErrorMsg("");
      setReviewOpen(false);
      // วงหมุนกลางจอจนตารางโหลดสถานะใหม่เสร็จ (หน้ารายการจะขึ้นแท็บที่ถูกต้องทันที) แล้วขึ้น Success
      await runAction("Issuing packing list...", async () => {
        await flush();
        await confirmPacking(buildBody(boxesRef.current, { forConfirm: true }));
        await onDone?.();
      });
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "Couldn't confirm packing"));
      setReviewOpen(false);
    } finally {
      setConfirming(false);
    }
  };

  const handleReopen = async () => {
    try {
      setReopening(true);
      setErrorMsg("");
      setReopenOpen(false);
      // รอตารางโหลดสถานะใหม่ให้เสร็จ ตอนกลับไปแถวจะอยู่แท็บที่ถูกต้องแล้ว
      await runAction("Reopening...", async () => {
        applyRecord(await reopenPacking(group.key));
        savedVersionRef.current = versionRef.current;
        setSaveState("idle");
        await onSaved?.();
      });
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "Couldn't reopen packing list"));
      setReopenOpen(false);
    } finally {
      setReopening(false);
    }
  };

  // ---------- ส่วนแสดงผล ----------
  // สถานะบันทึกอัตโนมัติ: กำลังบันทึก (ไอคอนหมุน) → บันทึกแล้ว (ซิงค์แล้ว) / ไม่สำเร็จ กดลองใหม่ได้
  const saveError = locked ? null : saveState === "error" ? (
    <button type="button" className="packing-station-save-chip packing-station-save-chip-error" onClick={() => flush().catch(() => {})}>
      <CloudOff className="packing-station-icon-xs" /> Not saved · Retry
    </button>
  ) : saveState === "saving" ? (
    <span className="packing-station-save-chip packing-station-save-chip-saving" role="status">
      <RefreshCw className="packing-station-icon-xs packing-station-spin" /> Saving…
    </span>
  ) : saveState === "saved" ? (
    <span className="packing-station-save-chip packing-station-save-chip-saved" role="status" title={savedAt ? `Synced ${new Date(savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Synced"}>
      <CloudCheck className="packing-station-icon-xs" /> Saved
    </span>
  ) : null;

  const deleteBox = boxes.find((b) => b.id === deleteBoxId);

  // เลข C/NO. แบบใบ PL: นับต่อกันทุกกล่อง กล่องเหมือนกันหลายใบเป็นช่วง เช่น 2–3
  const cnoLabels = new Map();
  boxes.reduce((cursor, b) => {
    const n = cartonsOf(b);
    cnoLabels.set(b.id, n > 1 ? `${cursor}–${cursor + n - 1}` : String(cursor));
    return cursor + n;
  }, 1);

  return (
    <div className="packing-station-ws">
      {/* ---------- หัวหน้า ---------- */}
      <header className="packing-station-head">
        <div className="packing-station-head-main">
          <div className="packing-station-head-title">
            <h1>PO {group.poNo}</h1>
          </div>
          <p className="packing-station-head-customer" title={group.customer}>{group.customer}</p>
        </div>
        <div className="packing-station-head-side">
          {saveError}
          <span className="packing-station-meta-tag" title={group.so}><small>{group.members ? `${group.members.length} SO` : "SO"}</small>{group.so}</span>
          <span className="packing-station-meta-tag"><small>Week</small>{group.week}</span>
        </div>
      </header>

      {errorMsg && (
        <div className="packing-station-alert-error" role="alert">
          <AlertCircle className="packing-station-icon" />
          <span>{errorMsg}</span>
          <button type="button" className="packing-station-alert-close" onClick={() => setErrorMsg("")} title="Dismiss">
            <X className="packing-station-icon-xs" />
          </button>
        </div>
      )}

      {locked && (
        <div className="packing-station-alert-locked">
          <Lock className="packing-station-icon" />
          <span>
            Packing list issued
            {confirmedBy?.at ? ` on ${formatDateTime(confirmedBy.at)}` : ""}
            {formatEditorLabel(confirmedBy) ? ` by ${formatEditorLabel(confirmedBy)}` : ""}. Boxes are locked
          </span>
          <button type="button" className="packing-station-link-btn" onClick={() => setReopenOpen(true)}>
            <RotateCcw className="packing-station-icon-xs" /> Reopen
          </button>
        </div>
      )}

      {loadingRec ? (
        <div className="packing-station-loading">
          <Loader2 className="packing-station-icon packing-station-spin" /> Loading…
        </div>
      ) : (
        <div className="packing-station-grid">
          {/* ---------- ซ้าย: รายการที่ต้องแพ็ค ---------- */}
          <section className="packing-station-panel">
            <div className="packing-station-panel-head">
              <div>
                <h2 className="packing-station-panel-title">Items</h2>
                <p className="packing-station-panel-sub">
                  {summary.doneItems - cancelledCount} of {summary.totalItems - cancelledCount} fully packed
                </p>
              </div>
              <div className="packing-station-head-tools">
              {cancelledCount > 0 && (
                <button
                  type="button"
                  className={`packing-station-cancel-toggle ${showCancelled ? "packing-station-cancel-toggle-on" : ""}`}
                  onClick={() => setShowCancelled((v) => !v)}
                  aria-pressed={showCancelled}
                  title={showCancelled ? "Hide cancelled items" : "Show cancelled items"}
                >
                  {showCancelled ? <EyeOff className="packing-station-icon-xs" /> : <Eye className="packing-station-icon-xs" />}
                  {cancelledCount} cancelled
                </button>
              )}
              {!locked && summary.remainingItems > 0 && (
                <div className="packing-station-add-wrap">
                  <button type="button" className="packing-station-soft-btn" onClick={addAllRemaining}>
                    Add all to Box {activeBox?.boxNo || 1}
                  </button>
                  {hint?.key === "__all" && <span className="packing-station-hint">{hint.text}</span>}
                </div>
              )}
              </div>
            </div>

            <ul className="packing-station-item-list">
              {itemRows.length === cancelledCount && <li className="packing-station-empty-note">No items to pack in this order</li>}
              {listRows.map((row) => {
                const pct = row.qty > 0 ? Math.min(100, (row.packed / row.qty) * 100) : 0;
                const n = cartonsOf(activeBox);
                const maxPer = Math.floor(row.remaining / n);
                const value = addQty[row.itemKey] ?? String(Math.max(maxPer, 1));
                return (
                  <li
                    key={row.itemKey}
                    className={`packing-station-item ${row.qty <= 0 ? "packing-station-item-cancelled" : row.done ? "packing-station-item-done" : ""} ${row.over ? "packing-station-item-over" : ""}`}
                  >
                    <div className="packing-station-item-info">
                      <span className="packing-station-item-code">
                        {row.haierPartNo !== "-" ? row.haierPartNo : row.partNo}
                        {/* ใบรวมหลาย SO: บอกว่าชิ้นนี้มาจาก SO ไหน */}
                        {group.members && <small className="packing-station-itemSo">{group.poCount > 1 ? `PO ${row.poNo} · ` : ""}SO {row.so}</small>}
                      </span>
                      <span className="packing-station-item-desc" title={row.description}>{row.description}</span>
                      <div className="packing-station-item-progress">
                        <div className="packing-station-bar">
                          <div className="packing-station-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="packing-station-item-count">
                          <strong>{row.packed.toLocaleString()}</strong> / {row.qty.toLocaleString()}
                        </span>
                      </div>
                      {row.over > 0 && (
                        <span className="packing-station-over-text">
                          {row.over.toLocaleString()} pcs over the order — reduce it in the boxes
                        </span>
                      )}
                    </div>

                    {row.qty <= 0 ? (
                      <span className="packing-station-cancel-tag">
                        Cancelled
                        <button
                          type="button"
                          className="packing-station-reason-btn"
                          onClick={() => setReasonOpen((k) => (k === row.itemKey ? null : row.itemKey))}
                          aria-expanded={reasonOpen === row.itemKey}
                          title="Cancel reason"
                        >
                          <Info />
                        </button>
                        {reasonOpen === row.itemKey && (
                          <span className="packing-station-reason-pop" role="note">
                            <strong>Reason</strong>
                            {row.cancelReason || "No reason recorded yet"}
                          </span>
                        )}
                      </span>
                    ) : row.done ? (
                      <span className="packing-station-done-tag">
                        <CheckCircle2 className="packing-station-icon-xs" /> Packed
                      </span>
                    ) : !locked ? (
                      <div className="packing-station-add-wrap">
                        <div className="packing-station-add-row">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={Math.max(maxPer, 1)}
                            value={value}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw !== "" && toInt(raw) > maxPer) {
                                showHint(
                                  row.itemKey,
                                  n > 1
                                    ? `Only ${row.remaining.toLocaleString()} pcs left — max ${maxPer.toLocaleString()} per carton for ${n} cartons`
                                    : `Only ${row.remaining.toLocaleString()} pcs left to pack`
                                );
                                setAddQty((p) => ({ ...p, [row.itemKey]: String(Math.max(maxPer, 1)) }));
                                return;
                              }
                              setAddQty((p) => ({ ...p, [row.itemKey]: raw }));
                            }}
                            onKeyDown={(e) => e.key === "Enter" && addToBox(row, value)}
                            className="packing-station-qty-input"
                            aria-label={`Quantity of ${row.partNo} to add`}
                          />
                          <button
                            type="button"
                            className="packing-station-add-btn"
                            onClick={() => addToBox(row, value)}
                            title={n > 1 ? `Add per carton to Box ${activeBox?.boxNo || 1} (× ${n} cartons)` : `Add to Box ${activeBox?.boxNo || 1}`}
                          >
                            <Plus className="packing-station-icon-xs" />
                            <span>Box {activeBox?.boxNo || 1}</span>
                          </button>
                        </div>
                        {hint?.key === row.itemKey && <span className="packing-station-hint">{hint.text}</span>}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* ---------- ขวา: กล่อง ---------- */}
          <section className="packing-station-panel">
            <div className="packing-station-panel-head">
              <div>
                <h2 className="packing-station-panel-title">Boxes</h2>
                <p className="packing-station-panel-sub">
                  {locked ? `${boxes.length} box${boxes.length === 1 ? "" : "es"}` : "Click a box to pack into it"}
                </p>
              </div>
              {!locked && (
                <button type="button" className="packing-station-primary-sm-btn" onClick={handleAddBox}>
                  <Plus className="packing-station-icon-xs" /> New box
                </button>
              )}
            </div>

            <div className="packing-station-box-list">
              {boxes.length === 0 && (
                <div className="packing-station-empty-note">No boxes yet — create one to start packing</div>
              )}
              {boxes.map((box) => {
                const active = !locked && activeBox?.id === box.id;
                const pcs = sumQty(box.items);
                const n = cartonsOf(box);
                const cartonLimit = maxCartonsFor(box).max;
                return (
                  <article
                    key={box.id}
                    className={`packing-station-box ${active ? "packing-station-box-active" : ""}`}
                    onClick={() => !locked && setActiveBoxId(box.id)}
                  >
                    <div className="packing-station-box-head">
                      <div className="packing-station-box-title">
                        <Package className="packing-station-icon" />
                        <strong>Box {box.boxNo}</strong>
                        <span className="packing-station-cno-tag" title="Carton number on the packing list">C/NO. {cnoLabels.get(box.id)}</span>
                        {n > 1 && <span className="packing-station-carton-tag">× {n} cartons</span>}
                        {active && <span className="packing-station-active-tag">Packing here</span>}
                        {!locked && boxIssues.get(box.id) && (
                          <span className="packing-station-issue-tag" title={boxIssues.get(box.id).msg}>
                            <AlertCircle className="packing-station-icon-xs" />
                            {boxIssues.get(box.id).msg === "Gross must be ≥ Net" ? "Gross < Net" : "Size / weight"}
                          </span>
                        )}
                      </div>
                      <span className="packing-station-box-meta">
                        {box.items.length} item{box.items.length === 1 ? "" : "s"} · {pcs.toLocaleString()} pcs{n > 1 ? " total" : ""}
                      </span>
                      {!locked && (
                        <button
                          type="button"
                          className="packing-station-icon-btn"
                          onClick={(e) => { e.stopPropagation(); requestDeleteBox(box); }}
                          title="Delete box"
                        >
                          <Trash2 className="packing-station-icon-xs" />
                        </button>
                      )}
                    </div>

                    {unevenBoxes.has(box.id) && (
                      <p className="packing-station-box-warn">
                        Quantities don&apos;t split evenly into {n} cartons — adjust the quantities or the number of cartons
                      </p>
                    )}
                    {box.items.length === 0 ? (
                      <p className="packing-station-box-empty">Empty — use the + buttons on the left to add items</p>
                    ) : (
                      <ul className="packing-station-box-items">
                        {/* หัวคอลัมน์ชื่อเดียวกับใบ PL (Excel) */}
                        <li className="packing-station-box-cols" aria-hidden="true">
                          <span className="packing-station-box-col-name">Part / Name</span>
                          <span className="packing-station-box-col-per">Q&apos;ty/Box</span>
                          <span className="packing-station-box-col-total">Q&apos;ty</span>
                          {!locked && <span className="packing-station-box-col-gap" />}
                        </li>
                        {box.items.map((it) => {
                          const row = rowByKey.get(it.itemKey);
                          const total = Number(it.qty) || 0;
                          const qty = perCarton(it, box);
                          const max = row ? Math.floor((total + row.remaining) / n) : qty;
                          const bad = !row || row.over > 0 || !Number.isInteger(qty);
                          const hintKey = `${box.id}:${it.itemKey}`;
                          return (
                            <li key={it.itemKey} className={`packing-station-box-item ${bad ? "packing-station-box-item-bad" : ""}`}>
                              <div className="packing-station-box-item-info">
                                <span className="packing-station-item-code">
                                  {it.haierPartNo && it.haierPartNo !== "-" ? it.haierPartNo : it.partNo}
                                  {!row && <em className="packing-station-gone-note"> · no longer in this order</em>}
                                </span>
                                <span className="packing-station-item-desc" title={it.description}>{it.description}</span>
                                {hint?.key === hintKey && <span className="packing-station-hint">{hint.text}</span>}
                              </div>
                              {locked ? (
                                <span className="packing-station-locked-qty">{qty.toLocaleString()}</span>
                              ) : (
                                <div className="packing-station-stepper" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => setItemQty(box.id, it.itemKey, qty - 1)}
                                    disabled={qty <= 1}
                                    aria-label="Decrease"
                                  >
                                    <Minus className="packing-station-icon-xs" />
                                  </button>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={max}
                                    value={qty}
                                    onChange={(e) => e.target.value !== "" && setItemQty(box.id, it.itemKey, e.target.value)}
                                    aria-label={`Quantity of ${it.partNo} in box ${box.boxNo}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setItemQty(box.id, it.itemKey, qty + 1)}
                                    disabled={!row || qty >= max}
                                    title={row && qty >= max ? (n > 1 ? `Not enough left for another ${n} pcs` : "Order quantity reached") : undefined}
                                    aria-label="Increase"
                                  >
                                    <Plus className="packing-station-icon-xs" />
                                  </button>
                                </div>
                              )}
                              <span className="packing-station-box-total" title={n > 1 ? `${qty.toLocaleString()} × ${n} cartons` : undefined}>
                                {total.toLocaleString()}
                              </span>
                              {!locked && (
                                <button
                                  type="button"
                                  className="packing-station-icon-btn"
                                  onClick={(e) => { e.stopPropagation(); removeItem(box.id, it.itemKey); }}
                                  title="Remove from box"
                                >
                                  <X className="packing-station-icon-xs" />
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* ขนาด / น้ำหนัก / จำนวนกล่องแบบเดียวกัน */}
                    <div className="packing-station-box-fields" onClick={(e) => e.stopPropagation()}>
                      <label className="packing-station-field">
                        <span>Size W × L × H (cm)</span>
                        <div className="packing-station-dims">
                          {["width", "length", "height"].map((f, i) => (
                            <input
                              key={f}
                              type="number"
                              min="0"
                              step="0.1"
                              placeholder={locked ? "–" : ["W", "L", "H"][i]}
                              value={box[f] ?? ""}
                              disabled={locked}
                              aria-invalid={!locked && boxIssues.get(box.id)?.fields.has(f) ? true : undefined}
                              onChange={(e) => updateBoxField(box.id, f, e.target.value)}
                            />
                          ))}
                        </div>
                      </label>
                      <label className="packing-station-field">
                        <span>Net Weight (kg)</span>
                        <input
                          type="number" min="0" step="0.01" placeholder={locked ? "–" : "0.00"}
                          value={box.netWeight ?? ""} disabled={locked}
                          aria-invalid={!locked && boxIssues.get(box.id)?.fields.has("netWeight") ? true : undefined}
                          onChange={(e) => updateBoxField(box.id, "netWeight", e.target.value)}
                        />
                      </label>
                      <label className="packing-station-field">
                        <span>Gross Weight (kg)</span>
                        <input
                          type="number" min="0" step="0.01" placeholder={locked ? "–" : "0.00"}
                          value={box.grossWeight ?? ""} disabled={locked}
                          aria-invalid={!locked && boxIssues.get(box.id)?.fields.has("grossWeight") ? true : undefined}
                          onChange={(e) => updateBoxField(box.id, "grossWeight", e.target.value)}
                        />
                      </label>
                      <div className="packing-station-field" title="Cartons packed exactly like this one. Limited by the items still left to pack">
                        <span>Q&apos;ty box</span>
                        {locked ? (
                          <input type="number" value={n} disabled readOnly />
                        ) : (
                          <div className="packing-station-stepper packing-station-stepper-full">
                            <button type="button" onClick={() => setCartonCount(box.id, n - 1)} disabled={n <= 1} aria-label="Fewer cartons">
                              <Minus className="packing-station-icon-xs" />
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              value={n}
                              onChange={(e) => e.target.value !== "" && setCartonCount(box.id, e.target.value)}
                              aria-label={`Identical cartons for box ${box.boxNo}`}
                            />
                            <button
                              type="button"
                              onClick={() => setCartonCount(box.id, n + 1)}
                              disabled={n >= cartonLimit}
                              title={n >= cartonLimit ? "Not enough items left for another carton" : undefined}
                              aria-label="More cartons"
                            >
                              <Plus className="packing-station-icon-xs" />
                            </button>
                          </div>
                        )}
                        {hint?.key === `${box.id}:cartons` && <span className="packing-station-hint">{hint.text}</span>}
                      </div>
                    </div>
                  </article>
                );
              })}

              {!locked && (
                <button type="button" className="packing-station-new-box-tile" onClick={handleAddBox}>
                  <Plus className="packing-station-icon" />
                  <span>New box</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ---------- แถบล่าง ---------- */}
      {!loadingRec && (
        <footer className="packing-station-foot">
          <div className="packing-station-foot-stats">
            <div className="packing-station-foot-line">
              <strong>{summary.packedPieces.toLocaleString()}</strong>
              <span> / {summary.totalPieces.toLocaleString()} pcs packed</span>
              <span className="packing-station-dot">·</span>
              <span>{summary.cartons} carton{summary.cartons === 1 ? "" : "s"}</span>

            </div>
            <div className="packing-station-foot-bar">
              <div
                className={`packing-station-foot-bar-fill ${summary.percent === 100 ? "packing-station-foot-bar-done" : ""}`}
                style={{ width: `${summary.percent}%` }}
              />
            </div>
          </div>

          {locked ? (
            <button type="button" className="packing-station-primary-btn" onClick={() => setViewOpen(true)}>
              <FileText className="packing-station-icon" />
              <span>View packing list</span>
            </button>
          ) : (
            <div className="packing-station-foot-actions">
              {/* ดูตัวอย่างได้ทุกเมื่อ (มีของในกล่อง) */}
              <button
                type="button"
                className="packing-station-secondary-btn"
                onClick={() => setPreviewOpen(true)}
              >
                <Eye className="packing-station-icon" />
                <span>Preview</span>
              </button>
              {/* ยืนยันออกใบ: ต้องแพ็คครบ + ข้อมูลกล่องครบ */}
              <div className="packing-station-issue-wrap">
                {/* เว้นที่ไว้ตลอด ข้อความขึ้น/หายแล้วปุ่มไม่เด้ง */}
                <span className={`${hasProblem ? "packing-station-error-text" : "packing-station-warn-text"} ${issueHint ? "packing-station-issue-shown" : "packing-station-issue-hidden"}`} aria-hidden={!issueHint}>
                  {issueHint || "Ready"}
                </span>
                <button
                  type="button"
                  className="packing-station-primary-btn"
                  // ไม่ล็อกตอนบันทึกอัตโนมัติ (เดิมปุ่มกระพริบกดไม่ได้ระหว่างบันทึก) ตอนกดจะรอบันทึกให้เสร็จก่อนเอง
                  disabled={!!issueHint || openingReview}
                  onClick={handleOpenReview}
                >
                  {openingReview ? <Loader2 className="packing-station-icon packing-station-spin" /> : <CheckCircle2 className="packing-station-icon" />}
                  <span>Confirm & issue</span>
                </button>
              </div>
            </div>
          )}
        </footer>
      )}

      {/* ตรวจใบ Packing List ก่อนยืนยันออกใบ */}
      <PackingListModal
        open={reviewOpen}
        mode="review"
        group={group}
        boxes={boxes}
        lines={plLines}
        savedAt={savedAt}
        updatedBy={updatedBy}
        onClose={() => !confirming && setReviewOpen(false)}
        onConfirm={handleConfirm}
        confirming={confirming}
        canConfirm={!issueHint}
        reviewNote={issueHint || "All items packed. Ready to issue."}
        reviewNoteTone={issueHint ? "warn" : "ok"}
      />

      {/* ดูตัวอย่าง (ยังไม่ออกใบ ไม่มีปุ่ม Export) */}
      <PackingListModal
        open={previewOpen}
        group={group}
        boxes={boxes}
        lines={plLines}
        canExport={false}
        onClose={() => setPreviewOpen(false)}
      />

      <PackingListModal
        open={viewOpen}
        group={group}
        boxes={boxes}
        lines={plLines}
        savedAt={confirmedBy?.at || savedAt}
        updatedBy={confirmedBy || updatedBy}
        onClose={() => setViewOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteBox)}
        tone="danger"
        title={`Delete Box ${deleteBox?.boxNo ?? ""}?`}
        message={`${deleteBox?.items.length ?? 0} item(s) in this box will go back to the list.`}
        confirmLabel="Delete box"
        onConfirm={() => removeBox(deleteBoxId)}
        onCancel={() => setDeleteBoxId(null)}
      />

      <ConfirmDialog
        open={reopenOpen}
        tone="danger"
        title="Reopen this packing list?"
        message="Packed quantities leave the order status and boxes are unlocked."
        confirmLabel="Reopen"
        busy={reopening}
        onConfirm={handleReopen}
        onCancel={() => setReopenOpen(false)}
      />
    </div>
  );
}
