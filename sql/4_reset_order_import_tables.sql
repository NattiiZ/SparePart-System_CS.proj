-- ลบตารางนำเข้าออเดอร์ที่สร้างไว้ด้วยโครงสร้างเก่า (ว่างเปล่า ไม่มีข้อมูล) แล้วสร้างใหม่ด้วย sql/4_add_order_import.sql
-- รันไฟล์นี้ก่อน แล้วรัน sql/4_add_order_import.sql ต่อทันที
DROP TABLE IF EXISTS public.item_history;
DROP TABLE IF EXISTS public.import_rows;
DROP TABLE IF EXISTS public.order_items;
DROP TABLE IF EXISTS public.sheet_columns;
DROP TABLE IF EXISTS public.import_batches;
