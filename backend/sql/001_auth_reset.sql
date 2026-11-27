-- รีเซ็ตตารางที่เกี่ยวกับบัญชีผู้ใช้ (ไม่แตะ uploaded_files)
-- ลบข้อมูลบัญชี/คำขอ/session ทั้งหมด
BEGIN;

DROP TABLE IF EXISTS password_setup_tokens, auth_sessions, user_sessions,
                     users, user_register, user_roles CASCADE;

-- สิทธิ์ / แผนก
CREATE TABLE user_roles (
    id        serial PRIMARY KEY,
    dept_name varchar(50) NOT NULL UNIQUE,
    is_active boolean NOT NULL DEFAULT true
);
INSERT INTO user_roles (dept_name) VALUES ('admin'), ('saler'), ('packer');

-- คำขอสร้างบัญชี รอแอดมินอนุมัติ
CREATE TABLE user_register (
    id                 serial PRIMARY KEY,
    employee_id        varchar(50)  NOT NULL,
    requested_username varchar(60),              -- NULL = ใช้ employee_id
    first_name         varchar(150) NOT NULL,
    last_name          varchar(150) NOT NULL,
    email              varchar(255) NOT NULL,
    role_id            integer NOT NULL REFERENCES user_roles(id),
    status             varchar(20)  NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
    reviewed_by        varchar(50),              -- FK ใส่หลังสร้าง users
    reviewed_at        timestamptz,
    reject_reason      text,
    created_at         timestamptz NOT NULL DEFAULT now()
);
-- ถูกปฏิเสธแล้วยื่นใหม่ได้ แต่มีคำขอที่ยังไม่ปฏิเสธได้แค่ 1 อัน
CREATE UNIQUE INDEX ux_user_register_employee ON user_register (employee_id) WHERE status <> 'rejected';
CREATE UNIQUE INDEX ux_user_register_email    ON user_register (lower(email)) WHERE status <> 'rejected';
CREATE INDEX ix_user_register_status ON user_register (status);

-- บัญชี (รูปแบบเดียวกับ Spare-Part-Tracking-System)
CREATE TABLE users (
    user_id              varchar(50)  PRIMARY KEY,   -- รหัสพนักงาน
    username             varchar(60)  NOT NULL UNIQUE,
    password_hash        varchar(255),               -- NULL = ยังไม่ได้ตั้งรหัสผ่าน
    role_id              integer NOT NULL REFERENCES user_roles(id),
    email                varchar(255) NOT NULL UNIQUE,
    first_name           varchar(150) NOT NULL,
    last_name            varchar(150) NOT NULL,
    is_active            boolean NOT NULL DEFAULT true,
    must_change_password boolean NOT NULL DEFAULT false,
    register_id          integer REFERENCES user_register(id) ON DELETE SET NULL,
    created_at           timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_register
    ADD CONSTRAINT fk_user_register_reviewed_by
    FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL;

-- session login
CREATE TABLE user_sessions (
    id         serial PRIMARY KEY,
    token_hash varchar(64) NOT NULL UNIQUE,              -- sha256 ไม่เก็บ token จริง
    user_id    varchar(50) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX ix_user_sessions_user_id ON user_sessions (user_id);

-- ลิงก์ตั้งรหัสผ่าน: ไม่หมดอายุ แต่ใช้ได้ครั้งเดียวและแอดมินยกเลิกได้
CREATE TABLE password_setup_tokens (
    id         serial PRIMARY KEY,
    token_hash varchar(64) NOT NULL UNIQUE,
    user_id    varchar(50) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_by varchar(50) REFERENCES users(user_id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    used_at    timestamptz,
    revoked_at timestamptz
);
-- ลิงก์ที่ยังใช้ได้มีได้ 1 อันต่อ user
CREATE UNIQUE INDEX ux_password_setup_tokens_active
    ON password_setup_tokens (user_id) WHERE used_at IS NULL AND revoked_at IS NULL;

COMMIT;
