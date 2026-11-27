-- user_roles เหลือ: id | role | name_en | name_th | is_active
--   role    = ใช้ตรวจสิทธิ์ในโค้ด (admin / saler / packer) ห้ามแก้
--   name_*  = ชื่อที่แสดงบนเว็บ แก้ได้
-- id เดิมคงไว้ users / user_register จึงอ้างถึงได้เหมือนเดิม
BEGIN;

CREATE TABLE user_roles_new (
    id        serial PRIMARY KEY,
    role      varchar(30)  NOT NULL UNIQUE,
    name_en   varchar(100) NOT NULL,
    name_th   varchar(100) NOT NULL,
    is_active boolean      NOT NULL DEFAULT true
);

INSERT INTO user_roles_new (id, role, name_en, name_th, is_active)
SELECT id, code, name_en, name_th, is_active FROM user_roles;

-- CASCADE ลบ FK จาก users / user_register ด้วย แล้วใส่กลับด้านล่าง
DROP TABLE user_roles CASCADE;
ALTER TABLE user_roles_new RENAME TO user_roles;
ALTER SEQUENCE user_roles_new_id_seq RENAME TO user_roles_id_seq;
ALTER INDEX user_roles_new_pkey RENAME TO user_roles_pkey;
ALTER INDEX user_roles_new_role_key RENAME TO user_roles_role_key;
SELECT setval('user_roles_id_seq', (SELECT max(id) FROM user_roles));

ALTER TABLE users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES user_roles(id);
ALTER TABLE user_register
    ADD CONSTRAINT user_register_role_id_fkey FOREIGN KEY (role_id) REFERENCES user_roles(id);

COMMIT;
