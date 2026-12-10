-- เพิ่มตาราง packing_lists (เก็บกล่องและสถานะ Packing List ของแต่ละใบสั่งซื้อ)
-- backend สร้างตารางนี้ให้เองตอนเริ่มระบบ (create_all) ใช้ไฟล์นี้เมื่อต้องการสร้างเองด้วย SQL
-- รันซ้ำได้ ไม่กระทบข้อมูลเดิม

CREATE TABLE IF NOT EXISTS public.packing_lists (
  id serial PRIMARY KEY,
  group_key varchar(500) NOT NULL UNIQUE,
  file_id integer,
  sheet varchar(255),
  customer varchar(255) NOT NULL DEFAULT '-',
  po_no varchar(255) NOT NULL DEFAULT '-',
  so varchar(100) NOT NULL DEFAULT '-',
  week varchar(20) NOT NULL DEFAULT '-',
  boxes json NOT NULL,
  lines json,
  status varchar(20) NOT NULL DEFAULT 'draft',
  applied json,
  updated_by_id varchar(50),
  updated_by_name varchar(255),
  saved_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  confirmed_by_id varchar(50),
  confirmed_by_name varchar(255)
);

CREATE INDEX IF NOT EXISTS ix_packing_lists_id ON public.packing_lists (id);
CREATE INDEX IF NOT EXISTS ix_packing_lists_group_key ON public.packing_lists (group_key);
