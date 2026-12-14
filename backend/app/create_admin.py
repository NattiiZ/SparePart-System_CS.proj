# สร้างบัญชีแอดมิน: python -m app.create_admin
# ถ้ายังไม่มี superadmin คนที่สร้างจะเป็น superadmin (มีได้คนเดียว) ถ้ามีแล้วจะเป็น admin
from getpass import getpass

from app.database.connection import SessionLocal
from app.models.user import Role, User
from app.services.auth.sessions import UsernameTaken, create_user


def main():
    with SessionLocal() as db:
        has_superadmin = db.query(User).join(User.role_ref).filter(Role.code == "superadmin").first()
        role = "admin" if has_superadmin else "superadmin"
        print(f"Creating account with role: {role}")

        user_id = input("Employee ID: ")
        first_name = input("First name: ")
        last_name = input("Last name: ")
        email = input("Email: ")
        password = getpass("Password: ")

        if password != getpass("Confirm password: "):
            raise SystemExit("Passwords do not match")

        try:
            user = create_user(
                db, user_id, first_name, last_name, email, password, role, (role,)
            )
        except (ValueError, UsernameTaken) as error:
            raise SystemExit(str(error))

        print(f"{role} created: {user.user_id}")


if __name__ == "__main__":
    main()
