import "../styles/OverviewPage.css";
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
    <div className="overview-page">


      {/* 2. สถิติ 4 ช่อง (Executive KPI Cards) */}
      <div className="overview-stats-grid">
        {stats.map((s, idx) => {
          const Icon = s.icon;
          return (
            <div
              key={idx}
              onClick={() => onNavigate(s.menu)}
              className="overview-stat-card group"
            >
              <div className="overview-row-between">
                <span className="overview-stat-title">{s.title}</span>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 shadow-xs ${s.iconBg}`}
                >
                  <Icon className="overview-stat-icon" />
                </div>
              </div>

              <div>
                <div className="overview-stat-value-row">
                  <span className="overview-stat-value">
                    {s.value}
                  </span>
                  <span className="overview-stat-unit">{s.unit}</span>
                </div>
                <p className="overview-stat-sub">{s.sub}</p>
              </div>

              <div className="overview-stat-trend">
                <span
                  className={`font-semibold flex items-center gap-1 ${
                    s.isPositive ? "text-[#0C5CA8]" : "text-amber-600"
                  }`}
                >
                </span>
                <ArrowUpRight className="overview-trend-icon" />
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. ทางลัดไปยังเมนูหลัก (Quick Actions) */}
      <div className="overview-section">
        <div className="overview-row-between">
          <div>
            <h2 className="overview-section-title">
              การทำงานหลัก (Quick Workflows)
            </h2>
            <p className="overview-section-subtitle">เข้าถึงเครื่องมือจัดการไฟล์ ออเดอร์ และการแพ็ค</p>
          </div>
        </div>

        <div className="overview-actions-grid">
          {quickActions.map((qa, idx) => {
            const Icon = qa.icon;
            return (
              <div
                key={idx}
                onClick={() => onNavigate(qa.menu)}
                className="overview-action-card group"
              >
                <div className="overview-action-body">
                  <div className="overview-row-between">
                    <div
                      className={`w-12 h-12 bg-gradient-to-tr ${qa.accent} text-white rounded-2xl flex items-center justify-center shadow-md group-hover:scale-105 transition-transform`}
                    >
                      <Icon className="overview-action-icon" />
                    </div>
                    <span className="overview-action-tag">
                      {qa.tag}
                    </span>
                  </div>

                  <div>
                    <span className="overview-action-subtitle">
                      {qa.subTitle}
                    </span>
                    <h3 className="overview-action-title">
                      {qa.title}
                    </h3>
                    <p className="overview-action-desc">
                      {qa.desc}
                    </p>
                  </div>
                </div>

                <div className="overview-action-link">
                  <span>เปิดใช้งานส่วนนี้</span>
                  <ArrowRight className="overview-action-arrow" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. กิจกรรมล่าสุด & ข้อมูลรถขนส่ง */}
      <div className="overview-bottom-grid">
        {/* ฝั่งซ้าย: ประวัติกิจกรรม */}
        <div className="overview-activity-card">
          <div className="overview-row-between">
            <h3 className="overview-activity-title">
              บันทึกกิจกรรมล่าสุดในระบบ (Activity Log)
            </h3>
            <span className="overview-muted-text">Real-time</span>
          </div>

          <div className="overview-activity-list">
            <div className="overview-activity-item">
              <div className="overview-activity-main">
                <span className="overview-dot-upload"></span>
                <div>
                  <p className="overview-activity-text">
                    อัปโหลดไฟล์ Shopee_PayDay_Order_W4.xlsx สำเร็จ
                  </p>
                  <p className="overview-muted-text">
                    ขนาด 2.4 MB • 4 ออเดอร์
                  </p>
                </div>
              </div>
              <span className="overview-activity-time">11:15 น.</span>
            </div>

            <div className="overview-activity-item">
              <div className="overview-activity-main">
                <span className="overview-dot-packed"></span>
                <div>
                  <p className="overview-activity-text">
                    ยืนยันแพ็คสินค้าเสร็จสิ้น รอบบ่าย TikTok
                  </p>
                  <p className="overview-muted-text">
                    พร้อมส่ง 18 กล่อง • โต๊ะแพ็ค Station 1
                  </p>
                </div>
              </div>
              <span className="overview-activity-time">14:20 น.</span>
            </div>

            <div className="overview-activity-item">
              <div className="overview-activity-main">
                <span className="overview-dot-shipped"></span>
                <div>
                  <p className="overview-activity-text">
                    ส่งมอบพัสดุให้ Flash Express (FLASH887219)
                  </p>
                  <p className="overview-muted-text">
                    ผู้รับ: คุณณัฐพล รัตนเดช
                  </p>
                </div>
              </div>
              <span className="overview-activity-time">15:00 น.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
