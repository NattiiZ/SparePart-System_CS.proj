# SP System (Spare Part System)

เว็บสำหรับจัดการงานอะไหล่ (Spare Part) จากไฟล์ Excel: อัปโหลดไฟล์งานประจำสัปดาห์ เปิดดูในเว็บ และอัปเดตสถานะทีละแถว (Pending / In Progress / Done) โดยแก้ลงไฟล์ Excel จริง (สูตร รูป กราฟในไฟล์ไม่หาย) พร้อมระบบบัญชีผู้ใช้แยกตามตำแหน่งงาน

- **เมนูตามฝ่าย:** แอดมิน = ทุกเมนู, ฝ่ายขาย = Overview / Orders / Packing (ดูสถานะ + ทำราคา) / Files, ฝ่ายแพ็ค = Overview / Orders / Packing — ตั้งที่ `ROLE_MENUS` ใน `frontend/src/config.js` และ `FILE_ROLES` / `PACK_ROLES` ใน `backend/app/core/config.py` (ต้องตรงกัน)
- **เมนูในระบบ:** Overview, Orders, Packing, Files, Dashboard, Users — หัวข้อในแต่ละหน้าใช้ชื่อเดียวกับเมนู
- **หน้า Overview:** ฝ่ายแพ็ค/ฝ่ายขายเป็นงานประจำสัปดาห์ (จันทร์-อาทิตย์) นับเป็น SO — ฝ่ายแพ็ค: รอแพ็ค / กำลังแพ็ค / แพ็คแล้ว / ความคืบหน้า, ฝ่ายขาย: รอราคา / รอจัดส่ง (แพ็ค+ยืนยันราคาแล้ว แต่ Status Sent ยังไม่เสร็จ) / ส่งแล้ว / ยังไม่แพ็ค — กำลังแพ็ค รอราคา และรอจัดส่ง รวมงานที่ค้างมาจากสัปดาห์ก่อน / ส่งแล้ว = Status Sent เสร็จ และครบกำหนดหรือแพ็คในสัปดาห์นี้ (ยังไม่มีวันที่ส่งจริงในระบบ) / แอดมินเป็นรายวัน: คำขอใหม่และที่อนุมัติวันนี้ + คำขอที่ยังรออยู่ / กดที่งานแล้วเปิดหน้า Packing หรือ Orders พร้อมค้นหา SO นั้นให้ (`?q=`)
- **ลบไฟล์ (หน้า Files):** ลบได้ทุกไฟล์รวมถึงไฟล์ล่าสุด/ไฟล์สุดท้าย — รายการที่ไฟล์นั้นนำเข้ามาครั้งแรก (`orders` + `order_history`) และการนำเข้า (`imports`, `import_rows`) จะถูกลบไปด้วย (รายการที่อยู่ในใบ packing list ลบไม่ได้)
- **แถบด้านบน:** คำว่า "หน้าหลัก" กดกลับ Overview ได้, กระดิ่งแจ้งเตือน (แอดมินเห็นจำนวนคำขอสร้างบัญชี/รีเซ็ตรหัสผ่านที่รออนุมัติ เช็คทุก 1 นาที กดแล้วไปที่แท็บนั้น) และไอคอนรูปคน (แสดงชื่อ ตำแหน่ง รหัสพนักงาน และปุ่มออกจากระบบ)
- **ตำแหน่งงาน (role):** `superadmin` System Administrator, `admin` Administrator, `sales` Sales Officer, `packer` Packing Officer — ชื่อที่แสดงอยู่ที่ `user_roles.name` แก้ใน DB ได้เลย (แก้ `sql/2_create_tables.sql` ให้ตรงกันด้วย) ส่วนรหัส role ห้ามเปลี่ยน / วงกลมโปรไฟล์ในแถบเมนูซ้ายแสดงไอคอนตามบทบาท: มงกุฎ = superadmin, โล่ = admin, ร้านค้า = sales, กล่อง = packer (role อื่นเป็นรูปคน)
- **บัญชีผู้ใช้:** ล็อกอินด้วยรหัสพนักงาน / ผู้ใช้ส่งคำขอสร้างบัญชีหรือรีเซ็ตรหัสผ่าน → แอดมินอนุมัติ → ได้ลิงก์ตั้งรหัสผ่าน / ชื่อ นามสกุล และอีเมลของบัญชีใหม่และคำขอรีเซ็ตรหัสผ่านต้องเป็นภาษาอังกฤษ (`NAME_PATTERN` ใน `sessions.py` และ `services/api.js` ต้องตรงกัน) / มี `superadmin` ได้คนเดียว เป็นคนเดียวที่สร้าง/จัดการแอดมินคนอื่นได้ ปิดใช้งานหรือเปลี่ยนตำแหน่งงานไม่ได้ และเปลี่ยนรหัสผ่านได้จากเครื่อง server เท่านั้น
- **ข้อความไม่ระบุ superadmin:** ข้อความแจ้งเตือนทุกจุดไม่มีคำว่า superadmin (หน้า Users ยังแสดงตำแหน่งงานและสัญลักษณ์มงกุฎตามเดิม) ลิงก์ตั้งรหัสของ superadmin จะขึ้นเหมือนลิงก์ใช้ไม่ได้
- **รหัสผ่าน:** 8-128 ตัว ต้องมีตัวพิมพ์ใหญ่ ตัวพิมพ์เล็ก ตัวเลข และอักขระพิเศษ ใช้ภาษาอังกฤษเท่านั้น ไม่มีเว้นวรรค (หน้าตั้งรหัสผ่านแสดงเช็คลิสต์ให้ดูขณะพิมพ์) ใช้ตอนตั้งรหัสใหม่เท่านั้น รหัสเดิมยัง login ได้ / ตั้งค่าที่ `PASSWORD_RULES` ใน `sessions.py` และ `set-password.jsx` (ต้องตรงกัน)
- **ใช้งานจริง:** `https://<public-domain>` (ผ่าน Cloudflare Tunnel)

## เทคโนโลยี

| ส่วน | ใช้ |
|---|---|
| Backend | Python 3.14, FastAPI, SQLAlchemy, openpyxl (รันด้วย uvicorn) |
| Frontend | React 19, Vite, CSS ธรรมดา, axios |
| Database | PostgreSQL 19 (DB `sp_system`) |
| เครื่อง server | Windows 11, Cloudflare Tunnel, Scheduled Tasks (autostart / auto-update / backup) |

## โครงสร้างโปรเจกต์

```
SparePart-System/
├── backend/                  API (FastAPI)
│   ├── app/
│   │   ├── main.py           จุดเริ่ม backend: รวม router, สร้างตารางที่ยังไม่มี
│   │   ├── core/             config.py = ค่าตั้งค่าทั้งหมด (อ่านจาก .env + ค่าคงที่ role/limit/เวลา), ตรวจสิทธิ์ล็อกอิน
│   │   ├── database/         เชื่อมต่อ PostgreSQL
│   │   ├── models/           โครงสร้างตาราง (SQLAlchemy)
│   │   ├── schemas/          รูปแบบข้อมูลรับ/ส่งของ API
│   │   ├── routers/          API: auth, admin, files, orders, order_import, packing, storage
│   │   ├── services/         logic หลัก แยกตามเรื่อง
│   │   │   ├── auth/         ล็อกอิน, อนุมัติคำขอ
│   │   │   ├── orders/       อ่าน/นำเข้า/เทียบ/แสดง/ส่งออกออเดอร์
│   │   │   ├── packing/      ไฟล์ Excel ของ Packing List และตารางราคา
│   │   │   └── files/        อ่าน/แก้ Excel, เก็บไฟล์
│   │   ├── create_admin.py       สร้างแอดมิน (ถ้ายังไม่มี superadmin = สร้างเป็น superadmin)
│   │   └── reset_superadmin.py   เปลี่ยนรหัสผ่าน superadmin
│   ├── requirements.txt      package Python
│   └── .env.example          ตัวอย่างไฟล์ตั้งค่า → คัดลอกเป็น .env
├── frontend/                 หน้าเว็บ (React + Vite)
│   ├── index.html            หน้าหลัก (ต้นฉบับ)
│   ├── public/               ไฟล์ที่คัดลอกไปตรงๆ เช่น favicon.svg
│   ├── src/
│   │   ├── App.jsx           เลือกหน้าที่แสดง / ล็อกอิน
│   │   ├── config.js         ค่าตั้งค่าฝั่งหน้าเว็บทั้งหมด (URL API, timeout, จำนวนแถว, เวลา)
│   │   ├── pages/<หน้า>/      1 โฟลเดอร์ต่อหน้า: ไฟล์หน้า + ส่วนย่อย (โค้ดอย่างเดียว)
│   │   │                     (overview, files, orders, packing, dashboard, login, users)
│   │   │                     packing แยกย่อย: station/ (หน้าจอแพ็ก), price/ (หน้าราคา)
│   │   ├── components/       ส่วนที่ใช้ร่วมหลายหน้า (Navbar, Dropdown, ConfirmDialog ...)
│   │   ├── hooks/            React hook ที่ใช้ร่วมกัน
│   │   ├── services/         เรียก backend (api.js) + แปลงข้อมูล order
│   │   ├── utils/            route.js (หน้า/แท็บเก็บใน URL), theme.js
│   │   └── styles/           CSS ทั้งหมด: ไฟล์กลาง (index, tokens, common, theme, dark, reset, filter-bar = แถบค้นหา/ตัวกรองแบบย่อบนจอเล็ก)
│   │                         pages/ = CSS ของแต่ละหน้า, components/ = CSS ของส่วนที่ใช้ร่วม
│   ├── vite.config.js        พอร์ต + proxy /api → backend
│   └── dist/                 ผลจากการ build (สร้างเอง ห้ามแก้ ไม่อยู่ใน git)
├── sql/                      สร้าง DB ใหม่ตั้งแต่ศูนย์
│   ├── 1_create_database_and_users.sql   user sp_admin / sp_app / sp_dev + database + สิทธิ์
│   ├── 2_create_tables.sql               ตารางทั้งหมดแบบล่าสุด (ผู้ใช้, Packing List, นำเข้าออเดอร์) + ตำแหน่งงานตั้งต้น (1 superadmin / 2 admin / 3 sales / 4 packer) + สิทธิ์ (ไม่มี user ไม่มี DROP)
│   └── dev_seed_users.sql                (ชั่วคราว เฉพาะ dev) สร้าง 3 บัญชีหลัก: 22000609 superadmin / 22000619 sales / 22000629 packer
├── uploads/                  ไฟล์ Excel ที่อัปโหลด (backend สร้างให้เอง, ไม่อยู่ใน git)
├── vps/                      สคริปต์ server แบบ VPS Ubuntu: ติดตั้ง, deploy, สำรอง, กู้คืน
├── server/                   สคริปต์เครื่อง server (Windows): autostart, auto-update, backup (ไม่อยู่ใน git)
├── START-Local.bat           เปิดระบบแบบ local (backend 8000 + frontend 3000)
├── STOP-Local.bat            ปิดระบบแบบ local
├── RESTART-Local.bat         รีสตาร์ทระบบแบบ local (ปิดแล้วเปิดใหม่)
└── docs/                     เอกสาร
    ├── vps-server.md                   คู่มือ server แบบ VPS: ติดตั้ง, DB, deploy, สำรอง, กู้คืน
    ├── server-setup-and-migration.md   คู่มือติดตั้ง/ย้ายเครื่อง server แบบละเอียด
    └── fix-db-connection-mtu.md        แก้ปัญหาเชื่อมต่อ DB หลุดเมื่อส่งข้อมูลใหญ่ (MTU / MSS)
```

## ติดตั้งและเริ่มใช้งาน (เครื่องใหม่ แบบ local)

### 1. ติดตั้งโปรแกรม

- [Python 3.14](https://www.python.org/downloads/) (ติ๊ก "Add to PATH")
- [Node.js](https://nodejs.org/) (v26 ขึ้นไป)
- [PostgreSQL 19](https://www.postgresql.org/download/windows/) ติดตั้งที่ path มาตรฐาน `C:\Program Files\PostgreSQL\19`
- [Git](https://git-scm.com/)
- โปรแกรมจัดการ DB (ไม่บังคับ) เช่น HeidiSQL / pgAdmin / DBeaver

### 2. ดึงโค้ด

```powershell
git clone https://github.com/NattiiZ/SparePart-System_CS.proj.git
cd SparePart-System_CS.proj
```

### 3. สร้างฐานข้อมูล

1. เปิด `sql\1_create_database_and_users.sql` แก้ `CHANGE_ME_ADMIN` / `CHANGE_ME_APP` / `CHANGE_ME_DEV` เป็นรหัสผ่านจริง (ห้าม commit รหัสจริง)
2. รันไฟล์ 1 ด้วย user `postgres` ที่ database `postgres`
3. รันไฟล์ 2 ด้วย user `postgres` ที่ database `sp_system`

```powershell
$psql = 'C:\Program Files\PostgreSQL\19\bin\psql.exe'
& $psql -U postgres -h localhost -d postgres  -v ON_ERROR_STOP=1 -f sql\1_create_database_and_users.sql
& $psql -U postgres -h localhost -d sp_system -v ON_ERROR_STOP=1 -f sql\2_create_tables.sql
```

ไฟล์ทั้งสองไม่ลบอะไร: ถ้ามี DB หรือตารางอยู่แล้วจะหยุดเองโดยไม่แก้ข้อมูลเดิม

ถ้ามีไฟล์ backup ข้อมูล (`sp_system_data_*.sql`) และต้องการข้อมูลเดิม ให้รันต่อด้วย `postgres` ที่ `sp_system` แล้วข้ามการสร้างแอดมินในขั้นตอนที่ 4 ได้ — ดู [Backup ฐานข้อมูล](#backup-ฐานข้อมูล)

### 4. ตั้งค่า Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
```

แก้ `backend\.env` (ดูตาราง [ตัวแปรใน .env](#ตัวแปรใน-env)) อย่างน้อย `DATABASE_URL`:

```
DATABASE_URL=postgresql+psycopg://postgres:<รหัสผ่าน>@localhost:5432/sp_system
```

สร้างแอดมินคนแรก (จะเป็น `superadmin` อัตโนมัติ คนต่อไปเป็น `admin`):

```powershell
.venv\Scripts\python -m app.create_admin
cd ..
```

### 5. ตั้งค่า Frontend

```powershell
cd frontend
npm install
cd ..
```

### 6. เปิดระบบ

ดับเบิลคลิก `START-Local.bat` → เปิดหน้าต่าง backend และ frontend แล้วเปิดเว็บ http://localhost:3000 ให้เอง

- ปิดระบบ: `STOP-Local.bat`
- รีสตาร์ท: `RESTART-Local.bat` (ปิดแล้วเปิดใหม่ ไม่กระทบโหมด server)
- ดู API ทั้งหมด: http://127.0.0.1:8000/docs

## โหมดการรัน

| โหมด | เปิดด้วย | Backend | Frontend | ใช้ตอนไหน |
|---|---|---|---|---|
| Local | `START-Local.bat` | `8000` | `3000` (vite dev, แก้โค้ดแล้วเห็นทันที) | พัฒนา / ทดสอบ |
| Server (VPS Ubuntu) | service `sparepart` ([docs/vps-server.md](docs/vps-server.md)) | `8080` | nginx (ไฟล์จาก `frontend/dist`) | server ปัจจุบัน |
| Server (Windows) | `server\START-Server.bat` / scheduled task (ปิด `STOP-Server.bat`, รีสตาร์ท `RESTART-Server.bat`) | `8080` | `5173` (vite build + preview) | ใช้งานจริงผ่าน Cloudflare Tunnel |

สองโหมดใช้คนละพอร์ต รันพร้อมกันบนเครื่องเดียวได้ — การติดตั้งเครื่อง server, Cloudflare Tunnel, autostart, auto-update, backup และการเปิดให้เครื่อง dev ต่อ DB จากภายนอก ดูใน [docs/server-setup-and-migration.md](docs/server-setup-and-migration.md)

## Backup ฐานข้อมูล

> server แบบ VPS: ดูการสำรองและกู้คืนใน [docs/vps-server.md](docs/vps-server.md#สำรองข้อมูล) หัวข้อนี้เป็นของ server แบบ Windows

เครื่อง server รัน `server\backup\backup-db.ps1` อัตโนมัติ (scheduled task ตอน logon) → เก็บไว้ที่ `Desktop\BackupServer\database\`

```
database\
├── db-backups\     sp_system_data_<วันเวลา>.sql — ข้อมูลใน DB เก็บ 30 ไฟล์ล่าสุด
├── uploads\        สำเนาไฟล์ Excel จาก uploads\ ของโปรเจกต์
└── backup.log      ผลการ backup แต่ละครั้ง
```

- **เก็บข้อมูลอย่างเดียว:** INSERT ทุกแถว + ค่า sequence ไม่มี role / ตาราง / สิทธิ์ (โครงสร้างมาจาก `sql\1` และ `sql\2`)
- **ไฟล์ backup ก่อน 2026-12-07 21:01:** ตาราง `user_roles` ยังเป็นโครงสร้างเก่า (`name_en`, `name_th`, `is_active`) ตอนนี้เหลือ `id, role, name` ถ้าจำเป็นต้องกู้จากไฟล์เก่า ให้แก้ 4 บรรทัด `INSERT INTO public.user_roles` เป็น `(id, role, name) VALUES (<id>, '<role>', '<ชื่อไทย>')` ก่อนรัน
- **กู้ข้อมูล:** ปิด backend ก่อน แล้วรันไฟล์ล่าสุดด้วย `postgres` (superuser) ที่ DB `sp_system` (HeidiSQL: เปิดไฟล์ → F9 หรือใช้ psql) — ถ้า DB หรือตารางหายไปด้วย ให้รัน `sql\1` → `sql\2` ก่อน
  ```powershell
  & 'C:\Program Files\PostgreSQL\19\bin\psql.exe' -U postgres -h localhost -d sp_system -v ON_ERROR_STOP=1 -f <ไฟล์ backup>.sql
  ```
- **แทนที่ทั้งตาราง:** ไฟล์จะ `DELETE` ข้อมูลเดิมทุกแถวในทุกตารางที่อยู่ใน backup ก่อน แล้วค่อย INSERT ข้อมูลจาก backup และตั้งค่า sequence กลับ → ตารางจะเหมือนตอน backup ทุกแถว **ข้อมูลที่เพิ่มหรือแก้หลังจาก backup จะหายหมด** ตารางที่ไม่อยู่ใน backup (เช่น `public.log`) ไม่ถูกแตะ
- **ทั้งไฟล์เป็น transaction เดียว:** ถ้า error ตรงไหน จะไม่มีอะไรเปลี่ยนเลย (ข้อมูลเดิมไม่ถูกลบ) ระหว่างรันจะปิดการเช็ค foreign key ไว้ (`SET LOCAL session_replication_role = replica`) แล้วเปิดคืนเองตอนจบ
- **ไฟล์ Excel ใน `uploads\`:** สคริปต์เดียวกัน mirror ไปที่ `Desktop\BackupServer\database\uploads` ทุกครั้งที่รัน (สำเนาตรงกับ `uploads\` ล่าสุด — ไฟล์ที่ถูกลบในระบบจะถูกลบจากสำเนาด้วย) กู้คืนโดยคัดลอกกลับไปที่ `uploads\` ที่ root ของโปรเจกต์
- ไฟล์ backup มีข้อมูลผู้ใช้และ password hash — เก็บเป็นความลับ

## ตัวแปรใน .env

| ตัวแปร | ความหมาย |
|---|---|
| `DATABASE_URL` | ที่อยู่ DB รูปแบบ `postgresql+psycopg://<user>:<pass>@<host>:<port>/sp_system` |
| `FRONTEND_URL` | URL หน้าเว็บ ใช้สร้างลิงก์ตั้งรหัสผ่าน (`START-Local.bat` ตั้งเป็น `http://localhost:3000` ให้เอง) |
| `API_DOCS` | `on` / `off` หน้า `/docs` (ไม่ตั้ง = เปิดเฉพาะเมื่อ `FRONTEND_URL` เป็น localhost) |
| `FILE_STORAGE` | `local` = เก็บไฟล์ใน `uploads` / `remote` = ใช้ไฟล์บน server (เครื่อง dev) |
| `STORAGE_API_KEY` | กุญแจของ endpoint `/storage` — server กับเครื่อง dev ต้องตรงกัน (ว่าง = ปิด endpoint) |
| `REMOTE_STORAGE_URL` | URL ของ API server ใช้เมื่อ `FILE_STORAGE=remote` |

## คำสั่งที่ใช้บ่อย (รันในโฟลเดอร์ `backend`)

```powershell
.venv\Scripts\python -m app.create_admin              # สร้างแอดมิน
.venv\Scripts\python -m app.reset_superadmin          # เปลี่ยนรหัสผ่าน superadmin
```

## การเข้าสู่ระบบ (session)

| | ไม่ติ๊กจดจำ | ติ๊กจดจำ |
|---|---|---|
| ไม่ได้ใช้งานเกิน | 30 นาที → หลุด | 30 นาที → หลุด |
| อายุสูงสุดนับจาก login | 12 ชม. | 7 วัน |
| ปิดแท็บ / เบราว์เซอร์ | หลุด | ยังอยู่ (ถ้ายังไม่เกิน 30 นาที) |

- admin / superadmin ใช้แบบจดจำไม่ได้ (ติ๊กแล้วได้แบบไม่จดจำ)
- นับการใช้งานจากเมาส์ คีย์บอร์ด และการเลื่อนหน้า หลุดทันทีไม่มีเตือน backend ตรวจ idle เองด้วย (`last_seen_at` ใน `user_sessions`) ค่าตั้งอยู่ที่ `backend\app\services\sessions.py` และ `IDLE_MS` ใน `frontend\src\services\api.js` (ต้องตรงกัน)
- หลุดทุกเครื่องของบัญชีนั้นเมื่อ: แอดมินปิดใช้งานบัญชี, เปลี่ยนตำแหน่งงาน (role), ตั้ง/รีเซ็ตรหัสผ่าน — กด Logout หลุดเฉพาะเครื่องนั้น

## ข้อควรรู้

- **จำกัดการ login ผิด:** ผิด 5 ครั้งต่อบัญชี หรือ 30 ครั้งรวมทุกบัญชี จาก IP เดียวกันใน 15 นาที ต้องรอ / ตั้งค่าที่ `LOGIN_*` ใน `core/config.py` นับแยกต่อ worker และเริ่มใหม่เมื่อ restart
- **User ของ DB:** เว็บบน server ใช้ `sp_app` (แก้ได้แค่ข้อมูล) / `sp_admin` ใช้แก้โครงสร้างตาราง / `sp_dev` ใช้จากเครื่อง dev
- **ไฟล์ที่ไม่อยู่ใน git** (ต้องเก็บ/คัดลอกเอง): `backend\.env`, `uploads\`, `server\`
- **สร้างใหม่ได้เอง ลบได้:** `backend\.venv\`, `frontend\node_modules\`, `frontend\dist\`, `__pycache__\`
- **แก้หน้าเว็บ** ที่ `frontend\index.html`, `public\`, `src\` เท่านั้น — อย่าแก้ใน `dist\`
- **แก้โครงสร้างตาราง:** แก้ใน `backend\app\models\` และรันคำสั่งแก้ตารางบน DB จริงด้วย `sp_admin` / `postgres` แล้วอัปเดต `sql\2_create_tables.sql` ให้ตรงด้วย (`sp_dev` แก้ตารางไม่ได้)
- **Connection ของ `sp_dev`:** ใช้ได้สูงสุด 55 (`CONNECTION LIMIT`) และถ้าปล่อยไว้เฉยๆ เกิน 5 นาที (ค้างกลาง transaction เกิน 2 นาที) server จะตัดให้อัตโนมัติ (`idle_session_timeout` / `idle_in_transaction_session_timeout`) กัน connection ค้างจนเต็ม `max_connections` (100) แล้ว server ที่ใช้ `sp_admin` ต่อไม่ได้ — ฝั่ง backend จะต่อใหม่เองด้วย `pool_pre_ping`
- **ปิด backend ตอน dev:** ใช้ `STOP-Local.bat` หรือกดกากบาทปิดหน้าต่าง — อย่า End task แค่ `python.exe` ตัวเดียวใน Task Manager เพราะตัวลูกจะค้าง (ยังถือพอร์ต 8000 และ connection อยู่)
- **มีการเปลี่ยนแปลงระบบ** (โครงสร้าง, ขั้นตอนติดตั้ง, พอร์ต, ตัวแปร .env, สคริปต์) ให้อัปเดต README นี้ไปพร้อมกัน
