-- 1) เข้าระบบด้วย user_id (รหัสพนักงาน) เลย ไม่ใช้ username
-- 2) ชื่อ role ภาษาไทย / อังกฤษ ตั้งในตารางนี้แล้วเว็บดึงไปแสดง
BEGIN;

ALTER TABLE users DROP COLUMN IF EXISTS username;
ALTER TABLE user_register DROP COLUMN IF EXISTS requested_username;

-- code ให้ตรงกับที่โค้ดใช้
UPDATE user_roles SET code = 'saler'  WHERE code = 'warehouse';
UPDATE user_roles SET code = 'packer' WHERE code = 'packing';

ALTER TABLE user_roles
    ADD COLUMN IF NOT EXISTS name_th varchar(100),
    ADD COLUMN IF NOT EXISTS name_en varchar(100);

UPDATE user_roles SET name_th = 'ผู้ดูแลระบบ',          name_en = 'Administrator'   WHERE code = 'admin'  AND name_th IS NULL;
UPDATE user_roles SET name_th = 'เจ้าหน้าที่ฝั่งขาย',    name_en = 'Sales Staff'     WHERE code = 'saler'  AND name_th IS NULL;
UPDATE user_roles SET name_th = 'เจ้าหน้าที่แพ็คสินค้า', name_en = 'Packing Officer' WHERE code = 'packer' AND name_th IS NULL;

UPDATE user_roles SET name_th = dept_name WHERE name_th IS NULL;
UPDATE user_roles SET name_en = dept_name WHERE name_en IS NULL;
ALTER TABLE user_roles ALTER COLUMN name_th SET NOT NULL, ALTER COLUMN name_en SET NOT NULL;

COMMIT;
