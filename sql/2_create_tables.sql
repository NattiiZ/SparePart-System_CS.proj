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
--   - Tables, PK, FK, indexes
--   - Default roles: 1 superadmin / 2 admin / 3 saler / 4 packer (no users: see dev_seed_users.sql)
--   - Table owner = sp_admin
--   - Permissions for sp_dev
--


BEGIN;

-- ========== Stop if tables already exist ==========
DO 'BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = ''public'' AND tablename IN (''password_reset_requests'', ''password_setup_tokens'', ''uploaded_files'', ''user_register'', ''user_roles'', ''user_sessions'', ''users'')) THEN
    RAISE EXCEPTION ''Tables already exist in this database – this file is for an empty database only.'';
  END IF;
END';

-- ========== Create everything as sp_admin (owner) ==========
SET LOCAL ROLE sp_admin;

-- ========== Tables / Sequences / Keys / Indexes ==========
CREATE TABLE public.password_reset_requests (
    id integer NOT NULL,
    employee_id character varying(50) NOT NULL,
    first_name character varying(150) NOT NULL,
    last_name character varying(150) NOT NULL,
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
    first_name character varying(150) NOT NULL,
    last_name character varying(150) NOT NULL,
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
    name_en character varying(100) NOT NULL,
    name_th character varying(100) NOT NULL,
    is_active boolean DEFAULT true NOT NULL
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
    first_name character varying(150) NOT NULL,
    last_name character varying(150) NOT NULL,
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

-- ========== Default Data: Roles ==========
--   role             = used to check permissions. **DO NOT change**
--   name_en, name_th = display names. **can be changed**
--   superadmin       = the first admin, created by: python -m app.create_admin
INSERT INTO public.user_roles (id, role, name_en, name_th) VALUES
    (1, 'superadmin', 'Super Administrator', 'ผู้ดูแลระบบสูงสุด'),
    (2, 'admin',      'Administrator',       'ผู้ดูแลระบบ'),
    (3, 'saler',      'Sales Staff',         'เจ้าหน้าที่ฝั่งขาย'),
    (4, 'packer',     'Packing Officer',     'เจ้าหน้าที่แพ็คสินค้า');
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