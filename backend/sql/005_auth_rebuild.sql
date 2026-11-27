-- สร้างตารางผู้ใช้ทั้งหมดใหม่ (ลำดับคอลัมน์สะอาด) — แทน 001-004
-- ลบข้อมูลผู้ใช้ / คำขอ / session ทั้งหมด (ไม่แตะ uploaded_files)
BEGIN;

DROP TABLE IF EXISTS password_reset_requests, password_setup_tokens, user_sessions,
                     auth_sessions, users, user_register, user_roles CASCADE;

-- role: ใช้ตรวจสิทธิ์ในโค้ด (ห้ามแก้), name_en / name_th แสดงบนเว็บ (แก้ได้)
CREATE TABLE user_roles (
    id        serial PRIMARY KEY,
    role      varchar(30)  NOT NULL UNIQUE,
    name_en   varchar(100) NOT NULL,
    name_th   varchar(100) NOT NULL,
    is_active boolean      NOT NULL DEFAULT true
);
INSERT INTO user_roles (role, name_en, name_th) VALUES
    ('admin',  'Administrator',   'ผู้ดูแลระบบ'),
    ('saler',  'Sales Staff',     'เจ้าหน้าที่ฝั่งขาย'),
    ('packer', 'Packing Officer', 'เจ้าหน้าที่แพ็คสินค้า');

-- คำขอสร้างบัญชี
CREATE TABLE user_register (
    id            serial PRIMARY KEY,
    employee_id   varchar(50)  NOT NULL,
    first_name    varchar(150) NOT NULL,
    last_name     varchar(150) NOT NULL,
    email         varchar(255) NOT NULL,
    role_id       integer      NOT NULL REFERENCES user_roles(id),
    status        varchar(20)  NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
    reviewed_by   varchar(50),
    reviewed_at   timestamptz,
    reject_reason text,
    created_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_user_register_employee ON user_register (employee_id) WHERE status <> 'rejected';
CREATE UNIQUE INDEX ux_user_register_email    ON user_register (lower(email)) WHERE status <> 'rejected';
CREATE INDEX ix_user_register_status ON user_register (status);

-- บัญชี: เข้าระบบด้วย user_id (รหัสพนักงาน)
CREATE TABLE users (
    user_id              varchar(50)  PRIMARY KEY,
    first_name           varchar(150) NOT NULL,
    last_name            varchar(150) NOT NULL,
    email                varchar(255) NOT NULL UNIQUE,
    role_id              integer      NOT NULL REFERENCES user_roles(id),
    password_hash        varchar(255),              -- NULL = ยังไม่ได้ตั้งรหัสผ่าน
    is_active            boolean      NOT NULL DEFAULT true,
    must_change_password boolean      NOT NULL DEFAULT false,
    register_id          integer REFERENCES user_register(id) ON DELETE SET NULL,
    created_at           timestamptz  NOT NULL DEFAULT now()
);

ALTER TABLE user_register
    ADD CONSTRAINT fk_user_register_reviewed_by
    FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL;

-- session login
CREATE TABLE user_sessions (
    id         serial PRIMARY KEY,
    token_hash varchar(64) NOT NULL UNIQUE,
    user_id    varchar(50) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX ix_user_sessions_user_id ON user_sessions (user_id);

-- ลิงก์ตั้งรหัสผ่าน: ไม่หมดอายุ ใช้ได้ครั้งเดียว แอดมินยกเลิกได้
CREATE TABLE password_setup_tokens (
    id         serial PRIMARY KEY,
    token_hash varchar(64) NOT NULL UNIQUE,
    user_id    varchar(50) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_by varchar(50) REFERENCES users(user_id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    used_at    timestamptz,
    revoked_at timestamptz
);
CREATE UNIQUE INDEX ux_password_setup_tokens_active
    ON password_setup_tokens (user_id) WHERE used_at IS NULL AND revoked_at IS NULL;

-- คำขอรีเซ็ตรหัสผ่าน
CREATE TABLE password_reset_requests (
    id            serial PRIMARY KEY,
    employee_id   varchar(50)  NOT NULL,
    first_name    varchar(150) NOT NULL,
    last_name     varchar(150) NOT NULL,
    email         varchar(255) NOT NULL,
    user_id       varchar(50) REFERENCES users(user_id) ON DELETE CASCADE,
    status        varchar(20)  NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
    reviewed_by   varchar(50) REFERENCES users(user_id) ON DELETE SET NULL,
    reviewed_at   timestamptz,
    reject_reason text,
    created_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_password_reset_requests_status ON password_reset_requests (status);
CREATE UNIQUE INDEX ux_password_reset_requests_pending
    ON password_reset_requests (employee_id) WHERE status = 'pending';

COMMIT;
