// โครงหลักของแอป: ตรวจ login, เลือกหน้าตามเมนู, ออกจากระบบอัตโนมัติเมื่อไม่ใช้งาน
import { useEffect, useState } from "react";
import { ServerOff, WifiOff } from "lucide-react";
import "./styles/common.css";

import Navbar from "./components/navbar";
import TypeChooser from "./components/type-chooser";
import OverviewPage from "./pages/overview/overview";
import FilesPage from "./pages/files/files";
import OrdersPage from "./pages/orders/orders";
import PackingPage from "./pages/packing/packing";
import PackingListViewer from "./pages/packing/packing-list-popup";
import DashboardPage from "./pages/dashboard/dashboard";
import LoginPage from "./pages/login/login";
import SetPasswordPage from "./pages/login/set-password";
import UsersPage from "./pages/users/users";
import ShipmentPage from "./pages/shipment/shipment";
import HistoryPage from "./pages/history/history";
import {
  IDLE_MS, getConnectionProblem, getCurrentUser, getLastActivity, getLatestOrderSheet, getOrderSheets, getToken, logout, markActivity
} from "./services/api";
import { ORDER_TYPES, getParam, menuFromPath, menuPath } from "./utils/route";
import { getPageBack } from "./utils/page-back";
import ActionOverlay from "./components/action-overlay";
import { loadAllOrders } from "./services/orders";
import { canOpenMenu } from "./config";

import "./styles/App.css";
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "wheel", "touchstart"];

// depth = เปิดมากี่หน้าในแอป (ปุ่มย้อนกลับจะได้ไม่พาออกจากเว็บ)
const pushPage = (url) => window.history.pushState({ depth: (window.history.state?.depth ?? 0) + 1 }, "", url);

function App() {
  // หน้าตั้งรหัสผ่านจากลิงก์ เปิดได้โดยไม่ต้อง login
  const [isSetPassword, setIsSetPassword] = useState(() => window.location.pathname === "/set-password");

  // null = ยังไม่ได้เข้าสู่ระบบ
  const [currentUser, setCurrentUser] = useState(null);

  // มี token เก่าอยู่ ต้องถาม backend ก่อนว่ายังใช้ได้ไหม
  const [checking, setChecking] = useState(() => Boolean(getToken()));
  const [connectionError, setConnectionError] = useState(false);
  const [notice, setNotice] = useState("");

  // แอนิเมชันเปิดหน้า: app-enter = หลังล็อกอิน (เลื่อนเข้า) / app-refresh = F5 ตอนล็อกอินอยู่ (เฟดอยู่กับที่)
  const [entering, setEntering] = useState(() => (getToken() ? "app-refresh" : ""));
  useEffect(() => {
    if (entering !== "app-enter") return;
    const t = setTimeout(() => setEntering(""), 1200);
    return () => clearTimeout(t);
  }, [entering]);

  // เมนูปัจจุบันที่เลือกอยู่: overview, file, order, packing, dashboard, accounts (อ่านจาก URL)
  const [currentMenu, setCurrentMenu] = useState(menuFromPath);
  // เมนูที่ฝ่ายนี้ไม่มีสิทธิ์ (เช่น พิมพ์ URL เอง) ให้ไป overview
  const menu = canOpenMenu(currentUser?.role, currentMenu) ? currentMenu : "overview";

  // search เช่น "?section=reset" เปิดแท็บย่อยของหน้านั้น
  const [navKey, setNavKey] = useState(0);
  const navigate = (next, search = "") => {
    const path = menuPath(next, currentUser?.role);
    const url = path + search;
    // เข้าตาราง Orders / Packing จากหน้าอื่น: แทรกหน้าเลือกประเภทไว้ในประวัติก่อน กด Back จะได้กลับมาเลือกใหม่
    if (search.startsWith("?type=") && window.location.pathname !== path) {
      pushPage(path);
    }
    if (url !== window.location.pathname + window.location.search) pushPage(url);
    setCurrentMenu(next);
    // เปิดหน้าใหม่ให้อ่านแท็บย่อยจาก URL แม้อยู่หน้าเดิม
    if (search) setNavKey((k) => k + 1);
  };

  // Orders / Packing ที่ยังไม่ได้เลือกประเภท (ไม่มี ?type=) แสดงหน้าเลือกก่อน
  const needsType = (menu === "order" || menu === "packing") && !getParam("type", ORDER_TYPES, null);

  // URL ที่ไม่รู้จักหรือไม่มีสิทธิ์ แก้ให้ตรงกับหน้าที่แสดงจริง
  useEffect(() => {
    const path = menuPath(menu, currentUser?.role);
    if (currentUser && window.location.pathname !== path) {
      window.history.replaceState(window.history.state, "", path + window.location.search);
    }
  }, [currentUser, menu]);

  useEffect(() => {
    // ลบข้อมูลของ login แบบจำลองเดิม
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("currentUser");

    const handleExpired = () => {
      setCurrentUser(null);
      setNotice("Session expired. Please sign in again.");
    };

    // ปุ่ม Back / Forward ของเบราว์เซอร์
    // เพิ่ม navKey ให้หน้าอ่าน query ใหม่ (เช่น /orders?type=spare ↔ ?type=door)
    const handlePopState = () => {
      setCurrentMenu(menuFromPath());
      setNavKey((k) => k + 1);
    };

    window.addEventListener("auth:expired", handleExpired);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("auth:expired", handleExpired);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  // โหลดข้อมูลคำสั่งซื้อทุกหมวด (Spare Part + Door Foam) ล่วงหน้าเบื้องหลังหลังเข้าสู่ระบบ
  // เปิดหน้า Orders / Packing ครั้งแรกจะขึ้นทันที / มีข้อมูลเวอร์ชันนี้แล้วไม่ดึงซ้ำ / หน้าที่โหลดชีตเดียวกันอยู่ใช้คำขอเดียวกัน
  useEffect(() => {
    if (!currentUser) return;
    const run = () => loadAllOrders(getOrderSheets, getLatestOrderSheet).catch(() => {});
    // รอให้หน้าแรกวาดเสร็จก่อน ไม่แย่งงานตอนเปิดเว็บ
    const id = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 1500 }) : setTimeout(run, 500);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : clearTimeout(id));
  }, [currentUser]);

  // ไม่ได้ใช้งานเกิน 30 นาที ออกจากระบบทันทีโดยไม่เตือน (backend ก็ตัด session เองด้วย)
  useEffect(() => {
    if (!currentUser) return;

    markActivity();
    let lastWrite = Date.now();
    let lastPing = Date.now();

    const onActivity = () => {
      const now = Date.now();

      if (now - lastWrite >= 5000) {
        lastWrite = now;
        markActivity();
      }

      // แจ้ง backend ว่ายังใช้งานอยู่ ไม่ถี่กว่า 30 วินาที
      if (now - lastPing >= 30000) {
        lastPing = now;
        getCurrentUser().catch(() => {});
      }
    };

    const timer = setInterval(() => {
      if (Date.now() - getLastActivity() < IDLE_MS) return;

      setCurrentUser(null);
      setNotice(`Signed out after ${IDLE_MS / 60000} minutes of inactivity. Please sign in again.`);
      logout().catch(() => {});
    }, 10000);

    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { capture: true, passive: true }));

    return () => {
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
    };
  }, [currentUser]);

  useEffect(() => {
    if (!checking) return;

    let cancelled = false;

    getCurrentUser()
      .then((user) => {
        if (!cancelled) setCurrentUser(user);
      })
      .catch((err) => {
        // 401 ถูกจัดการใน api.js แล้ว นอกนั้นคือ backend มีปัญหา ให้ลองใหม่ได้
        if (!cancelled && err.response?.status !== 401) setConnectionError(getConnectionProblem(err) || "server");
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [checking]);

  const handleLogin = (user) => {
    setNotice("");
    // เข้าหน้าตาม URL เช่น หมดเวลาแล้ว login ใหม่ก็กลับหน้าเดิม
    setCurrentMenu(menuFromPath());
    setEntering("app-enter");
    setCurrentUser(user);
  };

  // ปุ่มย้อนกลับบนแถบหัว: ไม่มีหน้าก่อนหน้าในแอป (เปิดจากลิงก์ / F5 หน้าแรก) ไป Overview
  const goBack = () => {
    // หน้าแพ็ค/ราคามีตัวจัดการของตัวเอง (บันทึกก่อนออก)
    const pageBack = getPageBack();
    if (pageBack) return pageBack();
    if (window.history.state?.depth > 0) window.history.back();
    else navigate("overview");
  };

  const handleLogout = () => {
    setNotice("");
    setCurrentUser(null);
    // กดออกจากระบบเอง คนถัดไปเริ่มที่หน้าแรก
    window.history.replaceState(null, "", "/");
    setCurrentMenu("overview");
    // ออกจากหน้าเว็บทันที แม้ backend จะไม่ตอบ
    logout().catch(() => {});
  };

  const handleRetry = () => {
    setConnectionError(false);
    setChecking(true);
  };

  if (isSetPassword) {
    return (
      <SetPasswordPage
        onDone={() => {
          window.history.replaceState(null, "", "/");
          setCurrentMenu("overview");
          setIsSetPassword(false);
        }}
      />
    );
  }

  if (checking || connectionError) {
    return (
      <div className="app-center-page">
        {checking ? (
          <p className="app-checking-text">Checking sign-in...</p>
        ) : (
          <div role="alert" className="app-notice-card">
            {/* offline = เน็ตฝั่งผู้ใช้ / server = หน้าเว็บติดต่อได้แต่ backend ไม่พร้อม */}
            {connectionError === "offline" ? (
              <WifiOff className="app-notice-icon" />
            ) : (
              <ServerOff className="app-notice-icon" />
            )}
            <h1 className="app-notice-title">
              {connectionError === "offline" ? "No Internet Connection" : "Can't Connect to Server"}
            </h1>
            <p className="app-notice-text">
              {connectionError === "offline"
                ? "Please check your network connection and try again."
                : "Try again, or contact an admin."}
            </p>            <button
              type="button"
              onClick={handleRetry}
              className="app-notice-button"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    );
  }

  // หากยังไม่ได้เข้าสู่ระบบ ให้แสดงหน้าต่างล็อกอินธีม Haier Blue
  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} notice={notice} />;
  }

  return (
    <div className={`app-shell ${entering}`}>
      {/* แถบเมนูด้านข้าง (5 เมนู) และ Top Bar */}
      <Navbar
        currentMenu={menu}
        onSelectMenu={navigate}
        onBack={goBack}
        currentUser={currentUser}
        onLogout={handleLogout}
      />
      <ActionOverlay />

      {/* เนื้อหาหน้าเว็บ ขยับหลบเมนูซ้าย ml-[200px] ตามขนาดเมนูใหม่ */}
      <main key={`${menu}-${navKey}`} className="app-page-area app-page">
        {menu === "overview" && (
          <OverviewPage onNavigate={navigate} currentUser={currentUser} />
        )}
        {needsType && <TypeChooser menu={menu} onNavigate={navigate} />}
        {menu === "order" && !needsType && <OrdersPage currentUser={currentUser} onNavigate={navigate} />}
        {menu === "packing" && !needsType && <PackingPage currentUser={currentUser} onNavigate={navigate} />}
        {menu === "file" && <FilesPage />}
        {menu === "shipment" && <ShipmentPage currentUser={currentUser} onNavigate={navigate} />}
        {menu === "dashboard" && <DashboardPage />}
        {menu === "history" && <HistoryPage />}
        {menu === "accounts" && <UsersPage currentUser={currentUser} />}
      </main>

      {/* popup ใบ Packing List เรียกได้จากทุกหน้า */}
      <PackingListViewer />
    </div>
  );
}

export default App;
