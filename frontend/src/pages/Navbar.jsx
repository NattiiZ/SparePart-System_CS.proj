import "../styles/Navbar.css";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  FileSpreadsheet,
  ShoppingBag,
  Boxes,
  BarChart3,
  ChevronDown,
  LogOut,
  Calendar,
  Users,
  User,
  Bell,
  Crown,
  ShieldCheck,
  Store,
  Package,
} from "lucide-react";
import { getPasswordResetRequests, getRegisterRequests, isAdminRole } from "../services/api";

// เช็คการแจ้งเตือนใหม่ทุก 1 นาที
const NOTIFY_POLL_MS = 60 * 1000;

// ไอคอนในวงกลมโปรไฟล์ แยกตามบทบาท (role ไม่รู้จัก ใช้รูปคน)
const ROLE_ICONS = {
  superadmin: Crown,
  admin: ShieldCheck,
  saler: Store,
  packer: Package,
};

export default function Navbar({ currentMenu = "overview", onSelectMenu, currentUser, onLogout }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isBellOpen, setIsBellOpen] = useState(false);
  const isAdmin = isAdminRole(currentUser?.role);

  // การแจ้งเตือน: คำขอที่รออนุมัติ (เฉพาะแอดมิน)
  const [counts, setCounts] = useState({ register: 0, reset: 0 });
  const notifications = [
    { section: "register", label: "คำขอสร้างบัญชีรออนุมัติ", count: counts.register },
    { section: "reset", label: "คำขอรีเซ็ตรหัสผ่านรออนุมัติ", count: counts.reset },
  ].filter((n) => n.count > 0);
  const totalNotify = counts.register + counts.reset;

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    const load = () => {
      if (document.hidden) return;
      Promise.all([getRegisterRequests("pending"), getPasswordResetRequests("pending")])
        .then(([reg, reset]) => !cancelled && setCounts({ register: reg.length, reset: reset.length }))
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, NOTIFY_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // โหลดใหม่เมื่อเปลี่ยนหน้า (เช่น อนุมัติคำขอแล้วกลับมา)
  }, [isAdmin, currentMenu]);

  // รายการเมนูหลักทั้ง 5 เมนู พร้อม Badge แสดงจำนวน
  const menuList = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "order", label: "Orders", icon: ShoppingBag },
    { id: "packing", label: "Packing", icon: Boxes },
    { id: "file", label: "Files", icon: FileSpreadsheet },
    { id: "dashboard", label: "Reports", icon: BarChart3 },
    // เฉพาะ superadmin / admin
    ...(isAdmin
      ? [{ id: "accounts", label: "Users", icon: Users }]
      : []),
  ];

  return (
    <>
      {/* 1. เมนูแถบข้างสีน้ำเงิน Haier Brand Blue (#0C5CA8) ระดับ Enterprise พร้อม Gradient สง่างาม */}
      <aside className="sidebar-root">
        <div>
          {/* ส่วนหัวแบรนด์: โลโก้และชื่อระบบ Spare Part System */}
          <div className="sidebar-brand">
            <div className="sidebar-logo">
              SP
            </div>
            <div>
              <div className="sidebar-brand-text">
                <h2 className="sidebar-brand-title">
                  Spare Part System
                </h2>
              </div>
              {/* <p className="sidebar-brand-subtitle">Haier Thailand</p> */}
            </div>
          </div>

          {/* รายการเมนูทั้ง 5 รายการ */}
          {/* <p className="sidebar-section-label">เมนู</p> */}
          <div className="sidebar-nav">
            {/*  */}
            {menuList.map((item) => {
              const Icon = item.icon;
              const isActive = currentMenu === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => onSelectMenu(item.id)}
                  className={`sidebar-nav-item group ${isActive ? "sidebar-nav-item-active" : ""}`}
                >
                  <div className="navbar-flex-col">
                    <div
                      className={`sidebar-nav-icon-wrap ${isActive ? "sidebar-nav-icon-wrap-active" : ""}`}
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
              <div className="sidebar-user-avatar" title={currentUser?.roleNameTh || ""}>
                {(() => {
                  const RoleIcon = ROLE_ICONS[currentUser?.role] || User;
                  return <RoleIcon className="sidebar-user-avatar-icon" />;
                })()}
              </div>
              <span className="sidebar-online-dot"></span>
            </div>
            <div className="sidebar-user-info">
              <p className="sidebar-user-name">
                {currentUser?.name || "Admin System"}
              </p>
              <p className="sidebar-user-role">
                {currentUser?.roleNameTh || ""}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* 2. แถบสีขาวด้านบน (Glassmorphism Top Bar) */}
      <header className="topbar-root">
        {/* ฝั่งซ้าย: Breadcrumbs & วันที่ปัจจุบัน */}
        <div className="navbar-flex-col">
          <div className="topbar-breadcrumb">
            <button type="button" onClick={() => onSelectMenu("overview")} className="topbar-breadcrumb-home">
              หน้าหลัก
            </button>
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

        {/* ฝั่งขวา: แจ้งเตือน, Profile */}
        <div className="topbar-right">
          {/* กระดิ่งแจ้งเตือน */}
          <div className="navbar-relative">
            <button
              type="button"
              onClick={() => {
                setIsBellOpen(!isBellOpen);
                setIsOpen(false);
              }}
              className="topbar-icon-button"
              title="การแจ้งเตือน"
            >
              <Bell className="topbar-icon" />
              {totalNotify > 0 && (
                <span className="notify-badge">{totalNotify > 99 ? "99+" : totalNotify}</span>
              )}
            </button>

            {isBellOpen && (
              <>
                <div className="profile-backdrop" onClick={() => setIsBellOpen(false)} />
                <div className="notify-dropdown animate-in fade-in">
                  <div className="profile-dropdown-header">
                    <p className="profile-dropdown-name">การแจ้งเตือน</p>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="notify-empty">ไม่มีการแจ้งเตือนใหม่</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.section}
                        type="button"
                        onClick={() => {
                          setIsBellOpen(false);
                          onSelectMenu("accounts", `?section=${n.section}`);
                        }}
                        className="profile-dropdown-item"
                      >
                        <span className="notify-item-label">{n.label}</span>
                        <span className="notify-item-count">{n.count}</span>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          <div className="topbar-divider"></div>

          {/* ปุ่มโปรไฟล์ (ไอคอนรูปคน) พร้อม Dropdown */}
          <div className="navbar-relative">
            <button
              type="button"
              onClick={() => {
                setIsOpen(!isOpen);
                setIsBellOpen(false);
              }}
              className="profile-button"
              title={currentUser?.name || "บัญชีผู้ใช้"}
            >
              <div className="profile-avatar">
                <User className="profile-avatar-icon" />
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
                    <p className="profile-dropdown-username">{currentUser?.roleNameTh || ""} · {currentUser?.id || ""}</p>
                  </div>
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
