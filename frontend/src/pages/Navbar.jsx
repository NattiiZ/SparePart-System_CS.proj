import React, { useState } from "react";
import {
  LayoutDashboard,
  FileSpreadsheet,
  ShoppingBag,
  Boxes,
  BarChart3,
  Bell,
  Search,
  ChevronDown,
  User,
  Settings,
  LogOut,
  Sparkles,
  Calendar,
  Layers,
  ShieldCheck,
} from "lucide-react";

export default function Navbar({ currentMenu = "overview", onSelectMenu, currentUser, onLogout }) {
  const [isOpen, setIsOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  // รายการเมนูหลักทั้ง 5 เมนู พร้อม Badge แสดงจำนวน
  const menuList = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "file", label: "File Manager", icon: FileSpreadsheet },
    { id: "order", label: "Orders", icon: ShoppingBag },
    { id: "packing", label: "Packing Station", icon: Boxes },
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  ];

  return (
    <>
      {/* 1. เมนูแถบข้างสีเขียวทางการ ระดับ Enterprise พร้อม Gradient ลึกสง่างาม */}
      <aside className="fixed top-0 left-0 h-screen w-[200px] bg-gradient-to-b from-[#064e3b] via-[#043e2e] to-[#022c22] text-white px-5 py-7 flex flex-col justify-between z-40 border-r border-emerald-900/50 shadow-2xl">
        <div>
          {/* ส่วนหัวแบรนด์: โลโก้และชื่อระบบ */}
          <div className="flex items-center gap-3.5 px-2 mb-8">
            <div className="w-11 h-11 bg-gradient-to-tr from-emerald-500 to-teal-400 text-white rounded-2xl flex items-center justify-center text-xl font-black shadow-lg shadow-emerald-950/40 border border-emerald-300/30 shrink-0">
              X
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-extrabold text-white tracking-tight">Excel Manager</h2>

              </div>
              <p className="text-[11px] text-emerald-200/70 font-medium">Sale & Packing</p>
            </div>
          </div>

          {/* รายการเมนูทั้ง 5 รายการ */}
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-bold text-emerald-300/60 tracking-wider uppercase mb-2">
              MAIN NAVIGATION
            </p>
            {menuList.map((item) => {
              const Icon = item.icon;
              const isActive = currentMenu === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => onSelectMenu(item.id)}
                  className={`w-full px-3.5 py-3 rounded-xl flex items-center justify-between font-medium text-xs transition-all duration-200 cursor-pointer group text-left ${
                    isActive
                      ? "bg-white/15 text-white shadow-md border border-white/20 backdrop-blur-xs font-bold"
                      : "text-emerald-100/70 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                        isActive
                          ? "bg-emerald-500 text-white shadow-xs"
                          : "text-emerald-300/80 group-hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold transition ${
                        isActive
                          ? "bg-emerald-400 text-emerald-950 font-bold"
                          : "bg-emerald-900/60 text-emerald-300 border border-emerald-700/40"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ส่วนท้ายเมนู: แสดงสถานะระบบและผู้ใช้ */}
        <div className="space-y-3 pt-4 border-t border-emerald-800/50">
          <div className="bg-emerald-950/40 p-3 rounded-xl border border-emerald-800/40 flex items-center gap-3">
            <div className="relative">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-bold text-xs shadow-md">
                {(currentUser?.name || "Admin").substring(0, 2).toUpperCase()}
              </div>
              <span className="w-2.5 h-2.5 bg-emerald-400 border-2 border-[#022c22] rounded-full absolute -bottom-0.5 -right-0.5"></span>
            </div>
            <div className="text-left flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate leading-tight">
                {currentUser?.name || "Admin System"}
              </p>
              <p className="text-[10px] text-emerald-300/70 font-mono">
                {currentUser?.role === "packing"
                  ? "Packing Officer"
                  : currentUser?.role === "warehouse"
                  ? "Warehouse Staff"
                  : "Administrator"}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-center text-emerald-400/60 font-mono">
            Excel Hub v2.4 • Enterprise Edition
          </p>
        </div>
      </aside>

      {/* 2. แถบสีขาวด้านบน (Glassmorphism Top Bar) */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/80 ml-[200px] h-16 flex items-center justify-between px-8 shadow-xs">
        {/* ฝั่งซ้าย: Breadcrumbs & วันที่ปัจจุบัน */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span className="hover:text-slate-700 transition">หน้าหลัก</span>
            <span className="text-slate-300">/</span>
            <span className="text-emerald-800 font-bold capitalize bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-100">
              {menuList.find((m) => m.id === currentMenu)?.label || "Overview"}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-slate-400 bg-slate-50 border border-slate-200/60 px-2.5 py-1 rounded-lg">
            <Calendar className="w-3 h-3 text-slate-400" />
            <span>24 พฤศจิกายน 2026</span>
          </div>
        </div>

        {/* ฝั่งขวา: Search, Notifications & Profile */}
        <div className="flex items-center gap-3.5">
         

          <div className="h-6 w-px bg-slate-200"></div>

          {/* ปุ่มโปรไฟล์ Admin พร้อม Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              className="flex items-center gap-2.5 focus:outline-none cursor-pointer p-1 rounded-xl hover:bg-slate-50 transition border border-transparent hover:border-slate-200"
            >
              <div className="w-8 h-8 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs ring-2 ring-emerald-200 shadow-xs">
                {(currentUser?.name || "Admin").substring(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left text-xs">
                <p className="font-semibold text-slate-800 leading-tight">
                  {currentUser?.name || "Admin"}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {/* เมนู Dropdown */}
            {isOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
                <div className="absolute right-0 mt-2 w-52 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-20 text-xs animate-in fade-in zoom-in-95">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 mb-1">
                    <p className="font-bold text-slate-800">{currentUser?.name || "Admin Staff"}</p>
                    <p className="text-[10px] text-slate-400 font-mono">@{currentUser?.username || "admin"}</p>
                  </div>
                  <button
                    onClick={() => {
                      setIsOpen(false);
                      if (onLogout) onLogout();
                    }}
                    className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" /> สลับบัญชีผู้ใช้  
                  </button>
                  <hr className="my-1 border-slate-100" />
                  <button
                    onClick={() => {
                      setIsOpen(false);
                      if (onLogout) onLogout();
                    }}
                    className="w-full text-left px-3.5 py-2 text-rose-600 hover:bg-rose-50 transition font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-500" /> ออกจากระบบ
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
