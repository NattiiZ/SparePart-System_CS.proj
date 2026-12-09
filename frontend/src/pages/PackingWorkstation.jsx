import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Package,
  PackagePlus,
  Trash2,
  X,
} from "lucide-react";
import { orderState } from "../services/orders";
import { formatEditorLabel, loadPackingRecord, savePackingRecord } from "../services/packingStorage";
import PackingListModal from "./PackingListModal";

import styles from "../styles/PackingPage.module.css";
function createBox(number) {
  return {
    id: `box-${Date.now()}-${number}`,
    boxNo: number,
    items: [], // { itemKey, itemPlan, poNo, partNo, customerPartNo, haierPartNo, description, qty }
    width: "",
    length: "",
    height: "",
    netWeight: "",
    grossWeight: "",
    cartonCount: 1,
  };
}

export default function PackingWorkstation({ group, categoryBadge, currentUser, onBack, onSaved }) {
  // เตรียมรายการพาร์ทที่ต้องแพ็ค (ไม่เอาแถวที่ Cancel)
  const packableItems = useMemo(() => {
    return (group.items || [])
      .filter((row) => orderState(row.status) !== "cancel")
      .map((row, idx) => ({
        itemKey: `${row.item ?? idx}-${row.haierPartNo || row.customerPartNo || idx}`,
        index: idx + 1,
        itemPlan: row.item ?? idx + 1,
        poNo: row.poNo || group.poNo || "-",
        partNo: row.haierPartNo && row.haierPartNo !== "-" ? row.haierPartNo : row.customerPartNo || "-",
        customerPartNo: row.customerPartNo || "-",
        haierPartNo: row.haierPartNo || "-",
        description: row.partDescription || "-",
        qty: Math.max(Number(row.qty) || 0, 0),
        status: row.status || "",
      }));
  }, [group]);

  // โหลดกล่องที่เคยบันทึกไว้ในเครื่อง (ถ้ามี) ไม่งั้นเริ่มที่กล่องที่ 1
  const initialRecord = useMemo(() => loadPackingRecord(group.key), [group.key]);
  const [boxes, setBoxes] = useState(() => initialRecord?.boxes || [createBox(1)]);
  const [savedAt, setSavedAt] = useState(() => initialRecord?.savedAt || null);
  const [updatedBy, setUpdatedBy] = useState(() => initialRecord?.updatedBy || null);

  const [activeBoxId, setActiveBoxId] = useState(() => boxes[0]?.id || "");
  const [checkedKeys, setCheckedKeys] = useState(() => new Set());
  const [moveQtyMap, setMoveQtyMap] = useState({});
  const [showPackingList, setShowPackingList] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  // ให้ activeBoxId ชี้ไปกล่องที่มีอยู่จริงเสมอ
  useEffect(() => {
    if (!boxes.some((b) => b.id === activeBoxId) && boxes.length > 0) {
      setActiveBoxId(boxes[0].id);
    }
  }, [boxes, activeBoxId]);

  // คำนวณว่าแต่ละพาร์ทถูกจัดลงกล่องไปแล้วกี่ชิ้น
  const packedQtyByItem = useMemo(() => {
    const map = {};
    boxes.forEach((box) => {
      box.items.forEach((it) => {
        map[it.itemKey] = (map[it.itemKey] || 0) + (Number(it.qty) || 0);
      });
    });
    return map;
  }, [boxes]);

  // รายการฝั่งซ้ายพร้อมจำนวนคงเหลือ
  const itemRows = useMemo(() => {
    return packableItems.map((it) => {
      const packed = packedQtyByItem[it.itemKey] || 0;
      const remaining = Math.max(it.qty - packed, 0);
      return {
        ...it,
        packed,
        remaining,
        isFullyPacked: it.qty > 0 ? remaining === 0 : packed > 0,
      };
    });
  }, [packableItems, packedQtyByItem]);

  const activeBox = boxes.find((b) => b.id === activeBoxId) || boxes[0];

  // สรุปรวมด้านล่าง
  const summary = useMemo(() => {
    const totalItems = itemRows.length;
    const packedItems = itemRows.filter((r) => r.isFullyPacked).length;
    const totalPieces = itemRows.reduce((s, r) => s + r.qty, 0);
    const packedPieces = itemRows.reduce((s, r) => s + Math.min(r.packed, r.qty), 0);
    const percent = totalItems > 0 ? Math.round((packedItems / totalItems) * 100) : 0;
    const totalCartons = boxes.reduce((s, b) => s + (Number(b.cartonCount) || 0), 0);
    const totalNet = boxes.reduce((s, b) => s + (parseFloat(b.netWeight) || 0), 0);
    const totalGross = boxes.reduce((s, b) => s + (parseFloat(b.grossWeight) || 0), 0);

    return {
      totalItems,
      packedItems,
      totalPieces,
      packedPieces,
      percent,
      totalCartons,
      totalNet,
      totalGross,
    };
  }, [itemRows, boxes]);

  const toggleCheck = (itemKey) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  };

  const toggleSelectAllRemaining = () => {
    const remainingKeys = itemRows.filter((r) => !r.isFullyPacked).map((r) => r.itemKey);
    if (remainingKeys.length === 0) return;

    const allChecked = remainingKeys.every((k) => checkedKeys.has(k));
    setCheckedKeys(allChecked ? new Set() : new Set(remainingKeys));
  };

  // เพิ่มกล่องใหม่
  const handleAddBox = () => {
    const nextNo = boxes.reduce((max, b) => Math.max(max, b.boxNo), 0) + 1;
    const newBox = createBox(nextNo);
    setBoxes((prev) => [...prev, newBox]);
    setActiveBoxId(newBox.id);
    setSavedNotice("");
  };

  // ลบกล่อง (คืนของกลับฝั่งซ้ายอัตโนมัติ)
  const handleDeleteBox = (boxId) => {
    if (boxes.length <= 1) {
      // ถ้าเหลือกล่องเดียว แค่ล้างของในกล่องออก
      setBoxes((prev) =>
        prev.map((b) => (b.id === boxId ? { ...b, items: [] } : b))
      );
      return;
    }
    setBoxes((prev) => {
      const next = prev.filter((b) => b.id !== boxId).map((b, idx) => ({ ...b, boxNo: idx + 1 }));
      return next;
    });
    setSavedNotice("");
  };

  // ย้ายรายการที่ติ๊กทางซ้ายลงกล่องที่กำลังเลือกทางขวา
  const handleMoveCheckedToBox = () => {
    if (!activeBox || checkedKeys.size === 0) return;

    const toMove = itemRows
      .filter((r) => checkedKeys.has(r.itemKey) && !r.isFullyPacked)
      .map((r) => {
        const rawInput = moveQtyMap[r.itemKey];
        const qty =
          rawInput === undefined || rawInput === ""
            ? r.remaining
            : Math.min(Math.max(parseInt(rawInput, 10) || 0, 1), r.remaining);
        return {
          itemKey: r.itemKey,
          itemPlan: r.itemPlan,
          poNo: r.poNo,
          partNo: r.partNo,
          customerPartNo: r.customerPartNo,
          haierPartNo: r.haierPartNo,
          description: r.description,
          qty,
        };
      })
      .filter((m) => m.qty > 0);

    if (toMove.length === 0) return;

    setBoxes((prev) =>
      prev.map((box) => {
        if (box.id !== activeBox.id) return box;
        const merged = [...box.items];
        toMove.forEach((entry) => {
          const existingIdx = merged.findIndex((i) => i.itemKey === entry.itemKey);
          if (existingIdx !== -1) {
            merged[existingIdx] = {
              ...merged[existingIdx],
              qty: merged[existingIdx].qty + entry.qty,
            };
          } else {
            merged.push(entry);
          }
        });
        return { ...box, items: merged };
      })
    );

    setCheckedKeys(new Set());
    setMoveQtyMap((prev) => {
      const next = { ...prev };
      toMove.forEach((m) => delete next[m.itemKey]);
      return next;
    });
    setSavedNotice("");
  };

  // เอาพาร์ทออกจากกล่องคืนกลับฝั่งซ้าย
  const handleRemoveItemFromBox = (boxId, itemKey) => {
    setBoxes((prev) =>
      prev.map((box) =>
        box.id === boxId
          ? { ...box, items: box.items.filter((it) => it.itemKey !== itemKey) }
          : box
      )
    );
    setSavedNotice("");
  };

  // อัปเดตฟิลด์ของกล่อง (ขนาด / น้ำหนัก / จำนวนกล่อง)
  const updateBoxField = (boxId, field, value) => {
    setBoxes((prev) =>
      prev.map((box) => (box.id === boxId ? { ...box, [field]: value } : box))
    );
    setSavedNotice("");
  };

  // บันทึกลงเครื่องและเปิดหน้าสรุป Packing List
  const handleSaveAndFinish = () => {
    // เติมข้อมูล itemPlan/poNo/partNo ให้ครบสำหรับรายการที่อาจถูกบันทึกไว้ตั้งแต่เวอร์ชันก่อน
    const itemByKey = new Map(packableItems.map((it) => [it.itemKey, it]));
    const enrichedBoxes = boxes.map((box) => ({
      ...box,
      items: box.items.map((it) => {
        const ref = itemByKey.get(it.itemKey);
        return ref
          ? {
              ...it,
              itemPlan: it.itemPlan ?? ref.itemPlan,
              poNo: it.poNo || ref.poNo,
              customerPartNo: it.customerPartNo || ref.customerPartNo,
              haierPartNo: it.haierPartNo || ref.haierPartNo,
            }
          : it;
      }),
    }));

    setBoxes(enrichedBoxes);
    try {
      const editor = currentUser
        ? { name: currentUser.name || "", id: currentUser.id || "" }
        : null;
      const record = savePackingRecord(group.key, enrichedBoxes, editor);
      setSavedAt(record.savedAt);
      setUpdatedBy(record.updatedBy);
      setSavedNotice("บันทึก Packing List เรียบร้อยแล้ว");
      if (onSaved) onSaved();
    } catch {
      // ignore
    }
    setShowPackingList(true);
  };

  const remainingCount = itemRows.filter((r) => !r.isFullyPacked).length;

  return (
    <>
      {/* หัวหน้าโต๊ะแพ็คสินค้า */}
      <header className="topbar">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
            <Package className="w-6 h-6 text-[#0C5CA8]" />
            <span>โต๊ะแพ็คสินค้า: {group.customer}</span>
            {categoryBadge}
          </h1>
          <p>
            PO: <strong>{group.poNo}</strong> • SO: <strong>{group.so}</strong> • {group.week}
          </p>
        </div>

        <button type="button" className={styles.packingBackButton} onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
          <span>กลับหน้ารายการ</span>
        </button>
      </header>

      {/* ขั้นตอนการแพ็ค: ไฮไลต์ขั้นที่ควรทำตอนนี้ */}
      <ol className={styles.packingWsSteps}>
        {[
          ["เลือกของที่จะแพ็ค", "ติ๊กรายการทางซ้าย"],
          ["ใส่ลงกล่อง", "กดปุ่มสีน้ำเงินใต้รายการ"],
          ["กรอกขนาด/น้ำหนัก แล้วบันทึก", "กรอกทางขวา แล้วกดปุ่มด้านล่างสุด"],
        ].map(([title, hint], i) => {
          const step = remainingCount === 0 ? 3 : checkedKeys.size > 0 ? 2 : 1;
          const state = step === i + 1 ? styles.packingWsStepOn : step > i + 1 ? styles.packingWsStepDone : "";
          return (
            <li key={title} className={`${styles.packingWsStep} ${state}`}>
              <span className={styles.packingWsStepNo}>{step > i + 1 ? <Check className="w-3.5 h-3.5" /> : i + 1}</span>
              <span>
                <strong>{title}</strong>
                <small>{hint}</small>
              </span>
            </li>
          );
        })}
      </ol>

      {/* พื้นที่ทำงาน 2 ฝั่ง: ซ้าย (Pending Items) | ขวา (Carton Manager) */}
      <div className={styles.packingWsGrid}>
        {/* ==================== ฝั่งซ้าย: รายการอะไหล่ที่รอแพ็ค ==================== */}
        <section className={styles.packingWsPanel}>
          <div className={styles.packingWsPanelHead}>
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#0C5CA8]" />
              <div>
                <h2 className={styles.packingWsPanelTitle}>เลือกของที่จะแพ็ค</h2>
                <p className={styles.packingWsPanelSub}>
                  ทั้งหมด {itemRows.length} พาร์ท • เหลือรอแพ็ค {remainingCount} พาร์ท
                </p>
              </div>
            </div>

            {remainingCount > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllRemaining}
                className={styles.packingWsSelectAll}
              >
                {itemRows.filter((r) => !r.isFullyPacked).every((r) => checkedKeys.has(r.itemKey))
                  ? "ยกเลิกเลือกทั้งหมด"
                  : "เลือกทั้งหมดที่เหลือ"}
              </button>
            )}
          </div>

          <div className={styles.packingWsItemList}>
            {itemRows.length === 0 ? (
              <div className="empty-state">ไม่มีรายการพาร์ทที่ต้องแพ็คในใบสั่งซื้อนี้</div>
            ) : (
              itemRows.map((item) => {
                const isChecked = checkedKeys.has(item.itemKey);
                return (
                  <div
                    key={item.itemKey}
                    onClick={() => !item.isFullyPacked && toggleCheck(item.itemKey)}
                    className={`${styles.packingWsItem} ${
                      item.isFullyPacked
                        ? styles.packingWsItemDone
                        : isChecked
                        ? styles.packingWsItemSelected
                        : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={item.isFullyPacked || isChecked}
                      disabled={item.isFullyPacked}
                      onChange={() => {}}
                      className={styles.packingWsCheckbox}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xs font-bold text-slate-400">{item.index}.</span>
                        <span
                          className={`text-sm font-semibold truncate ${
                            item.isFullyPacked ? "line-through text-slate-400" : "text-slate-800"
                          }`}
                          title={item.description}
                        >
                          {item.description}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500">
                        <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">
                          {item.partNo}
                        </span>
                        {item.isFullyPacked ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            จัดลงกล่องครบแล้ว ({item.qty} ชิ้น)
                          </span>
                        ) : (
                          <span>
                            คงเหลือ <strong className="text-[#0C5CA8]">{item.remaining.toLocaleString()}</strong> /{" "}
                            {item.qty.toLocaleString()} ชิ้น
                          </span>
                        )}
                      </div>
                    </div>

                    {/* ช่องปรับจำนวนชิ้นที่จะย้าย (แสดงเมื่อติ๊กเลือก) */}
                    {!item.isFullyPacked && isChecked && (
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="number"
                          min={1}
                          max={item.remaining}
                          value={moveQtyMap[item.itemKey] ?? item.remaining}
                          onChange={(e) =>
                            setMoveQtyMap((prev) => ({ ...prev, [item.itemKey]: e.target.value }))
                          }
                          className={styles.packingWsQtyInput}
                          title="จำนวนชิ้นที่จะย้ายลงกล่อง"
                        />
                        <span className="text-xs text-slate-500">ชิ้น</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className={styles.packingWsPanelFoot}>
            <button
              type="button"
              disabled={checkedKeys.size === 0 || !activeBox}
              onClick={handleMoveCheckedToBox}
              className={styles.packingWsMoveBtn}
            >
              <span>
                {checkedKeys.size === 0
                  ? "ติ๊กเลือกของทางซ้ายก่อน"
                  : `ใส่ที่เลือก (${checkedKeys.size} รายการ) ลงกล่องที่ ${activeBox?.boxNo || 1}`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* ==================== ฝั่งขวา: กล่องพัสดุ ==================== */}
        <section className={styles.packingWsPanel}>
          <div className={styles.packingWsPanelHead}>
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-[#0C5CA8]" />
              <div>
                <h2 className={styles.packingWsPanelTitle}>จัดการกล่องพัสดุ (Carton Manager)</h2>
                <p className={styles.packingWsPanelSub}>
                  ตอนนี้มี {boxes.length} กล่อง • กดแท็บเพื่อสลับกล่อง
                </p>
              </div>
            </div>

            <button type="button" onClick={handleAddBox} className={styles.packingWsAddBoxBtn}>
              <PackagePlus className="w-4 h-4" />
              <span>เพิ่มกล่อง</span>
            </button>
          </div>

          {/* แท็บสลับกล่อง */}
          <div className={styles.packingWsBoxTabs}>
            {boxes.map((box) => {
              const isSelected = activeBox?.id === box.id;
              return (
                <button
                  key={box.id}
                  type="button"
                  onClick={() => setActiveBoxId(box.id)}
                  className={`${styles.packingWsBoxTab} ${isSelected ? styles.packingWsBoxTabActive : ""}`}
                >
                  <span>กล่องที่ {box.boxNo}</span>
                  <span className={styles.packingWsBoxTabCount}>{box.items.length}</span>
                </button>
              );
            })}
          </div>

          {/* รายละเอียดกล่องที่กำลังเลือก */}
          {activeBox && (
            <div className={styles.packingWsBoxBody}>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 text-[#0C5CA8] font-bold text-sm border border-blue-200">
                    #{activeBox.boxNo}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">
                      กล่องที่ {activeBox.boxNo} (C/NO. {activeBox.boxNo})
                    </h3>
                    <p className="text-xs text-slate-500">
                      {activeBox.items.length} พาร์ท • รวม{" "}
                      {activeBox.items.reduce((s, i) => s + (Number(i.qty) || 0), 0).toLocaleString()} ชิ้น
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteBox(activeBox.id)}
                  className={styles.packingWsDeleteBoxBtn}
                  title={boxes.length > 1 ? "ลบกล่องนี้ (คืนของกลับฝั่งซ้าย)" : "ล้างรายการในกล่องนี้"}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{boxes.length > 1 ? "ลบกล่อง" : "ล้างกล่อง"}</span>
                </button>
              </div>

              {/* รายการในกล่องนี้ */}
              <div className="mt-3">
                <p className="text-xs font-bold text-slate-600 mb-2">รายการในกล่องนี้:</p>
                {activeBox.items.length === 0 ? (
                  <div className={styles.packingWsBoxEmpty}>
                    กล่องที่ {activeBox.boxNo} ยังว่าง — ติ๊กของทางซ้าย แล้วกดปุ่ม “ใส่ลงกล่อง”
                  </div>
                ) : (
                  <ul className={styles.packingWsBoxItems}>
                    {activeBox.items.map((it) => (
                      <li key={it.itemKey} className={styles.packingWsBoxItemRow}>
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-medium text-slate-800 block truncate" title={it.description}>
                            • {it.description}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">{it.partNo}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold text-[#0C5CA8] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                            × {it.qty.toLocaleString()} ชิ้น
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItemFromBox(activeBox.id, it.itemKey)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                            title="นำออกจากกล่องนี้"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* ขนาดกล่อง / น้ำหนัก / จำนวนกล่อง */}
              <div className={styles.packingWsBoxForm}>
                <div className={styles.packingWsFieldRow}>
                  <label className={styles.packingWsFieldLabel}>ขนาดกล่อง (กว้าง × ยาว × สูง)</label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="กว้าง"
                      value={activeBox.width}
                      onChange={(e) => updateBoxField(activeBox.id, "width", e.target.value)}
                      className={`${styles.packingWsNumInput} w-20`}
                    />
                    <span className="text-slate-400 font-bold">×</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="ยาว"
                      value={activeBox.length}
                      onChange={(e) => updateBoxField(activeBox.id, "length", e.target.value)}
                      className={`${styles.packingWsNumInput} w-20`}
                    />
                    <span className="text-slate-400 font-bold">×</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="สูง"
                      value={activeBox.height}
                      onChange={(e) => updateBoxField(activeBox.id, "height", e.target.value)}
                      className={`${styles.packingWsNumInput} w-20`}
                    />
                    <span className="text-xs text-slate-500">ซม.</span>
                  </div>
                </div>

                <div className={styles.packingWsFieldRow}>
                  <label className={styles.packingWsFieldLabel}>น้ำหนัก (Net / Gross)</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500">Net:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={activeBox.netWeight}
                      onChange={(e) => updateBoxField(activeBox.id, "netWeight", e.target.value)}
                      className={`${styles.packingWsNumInput} w-24`}
                    />
                    <span className="text-xs text-slate-500">กก.</span>

                    <span className="text-xs text-slate-500 ml-2">Gross:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={activeBox.grossWeight}
                      onChange={(e) => updateBoxField(activeBox.id, "grossWeight", e.target.value)}
                      className={`${styles.packingWsNumInput} w-24`}
                    />
                    <span className="text-xs text-slate-500">กก.</span>
                  </div>
                </div>

                <div className={styles.packingWsFieldRow}>
                  <label className={styles.packingWsFieldLabel}>จำนวนกล่อง:</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      value={activeBox.cartonCount}
                      onChange={(e) =>
                        updateBoxField(activeBox.id, "cartonCount", Math.max(parseInt(e.target.value, 10) || 1, 1))
                      }
                      className={`${styles.packingWsNumInput} w-20`}
                    />
                    <span className="text-xs text-slate-500">กล่อง</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ==================== แถบสรุปรวมด้านล่าง ==================== */}
      <footer className={styles.packingWsSummary}>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-bold text-slate-800">
              สรุปรวม: จัดลงกล่องแล้ว{" "}
              <span className={summary.percent === 100 ? "text-emerald-700" : "text-[#0C5CA8]"}>
                {summary.packedItems}/{summary.totalItems} รายการ ({summary.percent}%)
              </span>
            </span>
            <span className="text-xs text-slate-500">
              • {summary.packedPieces.toLocaleString()}/{summary.totalPieces.toLocaleString()} ชิ้น •{" "}
              {summary.totalCartons} กล่อง
            </span>
            {updatedBy && (
              <span className="text-xs text-slate-500">
                • แก้ไขล่าสุดโดย <strong className="text-slate-700">{formatEditorLabel(updatedBy)}</strong>
              </span>
            )}
            {remainingCount > 0 && (
              <span className="text-xs font-semibold text-amber-700">
                • ยังเหลือ {remainingCount} รายการที่ยังไม่ได้ใส่กล่อง
              </span>
            )}
            {savedNotice && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                {savedNotice}
              </span>
            )}
          </div>
          <div className="w-full h-2 mt-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                summary.percent === 100 ? "bg-emerald-500" : "bg-[#0C5CA8]"
              }`}
              style={{ width: `${summary.percent}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveAndFinish}
          className={styles.packingWsFinishBtn}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>บันทึกและออก Packing List</span>
        </button>
      </footer>

      {/* ==================== Modal พรีวิว Packing List ตามแบบฟอร์ม ==================== */}
      <PackingListModal
        open={showPackingList}
        group={group}
        boxes={boxes}
        savedAt={savedAt}
        updatedBy={updatedBy}
        onClose={() => setShowPackingList(false)}
      />
    </>
  );
}
