--
-- SP System - full backup of database "sp_system" (roles + tables + data + grants)
-- Created: 2026-12-06 01:03:08
--
-- Restore with HeidiSQL: open a session as postgres on database "sp_system" (create the database first if it is missing),
-- open this file and run all of it (F9). Every table below is dropped (DROP TABLE IF EXISTS) and recreated with its data.
-- Roles are recreated with their password hashes.
-- Keep this file private: it contains all data and the role password hashes.
--

-- ===== Roles =====
DO 'BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ''sp_admin'') THEN CREATE ROLE sp_admin; END IF; END';
ALTER ROLE sp_admin WITH LOGIN NOCREATEDB NOCREATEROLE INHERIT PASSWORD 'SCRAM-SHA-256$4096:CE+3y3chTfRstr5a26ROdg==$gH6TzHeMVrLEWLDIkpZ5qeB9zdJzQvH4FW7sToc5OnI=:/2J89ku85qYNS1GhCH+YCfdmNE9lkbQ3LtlfddZLQk8=';
DO 'BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ''sp_dev'') THEN CREATE ROLE sp_dev; END IF; END';
ALTER ROLE sp_dev WITH LOGIN NOCREATEDB NOCREATEROLE INHERIT PASSWORD 'SCRAM-SHA-256$4096:AGBYU6dtngx3sB8blCLJVw==$ikIOROFfD7UJnVNlENXGbiyCHsO6aRes9suh6JJZ0Ag=:nvRU6PRimIru9ruQch4RvO7HPtKXeL9aOFunToz+I+s=';
ALTER DATABASE sp_system OWNER TO sp_admin;
REVOKE ALL ON DATABASE sp_system FROM PUBLIC;
GRANT CONNECT ON DATABASE sp_system TO sp_dev;

--
-- PostgreSQL database dump
--


-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_role_id_fkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_register_id_fkey;
ALTER TABLE IF EXISTS ONLY public.user_sessions DROP CONSTRAINT IF EXISTS user_sessions_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.user_register DROP CONSTRAINT IF EXISTS user_register_role_id_fkey;
ALTER TABLE IF EXISTS ONLY public.password_setup_tokens DROP CONSTRAINT IF EXISTS password_setup_tokens_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.password_setup_tokens DROP CONSTRAINT IF EXISTS password_setup_tokens_created_by_fkey;
ALTER TABLE IF EXISTS ONLY public.password_reset_requests DROP CONSTRAINT IF EXISTS password_reset_requests_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.password_reset_requests DROP CONSTRAINT IF EXISTS password_reset_requests_reviewed_by_fkey;
ALTER TABLE IF EXISTS ONLY public.user_register DROP CONSTRAINT IF EXISTS fk_user_register_reviewed_by;
DROP INDEX IF EXISTS public.ux_user_register_employee;
DROP INDEX IF EXISTS public.ux_user_register_email;
DROP INDEX IF EXISTS public.ux_password_setup_tokens_active;
DROP INDEX IF EXISTS public.ux_password_reset_requests_pending;
DROP INDEX IF EXISTS public.users_one_main_admin;
DROP INDEX IF EXISTS public.ix_user_sessions_user_id;
DROP INDEX IF EXISTS public.ix_user_register_status;
DROP INDEX IF EXISTS public.ix_uploaded_files_id;
DROP INDEX IF EXISTS public.ix_password_reset_requests_status;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_pkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_email_key;
ALTER TABLE IF EXISTS ONLY public.user_sessions DROP CONSTRAINT IF EXISTS user_sessions_token_hash_key;
ALTER TABLE IF EXISTS ONLY public.user_sessions DROP CONSTRAINT IF EXISTS user_sessions_pkey;
ALTER TABLE IF EXISTS ONLY public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_key;
ALTER TABLE IF EXISTS ONLY public.user_roles DROP CONSTRAINT IF EXISTS user_roles_pkey;
ALTER TABLE IF EXISTS ONLY public.user_register DROP CONSTRAINT IF EXISTS user_register_pkey;
ALTER TABLE IF EXISTS ONLY public.uploaded_files DROP CONSTRAINT IF EXISTS uploaded_files_stored_filename_key;
ALTER TABLE IF EXISTS ONLY public.uploaded_files DROP CONSTRAINT IF EXISTS uploaded_files_pkey;
ALTER TABLE IF EXISTS ONLY public.password_setup_tokens DROP CONSTRAINT IF EXISTS password_setup_tokens_token_hash_key;
ALTER TABLE IF EXISTS ONLY public.password_setup_tokens DROP CONSTRAINT IF EXISTS password_setup_tokens_pkey;
ALTER TABLE IF EXISTS ONLY public.password_reset_requests DROP CONSTRAINT IF EXISTS password_reset_requests_pkey;
ALTER TABLE IF EXISTS public.user_sessions ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.user_roles ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.user_register ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.uploaded_files ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.password_setup_tokens ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.password_reset_requests ALTER COLUMN id DROP DEFAULT;
DROP TABLE IF EXISTS public.users;
DROP SEQUENCE IF EXISTS public.user_sessions_id_seq;
DROP TABLE IF EXISTS public.user_sessions;
DROP SEQUENCE IF EXISTS public.user_roles_id_seq;
DROP TABLE IF EXISTS public.user_roles;
DROP SEQUENCE IF EXISTS public.user_register_id_seq;
DROP TABLE IF EXISTS public.user_register;
DROP SEQUENCE IF EXISTS public.uploaded_files_id_seq;
DROP TABLE IF EXISTS public.uploaded_files;
DROP SEQUENCE IF EXISTS public.password_setup_tokens_id_seq;
DROP TABLE IF EXISTS public.password_setup_tokens;
DROP SEQUENCE IF EXISTS public.password_reset_requests_id_seq;
DROP TABLE IF EXISTS public.password_reset_requests;
DROP TABLE IF EXISTS public.log;
-- *not* dropping schema, since initdb creates it
--
-- Name: public; Type: SCHEMA; Schema: -; Owner: sp_admin
--

-- *not* creating schema, since initdb creates it


ALTER SCHEMA public OWNER TO sp_admin;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: sp_admin
--

COMMENT ON SCHEMA public IS '';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: log; Type: TABLE; Schema: public; Owner: sp_admin
--

CREATE TABLE public.log (
    id integer
);


ALTER TABLE public.log OWNER TO sp_admin;

--
-- Name: password_reset_requests; Type: TABLE; Schema: public; Owner: sp_admin
--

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


ALTER TABLE public.password_reset_requests OWNER TO sp_admin;

--
-- Name: password_reset_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: sp_admin
--

CREATE SEQUENCE public.password_reset_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.password_reset_requests_id_seq OWNER TO sp_admin;

--
-- Name: password_reset_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sp_admin
--

ALTER SEQUENCE public.password_reset_requests_id_seq OWNED BY public.password_reset_requests.id;


--
-- Name: password_setup_tokens; Type: TABLE; Schema: public; Owner: sp_admin
--

CREATE TABLE public.password_setup_tokens (
    id integer NOT NULL,
    token_hash character varying(64) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_by character varying(50),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    used_at timestamp with time zone,
    revoked_at timestamp with time zone
);


ALTER TABLE public.password_setup_tokens OWNER TO sp_admin;

--
-- Name: password_setup_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: sp_admin
--

CREATE SEQUENCE public.password_setup_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.password_setup_tokens_id_seq OWNER TO sp_admin;

--
-- Name: password_setup_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sp_admin
--

ALTER SEQUENCE public.password_setup_tokens_id_seq OWNED BY public.password_setup_tokens.id;


--
-- Name: uploaded_files; Type: TABLE; Schema: public; Owner: sp_admin
--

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


ALTER TABLE public.uploaded_files OWNER TO sp_admin;

--
-- Name: uploaded_files_id_seq; Type: SEQUENCE; Schema: public; Owner: sp_admin
--

CREATE SEQUENCE public.uploaded_files_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.uploaded_files_id_seq OWNER TO sp_admin;

--
-- Name: uploaded_files_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sp_admin
--

ALTER SEQUENCE public.uploaded_files_id_seq OWNED BY public.uploaded_files.id;


--
-- Name: user_register; Type: TABLE; Schema: public; Owner: sp_admin
--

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


ALTER TABLE public.user_register OWNER TO sp_admin;

--
-- Name: user_register_id_seq; Type: SEQUENCE; Schema: public; Owner: sp_admin
--

CREATE SEQUENCE public.user_register_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.user_register_id_seq OWNER TO sp_admin;

--
-- Name: user_register_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sp_admin
--

ALTER SEQUENCE public.user_register_id_seq OWNED BY public.user_register.id;


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: sp_admin
--

CREATE TABLE public.user_roles (
    id integer CONSTRAINT user_roles_new_id_not_null NOT NULL,
    role character varying(30) CONSTRAINT user_roles_new_role_not_null NOT NULL,
    name_en character varying(100) CONSTRAINT user_roles_new_name_en_not_null NOT NULL,
    name_th character varying(100) CONSTRAINT user_roles_new_name_th_not_null NOT NULL,
    is_active boolean DEFAULT true CONSTRAINT user_roles_new_is_active_not_null NOT NULL
);


ALTER TABLE public.user_roles OWNER TO sp_admin;

--
-- Name: user_roles_id_seq; Type: SEQUENCE; Schema: public; Owner: sp_admin
--

CREATE SEQUENCE public.user_roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.user_roles_id_seq OWNER TO sp_admin;

--
-- Name: user_roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sp_admin
--

ALTER SEQUENCE public.user_roles_id_seq OWNED BY public.user_roles.id;


--
-- Name: user_sessions; Type: TABLE; Schema: public; Owner: sp_admin
--

CREATE TABLE public.user_sessions (
    id integer NOT NULL,
    token_hash character varying(64) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


ALTER TABLE public.user_sessions OWNER TO sp_admin;

--
-- Name: user_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: sp_admin
--

CREATE SEQUENCE public.user_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.user_sessions_id_seq OWNER TO sp_admin;

--
-- Name: user_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sp_admin
--

ALTER SEQUENCE public.user_sessions_id_seq OWNED BY public.user_sessions.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: sp_admin
--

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
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_main_admin boolean DEFAULT false NOT NULL
);


ALTER TABLE public.users OWNER TO sp_admin;

--
-- Name: password_reset_requests id; Type: DEFAULT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_reset_requests ALTER COLUMN id SET DEFAULT nextval('public.password_reset_requests_id_seq'::regclass);


--
-- Name: password_setup_tokens id; Type: DEFAULT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_setup_tokens ALTER COLUMN id SET DEFAULT nextval('public.password_setup_tokens_id_seq'::regclass);


--
-- Name: uploaded_files id; Type: DEFAULT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.uploaded_files ALTER COLUMN id SET DEFAULT nextval('public.uploaded_files_id_seq'::regclass);


--
-- Name: user_register id; Type: DEFAULT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_register ALTER COLUMN id SET DEFAULT nextval('public.user_register_id_seq'::regclass);


--
-- Name: user_roles id; Type: DEFAULT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_roles ALTER COLUMN id SET DEFAULT nextval('public.user_roles_id_seq'::regclass);


--
-- Name: user_sessions id; Type: DEFAULT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_sessions ALTER COLUMN id SET DEFAULT nextval('public.user_sessions_id_seq'::regclass);


--
-- Data for Name: log; Type: TABLE DATA; Schema: public; Owner: sp_admin
--



--
-- Data for Name: password_reset_requests; Type: TABLE DATA; Schema: public; Owner: sp_admin
--

INSERT INTO public.password_reset_requests (id, employee_id, first_name, last_name, email, user_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (19, 'TEST101', 'ชูใจ', 'เรียนดี', 'test101@example.com', 'TEST101', 'pending', NULL, NULL, NULL, '2026-12-01 23:25:00.921123+07');
INSERT INTO public.password_reset_requests (id, employee_id, first_name, last_name, email, user_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (20, 'TEST102', 'วีระ', 'กล้าหาญ', 'test102@example.com', 'TEST102', 'pending', NULL, NULL, NULL, '2026-12-01 23:25:01.071783+07');
INSERT INTO public.password_reset_requests (id, employee_id, first_name, last_name, email, user_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (21, 'TEST103', 'นวล', 'ศรีสวย', 'test103@example.com', 'TEST103', 'approved', '22000609', '2026-12-01 23:25:01.465699+07', NULL, '2026-12-01 23:25:01.226112+07');


--
-- Data for Name: password_setup_tokens; Type: TABLE DATA; Schema: public; Owner: sp_admin
--

INSERT INTO public.password_setup_tokens (id, token_hash, user_id, created_by, created_at, used_at, revoked_at) VALUES (27, '556058ca53777acfdb66c3719ca4dc8fd27c7fd36dc430682de073cc9f30d998', 'TEST004', '22000609', '2026-12-01 23:25:00.356248+07', NULL, NULL);
INSERT INTO public.password_setup_tokens (id, token_hash, user_id, created_by, created_at, used_at, revoked_at) VALUES (28, '1e6a33f0ebe5e17a399a1184138ff0e5543d6162f5b2dfa4d2db1933a1176442', 'TEST005', '22000609', '2026-12-01 23:25:00.681176+07', NULL, NULL);
INSERT INTO public.password_setup_tokens (id, token_hash, user_id, created_by, created_at, used_at, revoked_at) VALUES (29, '776e21aa8764553ade3ead80e50d340cb875d4689dc8a556bec6d9940ef44dab', 'TEST103', '22000609', '2026-12-01 23:25:01.381344+07', NULL, NULL);


--
-- Data for Name: uploaded_files; Type: TABLE DATA; Schema: public; Owner: sp_admin
--



--
-- Data for Name: user_register; Type: TABLE DATA; Schema: public; Owner: sp_admin
--

INSERT INTO public.user_register (id, employee_id, first_name, last_name, email, role_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (34, 'TEST001', 'สมชาย', 'ใจดี', 'test001@example.com', 2, 'pending', NULL, NULL, NULL, '2026-12-01 23:25:00.013073+07');
INSERT INTO public.user_register (id, employee_id, first_name, last_name, email, role_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (35, 'TEST002', 'สมหญิง', 'รักงาน', 'test002@example.com', 3, 'pending', NULL, NULL, NULL, '2026-12-01 23:25:00.13914+07');
INSERT INTO public.user_register (id, employee_id, first_name, last_name, email, role_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (36, 'TEST003', 'วิชัย', 'ขยันยิ่ง', 'test003@example.com', 2, 'pending', NULL, NULL, NULL, '2026-12-01 23:25:00.211149+07');
INSERT INTO public.user_register (id, employee_id, first_name, last_name, email, role_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (37, 'TEST004', 'มานี', 'มีสุข', 'test004@example.com', 3, 'approved', '22000609', '2026-12-01 23:25:00.479857+07', NULL, '2026-12-01 23:25:00.2832+07');
INSERT INTO public.user_register (id, employee_id, first_name, last_name, email, role_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (38, 'TEST005', 'ปิติ', 'พอใจ', 'test005@example.com', 2, 'approved', '22000609', '2026-12-01 23:25:00.802655+07', NULL, '2026-12-01 23:25:00.607132+07');


--
-- Data for Name: user_roles; Type: TABLE DATA; Schema: public; Owner: sp_admin
--

INSERT INTO public.user_roles (id, role, name_en, name_th, is_active) VALUES (1, 'admin', 'Administrator', 'ผู้ดูแลระบบ', true);
INSERT INTO public.user_roles (id, role, name_en, name_th, is_active) VALUES (2, 'saler', 'Sales Staff', 'เจ้าหน้าที่ฝั่งขาย', true);
INSERT INTO public.user_roles (id, role, name_en, name_th, is_active) VALUES (3, 'packer', 'Packing Officer', 'เจ้าหน้าที่แพ็คสินค้า', true);


--
-- Data for Name: user_sessions; Type: TABLE DATA; Schema: public; Owner: sp_admin
--

INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (126, 'ef6168fa93bf8c97d9e62430a70b111000833eb34ff09d6014713625a4b21565', '22000609', '2026-12-01 23:24:33.547909+07', '2026-12-31 23:24:33.630854+07');
INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (135, 'bfb05974d55b473bb271df17bc2675b9ae27f074c3b90fc4849ec0868847adcd', '22000609', '2026-12-02 09:39:30.4813+07', '2027-01-01 09:39:30.874467+07');
INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (136, '7f120cb3927653d521294da55a502718038f2fc625cc159a6c1f0e6aaec0f48b', '22000609', '2026-12-02 12:40:06.009925+07', '2027-01-01 12:40:06.083939+07');
INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (138, '442ccaa744462609a9e165d314e77658f3ff8574d86090ec40d7d3b7e5a58f97', '22000619', '2026-12-02 12:47:03.306452+07', '2027-01-01 12:47:04.803885+07');
INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (139, '2790b87ee73b5f4a0466176dc2d975a128de4ecb8ff8ea0f4a5fa12dfaaa6080', '22000609', '2026-12-02 18:26:32.026914+07', '2027-01-01 18:26:32.096935+07');
INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (140, '6024a783926815ff560d5b5c14239454a44147efbb62abfb72ac2840b672b695', '22000609', '2026-12-06 00:48:20.709314+07', '2027-01-05 00:48:20.841049+07');


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: sp_admin
--

INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('TEST004', 'มานี', 'มีสุข', 'test004@example.com', 3, NULL, true, false, 37, '2026-12-01 23:25:00.356248+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('TEST005', 'ปิติ', 'พอใจ', 'test005@example.com', 2, NULL, true, false, 38, '2026-12-01 23:25:00.681176+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('TEST101', 'ชูใจ', 'เรียนดี', 'test101@example.com', 2, 'scrypt$16384$8$1$d6a807597b4a49c70b420ee04b7509e0$e1641ba9d9f6ad83cdf237720f62d7cff3ca1a0c33ba957207c94bbcb6778744c7969f1c9a2c4541845ce822414d04cba2aede3b2196263fd36d7fe33ac0c811', true, false, NULL, '2026-12-01 23:25:00.921123+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('TEST102', 'วีระ', 'กล้าหาญ', 'test102@example.com', 3, 'scrypt$16384$8$1$74a58d05fdb0f8ad864634bd2f005be2$d5d143b26a844c5f0dff02ea3fca1e56eb1ac55c914216141802af1afe7977861c05d6d844d76b3e570fb8632ad65af45da737aa199a64c1c4c39f58f8bb6e1b', true, false, NULL, '2026-12-01 23:25:01.071783+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('22000609', 'แอดมิน', 'เองจ้า', 'adminx@h.co.th', 1, 'scrypt$16384$8$1$61c8d9068bf655b060ba4d408bbab26d$117dad8152debf04a86c8f94243f1833744f36d69753c6befbba864ed21d205614b8a11976e632a39844e592963876a5bdb3d6b78036cdf6dabe9b9ce3678c23', true, false, NULL, '2026-11-30 20:55:52.628549+07', true);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('22000619', 'เซล', 'นะจ๊ะ', 'sale01@h.co.th', 2, 'scrypt$16384$8$1$40ccfd69c8e0062d3f9d5969a32eb8a8$b55b68c152bc9f40406198dcadcd0a012d6a4418cf798917253433987348e1ebbc8924413ea92b0108d31d423f92816cfaa07410881e0199b42c2c7d360c6b27', true, false, NULL, '2026-11-30 20:57:58.134237+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('TEST103', 'นวล', 'ศรีสวย', 'test103@example.com', 3, 'scrypt$16384$8$1$1e2bd2848596e7b18571af629c7d3f94$c2dc338bca6feb4293b505e01949d3e68938923dc4df31012b8a6677a124b1aa116777da757a8e93782b68cfdd618bc8bc5d62b1fa45af0ea5b41fe1a2c5616e', true, false, NULL, '2026-12-01 23:25:01.226112+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('22000629', 'แพ็ค', 'นะจ๊ะ', 'pack01@h.co.th', 3, 'scrypt$16384$8$1$9305c31ef2e2d583228fb6d257769632$cc602e5e339e3087f47bb8ea5ced60ab46caaeb8f45558a41960e1078b614b89ad1bfa9c9f4f238fb9fe066330159afd3477270f9b8dd546ccf4677563c7d611', true, false, NULL, '2026-11-30 20:58:59.688047+07', false);


--
-- Name: password_reset_requests_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sp_admin
--

SELECT pg_catalog.setval('public.password_reset_requests_id_seq', 21, true);


--
-- Name: password_setup_tokens_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sp_admin
--

SELECT pg_catalog.setval('public.password_setup_tokens_id_seq', 29, true);


--
-- Name: uploaded_files_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sp_admin
--

SELECT pg_catalog.setval('public.uploaded_files_id_seq', 21, true);


--
-- Name: user_register_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sp_admin
--

SELECT pg_catalog.setval('public.user_register_id_seq', 38, true);


--
-- Name: user_roles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sp_admin
--

SELECT pg_catalog.setval('public.user_roles_id_seq', 3, true);


--
-- Name: user_sessions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: sp_admin
--

SELECT pg_catalog.setval('public.user_sessions_id_seq', 140, true);


--
-- Name: password_reset_requests password_reset_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_pkey PRIMARY KEY (id);


--
-- Name: password_setup_tokens password_setup_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_pkey PRIMARY KEY (id);


--
-- Name: password_setup_tokens password_setup_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: uploaded_files uploaded_files_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.uploaded_files
    ADD CONSTRAINT uploaded_files_pkey PRIMARY KEY (id);


--
-- Name: uploaded_files uploaded_files_stored_filename_key; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.uploaded_files
    ADD CONSTRAINT uploaded_files_stored_filename_key UNIQUE (stored_filename);


--
-- Name: user_register user_register_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT user_register_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_role_key; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_key UNIQUE (role);


--
-- Name: user_sessions user_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);


--
-- Name: user_sessions user_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);


--
-- Name: ix_password_reset_requests_status; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE INDEX ix_password_reset_requests_status ON public.password_reset_requests USING btree (status);


--
-- Name: ix_uploaded_files_id; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE INDEX ix_uploaded_files_id ON public.uploaded_files USING btree (id);


--
-- Name: ix_user_register_status; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE INDEX ix_user_register_status ON public.user_register USING btree (status);


--
-- Name: ix_user_sessions_user_id; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE INDEX ix_user_sessions_user_id ON public.user_sessions USING btree (user_id);


--
-- Name: users_one_main_admin; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE UNIQUE INDEX users_one_main_admin ON public.users USING btree (is_main_admin) WHERE is_main_admin;


--
-- Name: ux_password_reset_requests_pending; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE UNIQUE INDEX ux_password_reset_requests_pending ON public.password_reset_requests USING btree (employee_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: ux_password_setup_tokens_active; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE UNIQUE INDEX ux_password_setup_tokens_active ON public.password_setup_tokens USING btree (user_id) WHERE ((used_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: ux_user_register_email; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE UNIQUE INDEX ux_user_register_email ON public.user_register USING btree (lower((email)::text)) WHERE ((status)::text <> 'rejected'::text);


--
-- Name: ux_user_register_employee; Type: INDEX; Schema: public; Owner: sp_admin
--

CREATE UNIQUE INDEX ux_user_register_employee ON public.user_register USING btree (employee_id) WHERE ((status)::text <> 'rejected'::text);


--
-- Name: user_register fk_user_register_reviewed_by; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT fk_user_register_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES public.users(user_id) ON DELETE SET NULL;


--
-- Name: password_reset_requests password_reset_requests_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(user_id) ON DELETE SET NULL;


--
-- Name: password_reset_requests password_reset_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;


--
-- Name: password_setup_tokens password_setup_tokens_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(user_id) ON DELETE SET NULL;


--
-- Name: password_setup_tokens password_setup_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;


--
-- Name: user_register user_register_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT user_register_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id);


--
-- Name: user_sessions user_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;


--
-- Name: users users_register_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_register_id_fkey FOREIGN KEY (register_id) REFERENCES public.user_register(id) ON DELETE SET NULL;


--
-- Name: users users_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sp_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id);


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: sp_admin
--

REVOKE USAGE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sp_dev;


--
-- Name: TABLE log; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.log TO sp_dev;


--
-- Name: TABLE password_reset_requests; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.password_reset_requests TO sp_dev;


--
-- Name: SEQUENCE password_reset_requests_id_seq; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT ALL ON SEQUENCE public.password_reset_requests_id_seq TO sp_dev;


--
-- Name: TABLE password_setup_tokens; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.password_setup_tokens TO sp_dev;


--
-- Name: SEQUENCE password_setup_tokens_id_seq; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT ALL ON SEQUENCE public.password_setup_tokens_id_seq TO sp_dev;


--
-- Name: TABLE uploaded_files; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.uploaded_files TO sp_dev;


--
-- Name: SEQUENCE uploaded_files_id_seq; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT ALL ON SEQUENCE public.uploaded_files_id_seq TO sp_dev;


--
-- Name: TABLE user_register; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_register TO sp_dev;


--
-- Name: SEQUENCE user_register_id_seq; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT ALL ON SEQUENCE public.user_register_id_seq TO sp_dev;


--
-- Name: TABLE user_roles; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_roles TO sp_dev;


--
-- Name: SEQUENCE user_roles_id_seq; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT ALL ON SEQUENCE public.user_roles_id_seq TO sp_dev;


--
-- Name: TABLE user_sessions; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_sessions TO sp_dev;


--
-- Name: SEQUENCE user_sessions_id_seq; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT ALL ON SEQUENCE public.user_sessions_id_seq TO sp_dev;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: sp_admin
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.users TO sp_dev;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO sp_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO sp_dev;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: sp_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO sp_dev;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO sp_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO sp_dev;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: sp_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO sp_dev;


--
-- PostgreSQL database dump complete
--



-- restore the normal search_path for this session (the dump cleared it)
RESET search_path;
