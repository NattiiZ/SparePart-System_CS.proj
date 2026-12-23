# คู่มือ server (VPS Ubuntu)

ติดตั้ง ฐานข้อมูล deploy สำรอง และกู้คืน ของ server แบบ Linux

> repo นี้เป็นสาธารณะ **ห้ามใส่ IP จริง รหัสผ่าน หรือคีย์ลงในไฟล์ใดๆ ใน git** เอกสารนี้ใช้ `<vps-ip>` และ `<domain>` แทนค่าจริง

## ภาพรวม

```
ผู้ใช้ ──https──> nginx (80, 443) ──> หน้าเว็บ frontend/dist
                        └── /api/ ──> backend uvicorn 127.0.0.1:8080 (service: sparepart)
                                          ├── PostgreSQL 127.0.0.1:5432 (sp_system)
                                          └── ไฟล์ uploads/
```

| เรื่อง | ค่า |
|---|---|
| ระบบ | Ubuntu 22.04, PostgreSQL 17, Python 3.12, Node.js 22 |
| user ของเครื่อง | `deploy` |
| โปรเจกต์ | `/home/deploy/sparepart` |
| ค่าตั้งค่า / รหัส | `/home/deploy/sparepart/backend/.env` (ไม่อยู่ใน git) |
| ไฟล์สำรอง | `/home/deploy/backups` |
| พอร์ตที่เปิดออกเน็ต | 22 (SSH), 80, 443 เท่านั้น |

ไฟล์ในโฟลเดอร์ `vps/`

| ไฟล์ | หน้าที่ |
|---|---|
| `1-setup-server.sh` | ลงโปรแกรมพื้นฐาน ไฟร์วอลล์ (ufw) และ fail2ban |
| `2-install-app.sh` | สร้าง DB, `.env`, service, nginx, SSL, แอดมินคนแรก, ตั้ง deploy และสำรองอัตโนมัติ |
| `use-app-db-user.sh` | ให้เว็บต่อ DB ด้วย `sp_app` และสุ่มรหัสใหม่ (`2-install-app.sh` เรียกให้เอง) |
| `deploy.sh` | อัปเดตเว็บจาก GitHub |
| `backup.sh` | สำรอง DB และ `uploads` |
| `restore.sh` | กู้คืนจากไฟล์สำรอง |
| `systemd/` | ตั้งเวลา deploy และสำรอง |

`deploy.sh`, `backup.sh` และไฟล์ใน `systemd/` ตัวที่ทำงานจริงคือสำเนาใน `/home/deploy` **แก้ใน git แล้วต้องคัดลอกเอง** ดู [อัปเดตสคริปต์บน server](#อัปเดตสคริปต์บน-server)

## ติดตั้งเครื่องใหม่

ต้องมี: VPS Ubuntu 22.04, โดเมนที่ชี้ DNS มาที่ `<vps-ip>` แล้ว, กุญแจ SSH ของเครื่องที่จะใช้เข้า

### 1. สร้าง user และปิดการเข้าด้วยรหัสผ่าน

เข้าเครื่องด้วย `root` ครั้งแรก:

```bash
adduser deploy
usermod -aG sudo deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
nano /home/deploy/.ssh/authorized_keys     # วาง public key (บรรทัดที่ขึ้นต้นด้วย ssh-ed25519)
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
chmod 751 /home/deploy                     # ให้ nginx เข้าถึงหน้าเว็บได้
```

เปิดหน้าต่างใหม่ ลอง `ssh deploy@<vps-ip>` **ให้เข้าได้ก่อน** แล้วค่อยปิดการเข้าด้วยรหัสผ่าน:

```bash
echo "PasswordAuthentication no" | sudo tee /etc/ssh/sshd_config.d/00-no-password.conf
sudo sshd -t && sudo systemctl reload ssh
```

จากนี้ใช้ user `deploy` ทั้งหมด

### 2. ดึงโปรเจกต์และลงโปรแกรม

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/NattiiZ/SparePart-System_CS.proj.git ~/sparepart
cd ~/sparepart
sudo bash vps/1-setup-server.sh
```

### 3. ติดตั้งแพ็กเกจและ build

```bash
cd ~/sparepart
python3.12 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
(cd frontend && npm ci && npm run build)
```

### 4. เปิดเว็บ

```bash
sudo bash vps/2-install-app.sh
```

สคริปต์จะถามโดเมน รหัส `sp_admin`, รหัส `sp_dev`, `STORAGE_API_KEY`, `DISPLAY_API_KEY` (สองตัวหลังกด Enter ข้ามได้) ข้อมูลแอดมินคนแรก และอีเมลสำหรับ SSL ตอนพิมพ์รหัสจะไม่แสดงบนจอ

ตอนจบต้องเห็น `Website: 200`, `API: 200` และทุก service เป็น `active` ถ้าสะดุดกลางทาง รันซ้ำได้ ข้อมูลไม่หาย (ต้องใส่รหัสใหม่ทุกตัว)

> เครื่องใหม่จะเริ่มที่โหมด deploy อัตโนมัติ ถ้าใช้งานจริงให้สั่ง `bash ~/deploy.sh manual`

## ฐานข้อมูล

| user | ใช้ทำอะไร | สิทธิ์ |
|---|---|---|
| `sp_app` | เว็บบน server | อ่าน/เพิ่ม/แก้/ลบข้อมูล แก้ตารางไม่ได้ |
| `sp_dev` | เครื่อง dev | เหมือน `sp_app` จำกัด 55 connection |
| `sp_admin` | แก้โครงสร้างตาราง | เจ้าของตาราง |

### ต่อจากเครื่องอื่น

PostgreSQL รับเฉพาะในเครื่อง **ห้ามเปิดพอร์ต 5432 ออกเน็ต** ให้ต่อผ่าน SSH tunnel:

1. ใส่ใน `backend\.env` ของเครื่อง dev: `DB_TUNNEL_SSH=deploy@<vps-ip>`
2. เปิด `TUNNEL-DB.bat` ค้างไว้
3. ต่อที่ `localhost:5433` DB `sp_system` ด้วย HeidiSQL / DBeaver หรือ `DATABASE_URL`

รหัสที่มีอักขระพิเศษต้องแปลงก่อนใส่ใน `DATABASE_URL` เช่น `@` เป็น `%40`

### เครื่อง dev ใช้ข้อมูลชุดไหน

| | ช่วงทดสอบ (ยังไม่มีข้อมูลจริง) | ใช้งานจริง (แนะนำ) |
|---|---|---|
| DB ของเครื่อง dev | `sp_system` บน server ผ่าน tunnel | PostgreSQL ในเครื่อง dev เอง |
| `FILE_STORAGE` ของเครื่อง dev | `remote` | `local` |
| `STORAGE_API_KEY` บน server | ตั้งให้ตรงกับเครื่อง dev | เว้นว่าง (ปิด `/storage`) |

ไฟล์ที่อัปโหลดจะลง `uploads/` ของ**เครื่องที่รัน backend** ถ้าใช้ DB ร่วมกันแต่ตั้ง `local` เว็บบน server จะเห็นรายการแต่เปิดไฟล์ไม่ได้

### แก้โครงสร้างตาราง

ทำตามลำดับนี้ ถ้า deploy โค้ดก่อนแก้ตาราง เว็บอาจพัง

1. แก้ `backend/app/models/` และ `sql/2_create_tables.sql` แล้วเขียนคำสั่ง `ALTER` ลองกับ DB ของเครื่อง dev
2. สำรองข้อมูลบน server: `bash ~/backup.sh`
3. รันคำสั่ง `ALTER` บน `sp_system` ผ่าน tunnel ด้วย `sp_admin`
4. merge เข้า `main` แล้ว deploy

ตารางใหม่ที่สร้างด้วย `sp_admin` จะให้สิทธิ์ `sp_app` และ `sp_dev` เอง

## Deploy

| คำสั่ง (บน server) | ผล |
|---|---|
| `bash ~/deploy.sh status` | ดูโหมดและเวอร์ชันที่ออนไลน์อยู่ |
| `bash ~/deploy.sh auto` | อัตโนมัติ: ทุกอย่างที่ merge เข้า `main` ขึ้นเว็บใน ~30 วินาที (ช่วงทดสอบ) |
| `bash ~/deploy.sh manual` | ไม่ขึ้นเว็บจนกว่าจะสั่ง (ใช้งานจริง) |
| `bash ~/deploy.sh main` | เอา `main` ล่าสุดขึ้นตอนนี้ และเปลี่ยนเป็นโหมด manual |
| `bash ~/deploy.sh v1.0` | เอา tag หรือ commit นั้นขึ้น ใช้ย้อนเวอร์ชันได้ และเปลี่ยนเป็นโหมด manual |
| `bash ~/deploy.sh -f` | build และ restart เวอร์ชันเดิมใหม่ |

ออกเวอร์ชัน (บนเครื่อง dev):

```bash
git switch main && git pull
git tag v1.0
git push origin v1.0
```

- ย้อนเวอร์ชัน = ย้อนแค่โค้ด ไม่ย้อนฐานข้อมูล
- **อย่าแก้โค้ดใน `~/sparepart` บน server** ทุกครั้งที่ deploy จะถูกเขียนทับด้วยของ GitHub

## สำรองข้อมูล

- สำรอง DB และ `uploads/` ทุก 4 ชั่วโมง (02, 06, 10, 14, 18, 22 น.) เก็บ 14 วัน ที่ `~/backups`
- สำรองทันที: `bash ~/backup.sh`
- ดูรอบถัดไป: `systemctl --user list-timers`
- **`.env` ไม่ได้อยู่ในไฟล์สำรอง** เก็บรหัสและคีย์ไว้ในโปรแกรมจัดการรหัสผ่าน
- ไฟล์สำรองมีข้อมูลจริงและ password hash เก็บเป็นความลับ
- **ไฟล์สำรองอยู่เครื่องเดียวกับเว็บ** ก่อนใช้งานจริงต้องมีสำเนาไว้เครื่องอื่นด้วย เช่น ดึงจากคอมที่ออฟฟิศ: `scp -p "deploy@<vps-ip>:backups/*_auto_*" <โฟลเดอร์>`

## กู้คืน

```bash
cd ~/sparepart
sudo bash vps/restore.sh                    # ดูรายการไฟล์สำรอง
sudo bash vps/restore.sh 20261231_060000    # กู้ชุดที่เลือก
```

สคริปต์อ่านไฟล์สำรองเข้า DB แยกก่อน แสดงจำนวนข้อมูลให้เทียบ แล้วให้พิมพ์ `RESTORE` เว็บจะหยุดไม่กี่วินาทีตอนสลับ **ข้อมูลก่อนกู้ไม่ถูกลบ** แต่เก็บไว้เป็น DB `sp_system_before_restore_...` และโฟลเดอร์ `~/uploads_before_restore_...`

**เครื่องพังทั้งเครื่อง:** [ติดตั้งเครื่องใหม่](#ติดตั้งเครื่องใหม่) → คัดลอกไฟล์สำรอง 2 ไฟล์ของชุดเดียวกัน (`sp_system_auto_<เวลา>.dump` และ `uploads_auto_<เวลา>.tar.gz`) ไปที่ `/home/deploy/backups` → รัน `restore.sh`

## ความปลอดภัย

- **login ผิด:** 5 ครั้งต่อบัญชี หรือ 30 ครั้งรวมทุกบัญชี จาก IP เดียวกันใน 15 นาที ต้องรอ (`LOGIN_*` ใน `core/config.py`)
- **`/api/docs`** ปิดบน server เปิดเฉพาะตอนรันในเครื่อง
- **fail2ban** แบน IP ที่เดารหัส SSH / **ufw** เปิดเฉพาะพอร์ต 22, 80, 443
- **SSL** ต่ออายุเอง ลองได้ด้วย `sudo certbot renew --dry-run`

### ก่อนใช้งานจริง

- [ ] เปลี่ยนรหัสผ่านทุกบัญชีที่ใช้ตอนทดสอบ
- [ ] `bash ~/deploy.sh manual`
- [ ] เครื่อง dev ใช้ DB ของตัวเอง และเว้น `STORAGE_API_KEY` บน server ให้ว่าง
- [ ] มีสำเนาไฟล์สำรองนอก server
- [ ] ซ้อมกู้คืนอย่างน้อย 1 ครั้ง

## งานที่ใช้บ่อย

| ต้องการ | คำสั่ง |
|---|---|
| เปลี่ยนรหัส superadmin | `cd ~/sparepart/backend && .venv/bin/python -m app.reset_superadmin` |
| restart เว็บ | `sudo systemctl restart sparepart` |
| ดู error ของ backend | `sudo journalctl -u sparepart -n 100` |
| ดูผล deploy | `journalctl --user -u sparepart-deploy.service -n 50` |
| ดูผลการสำรอง | `journalctl --user -u sparepart-backup.service -n 20` |
| ดู IP ที่ถูกแบน | `sudo fail2ban-client status sshd` |
| แก้ `.env` | `nano ~/sparepart/backend/.env` แล้ว restart เว็บ |

### อัปเดตสคริปต์บน server

```bash
cp ~/sparepart/vps/deploy.sh ~/sparepart/vps/backup.sh ~/
cp ~/sparepart/vps/systemd/sparepart-* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user restart sparepart-deploy.timer sparepart-backup.timer
```
