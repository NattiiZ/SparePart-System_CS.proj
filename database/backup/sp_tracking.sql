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
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

-- *not* creating schema, since initdb creates it


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.log (
    id integer
);


--
-- Name: password_reset_requests; Type: TABLE; Schema: public; Owner: -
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
    CONSTRAINT password_reset_requests_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: password_reset_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.password_reset_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: password_reset_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.password_reset_requests_id_seq OWNED BY public.password_reset_requests.id;


--
-- Name: password_setup_tokens; Type: TABLE; Schema: public; Owner: -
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


--
-- Name: password_setup_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.password_setup_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: password_setup_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.password_setup_tokens_id_seq OWNED BY public.password_setup_tokens.id;


--
-- Name: uploaded_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.uploaded_files (
    id integer NOT NULL,
    original_filename character varying(255) NOT NULL,
    stored_filename character varying(255) NOT NULL,
    file_size integer NOT NULL,
    content_type character varying(100),
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    week_no integer DEFAULT 0 NOT NULL
);


--
-- Name: uploaded_files_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.uploaded_files_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: uploaded_files_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.uploaded_files_id_seq OWNED BY public.uploaded_files.id;


--
-- Name: user_register; Type: TABLE; Schema: public; Owner: -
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
    CONSTRAINT user_register_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: user_register_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.user_register_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: user_register_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.user_register_id_seq OWNED BY public.user_register.id;


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id integer CONSTRAINT user_roles_new_id_not_null NOT NULL,
    role character varying(30) CONSTRAINT user_roles_new_role_not_null NOT NULL,
    name_en character varying(100) CONSTRAINT user_roles_new_name_en_not_null NOT NULL,
    name_th character varying(100) CONSTRAINT user_roles_new_name_th_not_null NOT NULL,
    is_active boolean DEFAULT true CONSTRAINT user_roles_new_is_active_not_null NOT NULL
);


--
-- Name: user_roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.user_roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: user_roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.user_roles_id_seq OWNED BY public.user_roles.id;


--
-- Name: user_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_sessions (
    id integer NOT NULL,
    token_hash character varying(64) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: user_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.user_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: user_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.user_sessions_id_seq OWNED BY public.user_sessions.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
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


--
-- Name: password_reset_requests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_requests ALTER COLUMN id SET DEFAULT nextval('public.password_reset_requests_id_seq'::regclass);


--
-- Name: password_setup_tokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_setup_tokens ALTER COLUMN id SET DEFAULT nextval('public.password_setup_tokens_id_seq'::regclass);


--
-- Name: uploaded_files id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uploaded_files ALTER COLUMN id SET DEFAULT nextval('public.uploaded_files_id_seq'::regclass);


--
-- Name: user_register id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_register ALTER COLUMN id SET DEFAULT nextval('public.user_register_id_seq'::regclass);


--
-- Name: user_roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles ALTER COLUMN id SET DEFAULT nextval('public.user_roles_id_seq'::regclass);


--
-- Name: user_sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions ALTER COLUMN id SET DEFAULT nextval('public.user_sessions_id_seq'::regclass);


--
-- Data for Name: log; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: password_reset_requests; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: password_setup_tokens; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: uploaded_files; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.uploaded_files (id, original_filename, stored_filename, file_size, content_type, uploaded_at, week_no) VALUES (2, 'Spare Part Tacking SP RF 2026.xlsx', '6faafc6d469b441d90c50c3a96cc4731.xlsx', 1140896, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '2026-11-26 13:49:15.699671+07', 48);
INSERT INTO public.uploaded_files (id, original_filename, stored_filename, file_size, content_type, uploaded_at, week_no) VALUES (3, 'Spare Part Tacking SP RF 2026.xlsx', '1b55dd3573904b2e9cea79bfd74ba970.xlsx', 1140896, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '2026-11-26 13:58:48.389239+07', 48);
INSERT INTO public.uploaded_files (id, original_filename, stored_filename, file_size, content_type, uploaded_at, week_no) VALUES (4, 'Spare Part Tacking SP RF 2026.xlsx', 'e01cef36e5a242f5b812cffd93376348.xlsx', 1140896, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '2026-11-26 14:17:47.702917+07', 48);
INSERT INTO public.uploaded_files (id, original_filename, stored_filename, file_size, content_type, uploaded_at, week_no) VALUES (5, 'Spare Part Tacking SP RF 2026.xlsx', 'c327e21adfaf4c2096a5bf8190e278f6.xlsx', 1140896, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '2026-11-26 14:17:53.701953+07', 48);
INSERT INTO public.uploaded_files (id, original_filename, stored_filename, file_size, content_type, uploaded_at, week_no) VALUES (6, 'Spare Part Tacking SP RF 2026(1).xlsx', 'd4632e9f7d0f428eb1344e557cda5600.xlsx', 899660, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '2026-11-26 15:01:20.970997+07', 48);


--
-- Data for Name: user_register; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.user_register (id, employee_id, first_name, last_name, email, role_id, status, reviewed_by, reviewed_at, reject_reason, created_at) VALUES (4, '22000699', 'เซล', 'นะจ๊ะ', 'sale00@h.co.th', 2, 'completed', '22000609', '2026-11-27 23:46:06.620043+07', NULL, '2026-11-27 23:45:55.934444+07');


--
-- Data for Name: user_roles; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.user_roles (id, role, name_en, name_th, is_active) VALUES (1, 'admin', 'Administrator', 'ผู้ดูแลระบบ', true);
INSERT INTO public.user_roles (id, role, name_en, name_th, is_active) VALUES (2, 'saler', 'Sales Staff', 'เจ้าหน้าที่ฝั่งขาย', true);
INSERT INTO public.user_roles (id, role, name_en, name_th, is_active) VALUES (3, 'packer', 'Packing Officer', 'เจ้าหน้าที่แพ็คสินค้า', true);


--
-- Data for Name: user_sessions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.user_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (47, '6995b35b0f4feb1880eb4d77f5c9c0ac0918be1dc37ddbd780af7e9e500ad7e7', '22000609', '2026-11-28 10:10:52.13168+07', '2026-12-28 10:10:52.201627+07');


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('22000629', 'แพ็ค', 'นะจ๊ะ', 'pack01@h.co.th', 3, 'scrypt$16384$8$1$22dcc91625f414d0c95d232c2629dd3b$e80909fb73b604fe9d567bc5a9ebda64f055dd11aab9b7acbe81f282c74f14bfcdc3bda99188cbe5285ca683bfb0b3afd6164b7ab28d398719c15e0b4e5209ef', true, false, NULL, '2026-11-27 12:52:19.479183+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('22000619', 'เซล', 'นะจ๊ะ', 'sale01@h.co.th', 2, 'scrypt$16384$8$1$1dc4852b19aa61bd566a5c17ea3dc763$51c59821904a41780040a26857b24eaa76a422ac75eee9f9b8f7186d97662a33c4fdf54d8d2930138b5e11fe8f4ebc533dfe5fd7bcdfc7fef4a635e0809340c3', true, false, NULL, '2026-11-27 12:52:19.278176+07', false);
INSERT INTO public.users (user_id, first_name, last_name, email, role_id, password_hash, is_active, must_change_password, register_id, created_at, is_main_admin) VALUES ('22000609', 'แอดมิน', 'นะจ๊ะ', 'admin01@h.co.th', 1, 'scrypt$16384$8$1$efaaef37ea3a7e21acf81878c7901c67$b57ee77fdd8a4ac82fd9086906d49562e5c0c5f6c137f0baa84c20bd487e29adaba716692b47202f99d22cd18839a7d50d32b7f394c238dc127f257523d13ab6', true, false, NULL, '2026-11-27 12:52:19.004128+07', true);


--
-- Name: password_reset_requests_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.password_reset_requests_id_seq', 6, true);


--
-- Name: password_setup_tokens_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.password_setup_tokens_id_seq', 15, true);


--
-- Name: uploaded_files_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.uploaded_files_id_seq', 6, true);


--
-- Name: user_register_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.user_register_id_seq', 4, true);


--
-- Name: user_roles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.user_roles_id_seq', 3, true);


--
-- Name: user_sessions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.user_sessions_id_seq', 79, true);


--
-- Name: password_reset_requests password_reset_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_pkey PRIMARY KEY (id);


--
-- Name: password_setup_tokens password_setup_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_pkey PRIMARY KEY (id);


--
-- Name: password_setup_tokens password_setup_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: uploaded_files uploaded_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uploaded_files
    ADD CONSTRAINT uploaded_files_pkey PRIMARY KEY (id);


--
-- Name: uploaded_files uploaded_files_stored_filename_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uploaded_files
    ADD CONSTRAINT uploaded_files_stored_filename_key UNIQUE (stored_filename);


--
-- Name: user_register user_register_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT user_register_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_key UNIQUE (role);


--
-- Name: user_sessions user_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);


--
-- Name: user_sessions user_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);


--
-- Name: ix_password_reset_requests_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_password_reset_requests_status ON public.password_reset_requests USING btree (status);


--
-- Name: ix_uploaded_files_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_uploaded_files_id ON public.uploaded_files USING btree (id);


--
-- Name: ix_user_register_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_user_register_status ON public.user_register USING btree (status);


--
-- Name: ix_user_sessions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_user_sessions_user_id ON public.user_sessions USING btree (user_id);


--
-- Name: users_one_main_admin; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_one_main_admin ON public.users USING btree (is_main_admin) WHERE is_main_admin;


--
-- Name: ux_password_reset_requests_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_password_reset_requests_pending ON public.password_reset_requests USING btree (employee_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: ux_password_setup_tokens_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_password_setup_tokens_active ON public.password_setup_tokens USING btree (user_id) WHERE ((used_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: ux_user_register_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_user_register_email ON public.user_register USING btree (lower((email)::text)) WHERE ((status)::text <> 'rejected'::text);


--
-- Name: ux_user_register_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_user_register_employee ON public.user_register USING btree (employee_id) WHERE ((status)::text <> 'rejected'::text);


--
-- Name: user_register fk_user_register_reviewed_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT fk_user_register_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES public.users(user_id) ON DELETE SET NULL;


--
-- Name: password_reset_requests password_reset_requests_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(user_id) ON DELETE SET NULL;


--
-- Name: password_reset_requests password_reset_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_requests
    ADD CONSTRAINT password_reset_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;


--
-- Name: password_setup_tokens password_setup_tokens_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(user_id) ON DELETE SET NULL;


--
-- Name: password_setup_tokens password_setup_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_setup_tokens
    ADD CONSTRAINT password_setup_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;


--
-- Name: user_register user_register_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_register
    ADD CONSTRAINT user_register_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id);


--
-- Name: user_sessions user_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;


--
-- Name: users users_register_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_register_id_fkey FOREIGN KEY (register_id) REFERENCES public.user_register(id) ON DELETE SET NULL;


--
-- Name: users users_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id);


--
-- PostgreSQL database dump complete
--


