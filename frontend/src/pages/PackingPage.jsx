import React, { useState } from "react";
import {
  Boxes,
  FileSpreadsheet,
  ArrowLeft,
  Search,
  Barcode,
  Package,
  CheckCircle2,
  Clock,
  Printer,
  ChevronRight,
  Check,
  X,
  AlertCircle,
  Truck,
  Sparkles,
  QrCode,
} from "lucide-react";

// ข้อมูลจำลองรอบไฟล์แพ็คสินค้า
const MOCK_PACKING_BATCHES = [
  {
    id: "batch-1",
    filename: "รอบแพ็คบ่าย_TikTok_2411.xlsx",
    platform: "TikTok Shop",
    channelBadge: "bg-black text-white",
    timeSlot: "รอบบ่าย 14:00 - 16:30 น.",
    packages: [
      {
        id: "PK-TT-01",
        orderId: "SO-TT-8901",
        customer: "คุณสมชาย วิจิตรศิลป์",
        phone: "081-456-7890",
        tracking: "TH109283746",
        boxSize: "Size B",
        status: "pending",
        items: [
          { name: "เสื้อยืด Cotton (สีดำ L)", sku: "TSH-BLK-L", qty: 2, checked: false },
          { name: "หมวกแก๊ป Khacha Signature", sku: "CAP-KHA-01", qty: 1, checked: false },
        ],
      },
      {
        id: "PK-TT-02",
        orderId: "SO-TT-8903",
        customer: "คุณนภัสสร แก้วมณี",
        phone: "082-999-1122",
        tracking: "TH882341992",
        boxSize: "Size A",
        status: "ready",
        items: [
          { name: "กระเป๋าผ้า Canvas Eco-bag", sku: "BAG-CNV-BEI", qty: 2, checked: true },
        ],
      },
      {
        id: "PK-TT-03",
        orderId: "SO-TT-8905",
        customer: "คุณศศิธร เจริญสุข",
        phone: "087-333-5566",
        tracking: "TH551122334",
        boxSize: "Size 00",
        status: "pending",
        items: [
          { name: "พวงกุญแจอะคริลิค Limited", sku: "KEY-ACR-02", qty: 3, checked: false },
        ],
      },
    ],
  },
  {
    id: "batch-2",
    filename: "รอบแพ็คด่วน_Shopee_W4.xlsx",
    platform: "Shopee",
    channelBadge: "bg-orange-500 text-white",
    timeSlot: "รอบเช้า 10:00 - 12:00 น.",
    packages: [
      {
        id: "PK-SP-01",
        orderId: "SPX-2026-9011",
        customer: "คุณวิภาวรรณ สดใส",
        phone: "089-123-4567",
        tracking: "SPXTH998231",
        boxSize: "Size A",
        status: "packing",
        items: [
          { name: "กระเป๋าผ้า Canvas Eco-bag", sku: "BAG-CNV-BEI", qty: 1, checked: true },
          { name: "พวงกุญแจอะคริลิค Limited", sku: "KEY-ACR-02", qty: 2, checked: false },
        ],
      },
      {
        id: "PK-SP-02",
        orderId: "SPX-2026-9012",
        customer: "คุณกิตติศักดิ์ พรหมมา",
        phone: "095-444-8899",
        tracking: "SPXTH771122",
        boxSize: "Size C",
        status: "ready",
        items: [
          { name: "แจ็คเก็ตกันลม Pro (XL)", sku: "JCK-WTR-XL", qty: 1, checked: true },
        ],
      },
      {
        id: "PK-SP-03",
        orderId: "SPX-2026-9013",
        customer: "คุณพรทิพย์ สุวรรณ",
        phone: "083-666-7788",
        tracking: "SPXTH552211",
        boxSize: "Size B",
        status: "pending",
        items: [
          { name: "เสื้อยืด Cotton (M)", sku: "TSH-BLK-M", qty: 1, checked: false },
        ],
      },
    ],
  },
];

export default function PackingPage() {
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [activeModalPack, setActiveModalPack] = useState(null);
  const [scannedBarcode, setScannedBarcode] = useState("");
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const toggleItemCheck = (packId, itemIndex) => {
    if (!selectedBatch) return;

    const updatedPackages = selectedBatch.packages.map((pkg) => {
      if (pkg.id === packId) {
        const newItems = [...pkg.items];
        newItems[itemIndex] = {
          ...newItems[itemIndex],
          checked: !newItems[itemIndex].checked,
        };
        return { ...pkg, items: newItems };
      }
      return pkg;
    });

    setSelectedBatch({ ...selectedBatch, packages: updatedPackages });

    if (activeModalPack && activeModalPack.id === packId) {
      setActiveModalPack({
        ...activeModalPack,
        items: activeModalPack.items.map((item, idx) =>
          idx === itemIndex ? { ...item, checked: !item.checked } : item
        ),
      });
    }
  };

  const handleBarcodeSubmit = (e) => {
    e.preventDefault();
    if (!scannedBarcode.trim() || !activeModalPack) return;

    const matchedIndex = activeModalPack.items.findIndex(
      (i) => i.sku.toLowerCase() === scannedBarcode.trim().toLowerCase()
    );

    if (matchedIndex !== -1) {
      toggleItemCheck(activeModalPack.id, matchedIndex);
      showToast(`สแกนถูกต้อง: ${activeModalPack.items[matchedIndex].name}`);
    } else {
      showToast(`ไม่พบรหัสสินค้า SKU: ${scannedBarcode}`);
    }
    setScannedBarcode("");
  };

  const handleConfirmPack = (packId) => {
    if (!selectedBatch) return;

    const updated = selectedBatch.packages.map((p) =>
      p.id === packId ? { ...p, status: "ready" } : p
    );
    setSelectedBatch({ ...selectedBatch, packages: updated });
    setActiveModalPack(null);
    showToast("ยืนยันการแพ็คเสร็จสิ้นเรียบร้อย (พร้อมส่ง)");
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-slate-700 animate-bounce text-xs font-semibold">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* สเต็ปที่ 1: หน้าแสดงรอบไฟล์แพ็คสินค้าก่อน */}
      {/* ============================================================== */}
      {!selectedBatch ? (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                  Packing Workstation
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight mt-1">
                เลือกรอบไฟล์สำหรับแพ็คสินค้า
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                กรุณาเลือกรอบไฟล์ Excel เพื่อเปิดสถานีตรวจสแกนและตรวจสอบสินค้าลงกล่อง
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {MOCK_PACKING_BATCHES.map((batch) => {
              const total = batch.packages.length;
              const readyCount = batch.packages.filter(
                (p) => p.status === "ready"
              ).length;
              const percent = Math.round((readyCount / total) * 100);

              return (
                <div
                  key={batch.id}
                  onClick={() => setSelectedBatch(batch)}
                  className="bg-white rounded-3xl p-7 border border-slate-200/90 shadow-xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300 cursor-pointer group flex flex-col justify-between space-y-6"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="w-13 h-13 bg-emerald-50 text-emerald-800 rounded-2xl flex items-center justify-center group-hover:bg-[#064e3b] group-hover:text-white transition-all shadow-xs">
                        <Boxes className="w-7 h-7" />
                      </div>
                      <span
                        className={`text-[10px] font-bold px-3 py-1 rounded-full shadow-xs ${batch.channelBadge}`}
                      >
                        {batch.platform}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-extrabold text-slate-800 text-base sm:text-lg group-hover:text-emerald-800 transition">
                        {batch.filename}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5 font-medium">
                        <Clock className="w-3.5 h-3.5 text-slate-400" /> {batch.timeSlot}
                      </p>
                    </div>
                  </div>

                  {/* Progress Bar ดีไซน์หรู */}
                  <div className="space-y-2 bg-slate-50/80 p-4 rounded-2xl border border-slate-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 font-semibold">
                        ความคืบหน้าการแพ็ค:
                      </span>
                      <span className="font-extrabold text-emerald-800">
                        {readyCount}/{total} กล่อง ({percent}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-200/70 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-emerald-600 to-teal-500 h-2.5 rounded-full transition-all duration-500 shadow-xs"
                        style={{ width: `${percent}%` }}
                      ></div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-emerald-800 group-hover:text-emerald-700">
                    <span>เปิดโต๊ะตรวจแพ็คสินค้ารอบนี้</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ============================================================== */
        /* สเต็ปที่ 2: โต๊ะตรวจแพ็คสินค้า */
        /* ============================================================== */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/90 shadow-xs">
            <div className="flex items-center gap-3.5">
              <button
                onClick={() => setSelectedBatch(null)}
                className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-2xl transition cursor-pointer flex items-center gap-2 text-xs font-bold border border-slate-200"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>กลับไปเลือกรอบไฟล์</span>
              </button>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-800">
                  {selectedBatch.filename}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedBatch.timeSlot} • ช่องทาง: {selectedBatch.platform}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => showToast("สั่งพิมพ์ Pick List ประจำรอบเรียบร้อย")}
                className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition shadow-xs flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-500" />
                <span>พิมพ์ Pick List ทั้งรอบ</span>
              </button>
            </div>
          </div>

          {/* รายการกล่องในรอบนี้ */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {selectedBatch.packages.map((pkg) => {
              const totalItems = pkg.items.reduce((s, i) => s + i.qty, 0);
              const checkedCount = pkg.items.filter((i) => i.checked).length;
              const isDone = pkg.items.every((i) => i.checked);

              return (
                <div
                  key={pkg.id}
                  className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4 flex flex-col justify-between hover:shadow-lg transition-all"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-800 text-sm">
                        {pkg.orderId}
                      </span>
                      {pkg.status === "ready" ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                          <CheckCircle2 className="w-3.5 h-3.5" /> แพ็คสำเร็จ
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80">
                          <Clock className="w-3.5 h-3.5" /> รอตรวจแพ็ค
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 space-y-0.5">
                      <p className="font-bold text-slate-800 text-sm">{pkg.customer}</p>
                      <p className="text-slate-400 font-mono text-[11px]">
                        กล่อง {pkg.boxSize} • Tracking: {pkg.tracking}
                      </p>
                    </div>

                    {/* รายการสินค้า */}
                    <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
                        <span>รายการของ ({totalItems} ชิ้น)</span>
                        <span>
                          เช็คแล้ว {checkedCount}/{pkg.items.length}
                        </span>
                      </div>
                      {pkg.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span
                            className={`truncate max-w-[170px] ${
                              item.checked
                                ? "line-through text-slate-400"
                                : "text-slate-700 font-medium"
                            }`}
                          >
                            {item.name}
                          </span>
                          <span className="font-mono text-slate-500 font-semibold">
                            x{item.qty}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveModalPack(pkg)}
                    className="w-full py-2.5 bg-[#064e3b] hover:bg-[#043d2e] text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-950/20"
                  >
                    <Barcode className="w-4 h-4" />
                    <span>เปิดโต๊ะตรวจแพ็ค / สแกนบาร์โค้ด</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal หน้าต่างโต๊ะสแกนตรวจแพ็คของแบบจัดเต็ม */}
      {activeModalPack && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="p-5 bg-gradient-to-r from-[#064e3b] to-[#043d2e] text-white flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-emerald-300 border border-white/20">
                  <Barcode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    โต๊ะตรวจแพ็คสินค้า: {activeModalPack.orderId}
                  </h3>
                  <p className="text-xs text-emerald-200/90 font-medium">
                    ลูกค้า: {activeModalPack.customer} ({activeModalPack.phone})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveModalPack(null)}
                className="text-white/70 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[72vh] overflow-y-auto text-xs">
              {/* ช่องสแกน SKU */}
              <div className="bg-emerald-50/80 p-4 rounded-2xl border border-emerald-200/80 space-y-2.5 shadow-xs">
                <label className="font-bold text-emerald-950 flex items-center gap-2 text-xs">
                  <Barcode className="w-4 h-4 text-emerald-700" />
                  สแกนบาร์โค้ดสินค้า (หรือพิมพ์ SKU แล้วกด Enter)
                </label>
                <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="เช่น TSH-BLK-L หรือ BAG-CNV-BEI..."
                    value={scannedBarcode}
                    onChange={(e) => setScannedBarcode(e.target.value)}
                    className="flex-1 bg-white border border-emerald-300 rounded-xl px-3.5 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2 font-bold bg-[#064e3b] text-white rounded-xl hover:bg-emerald-900 transition cursor-pointer shadow-xs"
                  >
                    สแกน
                  </button>
                </form>
                <p className="text-[11px] text-emerald-700">
                  *เคล็ดลับ: สามารถคลิกที่กล่องสินค้าด้านล่างเพื่อเช็คถูกได้โดยตรง
                </p>
              </div>

              {/* เช็คลิสต์สินค้า */}
              <div className="space-y-2.5">
                <span className="font-bold text-slate-700 block text-xs">
                  รายการสินค้าในกล่อง (คลิกเพื่อเช็คถูก):
                </span>
                {activeModalPack.items.map((item, idx) => (
                  <div
                    key={idx}
                    onClick={() => toggleItemCheck(activeModalPack.id, idx)}
                    className={`cursor-pointer p-3.5 rounded-2xl border flex items-center justify-between transition-all ${
                      item.checked
                        ? "bg-emerald-50/70 border-emerald-300 ring-2 ring-emerald-200 shadow-xs"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all ${
                          item.checked
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "border border-slate-300 bg-slate-50"
                        }`}
                      >
                        {item.checked && <Check className="w-4 h-4" />}
                      </div>
                      <div>
                        <p
                          className={`font-bold text-xs ${
                            item.checked
                              ? "line-through text-slate-400"
                              : "text-slate-800"
                          }`}
                        >
                          {item.name}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">
                          SKU: {item.sku}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold text-slate-800 text-sm">x{item.qty}</span>
                  </div>
                ))}
              </div>

              {/* จำลองใบปะหน้าพัสดุ */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-center justify-between">
                <div>
                  <span className="text-slate-400 text-[10px] block">ขนาดกล่องพัสดุ</span>
                  <strong className="text-slate-800">{activeModalPack.boxSize}</strong>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 text-[10px] block">เลข Tracking</span>
                  <strong className="text-slate-800 font-mono">{activeModalPack.tracking}</strong>
                </div>
              </div>
            </div>

            <div className="p-5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                onClick={() =>
                  showToast(
                    `สั่งพิมพ์ใบปะหน้าสำหรับ ${activeModalPack.tracking} เรียบร้อย`
                  )
                }
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <Printer className="w-4 h-4 text-slate-500" />
                พิมพ์ใบปะหน้า
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveModalPack(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  disabled={!activeModalPack.items.every((i) => i.checked)}
                  onClick={() => handleConfirmPack(activeModalPack.id)}
                  className={`px-5 py-2 text-xs font-bold rounded-xl transition cursor-pointer shadow-md ${
                    activeModalPack.items.every((i) => i.checked)
                      ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-950/20"
                      : "bg-slate-200 text-slate-400 cursor-not-allowed"
                  }`}
                >
                  ยืนยันแพ็คเสร็จสิ้น (พร้อมส่ง)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
