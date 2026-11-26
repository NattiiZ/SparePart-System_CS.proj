import React, { useState } from "react";
import "./styles/common.css";

import Navbar from "./pages/Navbar";
import OverviewPage from "./pages/OverviewPage";
import FileManager from "./pages/fileManager";
import OrderPage from "./pages/OrderPage";
import PackingPage from "./pages/PackingPage";
import DashboardPage from "./pages/DashboardPage";

function App() {
  // เมนูปัจจุบันที่เลือกอยู่: overview, file, order, packing, dashboard
  const [currentMenu, setCurrentMenu] = useState("overview");

  return (
    <div className="min-h-screen bg-slate-50/70 font-sans text-slate-800">
      {/* แถบเมนูด้านข้าง (5 เมนู) และ Top Bar */}
      <Navbar
        currentMenu={currentMenu}
        onSelectMenu={setCurrentMenu}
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
