-- เพิ่มข้อมูลการจัดส่ง (invoice / วันที่จัดส่ง / รูปแบบการจัดส่ง) ใน packing_lists
-- รันด้วย sp_admin หรือ postgres (sp_dev ALTER ไม่ได้):  psql -U sp_admin -d sp_system -f sql/4_add_shipment_fields.sql
ALTER TABLE public.packing_lists
    ADD COLUMN IF NOT EXISTS invoice_no varchar(100),
    ADD COLUMN IF NOT EXISTS ship_date date,
    ADD COLUMN IF NOT EXISTS ship_method varchar(50),
    ADD COLUMN IF NOT EXISTS ship_saved_at timestamptz,
    ADD COLUMN IF NOT EXISTS ship_saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE;
