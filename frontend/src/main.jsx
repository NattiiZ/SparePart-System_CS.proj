import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './index.css'
import App from './App.jsx'
import MonitorPage from './pages/MonitorPage.jsx'
import './styles/common.css'
import './styles/theme.css'

// /monitor = หน้าจอแสดงผลแยกจากระบบหลัก ไม่ผ่านการเข้าสู่ระบบ / session ของผู้ใช้เลย
const isMonitor = window.location.pathname === '/monitor'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isMonitor ? <MonitorPage /> : <App />}
  </StrictMode>,
)