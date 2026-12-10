-- นำเข้าไฟล์ติดตามออเดอร์ (DOOR FOAM / Planning SP) เก็บลงฐานข้อมูล "ทุกคอลัมน์" เหมือน Excel
--   import_batches : 1 แถว = การอัปไฟล์ 1 ครั้ง (รอยืนยัน / บันทึกแล้ว / ยกเลิก)
--   sheet_columns  : หัวตารางของแต่ละชีต (ลำดับ ตัวอักษรคอลัมน์ ซ่อนหรือไม่ เป็นสูตรหรือไม่)
--   order_items    : 1 แถว = 1 Item ของชีต เก็บค่าทุกคอลัมน์ใน cells (JSON ตามชื่อหัวตาราง)
--   import_rows    : ผลเปรียบเทียบที่พักรอผู้ใช้ยืนยัน (ลบทิ้งหลังบันทึกหรือยกเลิก)
--   item_history   : ประวัติการแก้ค่าของรายการ
-- backend สร้างตารางให้เองตอนเริ่มระบบถ้า user มีสิทธิ์ (create_all) ถ้าไม่มีให้ผู้ดูแลรันไฟล์นี้
-- รันซ้ำได้ ไม่กระทบข้อมูลเดิม

CREATE TABLE IF NOT EXISTS public.import_batches (
  id serial PRIMARY KEY,
  -- ไฟล์ที่อัป: ตอนรอยืนยันมีแค่ชื่อไฟล์ใน storage (ยังไม่ขึ้นรายการไฟล์ของหน้าเว็บ)
  -- พอบันทึกจริงถึงสร้างแถวใน uploaded_files แล้วใส่ file_id ที่นี่
  stored_filename varchar(255),
  original_filename varchar(255),
  file_size integer,
  content_type varchar(100),
  file_id integer REFERENCES public.uploaded_files (id) ON DELETE SET NULL,
  lot_year integer NOT NULL,
  lot_week integer NOT NULL,
  -- pending = รอยืนยัน / committed = บันทึกแล้ว / cancelled = ยกเลิก
  state varchar(20) NOT NULL DEFAULT 'pending',
  -- true = ไฟล์มีข้อผิดพลาดที่ต้องแก้ก่อน บันทึกไม่ได้
  blocked boolean NOT NULL DEFAULT false,
  file_hash varchar(64) NOT NULL,
  -- รอบที่บันทึกล่าสุดตอนเปรียบเทียบ ใช้ตรวจว่าข้อมูลเปลี่ยนระหว่างรอยืนยันหรือไม่
  base_batch_id integer,
  summary json,
  uploaded_by_id varchar(50),
  uploaded_by_name varchar(255),
  created_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz
);

CREATE INDEX IF NOT EXISTS ix_import_batches_file_hash ON public.import_batches (file_hash);
CREATE INDEX IF NOT EXISTS ix_import_batches_state ON public.import_batches (state);

CREATE TABLE IF NOT EXISTS public.sheet_columns (
  id serial PRIMARY KEY,
  -- DOOR = ชีต DOOR FOAM / SP = ชีต Planning SP
  source varchar(10) NOT NULL,
  plan_year integer NOT NULL,
  -- ชื่อหัวตาราง (ตัดช่องว่างซ้ำ ถ้าชื่อซ้ำจะต่อท้าย " (2)", " (3)") ใช้เป็นกุญแจใน order_items.cells
  col_key varchar(300) NOT NULL,
  header text,
  position integer NOT NULL,
  letter varchar(10) NOT NULL,
  hidden boolean NOT NULL DEFAULT false,
  is_formula boolean NOT NULL DEFAULT false,
  -- false = ไฟล์รอบล่าสุดไม่มีคอลัมน์นี้แล้ว (ข้อมูลเดิมยังเก็บไว้)
  present boolean NOT NULL DEFAULT true,
  last_batch_id integer,
  CONSTRAINT uq_sheet_columns_key UNIQUE (source, plan_year, col_key)
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id serial PRIMARY KEY,
  source varchar(10) NOT NULL,
  plan_year integer NOT NULL,
  item_no integer NOT NULL,

  -- ค่าของทุกคอลัมน์ในไฟล์ ตามชื่อหัวตาราง (วันที่ = {"$d": "2026-01-06"}, สูตร = {"$f": "...", "v": ค่าที่คำนวณไว้})
  cells json NOT NULL,

  -- คอลัมน์ที่ดึงออกมาไว้ค้นหา/กรอง (ได้จาก cells เสมอ ยกเว้น finished_qty / status_sent)
  sales_doc varchar(50) NOT NULL,
  material_code varchar(100) NOT NULL,
  week varchar(10),
  create_date date,
  req_date date,
  order_qty numeric(14, 3),
  customer_po varchar(255),
  order_type varchar(50),
  job varchar(50),

  -- ระบบเป็นเจ้าของ (ตั้งจากไฟล์ครั้งแรกที่เจอรายการนี้ หลังจากนั้นไฟล์ทับไม่ได้)
  finished_qty numeric(14, 3) NOT NULL DEFAULT 0,
  status_sent varchar(30),

  -- true = ไม่อยู่ในไฟล์รอบล่าสุด (ไม่ลบ เก็บไว้ให้ตรวจ)
  missing boolean NOT NULL DEFAULT false,
  first_batch_id integer,
  last_batch_id integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_order_items_source_year_item UNIQUE (source, plan_year, item_no)
);

CREATE INDEX IF NOT EXISTS ix_order_items_week ON public.order_items (week);
CREATE INDEX IF NOT EXISTS ix_order_items_sales_doc ON public.order_items (sales_doc);

CREATE TABLE IF NOT EXISTS public.import_rows (
  id serial PRIMARY KEY,
  batch_id integer NOT NULL REFERENCES public.import_batches (id) ON DELETE CASCADE,
  source varchar(10) NOT NULL,
  plan_year integer NOT NULL,
  item_no integer,
  row_no integer,
  -- new / same / changed / conflict / error / missing
  result varchar(20) NOT NULL,
  -- cells ของแถวจากไฟล์ (ไม่เก็บถ้า same)
  data json,
  -- เฉพาะ changed: { ชื่อคอลัมน์: [ค่าเดิม, ค่าใหม่, fill|overwrite|clear] }
  diff json,
  messages json,
  -- เฉพาะ changed: apply = ใช้ค่าใหม่ / keep = คงค่าเดิม (ช่องที่เดิมว่าง "fill" ใส่ให้เสมอ)
  decision varchar(10)
);

CREATE INDEX IF NOT EXISTS ix_import_rows_batch_id ON public.import_rows (batch_id);
CREATE INDEX IF NOT EXISTS ix_import_rows_batch_result ON public.import_rows (batch_id, result);

CREATE TABLE IF NOT EXISTS public.item_history (
  id serial PRIMARY KEY,
  item_id integer NOT NULL REFERENCES public.order_items (id) ON DELETE CASCADE,
  field varchar(300) NOT NULL,
  old_value text,
  new_value text,
  -- import = มาจากไฟล์ที่อัป / user = แก้บนระบบ
  source varchar(20) NOT NULL DEFAULT 'import',
  batch_id integer,
  changed_by_id varchar(50),
  changed_by_name varchar(255),
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_item_history_item_id ON public.item_history (item_id);
