-- Migration for existing databases (fresh installs get everything from 2_create_tables.sql).
-- Run as sp_admin or postgres (NOT sp_app). One transaction: all-or-nothing.
--
--   psql "host=127.0.0.1 dbname=sp_system user=sp_admin" -v ON_ERROR_STOP=1 \
--        -f sql/migrations/2026-12-23_rename-schema-and-token-expiry.sql
--
-- IMPORTANT: renames break the currently running (old) code immediately, so deploy the
-- matching code at the same time. Set the server to manual first (deploy.sh manual),
-- run this migration, then put the new version online (deploy.sh <tag|main>).

BEGIN;

-- 1) Password setup / reset links now expire (app sets expires_at = created_at + 72h).
--    NULL = links issued before this change, which stay valid.
ALTER TABLE password_setup_tokens ADD COLUMN IF NOT EXISTS expires_at timestamptz;

-- 2) user_roles.role -> code (the value is a permission code, not a role object)
ALTER TABLE user_roles RENAME COLUMN role TO code;
ALTER TABLE user_roles RENAME CONSTRAINT uq_user_roles_role TO uq_user_roles_code;

-- 3) user_register -> registration_requests (match password_reset_requests; a clear noun)
ALTER TABLE user_register RENAME TO registration_requests;
ALTER SEQUENCE user_register_id_seq RENAME TO registration_requests_id_seq;
ALTER INDEX ix_user_register_status   RENAME TO ix_registration_requests_status;
ALTER INDEX ux_user_register_employee RENAME TO ux_registration_requests_employee;
ALTER INDEX ux_user_register_email    RENAME TO ux_registration_requests_email;
ALTER TABLE registration_requests RENAME CONSTRAINT ck_user_register_status      TO ck_registration_requests_status;
ALTER TABLE registration_requests RENAME CONSTRAINT fk_user_register_reviewed_by TO fk_registration_requests_reviewed_by;
-- The FK users.register_id -> registration_requests(id) follows the table rename automatically.

COMMIT;
