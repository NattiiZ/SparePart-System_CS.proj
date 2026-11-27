-- แอดมินหลัก: ปิดใช้งาน/เปลี่ยนแผนกไม่ได้ และเป็นคนเดียวที่สร้าง/จัดการแอดมินคนอื่นได้
BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_main_admin boolean NOT NULL DEFAULT false;

-- ตั้งแอดมินที่สร้างก่อนสุดเป็นแอดมินหลัก (ถ้ายังไม่มี)
UPDATE users SET is_main_admin = true
WHERE user_id = (
    SELECT u.user_id FROM users u JOIN user_roles r ON r.id = u.role_id
    WHERE r.role = 'admin' ORDER BY u.created_at LIMIT 1
)
AND NOT EXISTS (SELECT 1 FROM users WHERE is_main_admin);

-- มีแอดมินหลักได้คนเดียว
CREATE UNIQUE INDEX IF NOT EXISTS users_one_main_admin ON users (is_main_admin) WHERE is_main_admin;

COMMIT;
