# งานด้านบัญชีผู้ใช้: ตรวจรหัสผ่าน, hash, session, สิทธิ์
import hashlib
import hmac
import re
import secrets
from datetime import datetime, timezone

from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import (
    ADMIN_ROLES, IDLE_TIMEOUT, MAX_NAME, MAX_PASSWORD, MIN_PASSWORD, REGISTER_ROLES, REMEMBER_AGE, ROLES,
    SESSION_AGE, TOUCH_INTERVAL,
)
from app.models.user import Role, User, UserSession


# รหัสผ่าน: 8-128 ตัว มีตัวพิมพ์ใหญ่ ตัวพิมพ์เล็ก ตัวเลข และอักขระพิเศษ ใช้ภาษาอังกฤษเท่านั้น ไม่มีเว้นวรรค (ต้องตรงกับ PASSWORD_RULES ในหน้าเว็บ)
# ใช้ตอนตั้งรหัสใหม่เท่านั้น รหัสเดิมที่ตั้งไว้ก่อนมีกฎนี้ยัง login ได้
PASSWORD_ERROR = f"Password must be at least {MIN_PASSWORD} characters and include uppercase, lowercase, a number and a special character, using English characters only without spaces"
PASSWORD_RULES = (r"[A-Z]", r"[a-z]", r"[0-9]", r"[!-/:-@\[-`{-~]", r"\A[!-~]+\Z")

# ชื่อ / นามสกุล ช่องละไม่เกิน 50 ตัว (ต้องตรงกับ varchar(50) ใน DB และ maxLength ในหน้าเว็บ)
NAME_ERROR = f"First and last name must not exceed {MAX_NAME} characters"
# ชื่อของบัญชีใหม่ / คำขอสมัคร / คำขอรีเซ็ตรหัสผ่าน: ภาษาอังกฤษเท่านั้น (ต้องตรงกับ NAME_PATTERN ในหน้าเว็บ)
NAME_PATTERN = re.compile(r"[A-Za-z][A-Za-z .'-]*")
ENGLISH_NAME_ERROR = "First and last name must be in English"
# ชื่อ@โดเมน.นามสกุล เช่น name@company.co.th (ต้องตรงกับ EMAIL_PATTERN ในหน้าเว็บ)
EMAIL_PATTERN = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
EMAIL_ERROR = "Invalid email format"


def valid_name(first_name: str, last_name: str) -> bool:
    return 1 <= len(first_name) <= MAX_NAME and 1 <= len(last_name) <= MAX_NAME


def english_name(first_name: str, last_name: str) -> bool:
    return all(NAME_PATTERN.fullmatch(name) for name in (first_name, last_name))


def format_name(name: str) -> str:
    """ขึ้นต้นทุกคำด้วยตัวพิมพ์ใหญ่ เช่น somjit -> Somjit (ต้องตรงกับ formatName ในหน้าเว็บ)
    ตัวใหญ่กลางคำคงไว้ (McDonald) ยกเว้นพิมพ์ใหญ่มาทั้งชื่อ (SOMJIT -> Somjit)"""
    name = " ".join(name.split())
    if name.isupper():
        name = name.lower()
    return re.sub(r"(^|[ .'-])([a-z])", lambda m: m[1] + m[2].upper(), name)


def valid_email(email: str) -> bool:
    return len(email) <= 255 and EMAIL_PATTERN.fullmatch(email) is not None


def valid_password(password: str) -> bool:
    return MIN_PASSWORD <= len(password) <= MAX_PASSWORD and all(re.search(r, password) for r in PASSWORD_RULES)



class AccountDisabled(Exception):
    pass


class UsernameTaken(Exception):
    pass


# ค่า n / r / p เก็บไว้ใน hash ด้วย ถ้าเปลี่ยนค่าตรงนี้ รหัสผ่านเดิมยังตรวจได้
SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_MEMORY = 64 * 1024 * 1024


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=n, r=r, p=p, maxmem=SCRYPT_MEMORY
    )


# เก็บเป็น scrypt$n$r$p$salt$hash
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = _scrypt(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, expected = stored.split("$")

        if scheme != "scrypt":
            return False

        actual = _scrypt(password, bytes.fromhex(salt), int(n), int(r), int(p))
        return hmac.compare_digest(actual, bytes.fromhex(expected))

    except ValueError:
        # hash รูปแบบที่ไม่รู้จัก ถือว่ารหัสผิด
        return False


# ใช้ตอนไม่พบ user เพื่อให้เวลาตอบใกล้เคียงกัน เดาไม่ได้ว่ามีรหัสพนักงานไหน
_DUMMY_HASH = hash_password(secrets.token_hex(16))


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_user(
    db: Session,
    user_id: str,
    first_name: str,
    last_name: str,
    email: str,
    password: str | None,
    role: str,
    allowed_roles=REGISTER_ROLES,
    commit: bool = True
) -> User:
    """commit=False ใช้ flush แทน ให้ผู้เรียก commit ทีเดียว
    password=None สร้างบัญชีที่ยังไม่มีรหัสผ่าน (รอตั้งผ่านลิงก์)"""
    user_id = user_id.strip()
    first_name, last_name, email = format_name(first_name), format_name(last_name), email.strip().lower()

    if not 1 <= len(user_id) <= 50:
        raise ValueError("Employee ID must be 1-50 characters")

    if not valid_name(first_name, last_name):
        raise ValueError(NAME_ERROR)

    if not english_name(first_name, last_name):
        raise ValueError(ENGLISH_NAME_ERROR)

    if not valid_email(email):
        raise ValueError(EMAIL_ERROR)

    if password is not None and not valid_password(password):
        raise ValueError(PASSWORD_ERROR)

    role_row = db.query(Role).filter(Role.code == role).first()
    if role not in allowed_roles or not role_row:
        raise ValueError("Invalid role selected")

    user = User(
        user_id=user_id,
        first_name=first_name,
        last_name=last_name,
        email=email,
        role_id=role_row.id,
        password_hash=hash_password(password) if password is not None else None
    )

    db.add(user)

    try:
        db.commit() if commit else db.flush()
    except IntegrityError:
        db.rollback()
        raise UsernameTaken("This employee ID or email is already in use")

    if commit:
        db.refresh(user)
    return user


# เข้าระบบด้วยรหัสพนักงาน (user_id)
def authenticate(db: Session, user_id: str, password: str) -> User | None:
    if len(password) > MAX_PASSWORD or not user_id.strip():
        return None

    user = db.get(User, user_id.strip())
    # บัญชีที่ยังไม่ได้ตั้งรหัสผ่าน (password_hash เป็น null) login ไม่ได้
    stored = user.password_hash if user else None
    valid = verify_password(password, stored or _DUMMY_HASH)

    if not (user and stored and valid):
        return None
    if not user.is_active:
        raise AccountDisabled("This account is disabled. Please contact an administrator")
    return user


def create_session(db: Session, user: User, remember: bool) -> str:
    # admin / superadmin ใช้แบบจดจำไม่ได้
    remember = remember and user.role not in ADMIN_ROLES
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)

    # ล้าง session ที่หมดอายุหรือ idle เกินเวลาแล้วของ user คนนี้
    db.query(UserSession).filter(
        UserSession.user_id == user.user_id,
        or_(UserSession.expires_at <= now, UserSession.last_seen_at <= now - IDLE_TIMEOUT)
    ).delete(synchronize_session=False)

    db.add(UserSession(
        token_hash=_hash_token(token),
        user_id=user.user_id,
        last_seen_at=now,
        expires_at=now + (REMEMBER_AGE if remember else SESSION_AGE)
    ))
    db.commit()

    return token


def get_session_user(db: Session, token: str) -> User | None:
    now = datetime.now(timezone.utc)
    session = db.query(UserSession).filter(
        UserSession.token_hash == _hash_token(token),
        UserSession.expires_at > now,
        UserSession.last_seen_at > now - IDLE_TIMEOUT
    ).first()

    if not session or not session.user.is_active:
        return None

    # ทุก request นับเป็นการใช้งาน ต่อเวลา idle
    if now - session.last_seen_at >= TOUCH_INTERVAL:
        session.last_seen_at = now
        db.commit()

    return session.user


def delete_session(db: Session, token: str):
    db.query(UserSession).filter(
        UserSession.token_hash == _hash_token(token)
    ).delete()
    db.commit()
