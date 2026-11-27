import "../styles/Navbar.css";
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
  UserPlus,
} from "lucide-react";

export default function Navbar({ currentMenu = "overview", onSelectMenu, currentUser, onLogout }) {
  const [isOpen, setIsOpen] = useState(false);

  // รายการเมนูหลักทั้ง 5 เมนู พร้อม Badge แสดงจำนวน
  const menuList = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "file", label: "File Manager", icon: FileSpreadsheet },
    { id: "order", label: "Orders", icon: ShoppingBag },
    { id: "packing", label: "Packing Station", icon: Boxes },
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
    // เฉพาะ admin
    ...(currentUser?.role === "admin"
      ? [{ id: "accounts", label: "Account Requests", icon: UserPlus }]
      : []),
  ];

  return (
    <>
      {/* 1. เมนูแถบข้างสีน้ำเงิน Haier Brand Blue (#0C5CA8) ระดับ Enterprise พร้อม Gradient สง่างาม */}
      <aside className="sidebar-root">
        <div>
          {/* ส่วนหัวแบรนด์: โลโก้และชื่อระบบ Spare Part Tracking */}
          <div className="sidebar-brand">
            <div className="sidebar-logo">
              H
            </div>
            <div>
              <div className="sidebar-brand-text">
                <h2 className="sidebar-brand-title">
                  Spare Part Tracking
                </h2>
              </div>
              <p className="sidebar-brand-subtitle">Haier Thailand</p>
            </div>
          </div>

          {/* รายการเมนูทั้ง 5 รายการ */}
          <div className="sidebar-nav">
            <p className="sidebar-nav-label">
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
                      ? "bg-[#0C5CA8] text-white shadow-md border border-sky-300/30 font-bold"
                      : "text-blue-100/70 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <div className="navbar-flex-col">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                        isActive
                          ? "bg-white/20 text-white shadow-xs"
                          : "text-blue-300/80 group-hover:text-white"
                      }`}
                    >
                      <Icon className="sidebar-nav-icon" />
                    </div>
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold transition ${
                        isActive
                          ? "bg-sky-400 text-[#031b34] font-bold"
                          : "bg-blue-900/60 text-blue-300 border border-blue-700/40"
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
        <div className="sidebar-bottom">
          <div className="sidebar-user-card">
            <div className="navbar-relative">
              <div className="sidebar-user-avatar">
                {(currentUser?.name || "Admin").substring(0, 2).toUpperCase()}
              </div>
              <span className="sidebar-online-dot"></span>
            </div>
            <div className="sidebar-user-info">
              <p className="sidebar-user-name">
                {currentUser?.name || "Admin System"}
              </p>
              <p className="sidebar-user-role">
                {currentUser?.roleNameTh ||
                  (currentUser?.role === "packer"
                  ? "Packing Officer"
                  : currentUser?.role === "saler"
                  ? "Sales Officer"
                  : "Administrator")}
              </p>
            </div>
          </div>
          <p className="sidebar-version">
            Spare Part Tracking v2.4 • Haier
          </p>
        </div>
      </aside>

      {/* 2. แถบสีขาวด้านบน (Glassmorphism Top Bar) */}
      <header className="topbar-root">
        {/* ฝั่งซ้าย: Breadcrumbs & วันที่ปัจจุบัน */}
        <div className="navbar-flex-col">
          <div className="topbar-breadcrumb">
            <span className="topbar-breadcrumb-home">หน้าหลัก</span>
            <span className="topbar-breadcrumb-sep">/</span>
            <span className="topbar-breadcrumb-current">
              {menuList.find((m) => m.id === currentMenu)?.label || "Overview"}
            </span>
          </div>

          <div className="topbar-date">
            <Calendar className="topbar-date-icon" />
            <span>
              {new Date().toLocaleDateString("th-TH-u-ca-gregory", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>
        </div>

        {/* ฝั่งขวา: Profile */}
        <div className="topbar-right">
          <div className="topbar-divider"></div>

          {/* ปุ่มโปรไฟล์ Admin พร้อม Dropdown */}
          <div className="navbar-relative">
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              className="profile-button"
            >
              <div className="profile-avatar">
                {(currentUser?.name || "Admin").substring(0, 2).toUpperCase()}
              </div>
              <div className="profile-info">
                <p className="profile-name">
                  {currentUser?.name || "Admin"}
                </p>
              </div>
              <ChevronDown className="profile-menu-icon" />
            </button>

            {/* เมนู Dropdown */}
            {isOpen && (
              <>
                <div className="profile-backdrop" onClick={() => setIsOpen(false)} />
                <div className="profile-dropdown animate-in fade-in">
                  <div className="profile-dropdown-header">
                    <p className="profile-dropdown-name">{currentUser?.name || "Admin Staff"}</p>
                    <p className="profile-dropdown-username">{currentUser?.roleNameEn || ""} · {currentUser?.id || ""}</p>
                  </div>
                  <button
                    onClick={() => {
                      setIsOpen(false);
                      if (onLogout) onLogout();
                    }}
                    className="profile-dropdown-item"
                  >
                    <Settings className="profile-menu-icon" /> สลับบัญชีผู้ใช้  
                  </button>
                  <hr className="profile-dropdown-divider" />
                  <button
                    onClick={() => {
                      setIsOpen(false);
                      if (onLogout) onLogout();
                    }}
                    className="profile-logout-button"
                  >
                    <LogOut className="profile-logout-icon" /> ออกจากระบบ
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
