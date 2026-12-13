# พร้อมท์: ย้าย SP System ไปรันบน Server เครื่องใหม่ (Windows)

> ค่าจริงที่ปิดไว้ (`<ddns-host>`, `<db-port>`, `<public-domain>`) ดูได้จาก router / Cloudflare dashboard หรือถามผู้ดูแลระบบ — ไม่เก็บไว้ใน repo เพราะ repo เป็น public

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
| PostgreSQL remote | `listen_addresses = '*'`, ภายนอกเข้าได้เฉพาะ role `sp_admin` / `sp_dev` ที่ DB `sp_system` — ต่อผ่าน `<ddns-host>:<db-port>` (router forward <db-port> → เครื่องนี้ `:5432`), firewall rule `PostgreSQL 5432` |
| Backend | uvicorn `127.0.0.1:8080` (ไม่เปิดออกนอกเครื่อง) |
| Frontend | `vite build` + `vite preview` พอร์ต `5173` (strictPort) proxy `/api` → `127.0.0.1:8080` |
| พอร์ตใน `vite.config.js` | อ่านจาก env `SP_FRONTEND_PORT` / `SP_BACKEND_PORT` (ไม่ตั้ง = 5173 / 8080) — `server\core\run-frontend.bat` ตั้ง 5173 / 8080 ให้เอง |
| โหมด local (`START-Local.bat`) | backend `8000` + frontend `3000` — คนละพอร์ตกับ server จึงรันพร้อมกันบนเครื่องเดียวได้ ปิดด้วย `STOP-Local.bat` (ไม่แตะ server) |
| Public URL | `https://<public-domain>` ผ่าน Cloudflare Tunnel |
| Cloudflared | `C:\Program Files (x86)\cloudflared\cloudflared.exe`, service `Cloudflared` (Automatic), token อยู่ที่ `C:\ProgramData\cloudflared\token` |
| สคริปต์ server | โฟลเดอร์ `server\` (ไม่อยู่ใน git — ต้องคัดลอกจาก backup เอง) |
| Scheduled tasks | `SP Tracking Server` (SYSTEM, ซ่อน), `SP Tracking Dev On Logon` (เปิดหน้าต่างตอน logon), งาน backup DB |
| ไฟล์ที่ไม่อยู่ใน git | `backend\.env`, `uploads\`, `server\`, `START-Server.lnk` |
| Backup DB | `server\backup\backup-db.ps1` → `Desktop\BackupServer\database\`: `db-backups\sp_system_data_*.sql` (ข้อมูลอย่างเดียว ลบข้อมูลเดิมแล้ว INSERT ทับทั้งตาราง เก็บ 30 ไฟล์ล่าสุด), `uploads\` (mirror ของ `uploads\`), `backup.log` |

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
git clone https://github.com/NattiiZ/<repo>.git C:\Users\<user>\Desktop\SparePart-System
```
- [ ] คัดลอกจาก backup มาใส่: `server\` ทั้งโฟลเดอร์, `backend\.env`, `uploads\` (ไฟล์ Excel ที่อัปโหลดไว้)
- [ ] เช็คว่า `git status` สะอาด และอยู่ branch `main` (auto-update จะ pull เฉพาะตอนอยู่ main — ถ้าอยู่ branch อื่น server จะไม่อัปเดตเลย และพอ restart ก็จะรันโค้ดของ branch นั้น)
- [ ] ห้ามแก้โค้ดในโฟลเดอร์นี้บนเครื่อง server — ไปแก้บนเครื่อง dev แล้ว merge เข้า main (ดู "ภาคผนวก — เครื่อง dev")

## ขั้นตอนที่ 3 — ฐานข้อมูล

ไฟล์ backup (`sp_system_data_*.sql` จาก backup-db.ps1) เก็บ**ข้อมูลอย่างเดียว** (INSERT ทุกแถว + ค่า sequence) ไม่มี role / ตาราง / สิทธิ์ — โครงสร้างสร้างจากไฟล์ในโฟลเดอร์ `sql\` ที่ root

- [ ] `sql\1_create_database_and_users.sql` — แก้ `CHANGE_ME_ADMIN` / `CHANGE_ME_DEV` เป็นรหัสผ่านจริงก่อน แล้วรันด้วย `postgres` ที่ DB `postgres` → สร้าง role `sp_admin` / `sp_dev`, DB `sp_system` และสิทธิ์ระดับ DB
- [ ] `sql\2_create_tables.sql` — รันด้วย `postgres` ที่ DB `sp_system` → ตารางทั้งหมด + index + แผนกตั้งต้น 4 แถว (1 superadmin / 2 admin / 3 sales / 4 packer) + สิทธิ์ของ `sp_dev` (ไม่มี DROP: ถ้ามีตารางอยู่แล้วจะหยุดเองโดยไม่แก้อะไร)
- [ ] ข้อมูล:
  - **มีไฟล์ backup** → รันไฟล์ `sp_system_data_*.sql` ล่าสุดด้วย `postgres` (ต้องเป็น superuser) ที่ DB `sp_system`
    - HeidiSQL: เปิด session เป็น `postgres` ที่ DB `sp_system` → เปิดไฟล์ → F9
    - หรือ psql: `& 'C:\Program Files\PostgreSQL\19\bin\psql.exe' -U postgres -h localhost -d sp_system -v ON_ERROR_STOP=1 -f <ไฟล์ backup>.sql`
    - ไฟล์จะ **DELETE ข้อมูลเดิมทุกแถว** ในตารางที่อยู่ใน backup ก่อน แล้ว INSERT ข้อมูลจาก backup และตั้ง sequence กลับ → ได้ข้อมูลตรงกับตอน backup ทุกแถว (ข้อมูลที่เพิ่มหรือแก้หลัง backup จะหาย) ทั้งไฟล์เป็น transaction เดียว ถ้า error จะไม่มีอะไรเปลี่ยน — รันซ้ำได้ ถ้าเป็น DB ที่ใช้งานอยู่ให้ปิด backend ก่อน
  - **ไม่มี backup (เริ่มใหม่)** → `python -m app.create_admin` (ใน `backend`) สร้างแอดมินคนแรก และตั้งเป็น `superadmin` ให้อัตโนมัติ
- [ ] `DATABASE_URL` ใน `.env` ใช้ user `postgres` + DB `sp_system`
- [ ] Role: `sp_admin` = เจ้าของ DB, `sp_dev` = อ่าน/เพิ่ม/แก้/ลบข้อมูลได้ แต่สร้าง/แก้/ลบตาราง และ TRUNCATE ไม่ได้
- [ ] เช็คว่ามีตารางและข้อมูลครบ เช่น `SELECT count(*) FROM users;`
- [ ] ไฟล์ Excel ที่อัปโหลด (`uploads\`) ไม่อยู่ในไฟล์ backup DB — คัดลอกจาก `Desktop\BackupServer\database\uploads` (สำเนาที่ backup-db.ps1 ทำไว้) กลับไปที่ `uploads\`
- [ ] ตั้งค่าให้เครื่องนอกต่อ DB ได้ (เฉพาะ `sp_admin` / `sp_dev`) — ดูขั้นตอนที่ 3.1

## ขั้นตอนที่ 3.1 — เปิดให้เครื่องนอกต่อ PostgreSQL ผ่าน thddns

ภายนอกต่อที่ `<ddns-host>:<db-port>` → router forward ไป `<IP LAN ของ server>:5432` → PostgreSQL บนเครื่องนี้ยังใช้พอร์ต `5432` เหมือนเดิม
อนุญาตเฉพาะ role `sp_admin` / `sp_dev` เข้า DB `sp_system` — `postgres` (superuser) และ role อื่นเข้าได้จากในเครื่องเท่านั้น

1. **`C:\Program Files\PostgreSQL\19\data\postgresql.conf`**
   ```
   listen_addresses = '*'
   port = 5432
   ```
2. **`C:\Program Files\PostgreSQL\19\data\pg_hba.conf`** — เพิ่มท้ายไฟล์ (บรรทัด `127.0.0.1/32` / `::1/128` เดิมคงไว้ ให้ใช้ในเครื่องได้ทุก role)
   ```
   # remote access: เฉพาะ sp_admin, sp_dev
   host    sp_system   sp_admin,sp_dev   0.0.0.0/0   scram-sha-256
   host    sp_system   sp_admin,sp_dev   ::/0        scram-sha-256
   ```
   - ห้ามใส่ `all` ในช่อง USER และห้ามใช้ `trust` / `md5`
   - ถ้ารู้ IP เครื่องที่จะต่อเข้ามา ให้ใส่ `x.x.x.x/32` แทน `0.0.0.0/0`
3. **Firewall + restart** (PowerShell แบบ Administrator — เช็คก่อนว่ามี rule แล้วหรือยัง จะได้ไม่สร้างซ้ำ)
   ```powershell
   if (-not (Get-NetFirewallRule -DisplayName 'PostgreSQL 5432' -ErrorAction SilentlyContinue)) {
     New-NetFirewallRule -DisplayName 'PostgreSQL 5432' -Direction Inbound -Protocol TCP -LocalPort 5432 -Action Allow
   }
   Restart-Service postgresql-x64-19
   ```
4. **Role** (สร้างจาก `sql\1_create_database_and_users.sql` — เช็คด้วย `postgres`)
   ```sql
   SELECT rolname, rolcanlogin, rolsuper, left(rolpassword, 13) AS pw_type
   FROM pg_authid WHERE rolname IN ('sp_admin','sp_dev');
   ```
   ต้องได้ `rolcanlogin = t`, `rolsuper = f`, `pw_type = SCRAM-SHA-256` ทั้งสองตัว (ถ้าเป็น `md5` หรือ NULL → `ALTER ROLE sp_dev PASSWORD '...';` ใหม่) และ `sp_dev` มีแค่ SELECT/INSERT/UPDATE/DELETE
5. **Router**
   - [ ] Port forward: ภายนอก `<db-port>` (TCP) → `<IP LAN ของเครื่อง server>:5432` — ถ้าย้ายเครื่อง IP LAN จะเปลี่ยน ต้องแก้ปลายทางใน router (แนะนำจอง IP แบบ DHCP reservation ให้เครื่อง server)
   - [ ] thddns: ชื่อ `<ddns-host>` ต้องอัปเดตเป็น IP WAN ปัจจุบัน (ตั้งใน router หรือโปรแกรม client ของ thddns) — IP WAN ต้องเป็น public IP ไม่ใช่ `100.64.x.x` (CGNAT)
6. **เช็คบนเครื่อง server**
   ```powershell
   netstat -an | findstr ":5432"          # ต้องเห็น 0.0.0.0:5432 LISTENING (ไม่ใช่แค่ 127.0.0.1)
   Get-NetFirewallRule -DisplayName 'PostgreSQL 5432' | Select DisplayName, Enabled, Profile, Action
   ```
   - [ ] **MTU 1400** ที่การ์ดแลนของ server (path ไป dev ผ่าน packet ได้แค่ ~1400 — ถ้าไม่ตั้ง dev จะต่อ <db-port> แล้วค้าง/หลุด; ตั้งที่ server แล้ว dev ไม่ต้องแก้อะไร) — PowerShell แบบ admin, ชื่อการ์ดดูจาก `netsh interface ipv4 show subinterfaces`
     ```powershell
     netsh interface ipv4 set subinterface "Ethernet 3" mtu=1400 store=persistent
     ```
7. **ทดสอบจากเครื่องนอกวง LAN** (เช่น แชร์เน็ตมือถือ — จากในบ้านเรียกชื่อ DDNS อาจไม่ติดถ้า router ไม่รองรับ NAT loopback)
   ```powershell
   Test-NetConnection <ddns-host> -Port <db-port>   # TcpTestSucceeded : True
   ```
   - [ ] ต่อด้วย `sp_dev` ได้, ต่อด้วย `postgres` ต้องโดนปฏิเสธ (`no pg_hba.conf entry`)
   - [ ] เช็คจาก server ว่าใครต่ออยู่: `SELECT usename, datname, client_addr FROM pg_stat_activity WHERE client_addr IS NOT NULL;`

> ตอนนี้ `ssl = off` → รหัสผ่านใช้ SCRAM (ไม่หลุดเป็น plain text) แต่ข้อมูลที่ query วิ่งผ่านเน็ตแบบไม่เข้ารหัส ถ้าจะเปิดใช้จริงจังควรเปิด SSL หรือใช้ VPN (Tailscale) แทนการเปิดพอร์ต

## ขั้นตอนที่ 4 — Backend

```powershell
cd backend
python -m venv .venv          # ต้องชื่อ .venv (สคริปต์ server ใช้ path นี้)
.\.venv\Scripts\python -m pip install -r requirements.txt
```
- [ ] เช็ค `backend\.env` มีครบ:
  - `DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/dbname`
  - `FRONTEND_URL=https://<public-domain>` (ใช้สร้างลิงก์ตั้งรหัสผ่าน)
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
- [ ] เช็คใน Cloudflare dashboard ว่า Public Hostname `<public-domain>` ชี้ไป `http://localhost:5173`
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
- [ ] รัน `server\backup\backup-db.ps1` ด้วยมือหนึ่งครั้ง แล้วเช็คใน `Desktop\BackupServer\database\` ว่าได้ไฟล์ `db-backups\sp_system_data_*.sql`, `uploads\` มีไฟล์ครบ และ `backup.log` เขียน OK ทั้งสองบรรทัด

## ขั้นตอนที่ 8 — ตั้งค่า Windows สำหรับเครื่อง server

- [ ] Power: ไม่ให้ Sleep/Hibernate (`powercfg /change standby-timeout-ac 0`, `powercfg /change hibernate-timeout-ac 0`)
- [ ] Windows Update: ตั้ง Active hours / ไม่ให้รีสตาร์ทกลางเวลาทำงาน
- [ ] Auto logon (ถ้าต้องการให้หน้าต่าง visible เปิดหลังรีบูต) — ไม่จำเป็นถ้าใช้ task SYSTEM แบบซ่อน
- [ ] Firewall: เปิดพอร์ตขาเข้าแค่ `5432` (rule `PostgreSQL 5432` จากขั้นตอนที่ 3.1) — เว็บไม่ต้องเปิด (tunnel เป็น outbound) 8080/5173 ฟังแค่ localhost
- [ ] Antivirus: exclude โฟลเดอร์โปรเจกต์/`node_modules` ถ้า build ช้า
- [ ] เวลาเครื่อง/Timezone = (UTC+07:00) Bangkok

## ขั้นตอนที่ 9 — ทดสอบหลังย้าย

```powershell
curl.exe -s http://127.0.0.1:8080/status
curl.exe -s -o NUL -w "%{http_code}" http://localhost:5173/
curl.exe -s -o NUL -w "%{http_code}" https://<public-domain>/
```
- [ ] login ได้, เห็นไฟล์ Excel เดิม (uploads ย้ายมาครบ), อัปโหลด/ดาวน์โหลดไฟล์ใหม่ได้
- [ ] ลิงก์ตั้งรหัสผ่านในอีเมล/คำขอ ชี้ไปโดเมนที่ถูกต้อง
- [ ] push commit ทดสอบเข้า main → ภายใน ~30 วิ auto-update ต้อง pull + restart (ดูในหน้าต่าง **Auto Update**: `New version ...` → `Pulling ...` → `Code updated ...` → `Frontend/Backend restarted OK` → `Now running: <commit>` / ชื่อหน้าต่างบอก commit ที่รันอยู่ + เวลาเช็กล่าสุด)
- [ ] รีบูตเครื่องหนึ่งครั้ง → ทุกอย่างขึ้นเองโดยไม่ต้องกดอะไร
- [ ] เครื่อง dev ที่ใช้ `FILE_STORAGE=remote` ยังอัปโหลดผ่าน `/storage` ได้
- [ ] จากเครื่องนอก: `Test-NetConnection <ddns-host> -Port <db-port>` ผ่าน และ login DB ด้วย `sp_dev` ได้ (ขั้นตอนที่ 3.1 ข้อ 7)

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

- [ ] เลือก DB ที่จะใช้ อย่างใดอย่างหนึ่ง:
  - **DB ของ server (ข้อมูลจริง)** ผ่าน thddns ด้วย role `sp_dev` — ไม่ต้องติดตั้ง PostgreSQL บนเครื่อง dev (HeidiSQL: Host `<ddns-host>`, Port `<db-port>`, User `sp_dev`, DB `sp_system`)
    `DATABASE_URL=postgresql+psycopg://sp_dev:<pass>@<ddns-host>:<db-port>/sp_system`
    → ทุก INSERT/UPDATE/DELETE จาก dev เขียนลงข้อมูลจริงทันที (`sp_dev` สร้าง/แก้/ลบตาราง และ TRUNCATE ไม่ได้ — migration ต้องรันบน server ด้วย `sp_admin`/`postgres`)
  - **DB แยกบนเครื่อง dev** — ติดตั้ง PostgreSQL เอง รัน `sql\1_create_database_and_users.sql` → `sql\2_create_tables.sql` → `python -m app.create_admin` (ดูขั้นตอนที่ 3)
    `DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/<db ของเครื่อง dev>`
- [ ] `backend\.env` ของเครื่อง dev:
  - `DATABASE_URL=` ตามที่เลือกด้านบน
  - `FRONTEND_URL=http://localhost:3000` (`START-Local.bat` ตั้งให้อยู่แล้ว ใส่ไว้กันลืม)
  - `FILE_STORAGE=remote` + `REMOTE_STORAGE_URL=https://<public-domain>/api` + `STORAGE_API_KEY=` ค่าเดียวกับ server
    → ไฟล์ Excel ที่อ่าน/เขียน/**ลบ** จาก dev คือไฟล์จริงใน `uploads` ของ server ถ้าอยากแยกขาด ใช้ `FILE_STORAGE=local`
- [ ] รัน `START-Local.bat` → เปิด `http://localhost:3000`, ปิดด้วย `STOP-Local.bat`

**วิธีทำงาน:** แก้บนเครื่อง dev ใน branch ของตัวเอง → PR → merge เข้า `main` → auto-update บน server pull + restart ภายใน ~30 วิ (rebuild frontend / restart backend / `npm install` / `pip install` เฉพาะส่วนที่เปลี่ยน) — อย่า push ตรงเข้า `main` ถ้ายังไม่ได้ทดสอบ เพราะขึ้นเว็บจริงทันที

**ถ้าจำเป็นต้องรัน local บนเครื่อง server เอง:** รันพร้อมกันได้ (คนละพอร์ต) และ `server\STOP-Server.bat` จะไม่ปิดหน้าต่าง local แต่ใช้โฟลเดอร์เดียวกัน → แก้ frontend แล้วเว็บจริงเปลี่ยนทันที (`vite build --watch`), ใช้ DB และ uploads ชุดเดียวกับของจริง
