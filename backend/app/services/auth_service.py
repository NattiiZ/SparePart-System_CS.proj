import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.user import User, UserSession


REGISTER_ROLES = ("warehouse", "packing")  # สมัครเป็น admin เองไม่ได้
ROLES = ("admin", *REGISTER_ROLES)

SESSION_AGE = timedelta(hours=12)
REMEMBER_AGE = timedelta(days=30)

MIN_PASSWORD = 8
MAX_PASSWORD = 128

USERNAME_PATTERN = re.compile(r"[a-z0-9._-]{3,50}")


class UsernameTaken(Exception):
    pass


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt).hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt, expected = stored.split("$")
    actual = _scrypt(password, bytes.fromhex(salt))
    return hmac.compare_digest(actual, bytes.fromhex(expected))


# ใช้ตอนไม่พบ user เพื่อให้เวลาตอบใกล้เคียงกัน เดาไม่ได้ว่ามี username ไหน
_DUMMY_HASH = hash_password(secrets.token_hex(16))


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _normalize(username: str) -> str:
    return username.strip().lower()


def create_user(
    db: Session,
    username: str,
    full_name: str,
    password: str,
    role: str,
    allowed_roles=REGISTER_ROLES
) -> User:
    username = _normalize(username)
    full_name = full_name.strip()

    if not USERNAME_PATTERN.fullmatch(username):
        raise ValueError("ชื่อผู้ใช้ต้องมี 3-50 ตัว ใช้ได้เฉพาะ a-z 0-9 . _ -")

    if not 1 <= len(full_name) <= 100:
        raise ValueError("ชื่อ - นามสกุลต้องมี 1-100 ตัวอักษร")

    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        raise ValueError(f"รหัสผ่านต้องมี {MIN_PASSWORD}-{MAX_PASSWORD} ตัวอักษร")

    if role not in allowed_roles:
        raise ValueError("แผนกไม่ถูกต้อง")

    user = User(
        username=username,
        full_name=full_name,
        role=role,
        password_hash=hash_password(password)
    )

    db.add(user)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise UsernameTaken("ชื่อผู้ใช้นี้ถูกใช้แล้ว")

    db.refresh(user)
    return user


def authenticate(db: Session, username: str, password: str) -> User | None:
    if len(password) > MAX_PASSWORD:
        return None

    user = db.query(User).filter(User.username == _normalize(username)).first()
    valid = verify_password(password, user.password_hash if user else _DUMMY_HASH)

    return user if user and valid and user.is_active else None


def create_session(db: Session, user: User, remember: bool) -> str:
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)

    # ล้าง session ที่หมดอายุแล้วของ user คนนี้
    db.query(UserSession).filter(
        UserSession.user_id == user.id,
        UserSession.expires_at <= now
    ).delete()

    db.add(UserSession(
        token_hash=_hash_token(token),
        user_id=user.id,
        expires_at=now + (REMEMBER_AGE if remember else SESSION_AGE)
    ))
    db.commit()

    return token


def get_session_user(db: Session, token: str) -> User | None:
    session = db.query(UserSession).filter(
        UserSession.token_hash == _hash_token(token),
        UserSession.expires_at > datetime.now(timezone.utc)
    ).first()

    return session.user if session and session.user.is_active else None


def delete_session(db: Session, token: str):
    db.query(UserSession).filter(
        UserSession.token_hash == _hash_token(token)
    ).delete()
    db.commit()
