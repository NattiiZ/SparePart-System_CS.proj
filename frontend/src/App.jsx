import React, { useState } from "react";
import "./App.css";

import Navbar from "./pages/Navbar";
import OverviewPage from "./pages/OverviewPage";
import FileManager from "./pages/fileManager";
import OrderPage from "./pages/OrderPage";
import PackingPage from "./pages/PackingPage";
import DashboardPage from "./pages/DashboardPage";
import LoginPage from "./pages/LoginPage";

function App() {
  // สถานะการเข้าสู่ระบบ (บันทึกลงใน localStorage เพื่อให้จำการล็อกอินได้)
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return localStorage.getItem("isLoggedIn") === "true";
  });

  const [currentUser, setCurrentUser] = useState(() => {
    const saved = localStorage.getItem("currentUser");
    return saved
      ? JSON.parse(saved)
      : { name: "Admin System", role: "admin", username: "admin" };
  });

  // เมนูปัจจุบันที่เลือกอยู่: overview, file, order, packing, dashboard
  const [currentMenu, setCurrentMenu] = useState("overview");

  const handleLogin = (userData) => {
    setIsLoggedIn(true);
    setCurrentUser(userData);
    localStorage.setItem("isLoggedIn", "true");
    localStorage.setItem("currentUser", JSON.stringify(userData));
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    localStorage.removeItem("isLoggedIn");
  };

  // หากยังไม่ได้เข้าสู่ระบบ ให้แสดงหน้าต่างล็อกอินธีม Emerald
  if (!isLoggedIn) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen bg-slate-50/70 font-sans text-slate-800">
      {/* แถบเมนูด้านข้าง (5 เมนู) และ Top Bar */}
      <Navbar
        currentMenu={currentMenu}
        onSelectMenu={setCurrentMenu}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* เนื้อหาหน้าเว็บ ขยับหลบเมนูซ้าย ml-[200px] ตามขนาดเมนูใหม่ */}
      <main className="ml-[200px] min-h-[calc(100vh-64px)]">
        {currentMenu === "overview" && (
          <OverviewPage onNavigate={setCurrentMenu} />
        )}
        {currentMenu === "file" && <FileManager />}
        {currentMenu === "order" && <OrderPage />}
        {currentMenu === "packing" && <PackingPage />}
        {currentMenu === "dashboard" && <DashboardPage />}
      </main>
    </div>
  );
}

export default App;
