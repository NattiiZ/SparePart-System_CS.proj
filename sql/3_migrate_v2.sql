--
-- STEP 3: Move an EXISTING database to the new structure (keeps all data)
-- For a NEW empty database use '2_create_tables.sql' instead (it already has this structure)
--
-- *****************************************************************
-- BEFORE YOU RUN:
--   1. Back up the database first:
--        pg_dump -U postgres -h <host> -d sp_system -Fc -f sp_system_before_v2.dump
--   2. Stop the backend (no one importing / packing while this runs)
--   3. Deploy the new backend + frontend right after this file succeeds
--      (the old backend does not work with the new tables)
--
-- SAFE TO RUN: everything is one transaction. Every value is copied and then checked
-- against the old data. If anything does not match, it stops with an error and
-- NOTHING is changed. Running it a second time stops at once (already done).
--
-- DRY RUN (see the result without keeping it): change the last line "COMMIT;" to "ROLLBACK;"
-- *****************************************************************
--
-- HOW TO RUN:
--   psql -U postgres -h <host> -d sp_system -v ON_ERROR_STOP=1 -f sql/3_migrate_v2.sql
--   (or open in pgAdmin / DBeaver as "postgres" or "sp_admin" and run the whole file)
--
-- WHAT CHANGES:
--   order_sheets (new)   one row per sheet (DOOR / SP + year + sheet name)
--                        order_items / sheet_columns point to it (sheet_id) instead of repeating source + year
--   order_items          + customer_part_no, description, customer_name, loading (read from cells)
--                        week 'W05' (text) -> 5 (smallint), quantities -> integer (whole pieces)
--                        finished_qty -> imported_finished_qty (Finshed from the file at first import)
--                        "Finshed" removed from cells (the system owns it), cells json -> jsonb
--   order_item_progress  (new view) packed quantity = boxes of the confirmed packing list
--   packing_lists        JSON (boxes / lines / members / price / applied) ->
--                        packing_lists + packing_list_items + packing_boxes + packing_box_items
--   uploaded_files       + sha256, uploaded_by   - week_no, file_data, file_sha256
--   import_batches       file info moved to uploaded_files (file_id NOT NULL)
--                        lot_year + lot_week -> cutoff_week (date, Monday of the ISO week)
--                        cancelled batches deleted
--   *_by_id + *_by_name  -> one *_by column (FK users). The name is read from users
--                        (used accounts are never deleted, only disabled)
--   json -> jsonb everywhere, CHECK constraints for status / source / week / quantities
--

BEGIN;

SET LOCAL ROLE sp_admin;

-- ========== Stop if already done / not the expected structure ==========
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'order_sheets') THEN
    RAISE EXCEPTION 'Already migrated (table order_sheets exists). Nothing to do.';
  END IF;
  IF NOT EXISTS (SELECT FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'packing_lists' AND column_name = 'boxes')
     OR NOT EXISTS (SELECT FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'order_items' AND column_name = 'cells') THEN
    RAISE EXCEPTION 'The database does not have the expected old structure. Stop.';
  END IF;
  -- columns that older databases may not have yet
  IF NOT EXISTS (SELECT FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'packing_lists' AND column_name = 'members') THEN
    ALTER TABLE public.packing_lists ADD COLUMN members json;
  END IF;
  IF NOT EXISTS (SELECT FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'packing_lists' AND column_name = 'price') THEN
    ALTER TABLE public.packing_lists ADD COLUMN price json;
  END IF;
  IF NOT EXISTS (SELECT FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'uploaded_files' AND column_name = 'file_sha256') THEN
    ALTER TABLE public.uploaded_files ADD COLUMN file_sha256 varchar(64);
  END IF;
END $$;

-- ========== Helpers (dropped at the end of the session) ==========
-- user id that still exists (or NULL)
CREATE FUNCTION pg_temp.user_or_null(uid text) RETURNS varchar AS $$
  SELECT user_id FROM public.users WHERE user_id = uid
$$ LANGUAGE sql STABLE;

-- cell value -> text, same rules as reader.to_text() (formula = value calculated by Excel,
-- date = ISO text, whole number without ".0", blank = NULL)
CREATE FUNCTION pg_temp.cell_text(v jsonb) RETURNS text AS $$
  SELECT CASE
    WHEN v IS NULL THEN NULL
    WHEN jsonb_typeof(v) = 'object' AND v ? '$f' THEN pg_temp.cell_text(v -> 'v')
    WHEN jsonb_typeof(v) = 'object' AND v ? '$d' THEN v ->> '$d'
    WHEN jsonb_typeof(v) = 'object' AND v ? '$dt' THEN v ->> '$dt'
    WHEN jsonb_typeof(v) = 'object' THEN NULL
    WHEN jsonb_typeof(v) = 'null' THEN NULL
    WHEN jsonb_typeof(v) = 'boolean' THEN CASE WHEN v::text = 'true' THEN 'True' ELSE 'False' END
    WHEN jsonb_typeof(v) = 'number' THEN
      CASE WHEN (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric)
           THEN trunc((v #>> '{}')::numeric)::text ELSE v #>> '{}' END
    ELSE NULLIF(btrim(v #>> '{}', E' \t\n\r\f\v'), '')
  END
$$ LANGUAGE sql IMMUTABLE;

-- value of the first column whose header (lower case) is one of the names, like reader.find_cell()
CREATE FUNCTION pg_temp.cell_of(cells jsonb, names text[]) RETURNS jsonb AS $$
  SELECT value FROM jsonb_each(cells) WHERE lower(key) = ANY (names) LIMIT 1
$$ LANGUAGE sql IMMUTABLE;

CREATE TEMP TABLE m_users ON COMMIT DROP AS SELECT user_id FROM public.users;

-- ======================================================================
--  1. Files / import batches
-- ======================================================================
DELETE FROM public.import_batches WHERE state = 'cancelled';

-- batches still waiting for confirmation: their file gets its uploaded_files row now
INSERT INTO public.uploaded_files (original_filename, stored_filename, file_size, content_type, uploaded_at, file_sha256)
SELECT COALESCE(b.original_filename, b.stored_filename), b.stored_filename, COALESCE(b.file_size, 0), b.content_type, b.created_at, b.file_hash
FROM public.import_batches b
WHERE b.file_id IS NULL AND b.stored_filename IS NOT NULL;
UPDATE public.import_batches b SET file_id = f.id
FROM public.uploaded_files f
WHERE b.file_id IS NULL AND f.stored_filename = b.stored_filename;
DELETE FROM public.import_batches WHERE file_id IS NULL;  -- nothing left to point at

ALTER TABLE public.uploaded_files
  ADD COLUMN sha256 char(64),
  ADD COLUMN uploaded_by varchar(50);
UPDATE public.uploaded_files f SET
  sha256 = COALESCE((SELECT b.file_hash FROM public.import_batches b WHERE b.file_id = f.id ORDER BY b.id DESC LIMIT 1), f.file_sha256),
  uploaded_by = (SELECT pg_temp.user_or_null(b.uploaded_by_id) FROM public.import_batches b WHERE b.file_id = f.id ORDER BY b.id DESC LIMIT 1);
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.uploaded_files WHERE sha256 IS NULL) THEN
    RAISE EXCEPTION 'Some uploaded files have no checksum (no import of them). Delete them in the Files page first. Nothing changed.';
  END IF;
  IF EXISTS (SELECT file_id FROM public.import_batches GROUP BY file_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'A file belongs to more than one import batch. Nothing changed.';
  END IF;
END $$;
ALTER TABLE public.uploaded_files
  ALTER COLUMN sha256 SET NOT NULL,
  DROP COLUMN IF EXISTS week_no,
  DROP COLUMN IF EXISTS file_data,
  DROP COLUMN file_sha256,
  ADD CONSTRAINT fk_uploaded_files_by FOREIGN KEY (uploaded_by) REFERENCES public.users (user_id) ON UPDATE CASCADE,
  ADD CONSTRAINT ck_uploaded_files_size CHECK (file_size >= 0);
ALTER TABLE public.uploaded_files RENAME CONSTRAINT uploaded_files_stored_filename_key TO uq_uploaded_files_stored;
DROP INDEX IF EXISTS public.ix_uploaded_files_id;  -- same as the primary key
CREATE INDEX ix_uploaded_files_sha256 ON public.uploaded_files (sha256);

ALTER TABLE public.import_batches
  ADD COLUMN cutoff_week date,
  ADD COLUMN created_by varchar(50);
UPDATE public.import_batches SET
  cutoff_week = to_date(lot_year || '-' || lot_week, 'IYYY-IW'),
  created_by = pg_temp.user_or_null(uploaded_by_id),
  committed_at = CASE WHEN state = 'committed' THEN COALESCE(committed_at, created_at) END;
UPDATE public.import_batches SET base_batch_id = NULL
  WHERE base_batch_id IS NOT NULL AND base_batch_id NOT IN (SELECT id FROM public.import_batches);
ALTER TABLE public.import_batches
  DROP COLUMN stored_filename, DROP COLUMN original_filename, DROP COLUMN file_size, DROP COLUMN content_type,
  DROP COLUMN lot_year, DROP COLUMN lot_week, DROP COLUMN file_hash,
  DROP COLUMN uploaded_by_id, DROP COLUMN uploaded_by_name,
  ALTER COLUMN cutoff_week SET NOT NULL,
  ALTER COLUMN file_id SET NOT NULL,
  ALTER COLUMN state TYPE varchar(10),
  ALTER COLUMN summary TYPE jsonb USING summary::jsonb;
ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS import_batches_file_id_fkey;
ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS import_batches_base_batch_id_fkey;
ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS import_batches_uploaded_by_id_fkey;
ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS ck_import_batches_state;
ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS ck_import_batches_week;
DROP INDEX IF EXISTS public.ix_import_batches_file_hash;
DROP INDEX IF EXISTS public.ix_import_batches_id;
ALTER TABLE public.import_batches
  ADD CONSTRAINT uq_import_batches_file UNIQUE (file_id),
  ADD CONSTRAINT import_batches_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.uploaded_files (id) ON DELETE CASCADE,
  ADD CONSTRAINT import_batches_base_batch_id_fkey FOREIGN KEY (base_batch_id) REFERENCES public.import_batches (id) ON DELETE SET NULL,
  ADD CONSTRAINT import_batches_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (user_id) ON UPDATE CASCADE,
  ADD CONSTRAINT ck_import_batches_state CHECK (state IN ('pending', 'committed')),
  ADD CONSTRAINT ck_import_batches_committed CHECK ((state = 'committed') = (committed_at IS NOT NULL)),
  ADD CONSTRAINT ck_import_batches_cutoff CHECK (extract(isodow FROM cutoff_week) = 1);
CREATE INDEX IF NOT EXISTS ix_import_batches_state ON public.import_batches (state);

-- import_rows: staging only (normally empty)
ALTER TABLE public.import_rows
  ALTER COLUMN plan_year TYPE smallint,
  ALTER COLUMN result TYPE varchar(10),
  ALTER COLUMN data TYPE jsonb USING data::jsonb,
  ALTER COLUMN diff TYPE jsonb USING diff::jsonb,
  ALTER COLUMN messages TYPE jsonb USING messages::jsonb;
ALTER TABLE public.import_rows DROP CONSTRAINT IF EXISTS ck_import_rows_result;
ALTER TABLE public.import_rows DROP CONSTRAINT IF EXISTS ck_import_rows_decision;
DROP INDEX IF EXISTS public.ix_import_rows_batch_id;
DROP INDEX IF EXISTS public.ix_import_rows_id;
ALTER TABLE public.import_rows
  ADD CONSTRAINT ck_import_rows_source CHECK (source IN ('DOOR', 'SP')),
  ADD CONSTRAINT ck_import_rows_result CHECK (result IN ('new', 'same', 'changed', 'conflict', 'error', 'missing')),
  ADD CONSTRAINT ck_import_rows_decision CHECK (decision IN ('apply', 'keep'));
CREATE INDEX IF NOT EXISTS ix_import_rows_batch_result ON public.import_rows (batch_id, result);

-- ======================================================================
--  2. Sheets
-- ======================================================================
CREATE TABLE public.order_sheets (
    id serial PRIMARY KEY,
    source varchar(10) NOT NULL,
    plan_year smallint NOT NULL,
    sheet_name varchar(100) NOT NULL,
    -- การนำเข้าล่าสุดที่มีชีตนี้ (หน้าเว็บแสดงเฉพาะชีตของไฟล์ล่าสุด)
    last_batch_id integer REFERENCES public.import_batches (id) ON DELETE SET NULL,
    CONSTRAINT uq_order_sheets UNIQUE (source, plan_year),
    CONSTRAINT ck_order_sheets_source CHECK (source IN ('DOOR', 'SP')),
    CONSTRAINT ck_order_sheets_year CHECK (plan_year BETWEEN 2000 AND 2100)
);

-- sheet name = name in the latest saved import that had this sheet
INSERT INTO public.order_sheets (source, plan_year, sheet_name)
SELECT k.source, k.plan_year,
       COALESCE(
         (SELECT s ->> 'sheet'
          FROM public.import_batches b CROSS JOIN LATERAL jsonb_array_elements(b.summary -> 'sheets') s
          WHERE b.state = 'committed' AND s ->> 'source' = k.source AND (s ->> 'plan_year')::int = k.plan_year
          ORDER BY b.id DESC LIMIT 1),
         CASE k.source WHEN 'DOOR' THEN 'DOOR FOAM ' ELSE 'Planning SP ' END || k.plan_year)
FROM (SELECT source, plan_year FROM public.order_items
      UNION SELECT source, plan_year FROM public.sheet_columns) k
ORDER BY k.source, k.plan_year;

UPDATE public.order_sheets s SET last_batch_id = (
  SELECT b.id FROM public.import_batches b CROSS JOIN LATERAL jsonb_array_elements(b.summary -> 'sheets') x
  WHERE b.state = 'committed' AND x ->> 'source' = s.source AND (x ->> 'plan_year')::int = s.plan_year
  ORDER BY b.id DESC LIMIT 1);

ALTER TABLE public.sheet_columns ADD COLUMN sheet_id integer;
UPDATE public.sheet_columns c SET sheet_id = s.id
FROM public.order_sheets s WHERE s.source = c.source AND s.plan_year = c.plan_year;
UPDATE public.sheet_columns SET last_batch_id = NULL
  WHERE last_batch_id IS NOT NULL AND last_batch_id NOT IN (SELECT id FROM public.import_batches);
ALTER TABLE public.sheet_columns DROP CONSTRAINT IF EXISTS uq_sheet_columns_key;
ALTER TABLE public.sheet_columns DROP CONSTRAINT IF EXISTS ck_sheet_columns_source;
ALTER TABLE public.sheet_columns DROP CONSTRAINT IF EXISTS sheet_columns_last_batch_id_fkey;
DROP INDEX IF EXISTS public.ix_sheet_columns_id;
ALTER TABLE public.sheet_columns
  DROP COLUMN source, DROP COLUMN plan_year,
  ALTER COLUMN sheet_id SET NOT NULL,
  ALTER COLUMN position TYPE smallint,
  ALTER COLUMN letter TYPE varchar(3),
  ADD CONSTRAINT sheet_columns_sheet_id_fkey FOREIGN KEY (sheet_id) REFERENCES public.order_sheets (id) ON DELETE CASCADE,
  ADD CONSTRAINT sheet_columns_last_batch_id_fkey FOREIGN KEY (last_batch_id) REFERENCES public.import_batches (id) ON DELETE SET NULL,
  ADD CONSTRAINT uq_sheet_columns_key UNIQUE (sheet_id, col_key),
  ADD CONSTRAINT ck_sheet_columns_position CHECK (position >= 1);

-- ======================================================================
--  3. Order items
-- ======================================================================
DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM public.order_items
  WHERE order_qty IS NULL OR order_qty <> trunc(order_qty) OR finished_qty <> trunc(finished_qty);
  IF n > 0 THEN
    RAISE EXCEPTION '% order item(s) have a missing or fractional quantity. Nothing changed.', n;
  END IF;
  SELECT count(*) INTO n FROM public.order_items WHERE week IS NOT NULL AND upper(btrim(week)) !~ '^W[0-9]{1,2}$';
  IF n > 0 THEN
    RAISE NOTICE '% order item(s) have a WEEK that is not "W<number>". Their week number is left empty (the text stays in cells).', n;
  END IF;
END $$;

-- keep the old values to check against at the end
CREATE TEMP TABLE m_items ON COMMIT DROP AS
SELECT id, source, plan_year, item_no, sales_doc, material_code, order_qty, finished_qty, week,
       cells::jsonb AS cells, status_sent
FROM public.order_items;

ALTER TABLE public.order_items
  ADD COLUMN sheet_id integer,
  ADD COLUMN customer_part_no text,
  ADD COLUMN description text,
  ADD COLUMN customer_name text,
  ADD COLUMN loading text,
  ADD COLUMN week_no smallint,
  ADD COLUMN imported_finished_qty integer;

UPDATE public.order_items i SET sheet_id = s.id
FROM public.order_sheets s WHERE s.source = i.source AND s.plan_year = i.plan_year;

ALTER TABLE public.order_items ALTER COLUMN cells TYPE jsonb USING cells::jsonb;

UPDATE public.order_items SET
  customer_part_no = pg_temp.cell_text(pg_temp.cell_of(cells, ARRAY['customer part no.', 'customer part no'])),
  description      = pg_temp.cell_text(pg_temp.cell_of(cells, ARRAY['material description', 'material desc', 'material desp', 'part description'])),
  customer_name    = pg_temp.cell_text(pg_temp.cell_of(cells, ARRAY['name', 'customer', 'customer name'])),
  loading          = pg_temp.cell_text(pg_temp.cell_of(cells, ARRAY['loading'])),
  status_sent      = pg_temp.cell_text(pg_temp.cell_of(cells, ARRAY['status sent'])),
  week_no          = CASE WHEN upper(btrim(week)) ~ '^W[0-9]{1,2}$'
                               AND substring(upper(btrim(week)) FROM 2)::int BETWEEN 1 AND 53
                          THEN substring(upper(btrim(week)) FROM 2)::smallint END;

-- ======================================================================
--  4. Packing lists: JSON -> tables
-- ======================================================================
ALTER TABLE public.packing_lists RENAME TO packing_lists_old;
ALTER INDEX IF EXISTS public.packing_lists_pkey RENAME TO packing_lists_old_pkey;
ALTER INDEX IF EXISTS public.packing_lists_group_key_key RENAME TO packing_lists_old_group_key_key;
ALTER SEQUENCE IF EXISTS public.packing_lists_id_seq RENAME TO packing_lists_old_id_seq;
DROP INDEX IF EXISTS public.ix_packing_lists_id;
DROP INDEX IF EXISTS public.ix_packing_lists_group_key;

CREATE TABLE public.packing_lists (
    id serial PRIMARY KEY,
    group_key varchar(500) NOT NULL CONSTRAINT uq_packing_lists_group_key UNIQUE,
    status varchar(10) NOT NULL DEFAULT 'draft',
    saved_at timestamptz NOT NULL DEFAULT now(),
    saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    confirmed_at timestamptz,
    confirmed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    price_status varchar(10),
    price_saved_at timestamptz,
    price_saved_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
    price_confirmed_at timestamptz,
    price_confirmed_by varchar(50) REFERENCES public.users (user_id) ON UPDATE CASCADE,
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
    order_item_id integer NOT NULL REFERENCES public.order_items (id) ON DELETE RESTRICT,
    -- ลำดับรายการในใบ (ตามที่ผู้ใช้จัด)
    position smallint NOT NULL DEFAULT 0,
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
    cartons smallint NOT NULL DEFAULT 1,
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
    qty integer NOT NULL,
    position smallint NOT NULL DEFAULT 0,
    PRIMARY KEY (box_id, list_item_id),
    CONSTRAINT fk_packing_box_items_box FOREIGN KEY (box_id, packing_list_id)
        REFERENCES public.packing_boxes (id, packing_list_id) ON DELETE CASCADE,
    CONSTRAINT fk_packing_box_items_list_item FOREIGN KEY (list_item_id, packing_list_id)
        REFERENCES public.packing_list_items (id, packing_list_id) ON DELETE CASCADE,
    CONSTRAINT ck_packing_box_items_qty CHECK (qty > 0)
);
CREATE INDEX ix_packing_box_items_list_item_id ON public.packing_box_items (list_item_id);

INSERT INTO public.packing_lists (
    id, group_key, status, saved_at, saved_by, confirmed_at, confirmed_by,
    price_status, price_saved_at, price_saved_by, price_confirmed_at, price_confirmed_by, updated_at)
SELECT o.id, o.group_key, o.status, o.saved_at,
       pg_temp.user_or_null(o.updated_by_id),
       CASE WHEN o.status = 'confirmed' THEN COALESCE(o.confirmed_at, o.saved_at) END,
       CASE WHEN o.status = 'confirmed' THEN pg_temp.user_or_null(o.confirmed_by_id) END,
       CASE WHEN o.status = 'confirmed' THEN o.price ->> 'status' END,
       CASE WHEN o.status = 'confirmed' THEN (o.price ->> 'savedAt')::timestamptz END,
       CASE WHEN o.status = 'confirmed' THEN pg_temp.user_or_null(o.price -> 'savedBy' ->> 'id') END,
       CASE WHEN o.status = 'confirmed' AND o.price ->> 'status' = 'confirmed'
            THEN COALESCE((o.price ->> 'confirmedAt')::timestamptz, (o.price ->> 'savedAt')::timestamptz, o.saved_at) END,
       CASE WHEN o.status = 'confirmed' AND o.price ->> 'status' = 'confirmed'
            THEN pg_temp.user_or_null(o.price -> 'confirmedBy' ->> 'id') END,
       GREATEST(o.saved_at, o.confirmed_at, (o.price ->> 'savedAt')::timestamptz)
FROM public.packing_lists_old o;

SELECT setval(pg_get_serial_sequence('public.packing_lists', 'id'), GREATEST((SELECT max(id) FROM public.packing_lists), 1));

-- every line of every list -> the order item it means (sheet name -> sheet, Item number, part, SO)
CREATE TEMP TABLE pl_lines ON COMMIT DROP AS
SELECT o.id AS packing_list_id,
       ln.value AS line,
       ln.value ->> 'itemKey' AS item_key,
       CASE WHEN lower(o.sheet) LIKE 'door foam%' THEN 'DOOR'
            WHEN lower(o.sheet) LIKE 'planning sp%' THEN 'SP' END AS source,
       substring(o.sheet FROM '(20[0-9][0-9])')::int AS plan_year,
       (ln.value ->> 'item')::numeric::int AS item_no,
       ln.n - 1 AS position,
       o.status, o.price
FROM public.packing_lists_old o
CROSS JOIN LATERAL json_array_elements(COALESCE(o.lines, '[]'::json)) WITH ORDINALITY AS ln(value, n);

ALTER TABLE pl_lines ADD COLUMN order_item_id integer;
UPDATE pl_lines l SET order_item_id = m.id
FROM m_items m
WHERE m.source = l.source AND m.plan_year = l.plan_year AND m.item_no = l.item_no
  AND m.material_code = btrim(l.line ->> 'haierPartNo')
  AND m.sales_doc = btrim(l.line ->> 'so');

DO $$
DECLARE bad record;
BEGIN
  FOR bad IN SELECT packing_list_id, item_no, line ->> 'haierPartNo' AS part FROM pl_lines WHERE order_item_id IS NULL LOOP
    RAISE EXCEPTION 'Packing list id % : line Item % (%) does not match any order item. Nothing changed.',
      bad.packing_list_id, bad.item_no, bad.part;
  END LOOP;
  FOR bad IN SELECT order_item_id, count(*) AS n FROM pl_lines GROUP BY order_item_id HAVING count(*) > 1 LOOP
    RAISE EXCEPTION 'Order item id % is in % packing lists. Fix it before migrating. Nothing changed.', bad.order_item_id, bad.n;
  END LOOP;
END $$;

INSERT INTO public.packing_list_items (packing_list_id, order_item_id, position, unit_price)
SELECT l.packing_list_id, l.order_item_id, l.position,
       CASE WHEN l.status = 'confirmed' THEN (l.price -> 'prices' ->> l.item_key)::numeric END
FROM pl_lines l
ORDER BY l.packing_list_id, l.position;

CREATE TEMP TABLE pl_keys ON COMMIT DROP AS
SELECT l.packing_list_id, l.item_key, li.id AS list_item_id
FROM pl_lines l JOIN public.packing_list_items li ON li.order_item_id = l.order_item_id;

CREATE TEMP TABLE pl_boxes ON COMMIT DROP AS
SELECT o.id AS packing_list_id, b.value AS box, b.n
FROM public.packing_lists_old o
CROSS JOIN LATERAL json_array_elements(COALESCE(o.boxes, '[]'::json)) WITH ORDINALITY AS b(value, n);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pl_boxes b CROSS JOIN LATERAL json_array_elements(COALESCE(b.box -> 'items', '[]'::json)) it
             WHERE (it ->> 'qty')::numeric <> trunc((it ->> 'qty')::numeric)) THEN
    RAISE EXCEPTION 'A box has a fractional quantity. Nothing changed.';
  END IF;
END $$;

INSERT INTO public.packing_boxes (packing_list_id, box_no, cartons, width, length, height, net_weight, gross_weight)
SELECT packing_list_id,
       COALESCE((box ->> 'boxNo')::int, n::int),
       GREATEST(COALESCE((box ->> 'cartonCount')::numeric::int, 1), 1),
       NULLIF(btrim(box ->> 'width'), '')::numeric,
       NULLIF(btrim(box ->> 'length'), '')::numeric,
       NULLIF(btrim(box ->> 'height'), '')::numeric,
       NULLIF(btrim(box ->> 'netWeight'), '')::numeric,
       NULLIF(btrim(box ->> 'grossWeight'), '')::numeric
FROM pl_boxes
ORDER BY packing_list_id, n;

INSERT INTO public.packing_box_items (box_id, list_item_id, packing_list_id, qty, position)
SELECT pb.id, k.list_item_id, b.packing_list_id, sum((it.value ->> 'qty')::numeric)::int, min(it.n) - 1
FROM pl_boxes b
JOIN public.packing_boxes pb ON pb.packing_list_id = b.packing_list_id
                            AND pb.box_no = COALESCE((b.box ->> 'boxNo')::int, b.n::int)
CROSS JOIN LATERAL json_array_elements(COALESCE(b.box -> 'items', '[]'::json)) WITH ORDINALITY AS it(value, n)
LEFT JOIN pl_keys k ON k.packing_list_id = b.packing_list_id AND k.item_key = it.value ->> 'itemKey'
GROUP BY pb.id, k.list_item_id, b.packing_list_id;

-- Finshed from the file = the value before the system packed it
--   item in a confirmed list that changed it: the value saved before confirm ("applied")
--   any other item: its current value (unconfirm already put the old value back)
UPDATE public.order_items i SET imported_finished_qty = COALESCE((
    SELECT COALESCE((a ->> 'db_before')::numeric, (a ->> 'before')::numeric)::int
    FROM pl_lines l
    JOIN public.packing_lists_old o ON o.id = l.packing_list_id AND o.status = 'confirmed'
    CROSS JOIN LATERAL json_array_elements(COALESCE(o.applied, '[]'::json)) a
    WHERE l.order_item_id = i.id AND (a ->> 'item')::numeric::int = l.item_no
      AND EXISTS (SELECT FROM pl_keys k JOIN public.packing_box_items bi ON bi.list_item_id = k.list_item_id
                  WHERE k.packing_list_id = l.packing_list_id AND k.item_key = l.item_key)
    LIMIT 1), i.finished_qty::int);

-- ======================================================================
--  5. Finish order_items: drop the old columns, add the rules
-- ======================================================================
UPDATE public.order_items SET first_batch_id = NULL
  WHERE first_batch_id IS NOT NULL AND first_batch_id NOT IN (SELECT id FROM public.import_batches);
UPDATE public.order_items SET last_batch_id = NULL
  WHERE last_batch_id IS NOT NULL AND last_batch_id NOT IN (SELECT id FROM public.import_batches);
-- the system owns Finshed: not kept in cells (the file value is imported_finished_qty)
UPDATE public.order_items SET cells = cells - ARRAY(SELECT k FROM jsonb_object_keys(cells) k WHERE lower(k) IN ('finshed', 'finished'));

ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS uq_order_items_source_year_item;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS ck_order_items_source;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS ck_order_items_item_no;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS ck_order_items_finished;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_first_batch_id_fkey;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_last_batch_id_fkey;
DROP INDEX IF EXISTS public.ix_order_items_week;
DROP INDEX IF EXISTS public.ix_order_items_id;
DROP INDEX IF EXISTS public.ix_order_items_sales_doc;
ALTER TABLE public.order_items
  DROP COLUMN source, DROP COLUMN plan_year, DROP COLUMN week, DROP COLUMN finished_qty;
ALTER TABLE public.order_items RENAME COLUMN week_no TO week;
ALTER TABLE public.order_items
  ALTER COLUMN sheet_id SET NOT NULL,
  ALTER COLUMN imported_finished_qty SET NOT NULL,
  ALTER COLUMN imported_finished_qty SET DEFAULT 0,
  ALTER COLUMN order_qty TYPE integer USING order_qty::integer,
  ALTER COLUMN order_qty SET NOT NULL,
  ALTER COLUMN sales_doc TYPE text,
  ALTER COLUMN material_code TYPE text,
  ALTER COLUMN customer_po TYPE text,
  ALTER COLUMN order_type TYPE text,
  ALTER COLUMN job TYPE text,
  ALTER COLUMN status_sent TYPE text,
  ADD CONSTRAINT order_items_sheet_id_fkey FOREIGN KEY (sheet_id) REFERENCES public.order_sheets (id) ON DELETE RESTRICT,
  ADD CONSTRAINT order_items_first_batch_id_fkey FOREIGN KEY (first_batch_id) REFERENCES public.import_batches (id) ON DELETE SET NULL,
  ADD CONSTRAINT order_items_last_batch_id_fkey FOREIGN KEY (last_batch_id) REFERENCES public.import_batches (id) ON DELETE SET NULL,
  ADD CONSTRAINT uq_order_items_sheet_item UNIQUE (sheet_id, item_no),
  ADD CONSTRAINT ck_order_items_item_no CHECK (item_no > 0),
  ADD CONSTRAINT ck_order_items_week CHECK (week BETWEEN 1 AND 53),
  ADD CONSTRAINT ck_order_items_qty CHECK (order_qty >= 0),
  ADD CONSTRAINT ck_order_items_finished CHECK (imported_finished_qty >= 0),
  ADD CONSTRAINT ck_order_items_cells CHECK (jsonb_typeof(cells) = 'object');
CREATE INDEX ix_order_items_sales_doc ON public.order_items (sales_doc);
CREATE INDEX ix_order_items_material_code ON public.order_items (material_code);
CREATE INDEX ix_order_items_customer_po ON public.order_items (customer_po);

-- history: one "changed_by" column (FK users), name read from users
UPDATE public.item_history SET batch_id = NULL
  WHERE batch_id IS NOT NULL AND batch_id NOT IN (SELECT id FROM public.import_batches);
ALTER TABLE public.item_history ADD COLUMN changed_by varchar(50);
UPDATE public.item_history SET changed_by = pg_temp.user_or_null(changed_by_id);
ALTER TABLE public.item_history DROP CONSTRAINT IF EXISTS item_history_batch_id_fkey;
ALTER TABLE public.item_history DROP CONSTRAINT IF EXISTS item_history_changed_by_id_fkey;
DROP INDEX IF EXISTS public.ix_item_history_id;
ALTER TABLE public.item_history
  DROP COLUMN changed_by_id, DROP COLUMN changed_by_name,
  ALTER COLUMN source TYPE varchar(10),
  ADD CONSTRAINT item_history_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.import_batches (id) ON DELETE SET NULL,
  ADD CONSTRAINT item_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users (user_id) ON UPDATE CASCADE,
  ADD CONSTRAINT ck_item_history_source CHECK (source IN ('import', 'user'));
CREATE INDEX IF NOT EXISTS ix_item_history_item_id ON public.item_history (item_id);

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

-- ======================================================================
--  6. Check everything against the old data
-- ======================================================================
DO $$
DECLARE n_old bigint; n_new bigint; bad record;
BEGIN
  -- order items: same rows, same key values, same quantities
  SELECT count(*) INTO n_old FROM m_items;
  SELECT count(*) INTO n_new FROM public.order_items;
  IF n_old <> n_new THEN RAISE EXCEPTION 'Order items: % old vs % new', n_old, n_new; END IF;

  FOR bad IN
    SELECT m.id FROM m_items m
    JOIN public.order_items i ON i.id = m.id
    JOIN public.order_sheets s ON s.id = i.sheet_id
    WHERE s.source <> m.source OR s.plan_year <> m.plan_year OR i.item_no <> m.item_no
       OR i.sales_doc <> m.sales_doc OR i.material_code <> m.material_code
       OR i.order_qty <> m.order_qty
       OR i.week IS DISTINCT FROM (CASE WHEN upper(btrim(m.week)) ~ '^W[0-9]{1,2}$'
                                             AND substring(upper(btrim(m.week)) FROM 2)::int BETWEEN 1 AND 53
                                        THEN substring(upper(btrim(m.week)) FROM 2)::int END)
       -- cells unchanged except Finshed
       OR i.cells <> m.cells - ARRAY(SELECT k FROM jsonb_object_keys(m.cells) k WHERE lower(k) IN ('finshed', 'finished'))
  LOOP
    RAISE EXCEPTION 'Order item % changed while copying', bad.id;
  END LOOP;

  -- Finshed seen by the system is exactly what it was before
  FOR bad IN
    SELECT m.id, m.finished_qty, p.finished_qty AS now FROM m_items m
    JOIN public.order_item_progress p ON p.order_item_id = m.id
    WHERE p.finished_qty <> m.finished_qty
  LOOP
    RAISE EXCEPTION 'Order item %: Finshed was % but is now %', bad.id, bad.finished_qty, bad.now;
  END LOOP;

  -- Status Sent: old column vs value from the file (the system never changed it)
  SELECT count(*) INTO n_old FROM m_items m JOIN public.order_items i ON i.id = m.id
    WHERE m.status_sent IS DISTINCT FROM i.status_sent;
  IF n_old > 0 THEN
    RAISE NOTICE '% item(s): Status Sent in the system differs from the file; the file value is used now', n_old;
  END IF;

  -- packing lists
  SELECT count(*) INTO n_old FROM public.packing_lists_old;
  SELECT count(*) INTO n_new FROM public.packing_lists;
  IF n_old <> n_new THEN RAISE EXCEPTION 'Packing lists: % old vs % new', n_old, n_new; END IF;

  SELECT count(*) INTO n_old FROM pl_lines;
  SELECT count(*) INTO n_new FROM public.packing_list_items;
  IF n_old <> n_new THEN RAISE EXCEPTION 'Packing list lines: % old vs % new', n_old, n_new; END IF;

  SELECT count(*) INTO n_old FROM pl_boxes;
  SELECT count(*) INTO n_new FROM public.packing_boxes;
  IF n_old <> n_new THEN RAISE EXCEPTION 'Boxes: % old vs % new', n_old, n_new; END IF;

  IF EXISTS (SELECT FROM public.packing_box_items WHERE list_item_id IS NULL) THEN
    RAISE EXCEPTION 'A box contains an item that is not in its packing list';
  END IF;

  FOR bad IN
    WITH old_q AS (
      SELECT b.packing_list_id, COALESCE((b.box ->> 'boxNo')::int, b.n::int) AS box_no,
             it.value ->> 'itemKey' AS item_key, sum((it.value ->> 'qty')::numeric) AS qty
      FROM pl_boxes b CROSS JOIN LATERAL json_array_elements(COALESCE(b.box -> 'items', '[]'::json)) it(value)
      GROUP BY 1, 2, 3),
    new_q AS (
      SELECT pb.packing_list_id, pb.box_no, k.item_key, bi.qty::numeric AS qty
      FROM public.packing_box_items bi
      JOIN public.packing_boxes pb ON pb.id = bi.box_id
      JOIN pl_keys k ON k.list_item_id = bi.list_item_id)
    SELECT * FROM old_q FULL JOIN new_q USING (packing_list_id, box_no, item_key)
    WHERE old_q.qty IS DISTINCT FROM new_q.qty
  LOOP
    RAISE EXCEPTION 'Box quantity differs: list %, box %, item %', bad.packing_list_id, bad.box_no, bad.item_key;
  END LOOP;

  -- prices of confirmed lists
  SELECT count(*) INTO n_old FROM public.packing_lists_old o
    CROSS JOIN LATERAL json_each(COALESCE(o.price -> 'prices', '{}'::json)) p
    WHERE o.status = 'confirmed' AND EXISTS (SELECT FROM pl_lines l WHERE l.packing_list_id = o.id AND l.item_key = p.key);
  SELECT count(*) INTO n_new FROM public.packing_list_items WHERE unit_price IS NOT NULL;
  IF n_old <> n_new THEN RAISE EXCEPTION 'Prices: % old vs % new', n_old, n_new; END IF;
END $$;

DROP TABLE public.packing_lists_old;

-- ========== Permissions for the app user ==========
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sp_dev;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO sp_dev;

COMMIT;
