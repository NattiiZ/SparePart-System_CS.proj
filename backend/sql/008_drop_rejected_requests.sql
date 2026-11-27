-- ไม่เก็บคำขอที่ถูกปฏิเสธแล้ว (ปฏิเสธ = ลบทิ้ง)
BEGIN;
DELETE FROM user_register WHERE status = 'rejected';
DELETE FROM password_reset_requests WHERE status = 'rejected';
COMMIT;
