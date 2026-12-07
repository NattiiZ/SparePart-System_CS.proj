import "../styles/Navbar.css";
import { useEffect, useRef, useState } from "react";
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
  Home,
  X,
} from "lucide-react";
import { getPasswordResetRequests, getRegisterRequests, isAdminRole } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";

// เลขสัปดาห์แบบ ISO (สัปดาห์เริ่มวันจันทร์) ให้ตรงกับ week_no ของไฟล์
const getIsoWeek = (date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
};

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
  const bellRef = useRef(null);
  const profileRef = useRef(null);

  // กดที่อื่นนอกเมนู หรือกด Esc แล้วปิดเมนูแจ้งเตือน/โปรไฟล์
  // (ใช้ listener ที่ document เพราะ backdrop แบบ fixed ถูกจำกัดอยู่ในแถบบนที่มี backdrop-blur)
  useEffect(() => {
    if (!isBellOpen && !isOpen) return;
    const onPointerDown = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) setIsBellOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setIsOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsBellOpen(false);
        setIsOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isBellOpen, isOpen]);

  // เมนูย่อยของ Orders (Spare Part / Door Foam) กดแล้วกาง เลือกแล้วหุบ
  const [isOrderOpen, setIsOrderOpen] = useState(false);
  const currentOrderType = currentMenu === "order" ? getParam("type", ORDER_TYPES, ORDER_TYPES[0].id) : null;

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
    { id: "order", label: "Orders", icon: ShoppingBag, children: ORDER_TYPES },
    { id: "packing", label: "Packing", icon: Boxes },
    { id: "file", label: "Files", icon: FileSpreadsheet },
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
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

              // เมนูที่มีเมนูย่อย: กดแล้วกาง/หุบ เลือกหน้าจากเมนูย่อย
              if (item.children) {
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => setIsOrderOpen(!isOrderOpen)}
                      className={`sidebar-nav-item group ${isActive ? "sidebar-nav-item-active" : ""}`}
                      aria-expanded={isOrderOpen}
                    >
                      <div className="navbar-flex-col">
                        <div className={`sidebar-nav-icon-wrap ${isActive ? "sidebar-nav-icon-wrap-active" : ""}`}>
                          <Icon className="sidebar-nav-icon" />
                        </div>
                        {/* แสดงประเภทที่เลือกอยู่ใต้ชื่อเมนู ให้รู้ได้แม้เมนูย่อยหุบอยู่ */}
                        <div className="sidebar-nav-label-stack">
                          <span>{item.label}</span>
                          {isActive && currentOrderType && (
                            <span className="sidebar-nav-sublabel">
                              {item.children.find((c) => c.id === currentOrderType)?.label}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {isOrderOpen && (
                      <div className="sidebar-subnav">
                        {item.children.map((sub) => {
                          const isSubActive = isActive && currentOrderType === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                setIsOrderOpen(false);
                                onSelectMenu(item.id, `?type=${sub.id}`);
                              }}
                              className={`sidebar-subnav-item ${isSubActive ? "sidebar-subnav-item-active" : ""}`}
                            >
                              {sub.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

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
            <button
              type="button"
              onClick={() => onSelectMenu("overview")}
              className="topbar-breadcrumb-home"
              title="หน้าหลัก"
              aria-label="หน้าหลัก"
            >
              <Home className="topbar-breadcrumb-home-icon" />
            </button>
            <span className="topbar-breadcrumb-sep">/</span>
            <span className="topbar-breadcrumb-current">
              {menuList.find((m) => m.id === currentMenu)?.label || "Overview"}
            </span>
            {currentOrderType && (
              <>
                <span className="topbar-breadcrumb-sep">/</span>
                <span className="topbar-breadcrumb-current">
                  {ORDER_TYPES.find((t) => t.id === currentOrderType)?.label}
                </span>
              </>
            )}
          </div>
        </div>

        {/* ฝั่งขวา: วันที่, แจ้งเตือน, Profile */}
        <div className="topbar-right">
          <div className="topbar-date">
            <Calendar className="topbar-date-icon" />
            <span>
              <span className="topbar-date-week">W{getIsoWeek(new Date())}</span>
              {" • "}
              {new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })}
            </span>
          </div>

          {/* กระดิ่งแจ้งเตือน */}
          <div className="navbar-relative" ref={bellRef}>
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
                <div className="notify-dropdown animate-in fade-in">
                  <div className="profile-dropdown-header notify-header">
                    <p className="profile-dropdown-name">การแจ้งเตือน</p>
                    <button
                      type="button"
                      onClick={() => setIsBellOpen(false)}
                      className="notify-close-button"
                      title="ปิด"
                      aria-label="ปิดการแจ้งเตือน"
                    >
                      <X className="notify-close-icon" />
                    </button>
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
          <div className="navbar-relative" ref={profileRef}>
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
