import "../styles/DashboardPage.css";
import React from "react";
import {
  BarChart3,
  TrendingUp,
  ShoppingBag,
  Package,
  Clock,
  CheckCircle2,
  Calendar,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Zap,
} from "lucide-react";

export default function DashboardPage() {
  const channelData = [
    {
      name: "TikTok Shop",
      percent: 45,
      orders: 64,
      revenue: "฿32,400",
      barColor: "bg-black",
      badge: "ยอดขายสูงสุด",
    },
    {
      name: "Shopee",
      percent: 35,
      orders: 49,
      revenue: "฿24,150",
      barColor: "bg-orange-500",
      badge: "+12% โตเร็ว",
    },
    {
      name: "Lazada",
      percent: 20,
      orders: 29,
      revenue: "฿11,900",
      barColor: "bg-blue-600",
      badge: "ออเดอร์มั่นคง",
    },
  ];

  const packingStats = [
    {
      label: "เฉลี่ยเวลาตรวจแพ็คต่อกล่อง",
      value: "2.1 นาที",
      sub: "เร็วกว่าเป้าหมาย 15%",
      icon: Clock,
      color: "text-[#0C5CA8] bg-blue-50",
    },
    {
      label: "ความถูกต้องของการสแกนบาร์โค้ด",
      value: "99.8%",
      sub: "ตรวจจับของผิดพลาดได้ทันที 100%",
      icon: ShieldCheck,
      color: "text-blue-700 bg-blue-50",
    },
    {
      label: "ส่งมอบขนส่งตรงตามรอบ",
      value: "100%",
      sub: "ไม่ตกค้างรอบรถขนส่งประจำวัน",
      icon: CheckCircle2,
      color: "text-teal-700 bg-teal-50",
    },
  ];

  return (
    <div className="dashboard-page">
     
    </div>
  );
}
