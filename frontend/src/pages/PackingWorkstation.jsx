import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Package,
  PackagePlus,
  Printer,
  Trash2,
  X,
} from "lucide-react";
import { orderState } from "../services/orders";

function createBox(number) {
  return {
    id: `box-${Date.now()}-${number}`,
    boxNo: number,
    items: [], // { itemKey, partNo, description, qty }
    width: "",
    length: "",
    height: "",
    netWeight: "",
    grossWeight: "",
    cartonCount: 1,
  };
}

function getStorageKey(group) {
  return `sp_packing_v1_${group.key}`;
}

export default function PackingWorkstation({ group, categoryBadge, onBack }) {
  // เตรียมรายการพาร์ทที่ต้องแพ็ค (ไม่เอาแถวที่ Cancel)
  const packableItems = useMemo(() => {
    return (group.items || [])
      .filter((row) => orderState(row.status) !== "cancel")
      .map((row, idx) => ({
        itemKey: `${row.item ?? idx}-${row.haierPartNo || row.customerPartNo || idx}`,
        index: idx + 1,
        partNo: row.haierPartNo && row.haierPartNo !== "-" ? row.haierPartNo : row.customerPartNo || "-",
        customerPartNo: row.customerPartNo || "-",
        description: row.partDescription || "-",
        qty: Math.max(Number(row.qty) || 0, 0),
        status: row.status || "",
      }));
  }, [group]);

  // โหลดกล่องที่เคยบันทึกไว้ในเครื่อง (ถ้ามี) ไม่งั้นเริ่มที่กล่องที่ 1
  const [boxes, setBoxes] = useState(() => {
    try {
      const saved = localStorage.getItem(getStorageKey(group));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return [createBox(1)];
  });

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
          partNo: r.partNo,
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
    try {
      localStorage.setItem(getStorageKey(group), JSON.stringify(boxes));
      setSavedNotice("บันทึกการจัดกล่องเรียบร้อยแล้ว");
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

        <button type="button" className="packing-back-button" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
          <span>กลับหน้ารายการ</span>
        </button>
      </header>

      {/* พื้นที่ทำงาน 2 ฝั่ง: ซ้าย (Pending Items) | ขวา (Carton Manager) */}
      <div className="packing-ws-grid">
        {/* ==================== ฝั่งซ้าย: รายการอะไหล่ที่รอแพ็ค ==================== */}
        <section className="packing-ws-panel">
          <div className="packing-ws-panel-head">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#0C5CA8]" />
              <div>
                <h2 className="packing-ws-panel-title">รายการอะไหล่ที่รอแพ็ค (Pending Items)</h2>
                <p className="packing-ws-panel-sub">
                  แสดงอะไหล่ทั้งหมดของใบสั่งซื้อนี้ ({itemRows.length} พาร์ท • คงเหลือรอแพ็ค {remainingCount} พาร์ท)
                </p>
              </div>
            </div>

            {remainingCount > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllRemaining}
                className="packing-ws-select-all"
              >
                {itemRows.filter((r) => !r.isFullyPacked).every((r) => checkedKeys.has(r.itemKey))
                  ? "ยกเลิกเลือกทั้งหมด"
                  : "เลือกทั้งหมดที่เหลือ"}
              </button>
            )}
          </div>

          <div className="packing-ws-item-list">
            {itemRows.length === 0 ? (
              <div className="empty-state">ไม่มีรายการพาร์ทที่ต้องแพ็คในใบสั่งซื้อนี้</div>
            ) : (
              itemRows.map((item) => {
                const isChecked = checkedKeys.has(item.itemKey);
                return (
                  <div
                    key={item.itemKey}
                    onClick={() => !item.isFullyPacked && toggleCheck(item.itemKey)}
                    className={`packing-ws-item ${
                      item.isFullyPacked
                        ? "packing-ws-item-done"
                        : isChecked
                        ? "packing-ws-item-selected"
                        : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={item.isFullyPacked || isChecked}
                      disabled={item.isFullyPacked}
                      onChange={() => {}}
                      className="packing-ws-checkbox"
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
                          className="packing-ws-qty-input"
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

          <div className="packing-ws-panel-foot">
            <button
              type="button"
              disabled={checkedKeys.size === 0 || !activeBox}
              onClick={handleMoveCheckedToBox}
              className="packing-ws-move-btn"
            >
              <span>
                กดเลือกของที่ติ๊ก ({checkedKeys.size} รายการ) ย้ายลงกล่องที่ {activeBox?.boxNo || 1}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* ==================== ฝั่งขวา: จัดการกล่องพัสดุ (Carton Manager) ==================== */}
        <section className="packing-ws-panel">
          <div className="packing-ws-panel-head">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-600" />
              <div>
                <h2 className="packing-ws-panel-title">จัดการกล่องพัสดุ (Carton Manager)</h2>
                <p className="packing-ws-panel-sub">
                  สร้างกล่องและระบุขนาด/น้ำหนักของแต่ละกล่อง ({boxes.length} กล่อง)
                </p>
              </div>
            </div>

            <button type="button" onClick={handleAddBox} className="packing-ws-add-box-btn">
              <PackagePlus className="w-4 h-4" />
              <span>เพิ่มกล่องใหม่ (กล่องที่ {boxes.length + 1})</span>
            </button>
          </div>

          {/* แท็บสลับกล่อง */}
          <div className="packing-ws-box-tabs">
            {boxes.map((box) => {
              const isSelected = activeBox?.id === box.id;
              return (
                <button
                  key={box.id}
                  type="button"
                  onClick={() => setActiveBoxId(box.id)}
                  className={`packing-ws-box-tab ${isSelected ? "packing-ws-box-tab-active" : ""}`}
                >
                  <span>กล่องที่ {box.boxNo}</span>
                  <span className="packing-ws-box-tab-count">{box.items.length}</span>
                </button>
              );
            })}
          </div>

          {/* รายละเอียดกล่องที่กำลังเลือก */}
          {activeBox && (
            <div className="packing-ws-box-body">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-50 text-amber-700 font-bold text-sm border border-amber-200">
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
                  className="packing-ws-delete-box-btn"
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
                  <div className="packing-ws-box-empty">
                    ยังไม่มีสินค้าในกล่องที่ {activeBox.boxNo} — ติ๊กรายการฝั่งซ้ายแล้วกดปุ่มย้ายลงกล่องนี้
                  </div>
                ) : (
                  <ul className="packing-ws-box-items">
                    {activeBox.items.map((it) => (
                      <li key={it.itemKey} className="packing-ws-box-item-row">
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
              <div className="packing-ws-box-form">
                <div className="packing-ws-field-row">
                  <label className="packing-ws-field-label">ขนาดกล่อง (กว้าง×ยาว×สูง):</label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="กว้าง"
                      value={activeBox.width}
                      onChange={(e) => updateBoxField(activeBox.id, "width", e.target.value)}
                      className="packing-ws-num-input w-20"
                    />
                    <span className="text-slate-400 font-bold">×</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="ยาว"
                      value={activeBox.length}
                      onChange={(e) => updateBoxField(activeBox.id, "length", e.target.value)}
                      className="packing-ws-num-input w-20"
                    />
                    <span className="text-slate-400 font-bold">×</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="สูง"
                      value={activeBox.height}
                      onChange={(e) => updateBoxField(activeBox.id, "height", e.target.value)}
                      className="packing-ws-num-input w-20"
                    />
                    <span className="text-xs text-slate-500">ซม.</span>
                  </div>
                </div>

                <div className="packing-ws-field-row">
                  <label className="packing-ws-field-label">น้ำหนัก Net / Gross:</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500">Net:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={activeBox.netWeight}
                      onChange={(e) => updateBoxField(activeBox.id, "netWeight", e.target.value)}
                      className="packing-ws-num-input w-24"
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
                      className="packing-ws-num-input w-24"
                    />
                    <span className="text-xs text-slate-500">กก.</span>
                  </div>
                </div>

                <div className="packing-ws-field-row">
                  <label className="packing-ws-field-label">จำนวนกล่อง:</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      value={activeBox.cartonCount}
                      onChange={(e) =>
                        updateBoxField(activeBox.id, "cartonCount", Math.max(parseInt(e.target.value, 10) || 1, 1))
                      }
                      className="packing-ws-num-input w-20"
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
      <footer className="packing-ws-summary">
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
          className="packing-ws-finish-btn"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>บันทึกและออก Packing List (Finished)</span>
        </button>
      </footer>

      {/* ==================== Modal พรีวิว Packing List ==================== */}
      {showPackingList && (
        <div className="modal-overlay" onClick={() => setShowPackingList(false)}>
          <div className="packing-list-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>Packing List</h2>
                <p>
                  {group.customer} • PO: {group.poNo} • SO: {group.so} ({group.week})
                </p>
              </div>
              <button className="close-button" onClick={() => setShowPackingList(false)}>
                ×
              </button>
            </div>

            <div className="overflow-auto max-h-[60vh] border border-slate-200 rounded-lg">
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "center", padding: "10px 12px" }}>C/NO.</th>
                    <th style={{ padding: "10px 12px" }}>Part No. / รายการสินค้า</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Q'TY</th>
                    <th style={{ textAlign: "center", padding: "10px 12px" }}>ขนาดกล่อง (ซม.)</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Net (กก.)</th>
                    <th style={{ textAlign: "right", padding: "10px 12px" }}>Gross (กก.)</th>
                    <th style={{ textAlign: "center", padding: "10px 12px" }}>จำนวนกล่อง</th>
                  </tr>
                </thead>
                <tbody>
                  {boxes.every((b) => b.items.length === 0) ? (
                    <tr>
                      <td colSpan={7} className="empty-state">
                        ยังไม่มีรายการสินค้าที่ถูกจัดลงกล่อง
                      </td>
                    </tr>
                  ) : (
                    boxes
                      .filter((b) => b.items.length > 0)
                      .map((box) => (
                        <tr key={box.id}>
                          <td style={{ textAlign: "center", fontWeight: "700", padding: "10px 12px" }}>
                            C/NO. {box.boxNo}
                          </td>
                          <td style={{ padding: "10px 12px", whiteSpace: "normal" }}>
                            {box.items.map((it) => (
                              <div key={it.itemKey} className="text-xs py-0.5">
                                <span className="font-mono text-slate-500 mr-1.5">{it.partNo}</span>
                                <span className="font-medium text-slate-800">{it.description}</span>
                              </div>
                            ))}
                          </td>
                          <td style={{ textAlign: "right", fontWeight: "700", color: "#0C5CA8", padding: "10px 12px" }}>
                            {box.items.map((it) => (
                              <div key={it.itemKey} className="text-xs py-0.5">
                                {it.qty.toLocaleString()}
                              </div>
                            ))}
                          </td>
                          <td style={{ textAlign: "center", padding: "10px 12px" }}>
                            {box.width && box.length && box.height
                              ? `${box.width} × ${box.length} × ${box.height}`
                              : "-"}
                          </td>
                          <td style={{ textAlign: "right", padding: "10px 12px" }}>
                            {box.netWeight ? Number(box.netWeight).toFixed(2) : "-"}
                          </td>
                          <td style={{ textAlign: "right", padding: "10px 12px" }}>
                            {box.grossWeight ? Number(box.grossWeight).toFixed(2) : "-"}
                          </td>
                          <td style={{ textAlign: "center", fontWeight: "600", padding: "10px 12px" }}>
                            {box.cartonCount}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-200 text-xs text-slate-600">
              <div>
                รวมทั้งหมด <strong>{summary.totalCartons}</strong> กล่อง •{" "}
                <strong>{summary.packedPieces.toLocaleString()}</strong> ชิ้น • Net{" "}
                <strong>{summary.totalNet.toFixed(2)}</strong> กก. • Gross{" "}
                <strong>{summary.totalGross.toFixed(2)}</strong> กก.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0C5CA8] hover:bg-[#0a4d8c] text-white font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>พิมพ์ Packing List</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPackingList(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold cursor-pointer"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
