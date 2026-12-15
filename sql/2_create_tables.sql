--
-- STEP 2: Create all tables in database "sp_system" (empty tables, no data)
-- Run this after '1_create_database_and_users.sql'
--
--
-- *****************************************************************
-- BEFORE YOU RUN:
--   - Use this file on an EMPTY database only
--   - If tables already exist, this file stops and changes nothing
--   - An existing database with data: use '3_migrate_v2.sql' instead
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
--   Users      : user_roles, users, user_register, password_reset_requests,
--                password_setup_tokens, user_sessions
--   Files      : uploaded_files, import_batches, import_rows
--   Orders     : order_sheets, sheet_columns, order_items, item_history
--   Packing    : packing_lists, packing_list_items, packing_boxes, packing_box_items
--   View       : order_item_progress (packed quantity of each order item, calculated)
--   Default roles: 1 superadmin / 2 admin / 3 sales / 4 packer (no users: python -m app.create_admin)
--   Table owner = sp_admin, permissions for sp_dev
--


BEGIN;

-- ========== Stop if tables already exist ==========
DO 'BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = ''public'' AND tablename IN (''password_reset_requests'', ''password_setup_tokens'', ''uploaded_files'', ''user_register'', ''user_roles'', ''user_sessions'', ''users'', ''import_batches'', ''import_rows'', ''order_sheets'', ''sheet_columns'', ''order_items'', ''item_history'', ''packing_lists'', ''packing_list_items'', ''packing_boxes'', ''packing_box_items'')) THEN
    RAISE EXCEPTION ''Tables already exist in this database – this file is for an empty database only.'';
  END IF;
END';

-- ========== Create everything as sp_admin (owner) ==========
SET LOCAL ROLE sp_admin;

-- ======================================================================
--  ผู้ใช้ / สิทธิ์ / การเข้าระบบ
-- ======================================================================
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

ALTER TABLE ONLY public.user_register ALTER COLUMN id SET DEFAULT nextval('public.user_register_id_seq'::regclass);

ALTER TABLE ONLY public.user_roles ALTER COLUMN id SET DEFAULT nextval('public.user_roles_id_seq'::regclass);

ALTER TABLE ONLY public.user_sessions ALTER COLUMN id SET DEFAULT nextval('public.user_sessions_id_seq'::regclass);

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_token_hash_key UNIQUE (token_hash);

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

-- ======================================================================
--  ไฟล์ที่อัปโหลด / การนำเข้า
-- ======================================================================
-- uploaded_files : ไฟล์ Excel ทุกไฟล์ที่อัปขึ้นระบบ (ตัวไฟล์อยู่ใน storage ที่นี่เก็บแค่ข้อมูลไฟล์)
--                  สร้างตั้งแต่ตอนอัป  หน้า Files แสดงเฉพาะไฟล์ที่นำเข้าสำเร็จแล้ว (มี import_batches ที่ committed)
-- import_batches : การนำเข้า 1 ครั้งของไฟล์ 1 ไฟล์ (pending = รอผู้ใช้ยืนยัน / committed = บันทึกแล้ว)
--                  ยกเลิก = ลบทั้งรอบและไฟล์ทิ้ง ไม่เก็บค้าง
-- import_rows    : ผลเปรียบเทียบแต่ละแถวที่พักรอยืนยัน (ลบทิ้งหลังบันทึก)
CREATE TABLE public.uploaded_files (
    id serial PRIMARY KEY,
    original_filename varchar(255) NOT NULL,
    stored_filename varchar(255) NOT NULL CONSTRAINT uq_uploaded_files_stored UNIQUE,
    file_size integer NOT NULL,
    content_type varchar(100),
    -- SHA-256 ของเนื้อไฟล์ ใช้กันอัปไฟล์เดิมซ้ำ
    sha256 char(64) NOT NULL,
    uploaded_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_uploaded_files_size CHECK (file_size >= 0)
);
CREATE INDEX ix_uploaded_files_sha256 ON public.uploaded_files (sha256);

CREATE TABLE public.import_batches (
    id serial PRIMARY KEY,
    file_id integer NOT NULL CONSTRAINT uq_import_batches_file UNIQUE
        REFERENCES public.uploaded_files (id) ON DELETE CASCADE,
    -- สัปดาห์ตัดยอด เก็บเป็นวันจันทร์ของสัปดาห์ ISO (ปี/สัปดาห์ได้จาก isoyear / week ของวันนี้)
    cutoff_week date NOT NULL,
    state varchar(10) NOT NULL DEFAULT 'pending',
    -- true = ไฟล์มีแถวผิดรูปแบบ ต้องแก้ไฟล์ก่อน บันทึกไม่ได้
    blocked boolean NOT NULL DEFAULT false,
    -- รอบที่บันทึกล่าสุดตอนเปรียบเทียบ ใช้ตรวจว่ามีรอบอื่นบันทึกแทรกระหว่างรอยืนยันหรือไม่
    base_batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    -- สรุปผลเปรียบเทียบ / คอลัมน์ของแต่ละชีต / คำเตือน / ผลการบันทึก
    summary jsonb,
    created_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    committed_at timestamptz,
    CONSTRAINT ck_import_batches_state CHECK (state IN ('pending', 'committed')),
    CONSTRAINT ck_import_batches_committed CHECK ((state = 'committed') = (committed_at IS NOT NULL)),
    CONSTRAINT ck_import_batches_cutoff CHECK (extract(isodow FROM cutoff_week) = 1)
);
CREATE INDEX ix_import_batches_state ON public.import_batches (state);

-- ======================================================================
--  Order (ข้อมูลจากชีต DOOR FOAM / Planning SP)
-- ======================================================================
-- order_sheets  : ชีต 1 ชีต = แหล่ง (DOOR / SP) + ปีของแผน เช่น "Planning SP 2026"
-- sheet_columns : หัวตารางของแต่ละชีต (ลำดับ ตัวอักษรคอลัมน์ ซ่อน/สูตร) ใช้แสดงและ export ให้เหมือน Excel
-- order_items   : 1 แถว = 1 Item ของชีต
--                 - คอลัมน์ปกติ = ค่าที่ระบบใช้งาน (ค้นหา / แพ็ค / ออกใบ) แปลงชนิดแล้ว
--                 - cells       = ค่าดิบของแถวตามไฟล์ทุกคอลัมน์ (สำหรับเทียบตอนนำเข้า แสดง และ export กลับเป็น Excel)
--                   คอลัมน์ปกติได้จาก cells ด้วยฟังก์ชันเดียว (reader.derive_fields) ตอนนำเข้าเท่านั้น
--                 - Finshed ไม่อยู่ใน cells: ระบบเป็นเจ้าของ (ดู order_item_progress)
-- item_history  : ประวัติการแก้ค่าของรายการ
CREATE TABLE public.order_sheets (
    id serial PRIMARY KEY,
    source varchar(10) NOT NULL,
    plan_year smallint NOT NULL,
    -- ชื่อชีตจริงในไฟล์ที่นำเข้าล่าสุด
    sheet_name varchar(100) NOT NULL,
    -- การนำเข้าล่าสุดที่มีชีตนี้ (หน้าเว็บแสดงเฉพาะชีตของไฟล์ล่าสุด)
    last_batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    CONSTRAINT uq_order_sheets UNIQUE (source, plan_year),
    CONSTRAINT ck_order_sheets_source CHECK (source IN ('DOOR', 'SP')),
    CONSTRAINT ck_order_sheets_year CHECK (plan_year BETWEEN 2000 AND 2100)
);

CREATE TABLE public.sheet_columns (
    id serial PRIMARY KEY,
    sheet_id integer NOT NULL REFERENCES public.order_sheets (id) ON DELETE CASCADE,
    -- ชื่อหัวตาราง (ช่องว่างซ้ำตัดออก ชื่อซ้ำต่อท้าย " (2)") = กุญแจใน order_items.cells
    col_key varchar(300) NOT NULL,
    header text,
    position smallint NOT NULL,
    letter varchar(3) NOT NULL,
    hidden boolean NOT NULL DEFAULT false,
    is_formula boolean NOT NULL DEFAULT false,
    -- false = ไฟล์รอบล่าสุดไม่มีคอลัมน์นี้แล้ว (ข้อมูลเดิมยังเก็บไว้)
    present boolean NOT NULL DEFAULT true,
    last_batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    CONSTRAINT uq_sheet_columns_key UNIQUE (sheet_id, col_key),
    CONSTRAINT ck_sheet_columns_position CHECK (position >= 1)
);

CREATE TABLE public.order_items (
    id serial PRIMARY KEY,
    sheet_id integer NOT NULL REFERENCES public.order_sheets (id) ON DELETE RESTRICT,
    item_no integer NOT NULL,

    sales_doc text NOT NULL,
    material_code text NOT NULL,
    customer_part_no text,
    description text,
    customer_name text,
    customer_po text,
    -- WEEK ของแผน (ไฟล์เขียน "W05" = 5) ปีคือ plan_year ของชีต
    week smallint,
    create_date date,
    req_date date,
    -- จำนวนที่สั่ง (คอลัมน์ Pending) เป็นชิ้น
    order_qty integer NOT NULL,
    order_type text,
    job text,
    loading text,
    status_sent text,
    -- Finshed ตามไฟล์ตอนนำเข้ารายการครั้งแรก (งานที่แพ็คก่อนใช้ระบบ) ไฟล์รอบหลังทับไม่ได้
    -- จำนวนที่แพ็คจริงตอนนี้ = order_item_progress.finished_qty
    imported_finished_qty integer NOT NULL DEFAULT 0,

    cells jsonb NOT NULL,

    -- true = ไม่อยู่ในไฟล์รอบล่าสุด (ไม่ลบ เก็บไว้ให้ตรวจ)
    missing boolean NOT NULL DEFAULT false,
    first_batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    last_batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_order_items_sheet_item UNIQUE (sheet_id, item_no),
    CONSTRAINT ck_order_items_item_no CHECK (item_no > 0),
    CONSTRAINT ck_order_items_week CHECK (week BETWEEN 1 AND 53),
    CONSTRAINT ck_order_items_qty CHECK (order_qty >= 0),
    CONSTRAINT ck_order_items_finished CHECK (imported_finished_qty >= 0),
    CONSTRAINT ck_order_items_cells CHECK (jsonb_typeof(cells) = 'object')
);
CREATE INDEX ix_order_items_sales_doc ON public.order_items (sales_doc);
CREATE INDEX ix_order_items_material_code ON public.order_items (material_code);
CREATE INDEX ix_order_items_customer_po ON public.order_items (customer_po);

CREATE TABLE public.item_history (
    id serial PRIMARY KEY,
    item_id integer NOT NULL REFERENCES public.order_items (id) ON DELETE CASCADE,
    -- ชื่อคอลัมน์ (col_key) ที่ถูกแก้
    field varchar(300) NOT NULL,
    old_value text,
    new_value text,
    -- import = มาจากไฟล์ที่อัป / user = แก้บนระบบ
    source varchar(10) NOT NULL DEFAULT 'import',
    batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    changed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    changed_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_item_history_source CHECK (source IN ('import', 'user'))
);
CREATE INDEX ix_item_history_item_id ON public.item_history (item_id);

CREATE TABLE public.import_rows (
    id serial PRIMARY KEY,
    batch_id integer NOT NULL REFERENCES public.import_batches (id) ON DELETE CASCADE,
    -- แถวในไฟล์ (ชีตอาจยังไม่มีในระบบ จึงเก็บแหล่ง + ปีตามไฟล์)
    source varchar(10) NOT NULL,
    plan_year smallint NOT NULL,
    item_no integer,
    row_no integer,
    -- new / same / changed / conflict / error / missing
    result varchar(10) NOT NULL,
    -- cells ของแถวจากไฟล์ (ไม่เก็บถ้า same)
    data jsonb,
    -- changed / conflict: { ชื่อคอลัมน์: [ค่าเดิม, ค่าใหม่, fill|overwrite|clear] }
    diff jsonb,
    messages jsonb,
    -- เฉพาะ changed: apply = ใช้ค่าใหม่ / keep = คงค่าเดิม
    decision varchar(10),
    CONSTRAINT ck_import_rows_source CHECK (source IN ('DOOR', 'SP')),
    CONSTRAINT ck_import_rows_result CHECK (result IN ('new', 'same', 'changed', 'conflict', 'error', 'missing')),
    CONSTRAINT ck_import_rows_decision CHECK (decision IN ('apply', 'keep'))
);
CREATE INDEX ix_import_rows_batch_result ON public.import_rows (batch_id, result);

-- ======================================================================
--  Packing List
-- ======================================================================
-- ข้อมูลของ order (SO / PO / Part / จำนวนที่สั่ง) ไม่เก็บซ้ำ อ่านจาก order_items ผ่าน FK
--   packing_lists      : หัวใบ + สถานะแพ็ค + สถานะราคา (ใคร / เมื่อไร)
--   packing_list_items : รายการ order ในใบ (1 รายการอยู่ได้ใบเดียว) + ราคาต่อชิ้น
--   packing_boxes      : กล่อง (ขนาด / น้ำหนัก / จำนวน carton ที่แพ็คเหมือนกัน)
--   packing_box_items  : จำนวนของแต่ละรายการในแต่ละกล่อง (กล่องกับรายการต้องเป็นใบเดียวกัน)
CREATE TABLE public.packing_lists (
    id serial PRIMARY KEY,
    -- คีย์ที่หน้าเว็บใช้เปิดใบ: ใบปกติ = สัปดาห์__PO__SO__ลูกค้า / ใบรวม = combo__PO__ลูกค้า__เลขสุ่ม
    group_key varchar(500) NOT NULL CONSTRAINT uq_packing_lists_group_key UNIQUE,
    status varchar(10) NOT NULL DEFAULT 'draft',
    saved_at timestamptz NOT NULL DEFAULT now(),
    saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    confirmed_at timestamptz,
    confirmed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    -- ราคา (ทำหลังยืนยันแพ็คแล้ว) NULL = ยังไม่เคยบันทึกราคา
    price_status varchar(10),
    price_saved_at timestamptz,
    price_saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    price_confirmed_at timestamptz,
    price_confirmed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    -- ข้อมูลการจัดส่ง (Sales/Admin กรอกหลังยืนยันราคา) NULL = ยังไม่กรอก
    invoice_no varchar(100),
    ship_date date,
    ship_method varchar(50),
    ship_saved_at timestamptz,
    ship_saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    -- แก้อะไรก็ตามในใบ (รวมยกเลิกการยืนยัน / ราคา) ใช้เป็นเวอร์ชันข้อมูลของหน้าเว็บ
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_packing_lists_status CHECK (status IN ('draft', 'confirmed')),
    CONSTRAINT ck_packing_lists_confirmed CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL)),
    CONSTRAINT ck_packing_lists_price_status CHECK (price_status IN ('draft', 'confirmed')),
    -- ราคายืนยันได้เฉพาะใบที่ยืนยันแพ็คแล้ว
    CONSTRAINT ck_packing_lists_price_needs_confirmed CHECK (price_status IS DISTINCT FROM 'confirmed' OR status = 'confirmed'),
    CONSTRAINT ck_packing_lists_price_confirmed CHECK (price_status IS DISTINCT FROM 'confirmed' OR price_confirmed_at IS NOT NULL)
);

CREATE TABLE public.packing_list_items (
    id serial PRIMARY KEY,
    packing_list_id integer NOT NULL REFERENCES public.packing_lists (id) ON DELETE CASCADE,
    -- RESTRICT: ลบรายการ order ที่อยู่ในใบแพ็คไม่ได้ (ต้องเอาออกจากใบก่อน)
    order_item_id integer NOT NULL REFERENCES public.order_items (id) ON DELETE RESTRICT,
    -- ลำดับรายการในใบ (ตามที่ผู้ใช้จัด)
    position smallint NOT NULL DEFAULT 0,
    -- ราคาต่อชิ้น (USD)
    unit_price numeric(14, 4),
    CONSTRAINT uq_packing_list_items_order_item UNIQUE (order_item_id),
    CONSTRAINT uq_packing_list_items_id_list UNIQUE (id, packing_list_id),
    CONSTRAINT ck_packing_list_items_price CHECK (unit_price >= 0)
);
CREATE INDEX ix_packing_list_items_packing_list_id ON public.packing_list_items (packing_list_id);

CREATE TABLE public.packing_boxes (
    id serial PRIMARY KEY,
    packing_list_id integer NOT NULL REFERENCES public.packing_lists (id) ON DELETE CASCADE,
    box_no smallint NOT NULL,
    -- จำนวนกล่องที่แพ็คเหมือนกัน (ขนาด/น้ำหนักด้านล่างเป็นต่อกล่อง)
    cartons smallint NOT NULL DEFAULT 1,
    -- ซม. / กก.  ร่างที่ยังกรอกไม่ครบ = NULL (ตอนยืนยันต้องครบและ > 0)
    width numeric(10, 2),
    length numeric(10, 2),
    height numeric(10, 2),
    net_weight numeric(10, 3),
    gross_weight numeric(10, 3),
    CONSTRAINT uq_packing_boxes_no UNIQUE (packing_list_id, box_no),
    CONSTRAINT uq_packing_boxes_id_list UNIQUE (id, packing_list_id),
    CONSTRAINT ck_packing_boxes_no CHECK (box_no >= 1),
    CONSTRAINT ck_packing_boxes_cartons CHECK (cartons >= 1),
    CONSTRAINT ck_packing_boxes_size CHECK (width >= 0 AND length >= 0 AND height >= 0 AND net_weight >= 0 AND gross_weight >= 0)
);

CREATE TABLE public.packing_box_items (
    box_id integer NOT NULL,
    list_item_id integer NOT NULL,
    packing_list_id integer NOT NULL,
    -- จำนวนชิ้นรวมทุก carton ของกล่องแบบนี้ (หารด้วย cartons ลงตัว)
    qty integer NOT NULL,
    -- ลำดับในกล่อง (ตามที่ผู้ใช้ใส่)
    position smallint NOT NULL DEFAULT 0,
    PRIMARY KEY (box_id, list_item_id),
    -- กล่องกับรายการต้องเป็นของใบเดียวกัน
    CONSTRAINT fk_packing_box_items_box FOREIGN KEY (box_id, packing_list_id)
        REFERENCES public.packing_boxes (id, packing_list_id) ON DELETE CASCADE,
    CONSTRAINT fk_packing_box_items_list_item FOREIGN KEY (list_item_id, packing_list_id)
        REFERENCES public.packing_list_items (id, packing_list_id) ON DELETE CASCADE,
    CONSTRAINT ck_packing_box_items_qty CHECK (qty > 0)
);
CREATE INDEX ix_packing_box_items_list_item_id ON public.packing_box_items (list_item_id);

-- ======================================================================
--  ความคืบหน้าของแต่ละรายการ (คำนวณ ไม่เก็บซ้ำ)
-- ======================================================================
-- finished_qty = จำนวนในกล่องของใบที่ยืนยันแล้ว / ยังไม่อยู่ในใบที่ยืนยัน = Finshed ตามไฟล์ตอนนำเข้า
-- finished_at  = เวลาที่ยืนยันใบนั้น
-- ยกเลิกการยืนยันใบ ค่าก็กลับเป็นของเดิมเอง ไม่ต้องจำค่าก่อนยืนยันไว้
CREATE VIEW public.order_item_progress AS
SELECT i.id AS order_item_id,
       COALESCE(p.packed, i.imported_finished_qty) AS finished_qty,
       p.confirmed_at AS finished_at,
       p.packing_list_id
FROM public.order_items i
LEFT JOIN (
    SELECT li.order_item_id, li.packing_list_id, pl.confirmed_at, sum(bi.qty)::integer AS packed
    FROM public.packing_list_items li
    JOIN public.packing_lists pl ON pl.id = li.packing_list_id AND pl.status = 'confirmed'
    JOIN public.packing_box_items bi ON bi.list_item_id = li.id
    GROUP BY li.order_item_id, li.packing_list_id, pl.confirmed_at
) p ON p.order_item_id = i.id;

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