--
-- STEP 2: Create all tables in database "sp_system" (empty tables, no data)
-- Run this after '1_create_database_and_users.sql'
--
--
-- *****************************************************************
-- BEFORE YOU RUN:
--   - Use this file on an EMPTY database only
--   - If tables already exist, this file stops and changes nothing
--   - To restore data, do NOT use this file. Use a backup file (sp_system_*.sql)
--
-- *****************************************************************
--
--
-- HOW TO RUN (choose one):
--   A) SQL Client (e.g. pgAdmin, DBeaver, HeidiSQL):
--        1. Connect to database "sp_system" as user "postgres" (or "sp_admin")
--        2. Open this file and run
--   B) Command line:
--        psql -U postgres -h localhost -d sp_system -v ON_ERROR_STOP=1 -f sql/2_create_tables.sql
--
--
-- WHAT THIS FILE CREATES:
--   - All tables of the latest structure (users, sessions, requests, uploaded_files,
--     packing_lists, order import tables), PK, FK, indexes
--   - Default roles: 1 superadmin / 2 admin / 3 sales / 4 packer (no users: see dev_seed_users.sql)
--   - Table owner = sp_admin
--   - Permissions for sp_dev
--


BEGIN;

-- ========== Stop if tables already exist ==========
DO 'BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = ''public'' AND tablename IN (''password_reset_requests'', ''password_setup_tokens'', ''uploaded_files'', ''user_register'', ''user_roles'', ''user_sessions'', ''users'', ''packing_lists'', ''import_batches'', ''sheet_columns'', ''order_items'', ''import_rows'', ''item_history'')) THEN
    RAISE EXCEPTION ''Tables already exist in this database – this file is for an empty database only.'';
  END IF;
END';

-- ========== Create everything as sp_admin (owner) ==========
SET LOCAL ROLE sp_admin;

-- ========== Tables / Sequences / Keys / Indexes ==========
CREATE TABLE public.password_reset_requests (
    id integer NOT NULL,
    employee_id character varying(50) NOT NULL,
    first_name character varying(50) NOT NULL,
    last_name character varying(50) NOT NULL,
    email character varying(255) NOT NULL,
    user_id character varying(50),
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    reviewed_by character varying(50),
    reviewed_at timestamp with time zone,
    reject_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT password_reset_requests_status_check CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('approved'::character varying)::text, ('rejected'::character varying)::text, ('completed'::character varying)::text])))
);

CREATE SEQUENCE public.password_reset_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.password_reset_requests_id_seq OWNED BY public.password_reset_requests.id;

CREATE TABLE public.password_setup_tokens (
    id integer NOT NULL,
    token_hash character varying(64) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_by character varying(50),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    used_at timestamp with time zone,
    revoked_at timestamp with time zone
);

CREATE SEQUENCE public.password_setup_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.password_setup_tokens_id_seq OWNED BY public.password_setup_tokens.id;

CREATE TABLE public.uploaded_files (
    id integer NOT NULL,
    original_filename character varying(255) NOT NULL,
    stored_filename character varying(255) NOT NULL,
    file_size integer NOT NULL,
    content_type character varying(100),
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    week_no integer DEFAULT 0 NOT NULL,
    file_data bytea,
    file_sha256 character varying(64)
);

CREATE SEQUENCE public.uploaded_files_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.uploaded_files_id_seq OWNED BY public.uploaded_files.id;

CREATE TABLE public.user_register (
    id integer NOT NULL,
    employee_id character varying(50) NOT NULL,
    first_name character varying(50) NOT NULL,
    last_name character varying(50) NOT NULL,
    email character varying(255) NOT NULL,
    role_id integer NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    reviewed_by character varying(50),
    reviewed_at timestamp with time zone,
    reject_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_register_status_check CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('approved'::character varying)::text, ('rejected'::character varying)::text, ('completed'::character varying)::text])))
);

CREATE SEQUENCE public.user_register_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.user_register_id_seq OWNED BY public.user_register.id;

CREATE TABLE public.user_roles (
    id integer NOT NULL,
    role character varying(30) NOT NULL,
    name character varying(100) NOT NULL
);

CREATE SEQUENCE public.user_roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.user_roles_id_seq OWNED BY public.user_roles.id;

CREATE TABLE public.user_sessions (
    id integer NOT NULL,
    token_hash character varying(64) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE SEQUENCE public.user_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.user_sessions_id_seq OWNED BY public.user_sessions.id;

CREATE TABLE public.users (
    user_id character varying(50) NOT NULL,
    first_name character varying(50) NOT NULL,
    last_name character varying(50) NOT NULL,
    email character varying(255) NOT NULL,
    role_id integer NOT NULL,
    password_hash character varying(255),
    is_active boolean DEFAULT true NOT NULL,
    must_change_password boolean DEFAULT false NOT NULL,
    register_id integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.password_reset_requests ALTER COLUMN id SET DEFAULT nextval('public.password_reset_requests_id_seq'::regclass);

ALTER TABLE ONLY public.password_setup_tokens ALTER COLUMN id SET DEFAULT nextval('public.password_setup_tokens_id_seq'::regclass);

ALTER TABLE ONLY public.uploaded_files ALTER COLUMN id SET DEFAULT nextval('public.uploaded_files_id_seq'::regclass);

ALTER TABLE ONLY public.user_register ALTER COLUMN id SET DEFAULT nextval('public.user_register_id_seq'::regclass);

ALTER TABLE ONLY public.user_roles ALTER COLUMN id SET DEFAULT nextval('public.user_roles_id_seq'::regclass);

ALTER TABLE ONLY public.user_sessions ALTER COLUMN id SET DEFAULT nextval('public.user_sessions_id_seq'::regclass);

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY public.uploaded_files
    ADD CONSTRAINT uploaded_files_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.uploaded_files
    ADD CONSTRAINT uploaded_files_stored_filename_key UNIQUE (stored_filename);

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT user_register_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_key UNIQUE (role);

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);

CREATE INDEX ix_password_reset_requests_status ON public.password_reset_requests USING btree (status);

CREATE INDEX ix_uploaded_files_id ON public.uploaded_files USING btree (id);

CREATE INDEX ix_user_register_status ON public.user_register USING btree (status);

CREATE INDEX ix_user_sessions_user_id ON public.user_sessions USING btree (user_id);

-- No duplicate requests / registrations
CREATE UNIQUE INDEX ux_password_reset_requests_pending ON public.password_reset_requests USING btree (employee_id) WHERE ((status)::text = 'pending'::text);

CREATE UNIQUE INDEX ux_password_setup_tokens_active ON public.password_setup_tokens USING btree (user_id) WHERE ((used_at IS NULL) AND (revoked_at IS NULL));

CREATE UNIQUE INDEX ux_user_register_email ON public.user_register USING btree (lower((email)::text)) WHERE ((status)::text <> 'rejected'::text);

CREATE UNIQUE INDEX ux_user_register_employee ON public.user_register USING btree (employee_id) WHERE ((status)::text <> 'rejected'::text);

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT fk_user_register_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES public.users(user_id) ON DELETE SET NULL;

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(user_id) ON DELETE SET NULL;

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(user_id) ON DELETE SET NULL;

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT user_register_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id);

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_register_id_fkey FOREIGN KEY (register_id) REFERENCES public.user_register(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id);

-- ========== Packing List (เดิม 3_add_packing_lists.sql + 5_add_packing_members.sql) ==========
-- เก็บกล่องและสถานะ Packing List ของแต่ละใบสั่งซื้อ
CREATE TABLE public.packing_lists (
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
  confirmed_by_name varchar(255),
  -- ใบที่รวมหลาย SO ของ PO เดียวกัน: คีย์ใบย่อยที่รวมอยู่ (ใบปกติ = NULL)
  members json,
  -- ราคา USD ของใบนี้ + สถานะยืนยันราคา
  -- ฐานข้อมูลที่สร้างไว้ก่อนแล้ว ให้ผู้ดูแลรัน: ALTER TABLE public.packing_lists ADD COLUMN price json;
  price json
);

CREATE INDEX ix_packing_lists_id ON public.packing_lists (id);
CREATE INDEX ix_packing_lists_group_key ON public.packing_lists (group_key);

-- ========== Order Import (เดิม 4_add_order_import.sql) ==========
-- นำเข้าไฟล์ติดตามออเดอร์ (DOOR FOAM / Planning SP) เก็บลงฐานข้อมูล "ทุกคอลัมน์" เหมือน Excel
--   import_batches : 1 แถว = การอัปไฟล์ 1 ครั้ง (รอยืนยัน / บันทึกแล้ว / ยกเลิก)
--   sheet_columns  : หัวตารางของแต่ละชีต (ลำดับ ตัวอักษรคอลัมน์ ซ่อนหรือไม่ เป็นสูตรหรือไม่)
--   order_items    : 1 แถว = 1 Item ของชีต เก็บค่าทุกคอลัมน์ใน cells (JSON ตามชื่อหัวตาราง)
--   import_rows    : ผลเปรียบเทียบที่พักรอผู้ใช้ยืนยัน (ลบทิ้งหลังบันทึกหรือยกเลิก)
--   item_history   : ประวัติการแก้ค่าของรายการ
CREATE TABLE public.import_batches (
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

CREATE INDEX ix_import_batches_file_hash ON public.import_batches (file_hash);
CREATE INDEX ix_import_batches_state ON public.import_batches (state);

CREATE TABLE public.sheet_columns (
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

CREATE TABLE public.order_items (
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

CREATE INDEX ix_order_items_week ON public.order_items (week);
CREATE INDEX ix_order_items_sales_doc ON public.order_items (sales_doc);

CREATE TABLE public.import_rows (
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

CREATE INDEX ix_import_rows_batch_id ON public.import_rows (batch_id);
CREATE INDEX ix_import_rows_batch_result ON public.import_rows (batch_id, result);

CREATE TABLE public.item_history (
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

CREATE INDEX ix_item_history_item_id ON public.item_history (item_id);

-- ========== Default Data: Roles ==========
--   role             = used to check permissions. **DO NOT change**
--   name             = display name. **can be changed**
--   superadmin       = the first admin, created by: python -m app.create_admin
INSERT INTO public.user_roles (id, role, name) VALUES
    (1, 'superadmin', 'System Administrator'),
    (2, 'admin',      'Administrator'),
    (3, 'sales',      'Sales Officer'),
    (4, 'packer',     'Packing Officer');
SELECT pg_catalog.setval('public.user_roles_id_seq', 4, true);

-- ========== Permissions for sp_dev ==========
--   Can:    SELECT, INSERT, UPDATE, DELETE data
--   Cannot: CREATE, ALTER, DROP, TRUNCATE tables
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sp_dev;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sp_dev;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO sp_dev;

-- New tables created by sp_admin later get the same permissions automatically
ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sp_dev;
ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sp_dev;

-- New tables created by postgres later (e.g. backend connects as postgres) get the same permissions too
-- Works only when you run this file as postgres (superuser). If you run as sp_admin, this part is skipped
RESET ROLE;
DO 'BEGIN
  IF (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO sp_admin'';
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO sp_admin'';
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sp_dev'';
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sp_dev'';
  END IF;
END';

COMMIT;