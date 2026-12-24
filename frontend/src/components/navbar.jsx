// แถบเมนูด้านข้าง + แถบหัวหน้า + การแจ้งเตือน
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  FileSpreadsheet,
  ShoppingBag,
  Boxes,
  CircleDollarSign,
  PackageCheck,
  BarChart3,
  ArrowLeft,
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
  X,
  ChevronLeft,
  ChevronRight,
  Menu,
  Mail,
  Clock,
  IdCard,
  Sun,
  Moon,
  Truck,
  FileText,
} from "lucide-react";
import { getInitials } from "../utils/initials";
import { getTheme, switchTheme } from "../utils/theme";
import { getLoginAt, getPasswordResetRequests, getRegisterRequests, isAdminRole } from "../services/api";
import { ORDER_TYPES, getParam } from "../utils/route";
import { getIsoWeek } from "../services/orders";

import "../styles/components/navbar.css";
import { NOTIFY_POLL_MS, TOPBAR_DATE_ENABLED, canOpenMenu, packingMenuLabel } from "../config";
// ต้องตรงกับเวลา animation ของ .sidebar-flyout ใน Navbar.css
const FLYOUT_MS = 170;

// ไอคอนในวงกลมโปรไฟล์ แยกตามบทบาท (role ไม่รู้จัก ใช้รูปคน)
const ROLE_ICONS = {
  superadmin: Crown,
  admin: ShieldCheck,
  sales: Store,
  packer: Package,
};

// ไอคอนเมนู Packing ตามฝ่าย: แพ็ค = กล่อง, ขาย = ราคา, แอดมิน = แพ็ค+ราคา
const PACKING_ICONS = { packer: Boxes, sales: CircleDollarSign, admin: PackageCheck, superadmin: PackageCheck };

export default function Navbar({ currentMenu = "overview", onSelectMenu: selectMenu, currentUser, onLogout, onBack }) {
  // จอเล็ก: เมนูซ้ายเป็นแผงเลื่อนออกมา เลือกหน้าแล้วปิดเอง
  const [isNavOpen, setIsNavOpen] = useState(false);
  const onSelectMenu = (...args) => {
    setIsNavOpen(false);
    selectMenu(...args);
  };

  // จอคอม: ย่อเมนูซ้ายเก็บได้ จำค่าไว้ในเครื่อง
  const [theme, setTheme] = useState(getTheme);
  const toggleTheme = () => {
    switchTheme(theme === "dark" ? "light" : "dark", setTheme);
  };
  // เปิดเว็บใหม่ = เมนูกางเสมอ (จำการหุบ/กางแค่ในแท็บนี้)
  const firstRun = useRef(true);
  const [isCollapsed, setIsCollapsed] = useState(() => sessionStorage.getItem("navCollapsed") === "1");
  // layout effect: ใส่ class ก่อนวาดครั้งแรก F5 ตอนหุบอยู่จะได้ไม่เห็นเมนูกางแล้วหุบ
  useLayoutEffect(() => {
    sessionStorage.setItem("navCollapsed", isCollapsed ? "1" : "0");
    // เมนูขยับทันที ส่วนเนื้อหาหน้าจางลง → ย้ายตำแหน่งตอนจาง (จัดวางครั้งเดียว) → ค่อยๆ ชัดกลับ ซ่อนการกระโดด
    const body = document.body;
    body.classList.toggle("nav-collapsed", isCollapsed);
    const page = document.querySelector(".app-page");
    const apply = () => body.classList.toggle("page-collapsed", isCollapsed);
    const desktop = window.matchMedia("(min-width: 1024px)").matches;
    if (!page || !desktop || firstRun.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      firstRun.current = false;
      apply();
      return;
    }
    // ตาราง Orders / Packing / Shipment: ไม่จาง เนื้อหาเลื่อนตามเมนู (transition ของ .app-page ใน 03-responsive-flyout.css)
    // Orders ยืด/หดเฉพาะ Part Description, Packing / Shipment เฉพาะ Customer ถึง Aging
    if (page.querySelector(".order-table-container, .packing-orders-table")) {
      apply();
      return;
    }
    // จางลงเบาๆ พร้อมเลื่อนไปทางที่เนื้อหากำลังจะไป แล้วโผล่จากอีกด้านเลื่อนเข้าที่ (ทิศเดียวกับการเคลื่อนของเมนู)
    // ตัดส่วนที่ล้นแนวนอนระหว่างเลื่อน ไม่ให้ scrollbar ของหน้าโผล่/หายแล้วทำให้ตารางขยับ
    const root = document.documentElement;
    root.style.overflowX = "clip";
    const out = page.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 240, easing: "ease-in", fill: "forwards" },
    );
    let back;
    out.onfinish = () => {
      apply();
      back = page.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 600, easing: "ease-out" },
      );
      out.cancel();
      back.onfinish = back.oncancel = () => { root.style.overflowX = ""; };
    };
    return () => {
      out.onfinish = null;
      out.cancel();
      back?.cancel();
      root.style.overflowX = "";
      apply();
    };
  }, [isCollapsed]);
  // ออกจากระบบ (Navbar หายไป) ค่อยล้าง class / ไม่ล้างทุกครั้งที่สลับ ไม่งั้นวัดตำแหน่งก่อนหน้าผิด
  useLayoutEffect(() => () => {
    document.body.classList.remove("nav-collapsed", "page-collapsed");
    firstRun.current = true;
  }, []);
  // ย่อเมนูอยู่: เมนูย่อยเฟดออกมาจากขอบแถบเมนู (null = ปิด, closing = กำลังเฟดกลับ)
  const [flyout, setFlyout] = useState(null);
  const flyoutTimer = useRef(null);
  const closeFlyout = () => {
    setFlyout((f) => (f && !f.closing ? { ...f, closing: true } : f));
    clearTimeout(flyoutTimer.current);
    flyoutTimer.current = setTimeout(() => setFlyout(null), FLYOUT_MS);
  };
  useEffect(() => () => clearTimeout(flyoutTimer.current), []);
  const flyoutOpen = Boolean(flyout && !flyout.closing);
  useEffect(() => {
    if (!flyoutOpen) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !e.target.closest?.(`.navbar-sidebar-flyout, [aria-haspopup='menu']`)) closeFlyout();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [flyoutOpen]);
  const toggleNav = () => {
    setFlyout(null);
    if (window.matchMedia("(min-width: 1024px)").matches) setIsCollapsed((v) => !v);
    else setIsNavOpen((v) => !v);
  };

  // กดตรงพื้นที่สีน้ำเงินว่างๆ ของแถบเมนูเพื่อเปิด/ปิด (ไม่รบกวนตอนกดปุ่มเมนู)
  const handleSidebarClick = (e) => {
    if (e.target.closest("button, a")) return;
    toggleNav();
  };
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

  // เมนูย่อยของ Orders / Packing กางได้ทีละเมนู เก็บ id เมนูที่กางอยู่
  const [openSubmenu, setOpenSubmenu] = useState(null);
  // ไปเมนูอื่นแล้วหุบเมนูย่อยกลับ
  const [lastMenu, setLastMenu] = useState(currentMenu);
  if (lastMenu !== currentMenu) {
    setLastMenu(currentMenu);
    setOpenSubmenu(null);
  }
  const currentSubType =
    currentMenu === "order" || currentMenu === "packing"
      ? getParam("type", ORDER_TYPES, null)
      : null;

  // การแจ้งเตือน: คำขอที่รออนุมัติ (เฉพาะแอดมิน)
  const [counts, setCounts] = useState({ register: 0, reset: 0 });
  const notifications = [
    { section: "register", label: "Pending registration requests", count: counts.register },
    { section: "reset", label: "Pending password reset requests", count: counts.reset },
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
    { id: "packing", label: packingMenuLabel(currentUser?.role), icon: PACKING_ICONS[currentUser?.role] || Boxes, children: ORDER_TYPES },
    { id: "shipment", label: "Shipment", icon: Truck },
    { id: "file", label: "Files", icon: FileSpreadsheet },
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
    { id: "history", label: "History", icon: FileText },
    { id: "accounts", label: "Users", icon: Users },
  ].filter((m) => canOpenMenu(currentUser?.role, m.id)); // เมนูของแต่ละฝ่ายตั้งที่ config.js

  // หัวข้อบน topbar: ชื่อเมนูหลัก และชื่อหน้าย่อย (ถ้ามี)
  const currentItem = menuList.find((m) => m.id === currentMenu);
  const pageTitle = currentItem?.label;
  const pageSubTitle = currentItem?.children?.find((c) => c.id === currentSubType)?.label;

  return (
    <>
      {/* 1. เมนูแถบข้างสีน้ำเงิน Haier Brand Blue (#0C5CA8) ระดับ Enterprise พร้อม Gradient สง่างาม */}
      <button
        type="button"
        onClick={toggleNav}
        className="navbar-sidebar-edge-toggle"
        title={isCollapsed ? "Expand menu" : "Collapse menu"}
        aria-label={isCollapsed ? "Expand menu" : "Collapse menu"}
      >
        <ChevronLeft className="navbar-icon-sm navbar-sidebar-edge-arrow" />
      </button>
      {isNavOpen && <div className="navbar-sidebar-backdrop" onClick={() => setIsNavOpen(false)} />}
      <aside
        className={`sidebar-root ${isNavOpen ? "navbar-sidebar-root-open" : ""}`}
        onClick={handleSidebarClick}
      >
        <div>
          {/* ส่วนหัวแบรนด์: โลโก้และชื่อระบบ Spare Part System */}
          <div className="navbar-sidebar-brand">
            <div className="navbar-sidebar-logo">
              {/* โลโก้ระบบ: กล่องพัสดุทรงหกเหลี่ยมแบบน็อต มีรูน็อตตรงกลาง */}
              <svg className="brand-mark navbar-sidebar-logo-mark" viewBox="0 0 64 64" aria-hidden="true">
                <path d="M32 5.5 L55 18.75 L32 32 L9 18.75 Z" fill="#FFFFFF" />
                <path d="M9 18.75 L32 32 L32 58.5 L9 45.25 Z" fill="#CFE3F7" />
                <path d="M55 18.75 L55 45.25 L32 58.5 L32 32 Z" fill="#93BFE8" />
                <path d="M9 18.75 L32 32 L55 18.75 M32 32 L32 58.5" fill="none" stroke="#0A4D8C" strokeWidth="2.5" strokeLinejoin="round" />
                <circle cx="32" cy="32" r="9" fill="#0A4D8C" />
                <circle cx="32" cy="32" r="4.8" fill="#FFFFFF" />
              </svg>
            </div>
            <div>
              <h2 className="navbar-sidebar-brand-title">Spare Part</h2>
              <p className="navbar-sidebar-brand-subtitle">System</p>
            </div>
          </div>

          {/* รายการเมนูทั้ง 5 รายการ */}
          {/* <p className="navbar-sidebar-section-label">เมนู</p> */}
          <div className="sidebar-nav">
            {/*  */}
            {menuList.map((item) => {
              const Icon = item.icon;
              const isActive = currentMenu === item.id;

              // เมนูที่มีเมนูย่อย: กดแล้วกาง/หุบ เลือกหน้าจากเมนูย่อย
              if (item.children) {
                const isSubOpen = openSubmenu === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={(e) => {
                        if (isCollapsed && window.matchMedia("(min-width: 1024px)").matches) {
                          const { top } = e.currentTarget.getBoundingClientRect();
                          if (flyoutOpen && flyout.item.id === item.id) closeFlyout();
                          else {
                            clearTimeout(flyoutTimer.current);
                            setFlyout({ top, item });
                          }
                        } else setOpenSubmenu(isSubOpen ? null : item.id);
                      }}
                      title={isCollapsed && !flyout ? item.label : undefined}
                      aria-haspopup={isCollapsed ? "menu" : undefined}
                      className={`navbar-sidebar-nav-item group ${isActive ? (isSubOpen ? "navbar-sidebar-nav-parent-active" : "navbar-sidebar-nav-item-active") : ""} ${flyoutOpen && !isActive && flyout.item.id === item.id ? "navbar-sidebar-nav-flyout-open" : ""}`}
                      aria-expanded={isSubOpen}
                    >
                      <div className="navbar-flex-col">
                        <div className={`navbar-sidebar-nav-icon-wrap ${isActive && !isSubOpen ? "navbar-sidebar-nav-icon-wrap-active" : ""}`}>
                          <Icon className="navbar-sidebar-nav-icon" />
                        </div>
                        {/* หุบอยู่: แสดงประเภทที่เลือกไว้ใต้ชื่อเมนู */}
                        <div className="navbar-sidebar-nav-label-stack">
                          <span>{item.label}</span>
                          {isActive && !isSubOpen && currentSubType && (
                            <span className="navbar-sidebar-nav-sublabel">
                              {item.children.find((c) => c.id === currentSubType)?.label}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* กาง/หุบแบบค่อยๆ เลื่อน (grid-rows 0fr ↔ 1fr) */}
                    <div className={`navbar-sidebar-subnav-wrap ${isSubOpen ? "navbar-sidebar-subnav-wrap-open" : ""}`} inert={!isSubOpen}>
                      <div className="navbar-sidebar-subnav">
                        {item.children.map((sub) => {
                          const isSubActive = isActive && currentSubType === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                setOpenSubmenu(null);
                                onSelectMenu(item.id, `?type=${sub.id}`);
                              }}
                              className={`navbar-sidebar-subnav-item ${isSubActive ? "navbar-sidebar-subnav-item-active" : ""}`}
                            >
                              <span className="navbar-sidebar-subnav-dot" />
                              {sub.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <button
                  key={item.id}
                  onClick={() => onSelectMenu(item.id)}
                  title={isCollapsed ? item.label : undefined}
                  className={`navbar-sidebar-nav-item group ${isActive ? "navbar-sidebar-nav-item-active" : ""}`}
                >
                  <div className="navbar-flex-col">
                    <div
                      className={`navbar-sidebar-nav-icon-wrap ${isActive ? "navbar-sidebar-nav-icon-wrap-active" : ""}`}
                    >
                      <Icon className="navbar-sidebar-nav-icon" />
                    </div>
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={`navbar-lang-pill ${
                        isActive
                          ? "navbar-lang-pill-active"
                          : "navbar-lang-pill-idle"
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
        <div className="navbar-sidebar-bottom">
          <div className="navbar-sidebar-user-card">
            <div className="navbar-relative">
              <div className="navbar-sidebar-user-avatar" title={currentUser?.roleNameTh || ""}>
                {(() => {
                  const RoleIcon = ROLE_ICONS[currentUser?.role] || User;
                  return <RoleIcon className="navbar-sidebar-user-avatar-icon" />;
                })()}
              </div>
              <span className="navbar-sidebar-online-dot"></span>
            </div>
            <div className="navbar-sidebar-user-info">
              <p className="navbar-sidebar-user-name">
                {currentUser?.name || "Admin System"}
              </p>
              <p className="navbar-sidebar-user-role">
                {currentUser?.roleNameTh || ""}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {isCollapsed && flyout && (
        <div
          key={flyout.item.id}
          className={`navbar-sidebar-flyout ${flyout.closing ? "navbar-sidebar-flyout-closing" : ""}`}
          role="menu"
          style={{ top: flyout.top }}
        >
          <p className="navbar-sidebar-flyout-title">{flyout.item.label}</p>
          {flyout.item.children.map((sub) => (
            <button
              key={sub.id}
              type="button"
              role="menuitem"
              className={`navbar-sidebar-flyout-item ${currentMenu === flyout.item.id && currentSubType === sub.id ? "navbar-sidebar-flyout-item-active" : ""}`}
              onClick={() => {
                closeFlyout();
                onSelectMenu(flyout.item.id, `?type=${sub.id}`);
              }}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {/* 2. แถบสีขาวด้านบน (Glassmorphism Top Bar) */}
      <header className="topbar-root">
        {/* ฝั่งซ้าย: ปุ่มเปิดเมนู */}
        <div className="navbar-flex-col">
          <button type="button" onClick={toggleNav} className={`navbar-topbar-menu-button ${isNavOpen ? "navbar-topbar-menu-button-open" : ""}`} title={isNavOpen ? "Close menu" : "Open menu"} aria-label={isNavOpen ? "Close menu" : "Open menu"} aria-expanded={isNavOpen}>
            <span className="navbar-topbar-menu-icon-stack">
              <Menu className="navbar-topbar-icon navbar-topbar-menu-icon-bars" />
              <X className="navbar-topbar-icon navbar-topbar-menu-icon-close" />
            </span>
          </button>
          {/* ย้อนกลับ (หน้าแพ็ค/ราคามีปุ่มของตัวเอง CSS จะซ่อนปุ่มนี้) */}
          {currentMenu !== "overview" && (
            <button type="button" onClick={onBack} className="navbar-topbar-back" title="Back" aria-label="Back">
              <ArrowLeft className="navbar-icon-sm" />
            </button>
          )}
          {/* หัวข้อหน้าปัจจุบัน + หน้าย่อย */}
          {pageTitle && (
            <div className="navbar-topbar-title">
              <h1 className="navbar-topbar-title-main">{pageTitle}</h1>
              {pageSubTitle && (
                <>
                  <ChevronRight className="navbar-topbar-title-sep" aria-hidden="true" />
                  <span className="navbar-topbar-title-sub">{pageSubTitle}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* ฝั่งขวา: วันที่, แจ้งเตือน, Profile */}
        <div className="navbar-topbar-right">
          {TOPBAR_DATE_ENABLED && (
          <div className="navbar-topbar-date">
            <Calendar className="navbar-topbar-date-icon" />
            <span>
              <span className="navbar-topbar-date-week">W{getIsoWeek(new Date())}</span>
              {" • "}
              {new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })}
            </span>
          </div>
          )}

          {/* ปุ่มสลับธีมสว่าง / มืด */}
          <button
            type="button"
            onClick={toggleTheme}
            className="navbar-topbar-icon-button"
            title={theme === "dark" ? "Light mode" : "Dark mode"}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun className="navbar-topbar-icon" /> : <Moon className="navbar-topbar-icon" />}
          </button>

          {/* กระดิ่งแจ้งเตือน */}
          <div className="navbar-relative" ref={bellRef}>
            <button
              type="button"
              onClick={() => {
                setIsBellOpen(!isBellOpen);
                setIsOpen(false);
              }}
              className="navbar-topbar-icon-button"
              title="Notifications"
            >
              <Bell className="navbar-topbar-icon" />
              {totalNotify > 0 && (
                <span className="navbar-notify-badge">{totalNotify > 99 ? "99+" : totalNotify}</span>
              )}
            </button>

            {isBellOpen && (
              <>
                <div className="navbar-notify-dropdown animate-in fade-in">
                  <div className="navbar-notify-header">
                    <p className="navbar-notify-title">Notifications</p>
                    <button
                      type="button"
                      onClick={() => setIsBellOpen(false)}
                      className="navbar-notify-close-button"
                      title="Close"
                      aria-label="Close notifications"
                    >
                      <X className="navbar-notify-close-icon" />
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="navbar-notify-empty">No new notifications</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.section}
                        type="button"
                        onClick={() => {
                          setIsBellOpen(false);
                          onSelectMenu("accounts", `?section=${n.section}`);
                        }}
                        className="navbar-profile-dropdown-item navbar-notify-item"
                      >
                        <span className="navbar-notify-item-label">{n.label}</span>
                        <span className="navbar-notify-item-count">{n.count}</span>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          <div className="navbar-topbar-divider"></div>

          {/* ปุ่มโปรไฟล์ (ไอคอนรูปคน) พร้อม Dropdown */}
          <div className="navbar-relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setIsOpen(!isOpen);
                setIsBellOpen(false);
              }}
              className="navbar-profile-button"
              title={currentUser?.name || "Account"}
            >
              <div className="navbar-profile-avatar">
                <User className="navbar-profile-avatar-icon" />
              </div>
              <ChevronDown className="navbar-profile-menu-icon" />
            </button>

            {/* เมนู Dropdown */}
            {isOpen && (
              <>
                <div className="navbar-profile-dropdown animate-in fade-in">
                  {/* หัวเมนู: ตัวย่อชื่อ-นามสกุล ชื่อ และตำแหน่ง */}
                  <div className="navbar-profile-card">
                    <div className="navbar-profile-card-avatar" aria-hidden="true">
                      {getInitials(currentUser?.firstName, currentUser?.lastName)}
                    </div>
                    <div className="navbar-profile-card-text">
                      <p className="navbar-profile-card-name" title={currentUser?.name || ""}>
                        {currentUser?.name || "Admin Staff"}
                      </p>
                      {currentUser?.roleNameTh && (
                        <span className="navbar-profile-card-role">{currentUser.roleNameTh}</span>
                      )}
                    </div>
                  </div>

                  {/* ข้อมูลบัญชี */}
                  <div className="navbar-profile-details">
                    <div className="navbar-profile-detail-row">
                      <IdCard className="navbar-profile-detail-icon" />
                      <span className="navbar-profile-detail-value navbar-profile-detail-mono">{currentUser?.id || "-"}</span>
                    </div>
                    {currentUser?.email && (
                      <div className="navbar-profile-detail-row" title={currentUser.email}>
                        <Mail className="navbar-profile-detail-icon" />
                        <span className="navbar-profile-detail-value">{currentUser.email}</span>
                      </div>
                    )}
                    {getLoginAt() > 0 && (
                      <div className="navbar-profile-login" title="Signed in at">
                        <span className="navbar-profile-login-label">Signed in</span>
                        <span className="navbar-profile-login-chip">
                          <Calendar className="navbar-profile-detail-icon" />
                          {new Date(getLoginAt()).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" })}
                        </span>
                        <span className="navbar-profile-login-chip">
                          <Clock className="navbar-profile-detail-icon" />
                          {new Date(getLoginAt()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      setIsOpen(false);
                      if (onLogout) onLogout();
                    }}
                    className="navbar-profile-logout-button"
                  >
                    <LogOut className="navbar-profile-logout-icon" /> Sign Out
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
