# สร้างบัญชี admin: python -m app.create_admin
from getpass import getpass

from app.database.connection import Base, SessionLocal, engine
from app.services.auth_service import ROLES, UsernameTaken, create_user


def main():
    Base.metadata.create_all(bind=engine)

    username = input("Username: ")
    full_name = input("Full name: ")
    password = getpass("Password: ")

    if password != getpass("Confirm password: "):
        raise SystemExit("Passwords do not match")

    with SessionLocal() as db:
        try:
            user = create_user(db, username, full_name, password, "admin", ROLES)
        except (ValueError, UsernameTaken) as error:
            raise SystemExit(str(error))

        print(f"Admin created: {user.username}")


if __name__ == "__main__":
    main()
