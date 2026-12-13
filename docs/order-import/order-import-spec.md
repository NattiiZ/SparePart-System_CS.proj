# ระบบตรวจสอบการอัปไฟล์ (Order Import): สเปกและพร้อมท์สำหรับแก้ไขบนเครื่องอื่น

---

## 1. พร้อมท์ (คัดลอกไปใช้ได้เลย)

```
โปรเจกต์ SparePart-System (FastAPI + React/Vite + PostgreSQL) มีระบบนำเข้าไฟล์ Excel ออเดอร์
(ชีต DOOR FOAM <ปี> / Planning SP <ปี>) เข้าฐานข้อมูล ก่อนแก้ให้อ่านไฟล์เหล่านี้ให้ครบ:
backend/app/services/order_reader.py, order_diff.py, order_import.py, order_sync.py,
backend/app/routers/order_import.py, files.py, packing.py, backend/app/models/order_import.py,
backend/app/services/excel_service.py (set_cells, set_finished_quantities),
frontend/src/pages/files/FileManagerPage.jsx, frontend/src/pages/files/ImportReviewDialog.jsx,
frontend/src/services/orderImport.js, ค่าตั้งค่าใน backend/app/core/config.py และ frontend/src/config.js และไฟล์สเปกนี้

กติกาที่ต้องคงไว้:
1. เพิ่มทันที: Item ใหม่ และไฟล์ที่ไม่มีอะไรต่างจากระบบ
2. ถามผู้ใช้ก่อน (หน้าต่าง Review upload เลือกได้รายรายการ):
   - ค่าใน cell ไม่ตรง (เติม/แก้/ลบ) -> Keep system / Use file / Edit
   - Sales Document หรือ Material Code ไม่ตรงกับ Item เดิม -> Keep system / Use file / Edit
   - Item หายจากไฟล์ -> Keep / Delete (ลบไม่ได้ถ้าแพ็คไปแล้ว finished_qty > 0)
3. แค่เตือน ไม่รับ: คอลัมน์ใหม่ที่ระบบไม่รู้จัก, Finshed / Status Sent ที่ต่างจากระบบ (ระบบเชื่อค่าของตัวเอง)
4. ปฏิเสธทั้งไฟล์: ไฟล์ซ้ำทุกไบต์ และไฟล์/แถวผิดรูปแบบ
5. หลังบันทึก ไฟล์ Excel ที่เก็บไว้ต้องตรงกับค่าที่บันทึกใน DB (เขียนกลับด้วย set_cells ก่อน commit DB)

ข้อห้าม:
- ห้ามเพิ่มคอลัมน์ใน model ของตาราง import โดยไม่มีไฟล์ SQL migration
  (tables_ready() จะปิดระบบนำเข้าเงียบๆ และ user sp_dev ALTER ตารางไม่ได้)
- ห้ามทดสอบอัปไฟล์กับฐานข้อมูลจริง (backend/.env ชี้ DB จริงและ FILE_STORAGE=remote)
  ให้รัน backend แยกด้วย DATABASE_URL=sqlite:///<ไฟล์ทดสอบ> FILE_STORAGE=local
- ข้อความบนหน้าเว็บเป็นภาษาอังกฤษ
- ตรวจก่อนส่งงาน: cd frontend; npx vite build ต้องผ่าน และ backend ต้องเปิดได้ (ไม่มีชุด tests ในโปรเจกต์แล้ว)

งานที่ต้องการ: <อธิบายสิ่งที่จะแก้ตรงนี้>
```

---

## 2. ลำดับการทำงานตอนอัปไฟล์

```
หน้า Files เลือกไฟล์ -> ยืนยัน
  -> POST /imports/preview         อ่านไฟล์ + เทียบกับ DB พักผลไว้ใน import_rows (ยังไม่แตะข้อมูลจริง)
       ไม่มีตาราง import (503) -> ใช้ POST /files/upload แบบเดิม
  -> blocked (มีแถวผิด)       -> แสดงแถวที่ผิด แล้ว POST /imports/{id}/cancel
  -> ไม่มีอะไรต้องถาม          -> POST /imports/{id}/commit ทันที + แถบเหลืองคำเตือน (file_warnings)
  -> มี changed/conflict/missing -> เปิด ImportReviewDialog
       GET /imports/{id}/rows?result=...   (โหลดทีละ 2000)
       Save   -> POST /imports/{id}/commit  body {bulk:{}, rows:[{id, action, values}]}
       Cancel -> POST /imports/{id}/cancel  (ลบไฟล์ที่พักไว้)
```

commit ทำในธุรกรรมเดียว: เขียน DB -> อ่านกลับตรวจทุกช่อง -> เขียนไฟล์ Excel ให้ตรง -> commit
ถ้าขั้นไหนพลาด rollback ทั้งหมด

---

## 3. ด่านตรวจทั้งหมด

### 3.1 ตัวไฟล์ (`file_service.save_excel_file`) -> ปฏิเสธ 400
- ต้องล็อกอิน, มีชื่อไฟล์, นามสกุล `.xlsx`, ไม่เกิน 20 MB, ไม่ว่าง, เปิดเป็น Excel ได้
- เนื้อไฟล์ (SHA-256) ซ้ำกับรอบที่บันทึกแล้ว -> 409

### 3.2 ชีต (`order_reader.read_orders`) -> ปฏิเสธ
- ชีตที่ไม่ซ่อน ชื่อขึ้นต้น `DOOR FOAM` (source=DOOR) หรือ `Planning SP` (source=SP)
- ชื่อชีตต้องมีปี `20xx`, ประเภทละไม่เกิน 1 ชีต, ต้องมีอย่างน้อย 1 ชีต
- ไม่ว่าง, ไม่เกิน 50,000 แถว / 200 คอลัมน์

### 3.3 หัวตาราง -> ปฏิเสธ
- อยู่ใน 15 แถวแรก ต้องมี `Item` และ `WEEK`
- คอลัมน์บังคับอย่างละ 1 คอลัมน์: Item, WEEK, Sales Document, Material Code, Create Date, Req. Delivery date, Pending
- Finshed/Finished และ Status Sent ห้ามซ้ำ
- หัวซ้ำชื่อเดียวกันจะเก็บเป็น `ชื่อ (2)`, คอลัมน์ไม่มีหัวแต่มีข้อมูลเก็บเป็น `(คอลัมน์ X)`
- นับแถวที่มี Item จาก XML ตรงๆ ต้องเท่ากับที่อ่านได้

### 3.4 รายแถว (`_validate_row`, `_check_sheet`) -> error 1 แถว = ปฏิเสธทั้งไฟล์
| ช่อง | error |
|---|---|
| Item | ว่าง, ไม่ใช่จำนวนเต็มบวก, ซ้ำในชีต |
| Sales Document / Material Code / WEEK | ว่าง |
| Create Date / Req. Delivery date | มีค่าแต่ไม่ใช่วันที่ |
| Pending | ว่าง, ติดลบ, ไม่ใช่ตัวเลข (ข้อความที่ดูเป็นตัวเลขก็ไม่รับ) |
| Finshed | ติดลบ หรือไม่ใช่ตัวเลข |
| ทุกช่อง | ค่า error ของ Excel เช่น #REF! #N/A |

warning (นำเข้าได้): WEEK ตัวเล็ก/ผิดรูปแบบ/เกิน 53, วันที่ว่างหรือปีผิดปกติ, วันส่งก่อนวันสร้าง,
Finshed > Pending, เลข Item ไม่ต่อกัน, WEEK ย้อนกลับ

### 3.5 เทียบกับระบบ (`order_diff.compare`, `order_import.stage`)
ตัวตนของรายการ = (source, ปีจากชื่อชีต, Item)

| ผล | เงื่อนไข | การทำงาน |
|---|---|---|
| new | Item ยังไม่มี | เพิ่มทันที (Finshed/Status Sent ตั้งจากไฟล์ครั้งแรกเท่านั้น) |
| same | ไม่มีช่องที่เทียบแล้วต่าง | ไม่ทำอะไร |
| changed | มีช่องต่าง (fill / overwrite / clear) | ถาม: keep / apply / edit (แถวที่มีแต่ fill เริ่มที่ apply) |
| conflict | Sales Document หรือ Material Code ต่าง | ถาม: keep / apply (ใช้ทั้งแถวของไฟล์ รวม Finshed) / edit |
| missing | มีในระบบแต่ไม่มีในไฟล์ | ถาม: keep (ติดป้าย missing) / delete (ยกเว้นแพ็คแล้ว) |
| error | แถวผิดรูปแบบ | ทั้งรอบ blocked |

ช่องที่ไม่นำมาเทียบ: Finshed/Finished, Status Sent (ระบบเป็นเจ้าของ), Update, ช่องสูตร, คอลัมน์ที่ไฟล์ใหม่ไม่มี

### 3.6 คำเตือน (`summary.file_warnings`)
- คอลัมน์ใหม่ที่ไม่รู้จัก -> ตัดทิ้ง ไม่เก็บ (`_drop_unknown_columns`) ยกเว้นชีตที่นำเข้าครั้งแรก
- คอลัมน์ที่เคยมีแต่ไฟล์นี้ไม่มี -> ข้อมูลเดิมยังอยู่
- Finshed / Status Sent ในไฟล์ต่างจากระบบ -> ใช้ค่าระบบ (`_system_owned_notes`)
- warning ระดับชีตจาก 3.4

### 3.7 ด่านตอน commit (`order_import.commit`)
- advisory lock กันบันทึกพร้อมกัน, สถานะต้อง pending, ไม่ blocked
- ต้องไม่มีรอบอื่นบันทึกแทรกระหว่างรอ (base_batch_id) ไม่งั้น 409
- จำนวนที่พักไว้ต้องตรงกับ summary, action ต้องถูกประเภท
- edit: แปลงชนิดตามค่าเดิม (ตัวเลข/วันที่ YYYY-MM-DD) แล้วตรวจแถวซ้ำด้วย `_validate_row`, แก้ได้เฉพาะคอลัมน์ที่ต่าง
- อ่านกลับจาก DB เทียบทุกช่อง และตรวจว่ารายการที่ลบหายจริง
- เขียนไฟล์ Excel ให้ตรง (`set_cells` ไม่แตะช่องสูตร คงสไตล์ วันที่เป็นเลข serial)

### 3.8 หลังนำเข้า
- `/files/{id}/preview` ซ้อนค่า Finshed / Status Sent จาก DB (`order_sync.overlay_preview`)
- ยืนยัน/ยกเลิกใบ packing อัปเดต DB (`apply_packed`) และไฟล์ (`set_finished_quantities`) พร้อมกัน
  ตรวจ Sales Document / Material Code ทั้งสองฝั่ง

---

## 4. ไฟล์ที่เกี่ยวข้อง

### Backend
| ไฟล์ | หน้าที่ |
|---|---|
| `backend/app/services/file_service.py` | รับไฟล์ ตรวจนามสกุล/ขนาด/เปิดได้ เก็บ local หรือ remote |
| `backend/app/services/order_reader.py` | อ่านชีต หัวตาราง ทุกคอลัมน์ ตรวจรายแถว (ไม่แตะ DB) |
| `backend/app/services/order_diff.py` | เทียบไฟล์กับ DB จัดเป็น new/same/changed/conflict/missing/error |
| `backend/app/services/order_import.py` | stage (พักผล + คำเตือน), commit (ตาม action), cancel, sheet_view |
| `backend/app/services/order_sync.py` | overlay preview, apply_packed, import_on_upload (ปุ่มเดิม) |
| `backend/app/services/excel_service.py` | อ่าน/แก้ XML ของไฟล์: set_cells, set_finished_quantities |
| `backend/app/routers/order_import.py` | API /imports: preview, rows, decisions, refresh, commit, cancel, sheet |
| `backend/app/routers/files.py` | /files/upload แบบเดิม (ใช้เมื่อไม่มีตาราง import), preview, download |
| `backend/app/routers/packing.py` | ยืนยัน/ยกเลิกใบ packing (อัปเดต DB + ไฟล์) |
| `backend/app/models/order_import.py` | ตาราง import_batches, sheet_columns, order_items, import_rows, item_history |
| `sql/4_add_order_import.sql` | สร้างตาราง import (รันโดยผู้ดูแล) |
| `sql/4_reset_order_import_tables.sql` | ล้าง/สร้างตาราง import ใหม่ |

### Frontend
| ไฟล์ | หน้าที่ |
|---|---|
| `frontend/src/pages/files/FileManagerPage.jsx` | หน้า Files: เลือกไฟล์, เรียก preview, เปิดหน้าต่าง, แถบคำเตือน |
| `frontend/src/pages/files/ImportReviewDialog.jsx` | หน้าต่าง Review upload 3 แท็บ เลือกรายรายการ / ทั้งแท็บ |
| `frontend/src/pages/files/ImportReviewDialog.module.css` | สไตล์หน้าต่าง |
| `frontend/src/pages/files/FileManagerPage.module.css` | มี `.notice` แถบเหลือง |
| `frontend/src/services/orderImport.js` | เรียก API /imports |
| `frontend/src/services/orders.js` | อ่านออเดอร์จากไฟล์ล่าสุดไปแสดงหน้า Orders/Overview/Dashboard |

### ไฟล์ทดสอบ
`docs/order-import/test-files/` (24 ไฟล์ + README.md) สร้างจากไฟล์ต้นฉบับ ชีตละ 30 รายการ
- 01–13 นำเข้าได้ (อัป 01_baseline ก่อนทุกครั้ง)
- 20–30 ต้องถูกปฏิเสธ
- ใช้กับระบบทดสอบที่แยก DB เท่านั้น

---

## 5. วิธีทดสอบบนเครื่องอื่นแบบไม่แตะข้อมูลจริง
1. `cd backend` แล้วตั้ง env: `DATABASE_URL=sqlite:///C:/temp/import_test.db` และ `FILE_STORAGE=local`
   (`load_dotenv` ไม่ทับ env ที่ตั้งไว้แล้ว)
2. ตรวจก่อนรันว่า `engine.url` เป็น sqlite จริง
3. สร้าง role 4 ตัว (superadmin/admin/sales/packer) และผู้ใช้ทดสอบ 1 คน แล้วตั้งรหัสด้วย `hash_password`
4. SQLite คืนเวลาแบบไม่มี timezone ทำให้ล็อกอินพัง ให้ใส่ event `load` บน `Base` ที่เติม `tzinfo=UTC`
   ในสคริปต์ที่ใช้รัน (ห้ามแก้โค้ดแอป)
5. รัน backend ที่พอร์ต 8001 และ frontend ด้วย `SP_BACKEND_PORT=8001`
6. ไฟล์ที่อัปจะลงโฟลเดอร์ `uploads/` ของโปรเจกต์ ลบทิ้งหลังทดสอบ
