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
import { confirmPacking, getErrorMessage, getPackingRecord, reopenPacking, savePackingDraft } from "../services/api";
import { orderState } from "../services/orders";
import { formatEditorLabel } from "../services/packingStorage";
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

export default function PackingWorkstation({ group, categoryBadge, fileId, sheet, onBack, onSaved }) {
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
        status: row.statusPacked || row.status || "",
        excelRow: row.excelRow,
        so: row.so,
        customer: row.customer,
        week: row.week,
        reqDate: row.targetDelivery,
        loading: (row.details || []).find(([h]) => /^loading$/i.test(h))?.[1] ?? "",
      }));
  }, [group]);

  // กล่องที่เคยบันทึกไว้ในระบบ (ถ้ามี) ไม่งั้นเริ่มที่กล่องที่ 1
  const [boxes, setBoxes] = useState(() => [createBox(1)]);
  const [savedAt, setSavedAt] = useState(null);
  const [updatedBy, setUpdatedBy] = useState(null);
  const [recStatus, setRecStatus] = useState("none"); // none | draft | confirmed
  const [loadingRec, setLoadingRec] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const locked = recStatus === "confirmed";

  const applyRecord = (rec) => {
    setBoxes(rec.boxes?.length ? rec.boxes : [createBox(1)]);
    setSavedAt(rec.confirmedAt || rec.savedAt || null);
    setUpdatedBy(rec.confirmedAt ? rec.confirmedBy : rec.updatedBy || null);
    setRecStatus(rec.status || "draft");
  };

  useEffect(() => {
    let alive = true;
    getPackingRecord(group.key)
      .then((rec) => { if (alive && rec) applyRecord(rec); })
      .catch((err) => { if (alive) setErrorMsg(getErrorMessage(err, "Failed to load saved Packing List")); })
      .finally(() => { if (alive) setLoadingRec(false); });
    return () => { alive = false; };
  }, [group.key]);

  const [activeBoxId, setActiveBoxId] = useState("");
  const [checkedKeys, setCheckedKeys] = useState(() => new Set());
  const [moveQtyMap, setMoveQtyMap] = useState({});
  const [showPackingList, setShowPackingList] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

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
    if (locked) return;
    const nextNo = boxes.reduce((max, b) => Math.max(max, b.boxNo), 0) + 1;
    const newBox = createBox(nextNo);
    setBoxes((prev) => [...prev, newBox]);
    setActiveBoxId(newBox.id);
    setSavedNotice("");
  };

  // ลบกล่อง (คืนของกลับฝั่งซ้ายอัตโนมัติ)
  const handleDeleteBox = (boxId) => {
    if (locked) return;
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
    if (locked) return;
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
    if (locked) return;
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
    if (locked) return;
    setBoxes((prev) =>
      prev.map((box) => (box.id === boxId ? { ...box, [field]: value } : box))
    );
    setSavedNotice("");
  };

  // ข้อมูลที่ส่งให้ backend (กล่อง + รายการทั้งหมดของ PO พร้อมเลขแถวใน Excel)
  const buildBody = () => {
    const itemByKey = new Map(packableItems.map((it) => [it.itemKey, it]));
    const cleanBoxes = boxes
      .filter((box) => box.items.length > 0)
      .map((box, idx) => ({
        ...box,
        boxNo: idx + 1,
        items: box.items.map((it) => {
          const ref = itemByKey.get(it.itemKey);
          return ref
            ? { ...it, itemPlan: it.itemPlan ?? ref.itemPlan, poNo: it.poNo || ref.poNo, customerPartNo: it.customerPartNo || ref.customerPartNo, haierPartNo: it.haierPartNo || ref.haierPartNo }
            : it;
        }),
      }));
    const lines = packableItems.map((it) => ({
      itemKey: it.itemKey,
      // เฉพาะแถวที่แพ็คแล้วเท่านั้นที่จะถูกอัปเดต Finshed ในไฟล์
      row: (packedQtyByItem[it.itemKey] || 0) > 0 ? it.excelRow : null,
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
      packed: Math.min(packedQtyByItem[it.itemKey] || 0, it.qty),
    }));
    return {
      key: group.key,
      file_id: fileId,
      sheet,
      customer: group.customer || "-",
      po_no: group.poNo || "-",
      so: String(group.so || "-"),
      week: group.week || "-",
      boxes: cleanBoxes,
      lines,
    };
  };

  const hasAnyItem = boxes.some((b) => b.items.length > 0);

  // บันทึกร่าง (ยังแก้ไขต่อได้)
  const handleSaveDraft = async () => {
    if (!hasAnyItem || busy) return;
    try {
      setBusy(true);
      setErrorMsg("");
      applyRecord(await savePackingDraft(buildBody()));
      setSavedNotice("Draft saved successfully");
      if (onSaved) onSaved();
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "Failed to save draft"));
    } finally {
      setBusy(false);
    }
  };

  // ยืนยัน: ล็อกใบ อัปเดตสถานะ Packed ในไฟล์ Excel แล้วเปิดใบ Packing List
  const handleConfirm = async () => {
    try {
      setBusy(true);
      setErrorMsg("");
      applyRecord(await confirmPacking(buildBody()));
      setConfirmOpen(false);
      setSavedNotice("Confirmed and updated status in Excel file");
      if (onSaved) onSaved();
      setShowPackingList(true);
    } catch (err) {
      setConfirmOpen(false);
      setErrorMsg(getErrorMessage(err, "Failed to confirm packing"));
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!window.confirm("Cancel confirmation? The Finished status in Excel will be restored and cartons will be unlocked for editing.")) return;
    try {
      setBusy(true);
      setErrorMsg("");
      applyRecord(await reopenPacking(group.key));
      setSavedNotice("Confirmation cancelled");
      if (onSaved) onSaved();
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "Failed to cancel confirmation"));
    } finally {
      setBusy(false);
    }
  };

  const remainingCount = itemRows.filter((r) => !r.isFullyPacked).length;

  return (
    <>
      {/* หัวหน้าโต๊ะแพ็คสินค้า */}
      <header className="topbar">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
            <Package className={styles.pwIconLg} />
            <span>Packing Workstation: {group.customer}</span>
            {categoryBadge}
          </h1>
          <p>
            PO: <strong>{group.poNo}</strong> • SO: <strong>{group.so}</strong> • {group.week}
          </p>
        </div>

        <button type="button" className={styles.packingBackButton} onClick={onBack}>
          <ArrowLeft className={styles.pwIcon} />
          <span>Back to List</span>
        </button>
      </header>

      {/* ขั้นตอนการแพ็ค: ไฮไลต์ขั้นที่ควรทำตอนนี้ */}
      <ol className={styles.packingWsSteps}>
        {[
          ["Select Items to Pack", "Check items on the left"],
          ["Add to Carton", "Click the blue button below the list"],
          ["Enter Dimensions / Weight & Save", "Fill details on the right, then save below"],
        ].map(([title, hint], i) => {
          const step = remainingCount === 0 ? 3 : checkedKeys.size > 0 ? 2 : 1;
          const state = step === i + 1 ? styles.packingWsStepOn : step > i + 1 ? styles.packingWsStepDone : "";
          return (
            <li key={title} className={`${styles.packingWsStep} ${state}`}>
              <span className={styles.packingWsStepNo}>{step > i + 1 ? <Check className={styles.pwIconSm} /> : i + 1}</span>
              <span>
                <strong>{title}</strong>
                <small>{hint}</small>
              </span>
            </li>
          );
        })}
      </ol>

      {/* พื้นที่ทำงาน 2 ฝั่ง: ซ้าย (Pending Items) | ขวา (Carton Manager) */}
      {locked && (
        <div className={styles.pwNoticeOk}>
          This packing list is confirmed: the Packed status has been updated in Excel and cartons are locked (click "Reopen" below if you need to edit).
        </div>
      )}
      {loadingRec && <div className={styles.pwHint}>Loading saved packing data...</div>}
      {errorMsg && (
        <div className={styles.pwNoticeError}>{errorMsg}</div>
      )}
      <div className={styles.packingWsGrid} style={locked ? { pointerEvents: "none", opacity: 0.75 } : undefined}>
        {/* ==================== ฝั่งซ้าย: รายการอะไหล่ที่รอแพ็ค ==================== */}
        <section className={styles.packingWsPanel}>
          <div className={styles.packingWsPanelHead}>
            <div className={styles.pwRow}>
              <ClipboardList className={styles.pwIconBrand} />
              <div>
                <h2 className={styles.packingWsPanelTitle}>Pending Items</h2>
                <p className={styles.packingWsPanelSub}>
                  {itemRows.length} parts total • {remainingCount} remaining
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
                  ? "Deselect All"
                  : "Select All Remaining"}
              </button>
            )}
          </div>

          <div className={styles.packingWsItemList}>
            {itemRows.length === 0 ? (
              <div className="empty-state">No packable parts found in this purchase order</div>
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

                    <div className={styles.pwGrow}>
                      <div className={styles.pwBaseline}>
                        <span className={styles.pwSeq}>{item.index}.</span>
                        <span
                          className={`${styles.pwName} ${
                            item.isFullyPacked ? styles.pwNameDone : styles.pwNameOpen
                          }`}
                          title={item.description}
                        >
                          {item.description}
                        </span>
                      </div>
                      <div className={styles.pwMeta}>
                        <span className={styles.pwCode}>
                          {item.partNo}
                        </span>
                        {item.isFullyPacked ? (
                          <span className={styles.pwDoneTag}>
                            <CheckCircle2 className={styles.pwIconSm} />
                            Fully packed ({item.qty} pcs)
                          </span>
                        ) : (
                          <span>
                            Remaining <strong className={styles.pwBrandText}>{item.remaining.toLocaleString()}</strong> /{" "}
                            {item.qty.toLocaleString()} pcs
                          </span>
                        )}
                      </div>
                    </div>

                    {/* ช่องปรับจำนวนชิ้นที่จะย้าย (แสดงเมื่อติ๊กเลือก) */}
                    {!item.isFullyPacked && isChecked && (
                      <div
                        className={styles.pwSide}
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
                          title="Quantity to move into carton"
                        />
                        <span className={styles.pwMuted}>pcs</span>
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
                  ? "Select items on the left first"
                  : `Move selected (${checkedKeys.size} items) to Box ${activeBox?.boxNo || 1}`}
              </span>
              <ArrowRight className={styles.pwIcon} />
            </button>
          </div>
        </section>

        {/* ==================== ฝั่งขวา: กล่องพัสดุ ==================== */}
        <section className={styles.packingWsPanel}>
          <div className={styles.packingWsPanelHead}>
            <div className={styles.pwRow}>
              <Package className={styles.pwIconBrand} />
              <div>
                <h2 className={styles.packingWsPanelTitle}>Carton Manager</h2>
                <p className={styles.packingWsPanelSub}>
                  {boxes.length} {boxes.length === 1 ? "box" : "boxes"} • Click a tab to switch boxes
                </p>
              </div>
            </div>

            <button type="button" onClick={handleAddBox} className={styles.packingWsAddBoxBtn}>
              <PackagePlus className={styles.pwIcon} />
              <span>Add Box</span>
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
                  <span>Box {box.boxNo}</span>
                  <span className={styles.packingWsBoxTabCount}>{box.items.length}</span>
                </button>
              );
            })}
          </div>

          {/* รายละเอียดกล่องที่กำลังเลือก */}
          {activeBox && (
            <div className={styles.packingWsBoxBody}>
              <div className={styles.pwDetailHead}>
                <div className={styles.pwRow}>
                  <span className={styles.pwIndexBadge}>
                    #{activeBox.boxNo}
                  </span>
                  <div>
                    <h3 className={styles.pwDetailTitle}>
                      Box {activeBox.boxNo} (C/NO. {activeBox.boxNo})
                    </h3>
                    <p className={styles.pwMuted}>
                      {activeBox.items.length} parts •{" "}
                      {activeBox.items.reduce((s, i) => s + (Number(i.qty) || 0), 0).toLocaleString()} pcs total
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteBox(activeBox.id)}
                  className={styles.packingWsDeleteBoxBtn}
                  title={boxes.length > 1 ? "Delete this box (items return to the left)" : "Clear items in this box"}
                >
                  <Trash2 className={styles.pwIconSm} />
                  <span>{boxes.length > 1 ? "Delete Box" : "Clear Box"}</span>
                </button>
              </div>

              {/* รายการในกล่องนี้ */}
              <div className={styles.pwSection}>
                <p className={styles.pwSectionTitle}>Items in this box:</p>
                {activeBox.items.length === 0 ? (
                  <div className={styles.packingWsBoxEmpty}>
                    Box {activeBox.boxNo} is empty — select items on the left and click "Move selected"
                  </div>
                ) : (
                  <ul className={styles.packingWsBoxItems}>
                    {activeBox.items.map((it) => (
                      <li key={it.itemKey} className={styles.packingWsBoxItemRow}>
                        <div className={styles.pwGrow}>
                          <span className={styles.pwBoxName} title={it.description}>
                            • {it.description}
                          </span>
                          <span className={styles.pwBoxCode}>{it.partNo}</span>
                        </div>
                        <div className={styles.pwBoxSide}>
                          <span className={styles.pwBoxQty}>
                            × {it.qty.toLocaleString()} pcs
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItemFromBox(activeBox.id, it.itemKey)}
                            className={styles.pwRemoveButton}
                            title="Remove from this box"
                          >
                            <X className={styles.pwIconSm} />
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
                  <label className={styles.packingWsFieldLabel}>Box Size (W × L × H)</label>
                  <div className={styles.pwSizeRow}>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="Width"
                      value={activeBox.width}
                      onChange={(e) => updateBoxField(activeBox.id, "width", e.target.value)}
                      className={`${styles.packingWsNumInput} ${styles.pwInput20}`}
                    />
                    <span className={styles.pwTimes}>×</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="Length"
                      value={activeBox.length}
                      onChange={(e) => updateBoxField(activeBox.id, "length", e.target.value)}
                      className={`${styles.packingWsNumInput} ${styles.pwInput20}`}
                    />
                    <span className={styles.pwTimes}>×</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="Height"
                      value={activeBox.height}
                      onChange={(e) => updateBoxField(activeBox.id, "height", e.target.value)}
                      className={`${styles.packingWsNumInput} ${styles.pwInput20}`}
                    />
                    <span className={styles.pwMuted}>cm</span>
                  </div>
                </div>

                <div className={styles.packingWsFieldRow}>
                  <label className={styles.packingWsFieldLabel}>Weight (Net / Gross)</label>
                  <div className={styles.pwWeightRow}>
                    <span className={styles.pwMuted}>Net:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={activeBox.netWeight}
                      onChange={(e) => updateBoxField(activeBox.id, "netWeight", e.target.value)}
                      className={`${styles.packingWsNumInput} ${styles.pwInput24}`}
                    />
                    <span className={styles.pwMuted}>kg</span>

                    <span className={styles.pwUnit}>Gross:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={activeBox.grossWeight}
                      onChange={(e) => updateBoxField(activeBox.id, "grossWeight", e.target.value)}
                      className={`${styles.packingWsNumInput} ${styles.pwInput24}`}
                    />
                    <span className={styles.pwMuted}>kg</span>
                  </div>
                </div>

                <div className={styles.packingWsFieldRow}>
                  <label className={styles.packingWsFieldLabel}>Number of Cartons:</label>
                  <div className={styles.pwRow}>
                    <input
                      type="number"
                      min="1"
                      value={activeBox.cartonCount}
                      onChange={(e) =>
                        updateBoxField(activeBox.id, "cartonCount", Math.max(parseInt(e.target.value, 10) || 1, 1))
                      }
                      className={`${styles.packingWsNumInput} ${styles.pwInput20}`}
                    />
                    <span className={styles.pwMuted}>boxes</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ==================== แถบสรุปรวมด้านล่าง ==================== */}
      <footer className={styles.packingWsSummary}>
        <div className={styles.pwSummaryMain}>
          <div className={styles.pwSummaryLine}>
            <span className={styles.pwSummaryStrong}>
              Summary: Packed{" "}
              <span className={summary.percent === 100 ? styles.pwOkText : styles.pwBrandText}>
                {summary.packedItems}/{summary.totalItems} items ({summary.percent}%)
              </span>
            </span>
            <span className={styles.pwMuted}>
              • {summary.packedPieces.toLocaleString()}/{summary.totalPieces.toLocaleString()} pcs •{" "}
              {summary.totalCartons} boxes
            </span>
            {updatedBy && (
              <span className={styles.pwMuted}>
                • Last edited by <strong className={styles.pwSummaryText}>{formatEditorLabel(updatedBy)}</strong>
              </span>
            )}
            {remainingCount > 0 && (
              <span className={styles.pwWarnText}>
                • {remainingCount} items remaining unpacked
              </span>
            )}
            {savedNotice && (
              <span className={styles.pwCompleteBadge}>
                {savedNotice}
              </span>
            )}
          </div>
          <div className={styles.pwProgress}>
            <div
              className={`${styles.pwProgressBar} ${
                summary.percent === 100 ? styles.pwProgressDone : styles.pwProgressOpen
              }`}
              style={{ width: `${summary.percent}%` }}
            />
          </div>
        </div>

        <div className={styles.pwFooterActions}>
          {locked ? (
            <>
              <button type="button" disabled={busy} onClick={handleReopen} className={styles.packingBackButton}>
                <span>Reopen</span>
              </button>
              <button type="button" onClick={() => setShowPackingList(true)} className={styles.packingWsFinishBtn}>
                <CheckCircle2 className={styles.pwIcon} />
                <span>View / Export Packing List</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={!hasAnyItem || busy} onClick={handleSaveDraft} className={styles.packingBackButton}>
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                disabled={!hasAnyItem || busy}
                onClick={() => setConfirmOpen(true)}
                className={styles.packingWsFinishBtn}
              >
                <CheckCircle2 className={styles.pwIcon} />
                <span>Confirm & Issue Packing List</span>
              </button>
            </>
          )}
        </div>
      </footer>


      {confirmOpen && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={() => !busy && setConfirmOpen(false)}
        >
          <div
            style={{ background: "var(--color-white, #fff)", borderRadius: 12, padding: 24, width: "min(460px, 92vw)", boxShadow: "0 20px 50px rgba(0,0,0,.3)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Confirm Packing & Issue Packing List?</h3>
            <p style={{ fontSize: 13, lineHeight: 1.7, color: "#475569" }}>
              PO <strong>{group.poNo}</strong> • SO <strong>{group.so}</strong><br />
              Packed {summary.packedItems}/{summary.totalItems} items • {summary.packedPieces.toLocaleString()}/{summary.totalPieces.toLocaleString()} pcs • {summary.totalCartons} boxes
            </p>
            {remainingCount > 0 && (
              <p style={{ fontSize: 13, color: "#b45309", marginTop: 8, fontWeight: 600 }}>
                {remainingCount} items are still unpacked (will remain Pending)
              </p>
            )}
            <p style={{ fontSize: 12, color: "#64748b", marginTop: 8 }}>
              The system will update the Finished column in Excel based on packed quantities and lock this packing list from further edits.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <button type="button" disabled={busy} className={styles.packingBackButton} onClick={() => setConfirmOpen(false)}>
                <span>Cancel</span>
              </button>
              <button type="button" disabled={busy} className={styles.packingWsFinishBtn} onClick={handleConfirm}>
                <CheckCircle2 className={styles.pwIcon} />
                <span>{busy ? "Processing..." : "Confirm"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
