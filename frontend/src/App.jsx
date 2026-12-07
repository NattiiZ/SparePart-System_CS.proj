import { useEffect, useState } from "react";
import "./styles/common.css";

import Navbar from "./pages/Navbar";
import OverviewPage from "./pages/OverviewPage";
import FileManager from "./pages/fileManager";
import OrderPage from "./pages/OrderPage";
import PackingPage from "./pages/PackingPage";
import DashboardPage from "./pages/DashboardPage";
import LoginPage from "./pages/LoginPage";
import SetPasswordPage from "./pages/SetPasswordPage";
import UserManagementPage from "./pages/UserManagementPage";
import {
  IDLE_MS, getCurrentUser, getLastActivity, getToken, isAdminRole, logout, markActivity
} from "./services/api";

const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "wheel", "touchstart"];

function App() {
  // หน้าตั้งรหัสผ่านจากลิงก์ เปิดได้โดยไม่ต้อง login
  const [isSetPassword, setIsSetPassword] = useState(() => window.location.pathname === "/set-password");

  // null = ยังไม่ได้เข้าสู่ระบบ
  const [currentUser, setCurrentUser] = useState(null);

  // มี token เก่าอยู่ ต้องถาม backend ก่อนว่ายังใช้ได้ไหม
  const [checking, setChecking] = useState(() => Boolean(getToken()));
  const [connectionError, setConnectionError] = useState(false);
  const [notice, setNotice] = useState("");

  // เล่นแอนิเมชันเปิดหน้าครั้งแรกหลังล็อกอิน
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    if (!currentUser) {
      setEntering(true);
      return;
    }
    const t = setTimeout(() => setEntering(false), 1200);
    return () => clearTimeout(t);
  }, [currentUser]);

  // เมนูปัจจุบันที่เลือกอยู่: overview, file, order, packing, dashboard
  const [currentMenu, setCurrentMenu] = useState("overview");

  useEffect(() => {
    // ลบข้อมูลของ login แบบจำลองเดิม
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("currentUser");

    const handleExpired = () => {
      setCurrentUser(null);
      setNotice("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
    };

    window.addEventListener("auth:expired", handleExpired);
    return () => window.removeEventListener("auth:expired", handleExpired);
  }, []);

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
      setNotice("ออกจากระบบอัตโนมัติ เนื่องจากไม่มีการใช้งานเกิน 30 นาที กรุณาเข้าสู่ระบบอีกครั้ง");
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
        if (!cancelled && err.response?.status !== 401) setConnectionError(true);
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
    setCurrentMenu("overview");
    setCurrentUser(user);
  };

  const handleLogout = () => {
    setNotice("");
    setCurrentUser(null);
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
          setIsSetPassword(false);
        }}
      />
    );
  }

  if (checking || connectionError) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 text-sm text-slate-600">
        {checking ? (
          <p>กำลังตรวจสอบการเข้าสู่ระบบ...</p>
        ) : (
          <>
            <p>เชื่อมต่อเซิร์ฟเวอร์ไม่ได้</p>
            <button
              type="button"
              onClick={handleRetry}
              className="px-4 py-2 bg-[#0C5CA8] hover:bg-[#0a4d8c] text-white font-bold rounded-xl cursor-pointer"
            >
              ลองใหม่
            </button>
          </>
        )}
      </div>
    );
  }

  // หากยังไม่ได้เข้าสู่ระบบ ให้แสดงหน้าต่างล็อกอินธีม Haier Blue
  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} notice={notice} />;
  }

  return (
    <div className={`min-h-screen bg-[#f4f6fa] font-sans text-slate-800 ${entering ? "app-enter" : ""}`}>
      {/* แถบเมนูด้านข้าง (5 เมนู) และ Top Bar */}
      <Navbar
        currentMenu={currentMenu}
        onSelectMenu={setCurrentMenu}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* เนื้อหาหน้าเว็บ ขยับหลบเมนูซ้าย ml-[200px] ตามขนาดเมนูใหม่ */}
      <main key={currentMenu} className="app-page ml-[200px] min-h-[calc(100vh-64px)]">
        {currentMenu === "overview" && (
          <OverviewPage onNavigate={setCurrentMenu} />
        )}
        {currentMenu === "file" && <FileManager />}
        {currentMenu === "order" && <OrderPage />}
        {currentMenu === "packing" && <PackingPage />}
        {currentMenu === "dashboard" && <DashboardPage />}
        {currentMenu === "accounts" && isAdminRole(currentUser.role) && <UserManagementPage currentUser={currentUser} />}
      </main>
    </div>
  );
}

export default App;
