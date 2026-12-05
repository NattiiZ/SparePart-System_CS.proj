# พร้อมท์: ย้าย SP System ไปรันบน Server เครื่องใหม่ (Windows)

> คัดลอกทั้งไฟล์นี้ไปให้ Claude Code บนเครื่องใหม่ แล้วบอกว่า "ช่วยเช็คและตั้งค่าตามนี้ทีละข้อ รายงานผลแต่ละข้อว่า OK / ต้องแก้"
> ห้ามใส่รหัสผ่าน / token จริงลงในไฟล์นี้หรือใน git

---

## สรุปการตั้งค่าของเครื่องเดิม (ต้นแบบ)

| ส่วน | ค่าบนเครื่องเดิม |
|---|---|
| OS | Windows 11 Pro |
| Python | 3.14.x, venv อยู่ที่ `backend\.venv` |
| Node.js | v26.x (frontend ใช้ Vite + React + Tailwind) |
| Git | 2.56 (auto-update ใช้ `git pull` จาก `origin/main`) |
| PostgreSQL | 19 ที่ `C:\Program Files\PostgreSQL\19`, service `postgresql-x64-19` (Automatic) |
| Backend | uvicorn `127.0.0.1:8080` (ไม่เปิดออกนอกเครื่อง) |
| Frontend | `vite build` + `vite preview` พอร์ต `5173` (strictPort) proxy `/api` → `127.0.0.1:8080` |
| พอร์ตใน `vite.config.js` | อ่านจาก env `SP_FRONTEND_PORT` / `SP_BACKEND_PORT` (ไม่ตั้ง = 5173 / 8080) — `server\core\run-frontend.bat` ตั้ง 5173 / 8080 ให้เอง |
| โหมด local (`START-Local.bat`) | backend `8000` + frontend `3000` — คนละพอร์ตกับ server จึงรันพร้อมกันบนเครื่องเดียวได้ ปิดด้วย `STOP-Local.bat` (ไม่แตะ server) |
| Public URL | `https://sp-system.natt-server.online` ผ่าน Cloudflare Tunnel |
| Cloudflared | `C:\Program Files (x86)\cloudflared\cloudflared.exe`, service `Cloudflared` (Automatic), token อยู่ที่ `C:\ProgramData\cloudflared\token` |
| สคริปต์ server | โฟลเดอร์ `server\` (ไม่อยู่ใน git — ต้องคัดลอกจาก backup เอง) |
| Scheduled tasks | `SP Tracking Server` (SYSTEM, ซ่อน), `SP Tracking Dev On Logon` (เปิดหน้าต่างตอน logon), งาน backup DB |
| ไฟล์ที่ไม่อยู่ใน git | `backend\.env`, `backend\uploads\`, `server\`, `START-Server.lnk` |
| Backup DB | `server\backup\backup-db.ps1` → `Desktop\BackupServer\database\backup\*.sql` (เก็บ 30 ไฟล์ล่าสุด) |

---

## ขั้นตอนที่ 1 — ติดตั้งโปรแกรม แล้วเช็คเวอร์ชัน

```powershell
python --version      # ควร 3.14.x (อย่างน้อยต้องตรง major.minor กับเครื่องเดิมเพื่อลดปัญหา wheel)
node -v               # ควร v26.x
npm -v
git --version
cloudflared --version
Get-Service postgres*   # ต้องมี และ Status = Running, StartType = Automatic
Get-ChildItem 'C:\Program Files\PostgreSQL'   # backup-db.ps1 หา pg_dump จากที่นี่ ต้องติดตั้งที่ path มาตรฐาน
```

- [ ] ติดตั้ง Python ให้ติ๊ก "Add to PATH"
- [ ] ติดตั้ง PostgreSQL **เวอร์ชันเดียวกันหรือใหม่กว่า** เครื่องเดิม (19) — ถ้าเก่ากว่า restore dump อาจพัง
- [ ] ติดตั้ง Git และตั้ง login GitHub ให้ `git fetch` ได้แบบไม่ถามรหัส (auto-update รันเป็น SYSTEM ด้วย → ถ้า repo private ต้องใช้ credential ที่ SYSTEM อ่านได้ หรือ deploy key / PAT ใน remote URL)

## ขั้นตอนที่ 2 — เอาโค้ดลงเครื่อง

```powershell
git clone https://github.com/NattiiZ/<repo>.git C:\Users\<user>\Desktop\Startup_CS-Proj
```
- [ ] คัดลอกจาก backup มาใส่: `server\` ทั้งโฟลเดอร์, `backend\.env`, `backend\uploads\` (ไฟล์ Excel ที่อัปโหลดไว้)
- [ ] เช็คว่า `git status` สะอาด และอยู่ branch `main` (auto-update จะ pull เฉพาะตอนอยู่ main — ถ้าอยู่ branch อื่น server จะไม่อัปเดตเลย และพอ restart ก็จะรันโค้ดของ branch นั้น)
- [ ] ห้ามแก้โค้ดในโฟลเดอร์นี้บนเครื่อง server — ไปแก้บนเครื่อง dev แล้ว merge เข้า main (ดู "ภาคผนวก — เครื่อง dev")

## ขั้นตอนที่ 3 — ฐานข้อมูล

- [ ] สร้าง database + user ให้ตรงกับ `DATABASE_URL` ใน `.env` (หรือแก้ `.env` ให้ตรงกับที่สร้างใหม่)
- [ ] restore จากไฟล์ dump ล่าสุด (`*.sql` ที่ได้จาก backup-db.ps1 เป็น plain SQL มี `--clean --if-exists`):
  ```powershell
  & 'C:\Program Files\PostgreSQL\19\bin\psql.exe' -U postgres -d <database_name> -f <ไฟล์ backup>.sql
  ```
- [ ] เช็คว่ามีตารางและข้อมูลครบ เช่น `SELECT count(*) FROM users;`
- [ ] (ถ้าเป็น DB ใหม่เปล่า) รัน `backend\sql\001...008` ตามลำดับ แล้ว `python -m app.create_admin`
- [ ] PostgreSQL ให้ฟังแค่ `localhost` (ไม่ต้องเปิดพอร์ต 5432 ใน firewall)

## ขั้นตอนที่ 4 — Backend

```powershell
cd backend
python -m venv .venv          # ต้องชื่อ .venv (สคริปต์ server ใช้ path นี้)
.\.venv\Scripts\python -m pip install -r requirements.txt
```
- [ ] เช็ค `backend\.env` มีครบ:
  - `DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/dbname`
  - `FRONTEND_URL=https://sp-system.natt-server.online` (ใช้สร้างลิงก์ตั้งรหัสผ่าน)
  - `AUTH_ENABLED=true`
  - `FILE_STORAGE=local` (บน server ต้องเป็น local)
  - `STORAGE_API_KEY=` ค่าเดิม (ถ้าเปลี่ยน ต้องไปแก้ `.env` ของเครื่อง dev ทุกเครื่องให้ตรง)
- [ ] ทดสอบ: `.\.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8080` แล้วเปิด `http://127.0.0.1:8080/status`

## ขั้นตอนที่ 5 — Frontend

```powershell
cd frontend
npm ci
node node_modules\vite\bin\vite.js build
```
- [ ] build ผ่าน, เปิด `http://localhost:5173` ได้หลังรัน preview
- [ ] ถ้าเปลี่ยนโดเมน ต้องแก้ `allowedHosts` ใน `frontend/vite.config.js`
- [ ] CORS ใน `backend/app/main.py` อนุญาตแค่ `http://localhost:5173` — ใช้ได้เพราะเรียกผ่าน proxy `/api` (same-origin) ไม่ต้องแก้ ถ้าไม่เปลี่ยนวิธีเรียก API

## ขั้นตอนที่ 6 — Cloudflare Tunnel

- [ ] **ปิด tunnel/service บนเครื่องเดิมก่อน** (`sc stop Cloudflared` + ตั้ง Disabled) ไม่งั้นสองเครื่องจะแย่งกันรับ traffic
- [ ] ติดตั้ง cloudflared บนเครื่องใหม่ แล้วติดตั้ง service ด้วย token เดิม (จาก Cloudflare Zero Trust → Tunnels → tunnel เดิม → Install connector):
  ```powershell
  cloudflared service install <TOKEN>
  ```
  หรือแบบเดิมคือใช้ `--token-file C:\ProgramData\cloudflared\token`
- [ ] เช็คใน Cloudflare dashboard ว่า Public Hostname `sp-system.natt-server.online` ชี้ไป `http://localhost:5173`
- [ ] `Get-Service Cloudflared` = Running / Automatic, connector ขึ้นสถานะ Healthy

## ขั้นตอนที่ 7 — Autostart / Auto-update / Backup

```powershell
# รันเป็น Administrator
powershell -ExecutionPolicy Bypass -File server\install\install-autostart.ps1
powershell -ExecutionPolicy Bypass -File server\install\install-backup-task.ps1
Get-ScheduledTask -TaskName 'SP Tracking*'
```
- [ ] ต้องเห็น `SP Tracking Server` และ `SP Tracking Dev On Logon` (บนเครื่องเดิมตอนนี้มีแค่ตัว Logon — เช็คว่าตั้งใจหรือไม่)
- [ ] เช็ค path ในสคริปต์ถ้าโฟลเดอร์โปรเจกต์หรือชื่อ user ต่างจากเดิม (`backup-db.ps1` เขียนไป `Desktop\BackupServer\...` ของ user ที่รัน — ถ้ารันเป็น SYSTEM จะไปอยู่ Desktop ของ systemprofile)
- [ ] สร้าง shortcut `START-Server.lnk` ชี้ไป `server\START-Server.bat` (ถ้าต้องการ)
- [ ] รัน `server\backup\backup-db.ps1` ด้วยมือหนึ่งครั้ง แล้วเช็คว่าได้ไฟล์ `.sql` และ `backup.log` เขียน OK

## ขั้นตอนที่ 8 — ตั้งค่า Windows สำหรับเครื่อง server

- [ ] Power: ไม่ให้ Sleep/Hibernate (`powercfg /change standby-timeout-ac 0`, `powercfg /change hibernate-timeout-ac 0`)
- [ ] Windows Update: ตั้ง Active hours / ไม่ให้รีสตาร์ทกลางเวลาทำงาน
- [ ] Auto logon (ถ้าต้องการให้หน้าต่าง visible เปิดหลังรีบูต) — ไม่จำเป็นถ้าใช้ task SYSTEM แบบซ่อน
- [ ] Firewall: ไม่ต้องเปิดพอร์ตขาเข้า (tunnel เป็น outbound) — 8080/5173/5432 ควรฟังแค่ localhost (เช็ค `listen_addresses` ใน `postgresql.conf` ควรเป็น `localhost` ไม่ใช่ `'*'`)
- [ ] Antivirus: exclude โฟลเดอร์โปรเจกต์/`node_modules` ถ้า build ช้า
- [ ] เวลาเครื่อง/Timezone = (UTC+07:00) Bangkok

## ขั้นตอนที่ 9 — ทดสอบหลังย้าย

```powershell
curl.exe -s http://127.0.0.1:8080/status
curl.exe -s -o NUL -w "%{http_code}" http://localhost:5173/
curl.exe -s -o NUL -w "%{http_code}" https://sp-system.natt-server.online/
```
- [ ] login ได้, เห็นไฟล์ Excel เดิม (uploads ย้ายมาครบ), อัปโหลด/ดาวน์โหลดไฟล์ใหม่ได้
- [ ] ลิงก์ตั้งรหัสผ่านในอีเมล/คำขอ ชี้ไปโดเมนที่ถูกต้อง
- [ ] push commit ทดสอบเข้า main → ภายใน ~30 วิ auto-update ต้อง pull + restart (ดู `auto-update.log`)
- [ ] รีบูตเครื่องหนึ่งครั้ง → ทุกอย่างขึ้นเองโดยไม่ต้องกดอะไร
- [ ] เครื่อง dev ที่ใช้ `FILE_STORAGE=remote` ยังอัปโหลดผ่าน `/storage` ได้

## ขั้นตอนที่ 10 — เก็บกวาดเครื่องเดิม

- [ ] ปิด Cloudflared service, ลบ scheduled tasks (`install-autostart.ps1 -Uninstall`)
- [ ] เก็บ backup DB + uploads ชุดสุดท้ายไว้ก่อนปิดเครื่องเดิม

---

## ภาคผนวก — เครื่อง dev (รันพร้อมกับ server ได้)

เครื่อง dev ใช้แค่ `START-Local.bat` (backend `8000`, frontend `3000`) ไม่ต้องมีโฟลเดอร์ `server\` / Cloudflared / scheduled tasks

```powershell
git clone https://github.com/NattiiZ/<repo>.git
cd <repo>\backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend
npm install
```

- [ ] ติดตั้ง PostgreSQL บนเครื่อง dev เอง (DB ของ server ฟังแค่ localhost เข้าจากข้างนอกไม่ได้) สร้าง DB เปล่า → รัน `backend\sql\001...008` ตามลำดับ → `python -m app.create_admin`
- [ ] `backend\.env` ของเครื่อง dev:
  - `DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/<db ของเครื่อง dev>`
  - `FRONTEND_URL=http://localhost:3000` (`START-Local.bat` ตั้งให้อยู่แล้ว ใส่ไว้กันลืม)
  - `AUTH_ENABLED=true`
  - `FILE_STORAGE=remote` + `REMOTE_STORAGE_URL=https://sp-system.natt-server.online/api` + `STORAGE_API_KEY=` ค่าเดียวกับ server
    → ไฟล์ Excel ที่อ่าน/เขียน/**ลบ** จาก dev คือไฟล์จริงใน `backend\uploads` ของ server ถ้าอยากแยกขาด ใช้ `FILE_STORAGE=local`
- [ ] รัน `START-Local.bat` → เปิด `http://localhost:3000`, ปิดด้วย `STOP-Local.bat`

**วิธีทำงาน:** แก้บนเครื่อง dev ใน branch ของตัวเอง → PR → merge เข้า `main` → auto-update บน server pull + restart ภายใน ~30 วิ (rebuild frontend / restart backend / `npm install` / `pip install` เฉพาะส่วนที่เปลี่ยน) — อย่า push ตรงเข้า `main` ถ้ายังไม่ได้ทดสอบ เพราะขึ้นเว็บจริงทันที

**ถ้าจำเป็นต้องรัน local บนเครื่อง server เอง:** รันพร้อมกันได้ (คนละพอร์ต) และ `server\STOP-Server.bat` จะไม่ปิดหน้าต่าง local แต่ใช้โฟลเดอร์เดียวกัน → แก้ frontend แล้วเว็บจริงเปลี่ยนทันที (`vite build --watch`), ใช้ DB และ uploads ชุดเดียวกับของจริง
