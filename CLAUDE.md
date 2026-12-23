# SP System (Spare Part System)

เว็บจัดการงานอะไหล่จากไฟล์ Excel. Backend FastAPI + SQLAlchemy + openpyxl (Python 3.14), Frontend React 19 + Vite + CSS ธรรมดา (ไม่ใช้ Tailwind), DB PostgreSQL (`sp_system`).

## ประหยัด token (สำคัญ)

- **ห้ามอ่าน `README.md` ทั้งไฟล์** (~25KB). ใช้ `grep -n '^#' README.md` แล้วอ่านเฉพาะหัวข้อที่ต้องใช้ด้วย offset/limit. แผนที่โครงสร้างอยู่ด้านล่างแล้ว.
- **ห้ามสำรวจ/อ่าน/grep:** `frontend/node_modules`, `frontend/dist`, `backend/.venv`, `__pycache__`, `uploads/`, `server/`, `.claude/worktrees`, `package-lock.json`.
- ค้นหาก่อนอ่าน: Grep/Glob หา symbol แล้วอ่านเฉพาะช่วงบรรทัด. ไฟล์ CSS ใน `frontend/src/styles/pages/` แยกตามหน้า อ่านเฉพาะไฟล์ของหน้านั้น (หน้าใหญ่แยกเป็นโฟลเดอร์ เช่น `pages/orders/01-...css` อ่านเฉพาะส่วนที่ต้องใช้).
- ไม่ต้องรัน build/lint เต็มถ้าแก้นิดเดียว. ไม่ต้องอ่านไฟล์ซ้ำหลัง Edit.
- งานค้นหากว้าง (หา usage ทั้งโปรเจค) ใช้ subagent Explore แทนอ่านเอง.

## แผนที่โค้ด

```
backend/app/
  main.py            จุดเริ่ม, รวม router
  core/config.py     ค่าตั้งค่า + ROLE ต่างๆ (FILE_ROLES, PACK_ROLES)   core/auth.py  ตรวจสิทธิ์
  models/ schemas/   ตาราง SQLAlchemy / รูปแบบ API
  routers/           auth admin files orders order_import packing storage
  services/
    auth/            registration.py sessions.py (PASSWORD_RULES, idle)
    orders/          columns (คอลัมน์ไฟล์ order ที่เดียว) reader importer diff view export
    packing/         lines list_export list_layout (+ ราคา)
    files/           excel.py storage.py
frontend/src/
  App.jsx  config.js (ROLE_MENUS, URL, timeout)   services/api.js (IDLE_MS)
  pages/<overview|orders|packing|files|dashboard|users|login|shipment>/
    packing/station/ = หน้าจอแพ็ค, packing/price/ = ราคา
  components/        Navbar Dropdown ConfirmDialog Pager ... (ใช้ร่วม)
  hooks/ utils/ (route.js เก็บหน้า/แท็บใน URL)
  styles/            tokens common theme dark + pages/ + components/
vps/                 สคริปต์ server Ubuntu (ติดตั้ง deploy สำรอง กู้คืน) คู่มือ docs/vps-server.md
sql/                 1_create_database_and_users, 2_create_tables (โครงทั้งหมด)
```

## กฎที่ต้องรักษาให้ตรงกัน (แก้ที่หนึ่ง ต้องแก้อีกที่)

- เมนูตาม role: `ROLE_MENUS` (`frontend/src/config.js`) ↔ `FILE_ROLES`/`PACK_ROLES` (`backend/app/core/config.py`)
- กฎรหัสผ่าน: `PASSWORD_RULES` (`services/auth/sessions.py`) ↔ `pages/login/set-password.jsx`
- Idle timeout: `services/auth/sessions.py` ↔ `IDLE_MS` ใน `frontend/src/services/api.js`
- แก้โครง DB: แก้ `backend/app/models/` + อัปเดต `sql/2_create_tables.sql` (รัน ALTER ด้วย `sp_admin`/`postgres` ไม่ใช่ `sp_dev`)
- เปลี่ยนชื่อ role แก้ใน `user_roles.name` + `sql/2_create_tables.sql`; ห้ามเปลี่ยนรหัส role (superadmin/admin/sales/packer)
- เปลี่ยนโครงสร้าง/พอร์ต/.env/สคริปต์ → อัปเดต README ด้วย
- แก้หน้าเว็บที่ `frontend/src` เท่านั้น ห้ามแก้ `dist/`
- CSS: ไฟล์ `.css` ธรรมดา (ไม่ใช้ CSS Modules) อยู่ใน `styles/pages/` หรือ `styles/components/` แยกจาก `pages/` ใน JSX เขียน `className="orders-row"` และ `import` ไฟล์ CSS นั้นตรงๆ. **ชื่อ class ขึ้นต้นด้วยชื่อไฟล์ CSS** (`orders.css` -> `orders-...`, `confirm-dialog.css` -> `confirm-dialog-...`) ค้นชื่อ class ด้วย grep ได้ทันที. ไฟล์ที่ยาวเกิน ~1000 บรรทัดแยกเป็นโฟลเดอร์ชื่อเดียวกัน (`orders.css` มีแต่ `@import "./orders/NN-ชื่อส่วน.css"` ตามลำดับ) class ในทุกส่วนยังขึ้นต้นด้วยชื่อหน้า (`orders-`). **ลำดับ `@import` = ลำดับ cascade ห้ามสลับหรือย้าย rule ข้ามส่วนโดยไม่ตรวจหน้าตา**. class ที่ใช้ร่วมหลายหน้าอยู่ใน `styles/common.css` เท่านั้น. ห้ามตั้งชื่อ class ซ้ำกันข้ามไฟล์ (CSS เป็น global)

## รัน/ทดสอบ (Windows)

- เปิด local: `START-Local.bat` (backend 8000, frontend 3000) / ปิด `STOP-Local.bat` / `RESTART-Local.bat`
- API docs: http://127.0.0.1:8000/docs
- Frontend: `cd frontend && npm run dev | build | lint`
- Backend (ในโฟลเดอร์ `backend`): `.venv\Scripts\python -m app.create_admin`, `-m app.reset_superadmin`
- ปิด backend ด้วย `STOP-Local.bat` เท่านั้น อย่า kill แค่ `python.exe`
- ไม่มี test suite ในโปรเจค.

## Git

- branch หลัก `main`; ทำงานบน branch แยก (`update/...`) แล้วเปิด PR → CI `Conflict Check` ต้องผ่าน
- `.env`, `uploads/`, `server/`, `docs/order-import/test-files/` ไม่อยู่ใน git
- รูปแบบ commit: ข้อความสั้นภาษาอังกฤษ (เช่น `Center Department dropdown and header in users list`)

## ข้อควรระวังด้านผลิตภัณฑ์

- ข้อความใน UI ห้ามมีคำว่า superadmin (ยกเว้นหน้า Users)
- ไม่ใส่ชื่อบริษัทใน UI
