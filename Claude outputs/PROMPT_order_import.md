# พร้อมท์: แก้ไขระบบนำเข้าไฟล์ออเดอร์ (Order Import)

คัดลอกข้อความในกรอบด้านล่างไปวาง แล้วแก้บรรทัด "งานที่ต้องการ" เป็นสิ่งที่จะให้ทำ

```
โปรเจกต์ SparePart-System (FastAPI + React/Vite + PostgreSQL) มีระบบนำเข้าไฟล์ Excel ออเดอร์
(ชีต DOOR FOAM <ปี> / Planning SP <ปี>) เข้าฐานข้อมูล ก่อนแก้ให้อ่านไฟล์เหล่านี้ให้ครบ:
backend/app/services/order_reader.py, order_diff.py, order_import.py, order_sync.py,
backend/app/routers/order_import.py, files.py, packing.py, backend/app/models/order_import.py,
backend/app/services/excel_service.py (set_cells, set_finished_quantities),
frontend/src/pages/fileManager.jsx, ImportReviewDialog.jsx, frontend/src/services/orderImport.js,
backend/tests/test_order_import.py และ "Claude outputs/upload_import_spec.md"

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
- รันเทสต์: cd backend; .venv\Scripts\python.exe -m unittest discover -s tests  ต้องผ่านทั้งหมด

งานที่ต้องการ: <อธิบายสิ่งที่จะแก้ตรงนี้>
```

---

## ไฟล์นี้คืออะไร
พร้อมท์สำเร็จรูปสำหรับสั่ง AI ให้แก้ระบบนำเข้าไฟล์ออเดอร์บนเครื่องอื่น ในพร้อมท์บอกว่าต้องอ่านไฟล์ไหนก่อน กติกาการตรวจไฟล์ที่ต้องคงไว้ และข้อห้าม เพื่อไม่ให้ทำของเดิมพังหรือไปแตะข้อมูลจริง รายละเอียดเต็มของแต่ละด่านตรวจอยู่ใน `upload_import_spec.md`
