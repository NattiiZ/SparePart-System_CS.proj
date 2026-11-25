import React from "react";
import {
  FileSpreadsheet,
  ShoppingBag,
  Boxes,
  TrendingUp,
  Clock,
  CheckCircle2,
  ArrowRight,
  Upload,
  Calendar,
  Sparkles,
  ShieldCheck,
  Zap,
  ArrowUpRight,
  Truck,
} from "lucide-react";

export default function OverviewPage({ onNavigate }) {
  const stats = [
    {
      title: "ไฟล์ Excel ทั้งหมด",
      value: "8",
      unit: "ไฟล์",
      trend: "+2 ไฟล์สัปดาห์นี้",
      isPositive: true,
      sub: "ขนาดรวม 14.8 MB",
      icon: FileSpreadsheet,
      iconBg: "bg-blue-50 text-[#0C5CA8]",
      menu: "file",
    },
    {
      title: "ออเดอร์ทั้งหมดวันนี้",
      value: "142",
      unit: "รายการ",
      trend: "+18.4% จากเมื่อวาน",
      isPositive: true,
      sub: "ยอดขายรวม ฿68,450",
      icon: ShoppingBag,
      iconBg: "bg-blue-50 text-blue-700",
      menu: "order",
    },
    {
      title: "พัสดุรอเริ่มแพ็ค",
      value: "35",
      unit: "กล่อง",
      trend: "รอเบิกสินค้าเข้าโต๊ะ",
      isPositive: false,
      sub: "TikTok & Shopee",
      icon: Clock,
      iconBg: "bg-amber-50 text-amber-700",
      menu: "packing",
    },
    {
      title: "แพ็คเสร็จแล้ว (พร้อมส่ง)",
      value: "98",
      unit: "กล่อง",
      trend: "ทันรอบขนส่ง 100%",
      isPositive: true,
      sub: "รอรถ Flash / SPX เข้ารับ",
      icon: CheckCircle2,
      iconBg: "bg-teal-50 text-teal-700",
      menu: "packing",
    },
  ];

  const quickActions = [
    {
      title: "จัดการไฟล์ Excel",
      subTitle: "File Manager",
      desc: "อัปโหลด ลบ หรือดูตัวอย่างข้อมูลไฟล์ Excel ประจำสัปดาห์",
      menu: "file",
      icon: FileSpreadsheet,
      accent: "from-[#0C5CA8] to-blue-600",
      tag: "8 ไฟล์พร้อมตรวจ",
    },
    {
      title: "ตรวจสอบคำสั่งซื้อ (Order)",
      subTitle: "Order Management",
      desc: "เลือกรอบไฟล์เพื่อตรวจเช็ครายชื่อลูกค้า ยอดเงิน และเลข Tracking",
      menu: "order",
      icon: ShoppingBag,
      accent: "from-blue-600 to-indigo-600",
      tag: "เลือกไฟล์ก่อน",
    },
    {
      title: "โต๊ะตรวจแพ็คสินค้า (Packing)",
      subTitle: "Packing Workstation",
      desc: "เลือกรอบไฟล์เพื่อสแกนบาร์โค้ด SKU บรรจุกล่อง และพิมพ์ใบปะหน้า",
      menu: "packing",
      icon: Boxes,
      accent: "from-amber-500 to-orange-600",
      tag: "สแกนบาร์โค้ด",
    },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* 1. Executive Welcome Banner */}
      <div className="bg-gradient-to-r from-[#083b6f] via-[#062d55] to-[#031b34] rounded-3xl p-8 text-white shadow-xl relative overflow-hidden border border-blue-700/40">
        {/* แสงประกายพื้นหลังตกแต่ง */}
        <div className="absolute -right-10 -bottom-10 w-80 h-80 bg-[#0C5CA8]/20 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute right-40 top-0 w-60 h-60 bg-sky-400/10 rounded-full blur-2xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-200 text-xs font-semibold border border-blue-400/30">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ระบบ Spare Part Tracking (Haier Thailand)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              ยินดีต้อนรับสู่ Spare Part Tracking 👋
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/80 leading-relaxed">
              ภาพรวมการทำงานระบบติดตามอะไหล่ Haier มีไฟล์พร้อมประมวลผล 8 รายการ ออเดอร์ทั้งหมด 142 คำสั่งซื้อ
              และมีพัสดุพร้อมส่งมอบขนส่งแล้วกว่า 98 กล่อง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate("file")}
              className="px-5 py-3 bg-white text-[#083b6f] font-bold text-xs rounded-xl shadow-lg hover:bg-blue-50 transition cursor-pointer flex items-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#0C5CA8]" />
              <span>อัปโหลด Excel ใหม่</span>
            </button>
            <button
              onClick={() => onNavigate("packing")}
              className="px-5 py-3 bg-blue-500/20 text-blue-100 font-semibold text-xs rounded-xl border border-blue-400/40 hover:bg-blue-500/30 transition cursor-pointer flex items-center gap-2"
            >
              <Boxes className="w-4 h-4 text-blue-300" />
              <span>เริ่มตรวจแพ็คสินค้า</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. สถิติ 4 ช่อง (Executive KPI Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {stats.map((s, idx) => {
          const Icon = s.icon;
          return (
            <div
              key={idx}
              onClick={() => onNavigate(s.menu)}
              className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer group flex flex-col justify-between space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{s.title}</span>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 shadow-xs ${s.iconBg}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>

              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold text-slate-800 tracking-tight">
                    {s.value}
                  </span>
                  <span className="text-xs text-slate-400 font-medium">{s.unit}</span>
                </div>
                <p className="text-xs text-slate-400 font-medium mt-1">{s.sub}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span
                  className={`font-semibold flex items-center gap-1 ${
                    s.isPositive ? "text-[#0C5CA8]" : "text-amber-600"
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  {s.trend}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0C5CA8] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. ทางลัดไปยังเมนูหลัก (Quick Actions) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-800">
              การทำงานหลัก (Quick Workflows)
            </h2>
            <p className="text-xs text-slate-400">เข้าถึงเครื่องมือจัดการไฟล์ ออเดอร์ และการแพ็ค</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {quickActions.map((qa, idx) => {
            const Icon = qa.icon;
            return (
              <div
                key={idx}
                onClick={() => onNavigate(qa.menu)}
                className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-xs hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 cursor-pointer group flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-12 h-12 bg-gradient-to-tr ${qa.accent} text-white rounded-2xl flex items-center justify-center shadow-md group-hover:scale-105 transition-transform`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full border border-slate-200/60">
                      {qa.tag}
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-[#0C5CA8] uppercase tracking-wider block">
                      {qa.subTitle}
                    </span>
                    <h3 className="text-base font-bold text-slate-800 group-hover:text-[#0C5CA8] transition">
                      {qa.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {qa.desc}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#0C5CA8] group-hover:text-[#083b6f]">
                  <span>เปิดใช้งานส่วนนี้</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. กิจกรรมล่าสุด & ข้อมูลรถขนส่ง */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ฝั่งซ้าย: ประวัติกิจกรรม */}
        <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/90 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm">
              บันทึกกิจกรรมล่าสุดในระบบ (Activity Log)
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">Real-time</span>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0C5CA8] ring-4 ring-blue-50"></span>
                <div>
                  <p className="text-slate-800 font-semibold">
                    อัปโหลดไฟล์ Shopee_PayDay_Order_W4.xlsx สำเร็จ
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono">
                    ขนาด 2.4 MB • 4 ออเดอร์
                  </p>
                </div>
              </div>
              <span className="text-slate-400 font-mono text-[11px]">11:15 น.</span>
            </div>

            <div className="py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-50"></span>
                <div>
                  <p className="text-slate-800 font-semibold">
                    ยืนยันแพ็คสินค้าเสร็จสิ้น รอบบ่าย TikTok
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono">
                    พร้อมส่ง 18 กล่อง • โต๊ะแพ็ค Station 1
                  </p>
                </div>
              </div>
              <span className="text-slate-400 font-mono text-[11px]">14:20 น.</span>
            </div>

            <div className="py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500 ring-4 ring-purple-50"></span>
                <div>
                  <p className="text-slate-800 font-semibold">
                    ส่งมอบพัสดุให้ Flash Express (FLASH887219)
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono">
                    ผู้รับ: คุณณัฐพล รัตนเดช
                  </p>
                </div>
              </div>
              <span className="text-slate-400 font-mono text-[11px]">15:00 น.</span>
            </div>
          </div>
        </div>

        {/* ฝั่งขวา: สถานะขนส่งวันนี้ */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-xs space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-slate-800 text-sm">รอบรถขนส่งวันนี้</h3>
              <Truck className="w-4 h-4 text-[#0C5CA8]" />
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/60">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Flash Express</span>
                  <span className="text-[#0C5CA8] font-semibold">เข้ารับแล้ว</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">รอบ 14:00 น. • 42 กล่อง</p>
              </div>

              <div className="p-3 rounded-2xl bg-amber-50/60 border border-amber-200/60">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Shopee Xpress (SPX)</span>
                  <span className="text-amber-600 font-semibold">กำลังเดินทางมา</span>
                </div>
                <p className="text-[11px] text-amber-700/80 mt-0.5">รอบ 16:30 น. • 36 กล่อง</p>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/60">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Kerry Express (KEX)</span>
                  <span className="text-slate-400">รอบเย็น 17:30 น.</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">รอส่งมอบ 20 กล่อง</p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-400 text-center font-mono">
            ระบบอัปเดตข้อมูลอัตโนมัติทุก 5 นาที
          </div>
        </div>
      </div>
    </div>
  );
}
