-- เก็บตัวไฟล์ Excel ไว้ใน DB เพื่อให้ทุกเครื่องที่ใช้ DB นี้เปิดไฟล์ได้
-- (uploads/ ของแต่ละเครื่องเป็นแค่ cache)
ALTER TABLE uploaded_files ADD COLUMN IF NOT EXISTS file_data BYTEA;
ALTER TABLE uploaded_files ADD COLUMN IF NOT EXISTS file_sha256 VARCHAR(64);
