# เปลี่ยนรหัสผ่าน superadmin (ทำได้จากเซิร์ฟเวอร์เท่านั้น): python -m app.reset_superadmin
from getpass import getpass

from app.database.connection import SessionLocal
from app.models.user import Role, User, UserSession
from app.services.auth_service import MAX_PASSWORD, MIN_PASSWORD, hash_password


def main():
    with SessionLocal() as db:
        user = db.query(User).join(User.role_ref).filter(Role.code == "superadmin").first()
        if not user:
            raise SystemExit("No superadmin found. Run: python -m app.create_admin")

        print(f"Superadmin: {user.user_id} ({user.first_name} {user.last_name})")
        password = getpass("New password: ")
        if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
            raise SystemExit(f"Password must be {MIN_PASSWORD}-{MAX_PASSWORD} characters")
        if password != getpass("Confirm password: "):
            raise SystemExit("Passwords do not match")

        user.password_hash = hash_password(password)
        user.must_change_password = False
        # ให้ทุกเครื่องที่ login ค้างไว้ต้อง login ใหม่
        db.query(UserSession).filter(UserSession.user_id == user.user_id).delete()
        db.commit()
        print("Password updated")


if __name__ == "__main__":
    main()
