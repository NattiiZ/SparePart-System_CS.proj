-- แยก "รหัส role ที่โค้ดใช้" ออกจาก "ชื่อที่แสดง" (dept_name แก้เป็นอะไรก็ได้)
BEGIN;

ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS code varchar(30);

UPDATE user_roles SET code = 'admin'     WHERE id = 1 AND code IS NULL;
UPDATE user_roles SET code = 'saler' WHERE id = 2 AND code IS NULL;
UPDATE user_roles SET code = 'packer'   WHERE id = 3 AND code IS NULL;

ALTER TABLE user_roles ALTER COLUMN code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_code ON user_roles (code);

COMMIT;
