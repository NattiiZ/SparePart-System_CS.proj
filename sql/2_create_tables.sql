--
-- STEP 2: Create all tables in database "sp_system" (empty tables, no data)
-- Run this after '1_create_database_and_users.sql'
--
-- *****************************************************************
-- BEFORE YOU RUN:
--   - Use this file on an EMPTY database only
--   - If tables already exist, this file stops and changes nothing
--   - To keep existing users, run the carry-over file (db-backups/3_carry_over_users.sql, not in git) right after this file
-- *****************************************************************
--
-- HOW TO RUN (choose one):
--   A) SQL client (pgAdmin, DBeaver, HeidiSQL): connect to "sp_system" as "postgres" (or "sp_admin"), open this file, run
--   B) Command line:
--        psql -U postgres -h localhost -d sp_system -v ON_ERROR_STOP=1 -f sql/2_create_tables.sql
--
-- WHAT THIS FILE CREATES:
--   Users    : user_roles, users, registration_requests, password_reset_requests, password_setup_tokens, user_sessions
--   Import   : imports (1 uploaded file = 1 import), import_rows (compare results waiting for confirmation)
--   Orders   : orders (1 row = 1 Item of DOOR / SP in a plan year), order_history
--   Packing  : packing_lists, packing_list_items, packing_boxes, packing_box_items
--   View     : order_progress (packed quantity of each order, calculated from confirmed packing lists)
--   Default roles: 1 superadmin / 2 admin / 3 sales / 4 packer (no users: python -m app.create_admin)
--   Table owner = sp_admin, permissions for sp_dev
--
-- DESIGN RULES
--   - Every table has a simple primary key (serial id; users = user_id)
--   - Each value is stored once. Packed quantity is never stored on orders: it is calculated (view order_progress)
--   - Columns in the order file are fixed (see backend app/services/orders/columns.py). Only columns the
--     file owns are stored. System columns (Status Packed, Finshed, Balance, Update, CF. Delivery date,
--     Status, Packing List) come from the system when exporting
--   - CHECK / UNIQUE / FK guard the data even if the backend has a bug


BEGIN;

-- ========== Stop if tables already exist ==========
DO 'BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = ''public'') THEN
    RAISE EXCEPTION ''Tables already exist in this database - this file is for an empty database only.'';
  END IF;
END';

-- ========== Create everything as sp_admin (owner) ==========
SET LOCAL ROLE sp_admin;

-- ======================================================================
--  Users / roles / sign-in
-- ======================================================================
CREATE TABLE public.user_roles (
    id serial PRIMARY KEY,
    -- code used in permission checks: DO NOT change (superadmin / admin / sales / packer)
    code varchar(30) NOT NULL CONSTRAINT uq_user_roles_code UNIQUE,
    -- display name: can be changed
    name varchar(100) NOT NULL
);

-- registration requests (approved = becomes a row in users)
CREATE TABLE public.registration_requests (
    id serial PRIMARY KEY,
    employee_id varchar(50) NOT NULL,
    first_name varchar(50) NOT NULL,
    last_name varchar(50) NOT NULL,
    email varchar(255) NOT NULL,
    role_id integer NOT NULL REFERENCES public.user_roles (id),
    status varchar(20) NOT NULL DEFAULT 'pending',
    reviewed_by varchar(50),
    reviewed_at timestamptz,
    reject_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_registration_requests_status CHECK (status IN ('pending', 'approved', 'rejected', 'completed'))
);
CREATE INDEX ix_registration_requests_status ON public.registration_requests (status);
-- one open request per employee / email
CREATE UNIQUE INDEX ux_registration_requests_employee ON public.registration_requests (employee_id) WHERE status <> 'rejected';
CREATE UNIQUE INDEX ux_registration_requests_email ON public.registration_requests (lower(email)) WHERE status <> 'rejected';

CREATE TABLE public.users (
    -- employee id
    user_id varchar(50) PRIMARY KEY,
    first_name varchar(50) NOT NULL,
    last_name varchar(50) NOT NULL,
    email varchar(255) NOT NULL CONSTRAINT uq_users_email UNIQUE,
    role_id integer NOT NULL REFERENCES public.user_roles (id),
    -- NULL = password not set yet
    password_hash varchar(255),
    is_active boolean NOT NULL DEFAULT true,
    must_change_password boolean NOT NULL DEFAULT false,
    register_id integer REFERENCES public.registration_requests (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.registration_requests
    ADD CONSTRAINT fk_registration_requests_reviewed_by FOREIGN KEY (reviewed_by)
    REFERENCES public.users (user_id) ON DELETE SET NULL;

CREATE TABLE public.password_reset_requests (
    id serial PRIMARY KEY,
    employee_id varchar(50) NOT NULL,
    first_name varchar(50) NOT NULL,
    last_name varchar(50) NOT NULL,
    email varchar(255) NOT NULL,
    user_id varchar(50) REFERENCES public.users (user_id) ON DELETE CASCADE,
    status varchar(20) NOT NULL DEFAULT 'pending',
    reviewed_by varchar(50) REFERENCES public.users (user_id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    reject_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_password_reset_requests_status CHECK (status IN ('pending', 'approved', 'rejected', 'completed'))
);
CREATE INDEX ix_password_reset_requests_status ON public.password_reset_requests (status);
CREATE UNIQUE INDEX ux_password_reset_requests_pending ON public.password_reset_requests (employee_id) WHERE status = 'pending';

CREATE TABLE public.password_setup_tokens (
    id serial PRIMARY KEY,
    token_hash varchar(64) NOT NULL CONSTRAINT uq_password_setup_tokens_hash UNIQUE,
    user_id varchar(50) NOT NULL REFERENCES public.users (user_id) ON DELETE CASCADE,
    created_by varchar(50) REFERENCES public.users (user_id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    used_at timestamptz,
    revoked_at timestamptz,
    expires_at timestamptz   -- ลิงก์หมดอายุ (null = ลิงก์เก่าก่อนมีกฎนี้ ไม่หมดอายุ); ตั้งค่าโดยแอป = created_at + SETUP_TOKEN_AGE
);
-- one usable link per user
CREATE UNIQUE INDEX ux_password_setup_tokens_active ON public.password_setup_tokens (user_id)
    WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE TABLE public.user_sessions (
    id serial PRIMARY KEY,
    token_hash varchar(64) NOT NULL CONSTRAINT uq_user_sessions_hash UNIQUE,
    user_id varchar(50) NOT NULL REFERENCES public.users (user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_user_sessions_user_id ON public.user_sessions (user_id);

-- ======================================================================
--  Import (1 uploaded Excel file = 1 import)
-- ======================================================================
-- pending   = compared, waiting for the user to confirm (cancel = the row and the file are deleted)
-- committed = saved into orders. The Files page shows committed imports only
CREATE TABLE public.imports (
    id serial PRIMARY KEY,
    original_filename varchar(255) NOT NULL,
    -- file name in storage
    stored_filename varchar(255) NOT NULL CONSTRAINT uq_imports_stored UNIQUE,
    file_size integer NOT NULL,
    content_type varchar(100),
    -- SHA-256 of the file content (the same file cannot be saved twice)
    sha256 char(64) NOT NULL,
    -- plan year chosen on the upload page (sheet names have no year)
    plan_year smallint NOT NULL,
    -- cut-off week: Monday of the ISO week
    cutoff_week date NOT NULL,
    status varchar(10) NOT NULL DEFAULT 'pending',
    -- true = the file has rows with errors: cannot be saved
    blocked boolean NOT NULL DEFAULT false,
    -- latest committed import when this one was compared (detects another import saved in between)
    base_import_id integer REFERENCES public.imports (id) ON DELETE SET NULL,
    -- counts / sheets / warnings / result of saving
    summary jsonb,
    uploaded_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    committed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    committed_at timestamptz,
    CONSTRAINT ck_imports_size CHECK (file_size >= 0),
    CONSTRAINT ck_imports_year CHECK (plan_year BETWEEN 2000 AND 2100),
    CONSTRAINT ck_imports_cutoff CHECK (extract(isodow FROM cutoff_week) = 1),
    CONSTRAINT ck_imports_status CHECK (status IN ('pending', 'committed')),
    CONSTRAINT ck_imports_committed CHECK ((status = 'committed') = (committed_at IS NOT NULL))
);
CREATE INDEX ix_imports_status ON public.imports (status);
-- the same file content can be committed only once
CREATE UNIQUE INDEX ux_imports_sha256_committed ON public.imports (sha256) WHERE status = 'committed';

-- one row of the file, compared with orders (deleted when the import is saved or cancelled)
CREATE TABLE public.import_rows (
    id serial PRIMARY KEY,
    import_id integer NOT NULL REFERENCES public.imports (id) ON DELETE CASCADE,
    source varchar(10) NOT NULL,
    item_no integer,
    -- row number in the Excel sheet
    row_no integer,
    result varchar(10) NOT NULL,
    -- values of the row from the file (not stored when same)
    data jsonb,
    -- changed / conflict: { column: [old, new, fill|overwrite|clear] }
    diff jsonb,
    messages jsonb,
    -- changed only: apply = use the file value / keep = keep the system value
    decision varchar(10),
    CONSTRAINT ck_import_rows_source CHECK (source IN ('DOOR', 'SP')),
    CONSTRAINT ck_import_rows_result CHECK (result IN ('new', 'same', 'changed', 'conflict', 'error', 'missing')),
    CONSTRAINT ck_import_rows_decision CHECK (decision IN ('apply', 'keep'))
);
CREATE INDEX ix_import_rows_import_result ON public.import_rows (import_id, result);

-- ======================================================================
--  Orders (DOOR FOAM / Planning SP)
-- ======================================================================
-- 1 row = 1 Item. Item numbers run through the year, DOOR and SP numbered separately
CREATE TABLE public.orders (
    id serial PRIMARY KEY,
    source varchar(10) NOT NULL,
    plan_year smallint NOT NULL,
    item_no integer NOT NULL,

    -- columns from the file (the file owns them)
    line text,
    customer_name text,
    sales_doc text NOT NULL,
    customer_po text,
    customer_part_no text,
    material_code text NOT NULL,
    description text,
    product text,
    -- WEEK of the plan ("W05" = 5)
    week smallint NOT NULL,
    create_date date NOT NULL,
    req_date date NOT NULL,
    -- ordered quantity (column Pending), pieces. 0 = cancelled
    order_qty integer NOT NULL,
    loading text,
    order_type text,
    job text,
    sp_remark text,
    sale_remark text,

    -- true = not in the latest file of its week any more (kept for checking, not deleted)
    missing boolean NOT NULL DEFAULT false,
    created_import_id integer REFERENCES public.imports (id) ON DELETE SET NULL,
    updated_import_id integer REFERENCES public.imports (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_orders_item UNIQUE (source, plan_year, item_no),
    CONSTRAINT ck_orders_source CHECK (source IN ('DOOR', 'SP')),
    CONSTRAINT ck_orders_year CHECK (plan_year BETWEEN 2000 AND 2100),
    CONSTRAINT ck_orders_item_no CHECK (item_no > 0),
    CONSTRAINT ck_orders_week CHECK (week BETWEEN 1 AND 53),
    CONSTRAINT ck_orders_qty CHECK (order_qty >= 0),
    CONSTRAINT ck_orders_sales_doc CHECK (btrim(sales_doc) <> ''),
    CONSTRAINT ck_orders_material CHECK (btrim(material_code) <> '')
);
CREATE INDEX ix_orders_sales_doc ON public.orders (sales_doc);
CREATE INDEX ix_orders_material_code ON public.orders (material_code);
CREATE INDEX ix_orders_customer_po ON public.orders (customer_po);

-- every change of an order value (from an import or from a user)
CREATE TABLE public.order_history (
    id serial PRIMARY KEY,
    order_id integer NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
    -- column name (see columns.py)
    field varchar(50) NOT NULL,
    old_value text,
    new_value text,
    source varchar(10) NOT NULL DEFAULT 'import',
    import_id integer REFERENCES public.imports (id) ON DELETE SET NULL,
    changed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    changed_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_order_history_source CHECK (source IN ('import', 'user'))
);
CREATE INDEX ix_order_history_order_id ON public.order_history (order_id);

-- ======================================================================
--  Packing List
-- ======================================================================
--   packing_lists      : header + packing / price / shipment status (who / when)
--   packing_list_items : orders in the list (1 order in 1 list only) + unit price
--   packing_boxes      : boxes (size / weight / number of identical cartons)
--   packing_box_items  : quantity of each order in each box (box and order must be in the same list)
CREATE TABLE public.packing_lists (
    id serial PRIMARY KEY,
    -- key the web page opens a list with: normal = week__PO__SO__customer / combined = combo__PO__customer__random
    group_key varchar(500) NOT NULL CONSTRAINT uq_packing_lists_group_key UNIQUE,
    status varchar(10) NOT NULL DEFAULT 'draft',
    saved_at timestamptz NOT NULL DEFAULT now(),
    saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    confirmed_at timestamptz,
    confirmed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    -- price (after packing is confirmed). NULL = never saved
    price_status varchar(10),
    price_saved_at timestamptz,
    price_saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    price_confirmed_at timestamptz,
    price_confirmed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    -- shipment (after price is confirmed). NULL = not filled in
    invoice_no varchar(100),
    ship_date date,
    ship_method varchar(50),
    ship_saved_at timestamptz,
    ship_saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    -- any change in the list: data version of the web page
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_packing_lists_status CHECK (status IN ('draft', 'confirmed')),
    CONSTRAINT ck_packing_lists_confirmed CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL)),
    CONSTRAINT ck_packing_lists_price_status CHECK (price_status IN ('draft', 'confirmed')),
    CONSTRAINT ck_packing_lists_price_needs_confirmed CHECK (price_status IS DISTINCT FROM 'confirmed' OR status = 'confirmed'),
    CONSTRAINT ck_packing_lists_price_confirmed CHECK (price_status IS DISTINCT FROM 'confirmed' OR price_confirmed_at IS NOT NULL)
);

CREATE TABLE public.packing_list_items (
    id serial PRIMARY KEY,
    packing_list_id integer NOT NULL REFERENCES public.packing_lists (id) ON DELETE CASCADE,
    -- RESTRICT: an order in a packing list cannot be deleted
    order_id integer NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
    position smallint NOT NULL DEFAULT 0,
    -- unit price (USD)
    unit_price numeric(14, 4),
    CONSTRAINT uq_packing_list_items_order UNIQUE (order_id),
    CONSTRAINT uq_packing_list_items_id_list UNIQUE (id, packing_list_id),
    CONSTRAINT ck_packing_list_items_price CHECK (unit_price >= 0)
);
CREATE INDEX ix_packing_list_items_packing_list_id ON public.packing_list_items (packing_list_id);

CREATE TABLE public.packing_boxes (
    id serial PRIMARY KEY,
    packing_list_id integer NOT NULL REFERENCES public.packing_lists (id) ON DELETE CASCADE,
    box_no smallint NOT NULL,
    -- identical cartons (size / weight below are per carton)
    cartons smallint NOT NULL DEFAULT 1,
    -- cm / kg. NULL while a draft is incomplete (must be filled and > 0 to confirm)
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
    -- pieces in all cartons of this box
    qty integer NOT NULL,
    position smallint NOT NULL DEFAULT 0,
    PRIMARY KEY (box_id, list_item_id),
    -- box and order must belong to the same list
    CONSTRAINT fk_packing_box_items_box FOREIGN KEY (box_id, packing_list_id)
        REFERENCES public.packing_boxes (id, packing_list_id) ON DELETE CASCADE,
    CONSTRAINT fk_packing_box_items_list_item FOREIGN KEY (list_item_id, packing_list_id)
        REFERENCES public.packing_list_items (id, packing_list_id) ON DELETE CASCADE,
    CONSTRAINT ck_packing_box_items_qty CHECK (qty > 0)
);
CREATE INDEX ix_packing_box_items_list_item_id ON public.packing_box_items (list_item_id);

-- ======================================================================
--  Progress of each order (calculated, never stored)
-- ======================================================================
-- finished_qty = pieces in boxes of a confirmed packing list (0 = not packed)
-- finished_at  = when that list was confirmed. Reopening the list puts it back automatically
CREATE VIEW public.order_progress AS
SELECT o.id AS order_id,
       COALESCE(p.packed, 0) AS finished_qty,
       p.confirmed_at AS finished_at,
       p.packing_list_id
FROM public.orders o
LEFT JOIN (
    SELECT li.order_id, li.packing_list_id, pl.confirmed_at, sum(bi.qty)::integer AS packed
    FROM public.packing_list_items li
    JOIN public.packing_lists pl ON pl.id = li.packing_list_id AND pl.status = 'confirmed'
    JOIN public.packing_box_items bi ON bi.list_item_id = li.id
    GROUP BY li.order_id, li.packing_list_id, pl.confirmed_at
) p ON p.order_id = o.id;

-- ========== Default data: roles ==========
--   code = used to check permissions. **DO NOT change**   name = display name. **can be changed**
INSERT INTO public.user_roles (id, code, name) VALUES
    (1, 'superadmin', 'System Administrator'),
    (2, 'admin',      'Administrator'),
    (3, 'sales',      'Sales Officer'),
    (4, 'packer',     'Packing Officer');
SELECT pg_catalog.setval('public.user_roles_id_seq', 4, true);

-- ========== Permissions for sp_app and sp_dev ==========
--   Can:    SELECT, INSERT, UPDATE, DELETE data
--   Cannot: CREATE, ALTER, DROP, TRUNCATE tables
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sp_app, sp_dev;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sp_app, sp_dev;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO sp_app, sp_dev;

-- New tables created by sp_admin later get the same permissions automatically
ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sp_app, sp_dev;
ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sp_app, sp_dev;

-- New tables created by postgres later get the same permissions too (only when run as postgres)
RESET ROLE;
DO 'BEGIN
  IF (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO sp_admin'';
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO sp_admin'';
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sp_app, sp_dev'';
    EXECUTE ''ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sp_app, sp_dev'';
  END IF;
END';

COMMIT;
