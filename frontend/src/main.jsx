// จุดเริ่มของหน้าเว็บ: โหลด CSS กลาง ธีม และ cache แล้ววาดแอป
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './styles/index.css'
import App from './App.jsx'
import './styles/tokens.css'
import './styles/common.css'
import './styles/theme.css'
import './styles/filter-bar.css'
import './styles/dark.css'
import { applyTheme, getTheme } from './utils/theme'
import { hydrateDataCache } from './services/api'
import { HYDRATE_WAIT_MS } from './config'

// ใช้ธีมที่เลือกไว้ก่อนวาดหน้า ทุกหน้า รวมหน้าล็อกอิน (กันจอวาบสว่าง)
applyTheme(getTheme())

// ดึงข้อมูลที่เก็บไว้ในเครื่องก่อนวาดหน้า (รอไม่เกิน 300ms ช้ากว่านั้นก็วาดเลย)
const hydrated = Promise.race([hydrateDataCache().catch(() => {}), new Promise((r) => setTimeout(r, HYDRATE_WAIT_MS))])

hydrated.then(() => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
))
