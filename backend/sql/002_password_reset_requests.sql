-- คำขอรีเซ็ตรหัสผ่าน: ผู้ใช้กรอกข้อมูลเดิม ให้แอดมินเทียบกับบัญชีจริงก่อนอนุมัติ
BEGIN;

CREATE TABLE IF NOT EXISTS password_reset_requests (
    id            serial PRIMARY KEY,
    -- ข้อมูลที่ผู้ใช้กรอก (เก็บตามที่กรอก ไว้ให้แอดมินเทียบ)
    employee_id   varchar(50)  NOT NULL,
    email         varchar(255) NOT NULL,
    first_name    varchar(150) NOT NULL,
    last_name     varchar(150) NOT NULL,
    -- บัญชีที่ตรงกับรหัสพนักงาน (NULL = ไม่พบบัญชี)
    user_id       varchar(50) REFERENCES users(user_id) ON DELETE CASCADE,
    status        varchar(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
    reviewed_by   varchar(50) REFERENCES users(user_id) ON DELETE SET NULL,
    reviewed_at   timestamptz,
    reject_reason text,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_password_reset_requests_status ON password_reset_requests (status);
-- คำขอที่รออยู่มีได้ 1 อันต่อรหัสพนักงาน กันส่งซ้ำรัว ๆ
CREATE UNIQUE INDEX IF NOT EXISTS ux_password_reset_requests_pending
    ON password_reset_requests (employee_id) WHERE status = 'pending';

COMMIT;
