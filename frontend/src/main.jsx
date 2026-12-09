import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './index.css'
import App from './App.jsx'
import MonitorPage from './pages/MonitorPage.jsx'
import './styles/tokens.css'
import './styles/common.css'
import './styles/theme.css'
import './styles/dark.css'
import { applyTheme, getTheme } from './services/theme'

// ใช้ธีมที่เลือกไว้ก่อนวาดหน้า ทุกหน้า รวมหน้าล็อกอิน (กันจอวาบสว่าง)
applyTheme(getTheme())

// /monitor = หน้าจอแสดงผลแยกจากระบบหลัก ไม่ผ่านการเข้าสู่ระบบ / session ของผู้ใช้เลย
const isMonitor = window.location.pathname === '/monitor'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isMonitor ? <MonitorPage /> : <App />}
  </StrictMode>,
)