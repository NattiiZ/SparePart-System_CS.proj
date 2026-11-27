# สร้างบัญชี admin: python -m app.create_admin
from getpass import getpass

from app.database.connection import Base, SessionLocal, engine
from app.services.auth_service import ROLES, UsernameTaken, create_user


def main():
    Base.metadata.create_all(bind=engine)

    user_id = input("Employee ID: ")
    first_name = input("First name: ")
    last_name = input("Last name: ")
    email = input("Email: ")
    password = getpass("Password: ")

    if password != getpass("Confirm password: "):
        raise SystemExit("Passwords do not match")

    with SessionLocal() as db:
        try:
            user = create_user(
                db, user_id, first_name, last_name, email, password, "admin", ROLES
            )
        except (ValueError, UsernameTaken) as error:
            raise SystemExit(str(error))

        from app.models.user import User
        if not db.query(User).filter(User.is_main_admin).first():
            user.is_main_admin = True
            db.commit()
            print("Set as main admin")

        print(f"Admin created: {user.user_id}")


if __name__ == "__main__":
    main()
