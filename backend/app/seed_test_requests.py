# สร้างข้อมูลทดลอง: คำขอสร้างบัญชี / คำขอรีเซ็ตรหัสผ่าน (ทั้งรออนุมัติและอนุมัติแล้ว)
# รัน: python -m app.seed_test_requests        (รันซ้ำได้ จะลบข้อมูลทดลองเดิมก่อน)
#      python -m app.seed_test_requests --clear (ลบข้อมูลทดลองอย่างเดียว)
# ข้อมูลทดลองทั้งหมดใช้รหัสพนักงานขึ้นต้นด้วย "TEST" และอีเมล @example.com
import sys

from app.database.connection import SessionLocal
from app.models.user import (
    PasswordResetRequest, PasswordSetupToken, RegisterRequest, Role, User
)
from app.services.auth_service import ROLES, create_user
from app.services.registration_service import approve_request, approve_reset_request

PREFIX = "TEST"

# (รหัส, ชื่อ, นามสกุล, แผนก, อนุมัติแล้ว?)
REGISTER = [
    ("TEST001", "สมชาย", "ใจดี", "saler", False),
    ("TEST002", "สมหญิง", "รักงาน", "packer", False),
    ("TEST003", "วิชัย", "ขยันยิ่ง", "saler", False),
    ("TEST004", "มานี", "มีสุข", "packer", True),
    ("TEST005", "ปิติ", "พอใจ", "saler", True),
]

# บัญชีที่มีอยู่แล้ว ไว้ส่งคำขอรีเซ็ตรหัสผ่าน: (รหัส, ชื่อ, นามสกุล, แผนก, อนุมัติแล้ว?)
RESET = [
    ("TEST101", "ชูใจ", "เรียนดี", "saler", False),
    ("TEST102", "วีระ", "กล้าหาญ", "packer", False),
    ("TEST103", "นวล", "ศรีสวย", "packer", True),
]


def email_of(emp_id: str) -> str:
    return f"{emp_id.lower()}@example.com"


def clear(db):
    like = f"{PREFIX}%"
    db.query(PasswordResetRequest).filter(PasswordResetRequest.employee_id.like(like)).delete(synchronize_session=False)
    db.query(PasswordSetupToken).filter(PasswordSetupToken.user_id.like(like)).delete(synchronize_session=False)
    db.query(User).filter(User.user_id.like(like)).delete(synchronize_session=False)
    db.query(RegisterRequest).filter(RegisterRequest.employee_id.like(like)).delete(synchronize_session=False)
    db.commit()


def main():
    with SessionLocal() as db:
        clear(db)
        if "--clear" in sys.argv:
            print("ลบข้อมูลทดลองแล้ว")
            return

        admin = db.query(User).filter(User.is_main_admin).first()
        if not admin:
            raise SystemExit("ไม่พบแอดมินหลัก — รัน python -m app.create_admin ก่อน")
        roles = {r.code: r.id for r in db.query(Role).all()}

        # คำขอสร้างบัญชี
        for emp_id, first, last, role, approved in REGISTER:
            req = RegisterRequest(
                employee_id=emp_id, first_name=first, last_name=last,
                email=email_of(emp_id), role_id=roles[role]
            )
            db.add(req)
            db.commit()
            if approved:
                approve_request(db, req.id, admin)

        # คำขอรีเซ็ตรหัสผ่าน (ต้องมีบัญชีก่อน)
        for emp_id, first, last, role, approved in RESET:
            user = create_user(db, emp_id, first, last, email_of(emp_id),
                               "Test1234!", role, ROLES, commit=False)
            req = PasswordResetRequest(
                employee_id=emp_id, first_name=first, last_name=last,
                email=email_of(emp_id), user_id=user.user_id
            )
            db.add(req)
            db.commit()
            if approved:
                approve_reset_request(db, req.id, admin)

        print(f"คำขอสร้างบัญชี: {len(REGISTER)} (อนุมัติแล้ว {sum(r[4] for r in REGISTER)})")
        print(f"คำขอรีเซ็ตรหัสผ่าน: {len(RESET)} (อนุมัติแล้ว {sum(r[4] for r in RESET)})")


if __name__ == "__main__":
    main()
