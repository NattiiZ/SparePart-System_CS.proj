import React, { useState } from "react";
import {
  FileSpreadsheet,
  ArrowLeft,
  Search,
  ShoppingBag,
  Clock,
  Package,
  CheckCircle2,
  Truck,
  Calendar,
  Layers,
  ChevronRight,
  Filter,
  Eye,
  Copy,
  Check,
  Download,
  Share2,
} from "lucide-react";

// ข้อมูลจำลองไฟล์คำสั่งซื้อ
const MOCK_ORDER_FILES = [
  {
    id: "f-1",
    filename: "Order_TikTok_Batch_2411.xlsx",
    platform: "TikTok Shop",
    channelBadge: "bg-black text-white",
    uploadDate: "24 พ.ย. 2026 - 14:30 น.",
    size: "1.2 MB",
    totalOrders: 5,
    pending: 2,
    ready: 2,
    shipped: 1,
    orders: [
      {
        id: "SO-TT-8901",
        customer: "คุณสมชาย วิจิตรศิลป์",
        phone: "081-456-7890",
        platform: "TikTok Shop",
        channelBadge: "bg-black text-white",
        status: "pending",
        tracking: "TH109283746",
        items: "เสื้อยืด Cotton (L) x2, หมวกแก๊ป x1",
        total: 1150,
      },
      {
        id: "SO-TT-8902",
        customer: "คุณณัฐพล รัตนเดช",
        phone: "084-555-1234",
        platform: "TikTok Shop",
        channelBadge: "bg-black text-white",
        status: "shipped",
        tracking: "FLASH887219",
        items: "ขวดน้ำเก็บอุณหภูมิ 500ml x1",
        total: 590,
      },
      {
        id: "SO-TT-8903",
        customer: "คุณนภัสสร แก้วมณี",
        phone: "082-999-1122",
        platform: "TikTok Shop",
        channelBadge: "bg-black text-white",
        status: "ready",
        tracking: "TH882341992",
        items: "กระเป๋าผ้า Canvas Eco-bag x2",
        total: 780,
      },
      {
        id: "SO-TT-8904",
        customer: "คุณอภิสิทธิ์ ใจดี",
        phone: "091-222-3344",
        platform: "TikTok Shop",
        channelBadge: "bg-black text-white",
        status: "ready",
        tracking: "TH449911223",
        items: "กางเกง Cargo Pants x1",
        total: 1290,
      },
      {
        id: "SO-TT-8905",
        customer: "คุณศศิธร เจริญสุข",
        phone: "087-333-5566",
        platform: "TikTok Shop",
        channelBadge: "bg-black text-white",
        status: "pending",
        tracking: "TH551122334",
        items: "พวงกุญแจอะคริลิค Limited x3",
        total: 270,
      },
    ],
  },
  {
    id: "f-2",
    filename: "Shopee_PayDay_Order_W4.xlsx",
    platform: "Shopee",
    channelBadge: "bg-orange-500 text-white",
    uploadDate: "24 พ.ย. 2026 - 11:15 น.",
    size: "2.4 MB",
    totalOrders: 4,
    pending: 1,
    ready: 2,
    shipped: 1,
    orders: [
      {
        id: "SPX-2026-9011",
        customer: "คุณวิภาวรรณ สดใส",
        phone: "089-123-4567",
        platform: "Shopee",
        channelBadge: "bg-orange-500 text-white",
        status: "packing",
        tracking: "SPXTH998231",
        items: "กระเป๋าผ้า Canvas x1, พวงกุญแจ x2",
        total: 690,
      },
      {
        id: "SPX-2026-9012",
        customer: "คุณกิตติศักดิ์ พรหมมา",
        phone: "095-444-8899",
        platform: "Shopee",
        channelBadge: "bg-orange-500 text-white",
        status: "ready",
        tracking: "SPXTH771122",
        items: "แจ็คเก็ตกันลม Waterproof (XL) x1",
        total: 1590,
      },
      {
        id: "SPX-2026-9013",
        customer: "คุณพรทิพย์ สุวรรณ",
        phone: "083-666-7788",
        platform: "Shopee",
        channelBadge: "bg-orange-500 text-white",
        status: "pending",
        tracking: "SPXTH552211",
        items: "เสื้อยืด Cotton (M) x1",
        total: 450,
      },
      {
        id: "SPX-2026-9014",
        customer: "คุณวรวุฒิ สมบูรณ์",
        phone: "088-111-2233",
        platform: "Shopee",
        channelBadge: "bg-orange-500 text-white",
        status: "shipped",
        tracking: "SPXTH334455",
        items: "หมวกแก๊ป Signature x2",
        total: 900,
      },
    ],
  },
  {
    id: "f-3",
    filename: "Lazada_Orders_Daily_2411.xlsx",
    platform: "Lazada",
    channelBadge: "bg-blue-600 text-white",
    uploadDate: "24 พ.ย. 2026 - 09:45 น.",
    size: "1.8 MB",
    totalOrders: 3,
    pending: 1,
    ready: 1,
    shipped: 1,
    orders: [
      {
        id: "LEX-2026-7811",
        customer: "คุณธนากร มั่งคั่ง",
        phone: "092-876-5432",
        platform: "Lazada",
        channelBadge: "bg-blue-600 text-white",
        status: "ready",
        tracking: "LEXTH837492",
        items: "แจ็คเก็ตกันลม x1, Cargo Pants x1",
        total: 2490,
      },
      {
        id: "LEX-2026-7812",
        customer: "คุณชลธิชา เกียรติคุณ",
        phone: "086-444-1122",
        platform: "Lazada",
        channelBadge: "bg-blue-600 text-white",
        status: "pending",
        tracking: "LEXTH991122",
        items: "สเปรย์แอลกอฮอล์ Food Grade x4",
        total: 360,
      },
      {
        id: "LEX-2026-7813",
        customer: "คุณอนุชา ปัญญาไว",
        phone: "090-333-7788",
        platform: "Lazada",
        channelBadge: "bg-blue-600 text-white",
        status: "shipped",
        tracking: "LEXTH442211",
        items: "ขวดน้ำเก็บอุณหภูมิ 500ml x2",
        total: 1180,
      },
    ],
  },
];

export default function OrderPage() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [searchFile, setSearchFile] = useState("");
  const [searchOrder, setSearchOrder] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [copiedId, setCopiedId] = useState(null);

  const copyTracking = (tracking) => {
    navigator.clipboard.writeText(tracking);
    setCopiedId(tracking);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredFiles = MOCK_ORDER_FILES.filter(
    (f) =>
      f.filename.toLowerCase().includes(searchFile.toLowerCase()) ||
      f.platform.toLowerCase().includes(searchFile.toLowerCase())
  );

  const currentOrders = selectedFile ? selectedFile.orders : [];
  const filteredOrders = currentOrders.filter((order) => {
    const matchSearch =
      order.id.toLowerCase().includes(searchOrder.toLowerCase()) ||
      order.customer.toLowerCase().includes(searchOrder.toLowerCase()) ||
      order.tracking.toLowerCase().includes(searchOrder.toLowerCase()) ||
      order.items.toLowerCase().includes(searchOrder.toLowerCase());

    const matchStatus = statusFilter === "all" || order.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* ============================================================== */}
      {/* สเต็ปที่ 1: หน้าแสดงรายการไฟล์คำสั่งซื้อก่อน */}
      {/* ============================================================== */}
      {!selectedFile ? (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                  Order Management
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight mt-1">
                รายการไฟล์คำสั่งซื้อ (Order Batches)
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                กรุณาเลือกไฟล์ Excel ที่ต้องการ เพื่อเปิดดูและจัดการคำสั่งซื้อในรอบนั้น
              </p>
            </div>

            {/* ค้นหาไฟล์ */}
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="ค้นหาชื่อไฟล์ หรือแพลตฟอร์ม..."
                value={searchFile}
                onChange={(e) => setSearchFile(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 text-xs bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 shadow-xs transition"
              />
            </div>
          </div>

          {/* รายการการ์ดไฟล์ */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredFiles.map((file) => (
              <div
                key={file.id}
                onClick={() => setSelectedFile(file)}
                className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300 cursor-pointer group flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 bg-emerald-50 text-emerald-800 rounded-2xl flex items-center justify-center group-hover:bg-[#064e3b] group-hover:text-white transition-all shadow-xs">
                      <FileSpreadsheet className="w-6 h-6" />
                    </div>
                    <span
                      className={`text-[10px] font-bold px-3 py-1 rounded-full shadow-xs ${file.channelBadge}`}
                    >
                      {file.platform}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-800 text-sm group-hover:text-emerald-800 transition line-clamp-1">
                      {file.filename}
                    </h3>
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-1 font-mono">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" /> {file.uploadDate}
                    </p>
                  </div>
                </div>

                {/* สรุปสถานะ 3 ช่อง */}
                <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-100 grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px] font-medium">ทั้งหมด</span>
                    <strong className="text-slate-800 text-sm font-bold">{file.totalOrders}</strong>
                  </div>
                  <div>
                    <span className="text-amber-600 block text-[10px] font-medium">รอแพ็ค</span>
                    <strong className="text-amber-600 text-sm font-bold">{file.pending}</strong>
                  </div>
                  <div>
                    <span className="text-emerald-700 block text-[10px] font-medium">พร้อมส่ง</span>
                    <strong className="text-emerald-700 text-sm font-bold">{file.ready}</strong>
                  </div>
                </div>

                {/* ปุ่มเข้าดู */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-emerald-800 group-hover:text-emerald-700">
                  <span>เปิดดู {file.totalOrders} คำสั่งซื้อ</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* ============================================================== */
        /* สเต็ปที่ 2: หน้ารายการคำสั่งซื้อหลังเลือกไฟล์ */
        /* ============================================================== */
        <div className="space-y-6">
          {/* Header ย้อนกลับ และสรุปไฟล์ */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/90 shadow-xs">
            <div className="flex items-center gap-3.5">
              <button
                onClick={() => setSelectedFile(null)}
                className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-2xl transition cursor-pointer flex items-center gap-2 text-xs font-bold border border-slate-200"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>กลับไปเลือกไฟล์</span>
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-slate-800">
                    {selectedFile.filename}
                  </h2>
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${selectedFile.channelBadge}`}
                  >
                    {selectedFile.platform}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  อัปโหลดเมื่อ: {selectedFile.uploadDate} • ขนาด: {selectedFile.size}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-xs bg-emerald-50 px-4 py-2.5 rounded-2xl border border-emerald-100">
                <span className="text-slate-500">ยอดรวมในไฟล์นี้: </span>
                <strong className="text-emerald-800 font-extrabold text-sm">
                  
                  {selectedFile.orders
                    .reduce((s, o) => s + o.total, 0)
                    .toLocaleString()}
                </strong>
              </div>
            </div>
          </div>

          {/* แถบค้นหา และ Status Pills */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-xs space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="ค้นหา Order ID, ชื่อลูกค้า, หรือ Tracking No..."
                value={searchOrder}
                onChange={(e) => setSearchOrder(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto text-xs pb-1">
              <span className="text-slate-400 font-semibold mr-1 flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> ตัวกรอง:
              </span>
              {[
                { id: "all", label: "ทั้งหมด" },
                { id: "pending", label: "รอแพ็ค" },
                { id: "packing", label: "กำลังแพ็ค" },
                { id: "ready", label: "พร้อมส่ง" },
                { id: "shipped", label: "จัดส่งแล้ว" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer text-xs ${
                    statusFilter === tab.id
                      ? "bg-[#064e3b] text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* ตารางคำสั่งซื้อระดับ Executive */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 font-bold text-sm text-slate-800 flex items-center justify-between">
              <span>รายการคำสั่งซื้อ ({filteredOrders.length})</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-200/80">
                  <tr>
                    <th className="py-3.5 px-5">Order ID</th>
                    <th className="py-3.5 px-5">ลูกค้า</th>
                    <th className="py-3.5 px-5">รายการสินค้า</th>
                    <th className="py-3.5 px-5">Tracking No.</th>
                    <th className="py-3.5 px-5">ยอดเงิน</th>
                    <th className="py-3.5 px-5">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-12 text-center text-slate-400 font-medium">
                        ไม่พบข้อมูลคำสั่งซื้อตามเงื่อนไขที่ค้นหา
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-4 px-5 font-bold text-slate-800">
                          {order.id}
                        </td>
                        <td className="py-4 px-5">
                          <p className="font-bold text-slate-800">{order.customer}</p>
                          <p className="text-slate-400 font-mono text-[11px] mt-0.5">
                            {order.phone}
                          </p>
                        </td>
                        <td className="py-4 px-5 text-slate-600 max-w-xs truncate">
                          {order.items}
                        </td>
                        <td className="py-4 px-5">
                          <button
                            onClick={() => copyTracking(order.tracking)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[11px] transition cursor-pointer"
                            title="กดเพื่อคัดลอก Tracking"
                          >
                            <span>{order.tracking}</span>
                            {copiedId === order.tracking ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        </td>
                        <td className="py-4 px-5 font-extrabold text-slate-800">
                          ฿{order.total.toLocaleString()}
                        </td>
                        <td className="py-4 px-5">
                          {order.status === "pending" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                              รอแพ็ค
                            </span>
                          )}
                          {order.status === "packing" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200/80">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                              กำลังแพ็ค
                            </span>
                          )}
                          {order.status === "ready" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              พร้อมส่ง
                            </span>
                          )}
                          {order.status === "shipped" && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200/80">
                              <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                              ส่งมอบแล้ว
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
