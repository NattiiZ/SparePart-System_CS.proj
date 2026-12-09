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
  ChevronLeft,
  ChevronRight,
  Menu,
  Mail,
  Clock,
  IdCard,
  Sun,
  Moon,
} from "lucide-react";
import { applyTheme, getTheme } from "../services/theme";
import { getLoginAt, getPasswordResetRequests, getRegisterRequests, isAdminRole } from "../services/api";
import { ORDER_TYPES, getParam } from "../services/route";
import { getIsoWeek } from "../services/orders";

import styles from "../styles/Navbar.module.css";
// เช็คการแจ้งเตือนใหม่ทุก 1 นาที
const NOTIFY_POLL_MS = 60 * 1000;
// ต้องตรงกับเวลา animation ของ .sidebar-flyout ใน Navbar.css
const FLYOUT_MS = 170;

// ไอคอนในวงกลมโปรไฟล์ แยกตามบทบาท (role ไม่รู้จัก ใช้รูปคน)
const ROLE_ICONS = {
  superadmin: Crown,
  admin: ShieldCheck,
  sales: Store,
  packer: Package,
};

export default function Navbar({ currentMenu = "overview", onSelectMenu: selectMenu, currentUser, onLogout }) {
  // จอเล็ก: เมนูซ้ายเป็นแผงเลื่อนออกมา เลือกหน้าแล้วปิดเอง
  const [isNavOpen, setIsNavOpen] = useState(false);
  const onSelectMenu = (...args) => {
    setIsNavOpen(false);
    selectMenu(...args);
  };

  // จอคอม: ย่อเมนูซ้ายเก็บได้ จำค่าไว้ในเครื่อง
  const [theme, setTheme] = useState(getTheme);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem("navCollapsed") === "1");
  useEffect(() => {
    localStorage.setItem("navCollapsed", isCollapsed ? "1" : "0");
    document.body.classList.toggle("nav-collapsed", isCollapsed);
    return () => document.body.classList.remove("nav-collapsed");
  }, [isCollapsed]);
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
      if (e.type === "keydown" ? e.key === "Escape" : !e.target.closest?.(`.${styles.sidebarFlyout}, [aria-haspopup='menu']`)) closeFlyout();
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
      ? getParam("type", ORDER_TYPES, ORDER_TYPES[0].id)
      : null;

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
    { id: "packing", label: "Packing", icon: Boxes, children: ORDER_TYPES },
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
      <button
        type="button"
        onClick={toggleNav}
        className={styles.sidebarEdgeToggle}
        title={isCollapsed ? "ขยายเมนู" : "ย่อเมนู"}
        aria-label={isCollapsed ? "ขยายเมนู" : "ย่อเมนู"}
      >
        {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>
      {isNavOpen && <div className={styles.sidebarBackdrop} onClick={() => setIsNavOpen(false)} />}
      <aside
        className={`sidebar-root ${isNavOpen ? styles.sidebarRootOpen : ""}`}
        onClick={handleSidebarClick}
        title={isCollapsed ? "คลิกพื้นที่ว่างเพื่อเปิดเมนู" : "คลิกพื้นที่ว่างเพื่อย่อเมนู"}
      >
        <div>
          {/* ส่วนหัวแบรนด์: โลโก้และชื่อระบบ Spare Part System */}
          <div className={styles.sidebarBrand}>
            <div className={styles.sidebarLogo}>
              SP
            </div>
            <div>
              <h2 className={styles.sidebarBrandTitle}>Spare Part</h2>
              <p className={styles.sidebarBrandSubtitle}>System</p>
            </div>
          </div>

          {/* รายการเมนูทั้ง 5 รายการ */}
          {/* <p className={styles.sidebarSectionLabel}>เมนู</p> */}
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
                      className={`${styles.sidebarNavItem} group ${isActive ? (isSubOpen ? styles.sidebarNavParentActive : styles.sidebarNavItemActive) : ""} ${flyoutOpen && flyout.item.id === item.id ? styles.sidebarNavFlyoutOpen : ""}`}
                      aria-expanded={isSubOpen}
                    >
                      <div className={styles.navbarFlexCol}>
                        <div className={`${styles.sidebarNavIconWrap} ${isActive && !isSubOpen ? styles.sidebarNavIconWrapActive : ""}`}>
                          <Icon className={styles.sidebarNavIcon} />
                        </div>
                        {/* หุบอยู่: แสดงประเภทที่เลือกไว้ใต้ชื่อเมนู */}
                        <div className={styles.sidebarNavLabelStack}>
                          <span>{item.label}</span>
                          {isActive && !isSubOpen && currentSubType && (
                            <span className={styles.sidebarNavSublabel}>
                              {item.children.find((c) => c.id === currentSubType)?.label}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* กาง/หุบแบบค่อยๆ เลื่อน (grid-rows 0fr ↔ 1fr) */}
                    <div className={`${styles.sidebarSubnavWrap} ${isSubOpen ? styles.sidebarSubnavWrapOpen : ""}`} inert={!isSubOpen}>
                      <div className={styles.sidebarSubnav}>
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
                              className={`${styles.sidebarSubnavItem} ${isSubActive ? styles.sidebarSubnavItemActive : ""}`}
                            >
                              <span className={styles.sidebarSubnavDot} />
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
                  className={`${styles.sidebarNavItem} group ${isActive ? styles.sidebarNavItemActive : ""}`}
                >
                  <div className={styles.navbarFlexCol}>
                    <div
                      className={`${styles.sidebarNavIconWrap} ${isActive ? styles.sidebarNavIconWrapActive : ""}`}
                    >
                      <Icon className={styles.sidebarNavIcon} />
                    </div>
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold transition ${
                        isActive
                          ? "bg-[#ffffff] text-[#0C5CA8] font-bold"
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
        <div className={styles.sidebarBottom}>
          <div className={styles.sidebarUserCard}>
            <div className={styles.navbarRelative}>
              <div className={styles.sidebarUserAvatar} title={currentUser?.roleNameTh || ""}>
                {(() => {
                  const RoleIcon = ROLE_ICONS[currentUser?.role] || User;
                  return <RoleIcon className={styles.sidebarUserAvatarIcon} />;
                })()}
              </div>
              <span className={styles.sidebarOnlineDot}></span>
            </div>
            <div className={styles.sidebarUserInfo}>
              <p className={styles.sidebarUserName}>
                {currentUser?.name || "Admin System"}
              </p>
              <p className={styles.sidebarUserRole}>
                {currentUser?.roleNameTh || ""}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {isCollapsed && flyout && (
        <div
          key={flyout.item.id}
          className={`${styles.sidebarFlyout} ${flyout.closing ? styles.sidebarFlyoutClosing : ""}`}
          role="menu"
          style={{ top: flyout.top }}
        >
          <p className={styles.sidebarFlyoutTitle}>{flyout.item.label}</p>
          {flyout.item.children.map((sub) => (
            <button
              key={sub.id}
              type="button"
              role="menuitem"
              className={`${styles.sidebarFlyoutItem} ${currentMenu === flyout.item.id && currentSubType === sub.id ? styles.sidebarFlyoutItemActive : ""}`}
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
        {/* ฝั่งซ้าย: Breadcrumbs & วันที่ปัจจุบัน */}
        <div className={styles.navbarFlexCol}>
          <button type="button" onClick={toggleNav} className={styles.topbarMenuButton} title="เปิดเมนู" aria-label="เปิดเมนู">
            <Menu className={styles.topbarIcon} />
          </button>
          <div className={styles.topbarBreadcrumb}>
            <button
              type="button"
              onClick={() => onSelectMenu("overview")}
              className={styles.topbarBreadcrumbHome}
              title="หน้าหลัก"
              aria-label="หน้าหลัก"
            >
              <Home className={styles.topbarBreadcrumbHomeIcon} />
            </button>
            <span className={styles.topbarBreadcrumbSep}>/</span>
            <span className={styles.topbarBreadcrumbCurrent}>
              {menuList.find((m) => m.id === currentMenu)?.label || "Overview"}
            </span>
            {currentSubType && (
              <>
                <span className={styles.topbarBreadcrumbSep}>/</span>
                <span className={styles.topbarBreadcrumbCurrent}>
                  {ORDER_TYPES.find((t) => t.id === currentSubType)?.label}
                </span>
              </>
            )}
          </div>
        </div>

        {/* ฝั่งขวา: วันที่, แจ้งเตือน, Profile */}
        <div className={styles.topbarRight}>
          <div className={styles.topbarDate}>
            <Calendar className={styles.topbarDateIcon} />
            <span>
              <span className={styles.topbarDateWeek}>W{getIsoWeek(new Date())}</span>
              {" • "}
              {new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })}
            </span>
          </div>

          {/* ปุ่มสลับธีมสว่าง / มืด */}
          <button
            type="button"
            onClick={toggleTheme}
            className={styles.topbarIconButton}
            title={theme === "dark" ? "ธีมสว่าง" : "ธีมมืด"}
            aria-label={theme === "dark" ? "เปลี่ยนเป็นธีมสว่าง" : "เปลี่ยนเป็นธีมมืด"}
          >
            {theme === "dark" ? <Sun className={styles.topbarIcon} /> : <Moon className={styles.topbarIcon} />}
          </button>

          {/* กระดิ่งแจ้งเตือน */}
          <div className={styles.navbarRelative} ref={bellRef}>
            <button
              type="button"
              onClick={() => {
                setIsBellOpen(!isBellOpen);
                setIsOpen(false);
              }}
              className={styles.topbarIconButton}
              title="การแจ้งเตือน"
            >
              <Bell className={styles.topbarIcon} />
              {totalNotify > 0 && (
                <span className={styles.notifyBadge}>{totalNotify > 99 ? "99+" : totalNotify}</span>
              )}
            </button>

            {isBellOpen && (
              <>
                <div className={`${styles.notifyDropdown} animate-in fade-in`}>
                  <div className={`${styles.profileDropdownHeader} ${styles.notifyHeader}`}>
                    <p className={styles.profileDropdownName}>การแจ้งเตือน</p>
                    <button
                      type="button"
                      onClick={() => setIsBellOpen(false)}
                      className={styles.notifyCloseButton}
                      title="ปิด"
                      aria-label="ปิดการแจ้งเตือน"
                    >
                      <X className={styles.notifyCloseIcon} />
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className={styles.notifyEmpty}>ไม่มีการแจ้งเตือนใหม่</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.section}
                        type="button"
                        onClick={() => {
                          setIsBellOpen(false);
                          onSelectMenu("accounts", `?section=${n.section}`);
                        }}
                        className={styles.profileDropdownItem}
                      >
                        <span className={styles.notifyItemLabel}>{n.label}</span>
                        <span className={styles.notifyItemCount}>{n.count}</span>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          <div className={styles.topbarDivider}></div>

          {/* ปุ่มโปรไฟล์ (ไอคอนรูปคน) พร้อม Dropdown */}
          <div className={styles.navbarRelative} ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setIsOpen(!isOpen);
                setIsBellOpen(false);
              }}
              className={styles.profileButton}
              title={currentUser?.name || "บัญชีผู้ใช้"}
            >
              <div className={styles.profileAvatar}>
                <User className={styles.profileAvatarIcon} />
              </div>
              <ChevronDown className={styles.profileMenuIcon} />
            </button>

            {/* เมนู Dropdown */}
            {isOpen && (
              <>
                <div className={`${styles.profileDropdown} animate-in fade-in`}>
                  {/* หัวเมนู: ไอคอนตามบทบาท ชื่อ และตำแหน่ง */}
                  <div className={styles.profileCard}>
                    <div className={styles.profileCardAvatar}>
                      {(() => {
                        const RoleIcon = ROLE_ICONS[currentUser?.role] || User;
                        return <RoleIcon className={styles.profileCardAvatarIcon} />;
                      })()}
                    </div>
                    <div className={styles.profileCardText}>
                      <p className={styles.profileCardName} title={currentUser?.name || ""}>
                        {currentUser?.name || "Admin Staff"}
                      </p>
                      {currentUser?.roleNameTh && (
                        <span className={styles.profileCardRole}>{currentUser.roleNameTh}</span>
                      )}
                    </div>
                  </div>

                  {/* ข้อมูลบัญชี */}
                  <div className={styles.profileDetails}>
                    <div className={styles.profileDetailRow}>
                      <IdCard className={styles.profileDetailIcon} />
                      <span className={`${styles.profileDetailValue} ${styles.profileDetailMono}`}>{currentUser?.id || "-"}</span>
                    </div>
                    {currentUser?.email && (
                      <div className={styles.profileDetailRow} title={currentUser.email}>
                        <Mail className={styles.profileDetailIcon} />
                        <span className={styles.profileDetailValue}>{currentUser.email}</span>
                      </div>
                    )}
                    {getLoginAt() > 0 && (
                      <div className={styles.profileLogin} title="เวลาที่เข้าสู่ระบบ">
                        <span className={styles.profileLoginLabel}>เข้าสู่ระบบเมื่อ</span>
                        <span className={styles.profileLoginChip}>
                          <Calendar className={styles.profileDetailIcon} />
                          {new Date(getLoginAt()).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" })}
                        </span>
                        <span className={styles.profileLoginChip}>
                          <Clock className={styles.profileDetailIcon} />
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
                    className={styles.profileLogoutButton}
                  >
                    <LogOut className={styles.profileLogoutIcon} /> ออกจากระบบ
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
