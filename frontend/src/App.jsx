import { useEffect, useState } from "react";
import { ServerOff, WifiOff } from "lucide-react";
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
  IDLE_MS, getConnectionProblem, getCurrentUser, getLastActivity, getToken, isAdminRole, logout, markActivity
} from "./services/api";
import { MENU_PATHS, menuFromPath } from "./services/route";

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

  // เมนูปัจจุบันที่เลือกอยู่: overview, file, order, packing, dashboard, accounts (อ่านจาก URL)
  const [currentMenu, setCurrentMenu] = useState(menuFromPath);
  // ไม่ใช่แอดมินเข้า /users ไม่ได้ ให้ไป overview
  const menu = currentMenu === "accounts" && !isAdminRole(currentUser?.role) ? "overview" : currentMenu;

  // search เช่น "?section=reset" เปิดแท็บย่อยของหน้านั้น
  const [navKey, setNavKey] = useState(0);
  const navigate = (next, search = "") => {
    const url = MENU_PATHS[next] + search;
    if (url !== window.location.pathname + window.location.search) window.history.pushState(null, "", url);
    setCurrentMenu(next);
    // เปิดหน้าใหม่ให้อ่านแท็บย่อยจาก URL แม้อยู่หน้าเดิม
    if (search) setNavKey((k) => k + 1);
  };

  // URL ที่ไม่รู้จักหรือไม่มีสิทธิ์ แก้ให้ตรงกับหน้าที่แสดงจริง
  useEffect(() => {
    if (currentUser && window.location.pathname !== MENU_PATHS[menu]) {
      window.history.replaceState(null, "", MENU_PATHS[menu]);
    }
  }, [currentUser, menu]);

  useEffect(() => {
    // ลบข้อมูลของ login แบบจำลองเดิม
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("currentUser");

    const handleExpired = () => {
      setCurrentUser(null);
      setNotice("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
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
      setNotice(`ไม่มีการใช้งานเกิน ${IDLE_MS / 60000} นาที กรุณาเข้าสู่ระบบใหม่`);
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
    setCurrentUser(user);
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-sm text-slate-600">
        {checking ? (
          <p>กำลังตรวจสอบการเข้าสู่ระบบ...</p>
        ) : (
          <div role="alert" className="w-full max-w-sm p-6 text-center bg-white border border-slate-200 shadow-sm rounded-xl">
            {/* offline = เน็ตฝั่งผู้ใช้ / server = หน้าเว็บติดต่อได้แต่ backend ไม่พร้อม */}
            {connectionError === "offline" ? (
              <WifiOff className="w-8 h-8 mx-auto mb-3 text-slate-400" />
            ) : (
              <ServerOff className="w-8 h-8 mx-auto mb-3 text-slate-400" />
            )}
            <h1 className="text-base font-bold text-slate-800">
              {connectionError === "offline" ? "ไม่มีการเชื่อมต่ออินเทอร์เน็ต" : "ไม่สามารถเชื่อมต่อระบบได้"}
            </h1>
            <p className="mt-1 text-slate-500">
              {connectionError === "offline"
                ? "กรุณาตรวจสอบเครือข่ายของคุณ แล้วลองใหม่อีกครั้ง"
                : "กรุณาลองใหม่อีกครั้ง หรือติดต่อ Admin"}
            </p>            <button
              type="button"
              onClick={handleRetry}
              className="w-full px-4 py-2 mt-5 bg-[#0C5CA8] hover:bg-[#0a4d8c] text-[#ffffff] font-bold rounded-lg cursor-pointer"
            >
              ลองใหม่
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
    <div className={`min-h-screen bg-[#f4f6fa] font-sans text-slate-800 ${entering ? "app-enter" : ""}`}>
      {/* แถบเมนูด้านข้าง (5 เมนู) และ Top Bar */}
      <Navbar
        currentMenu={menu}
        onSelectMenu={navigate}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* เนื้อหาหน้าเว็บ ขยับหลบเมนูซ้าย ml-[200px] ตามขนาดเมนูใหม่ */}
      <main key={`${menu}-${navKey}`} className="app-page lg:ml-[200px] min-h-[calc(100vh-64px)]">
        {menu === "overview" && (
          <OverviewPage onNavigate={navigate} currentUser={currentUser} />
        )}
        {menu === "file" && <FileManager />}
        {menu === "order" && <OrderPage />}
        {menu === "packing" && <PackingPage currentUser={currentUser} />}
        {menu === "dashboard" && <DashboardPage onNavigate={navigate} />}
        {menu === "accounts" && <UserManagementPage currentUser={currentUser} />}
      </main>
    </div>
  );
}

export default App;
