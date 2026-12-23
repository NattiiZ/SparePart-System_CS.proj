--
-- STEP 1: Create users and database (run this file only once, on a new server)
-- Next step: run '2_create_tables.sql'
--
--
-- *****************************************************************
-- BEFORE YOU RUN:
--   - Change CHANGE_ME_ADMIN, CHANGE_ME_APP and CHANGE_ME_DEV to real passwords
--   - Do NOT commit real passwords to git
--
-- *****************************************************************
--
--
-- HOW TO RUN (choose one):
--   A) SQL Client (e.g. pgAdmin, DBeaver, HeidiSQL):
--        1. Connect to database "postgres" as user "postgres"
--        2. Open this file and run
--   B) Command line:
--        psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -f sql/1_create_database_and_users.sql
--
--
-- USERS:
--   sp_admin = Owner. Full access
--   sp_app   = The website (DATABASE_URL on the server). Data only, cannot change table structure
--   sp_dev   = Developer. Cannot change table structure
--              (Table permissions are set in '2_create_tables.sql')
--


-- ==================== Create Users ====================
DO 'BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ''sp_admin'') THEN CREATE ROLE sp_admin WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT PASSWORD ''CHANGE_ME_ADMIN''; END IF; END';
DO 'BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ''sp_app'') THEN CREATE ROLE sp_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT PASSWORD ''CHANGE_ME_APP''; END IF; END';
DO 'BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ''sp_dev'') THEN CREATE ROLE sp_dev WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT PASSWORD ''CHANGE_ME_DEV''; END IF; END';

-- sp_dev: cap at 55 connections and close idle ones, so leaked dev connections can't fill max_connections (100)
ALTER ROLE sp_dev CONNECTION LIMIT 55;
ALTER ROLE sp_dev SET idle_session_timeout = '5min';
ALTER ROLE sp_dev SET idle_in_transaction_session_timeout = '2min';

-- ========== Create Database (Owner = sp_admin) ==========
CREATE DATABASE sp_system WITH OWNER = sp_admin ENCODING = 'UTF8' TEMPLATE = template0;

-- ===== Disable public access / Allow sp_dev to connect =====
REVOKE ALL ON DATABASE sp_system FROM PUBLIC;
GRANT CONNECT ON DATABASE sp_system TO sp_app, sp_dev;