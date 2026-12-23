# ขั้นตอน: ส่งคำขอ -> แอดมินอนุมัติ (สร้างบัญชีที่ยังไม่มีรหัสผ่าน + ลิงก์) -> ผู้ใช้ตั้งรหัสผ่านผ่านลิงก์
import re
import secrets
from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import SETUP_TOKEN_AGE
from app.models.user import (
    PasswordResetRequest, PasswordSetupToken, RegisterRequest, Role, User, UserSession
)
from app.services.auth.sessions import (
    EMAIL_ERROR, ENGLISH_NAME_ERROR, NAME_ERROR, PASSWORD_ERROR, REGISTER_ROLES, ROLES,
    UsernameTaken, _hash_token, create_user, english_name, format_name, hash_password, valid_email, valid_name, valid_password
)


# รหัสพนักงาน: ตัวเลขเท่านั้น ไม่บังคับจำนวนหลัก (สูงสุด 50 ตามขนาดคอลัมน์)
EMPLOYEE_ID_PATTERN = re.compile(r"[0-9]{1,50}")
EMPLOYEE_ID_ERROR = "Employee ID must contain numbers only"


class NotFound(Exception):
    pass


class Forbidden(Exception):
    pass


def check_can_manage(admin: User, target: User):
    """superadmin จัดการได้ทุกคน (ยกเว้นปิด/ลดสิทธิ์ตัวเอง) แอดมินทั่วไปจัดการแอดมินคนอื่นไม่ได้"""
    if target.is_admin and not admin.is_superadmin and target.user_id != admin.user_id:
        raise Forbidden("You do not have permission to manage admin accounts")


class Conflict(Exception):
    pass


# ไม่ระบุว่าเป็น superadmin (ข้อความนี้เห็นได้เฉพาะ superadmin เอง แอดมินอื่นติดสิทธิ์ก่อน)
SUPERADMIN_PASSWORD_LOCKED = "The password of this account cannot be changed through the system"


def check_not_superadmin(target: User):
    """กันคนแอบอ้างขอรีเซ็ตรหัส superadmin: เปลี่ยนได้ทางเซิร์ฟเวอร์เท่านั้น (python -m app.reset_superadmin)"""
    if target.is_superadmin:
        raise Forbidden(SUPERADMIN_PASSWORD_LOCKED)


def _now():
    return datetime.now(timezone.utc)


def list_register_roles(db: Session) -> list[Role]:
    return db.query(Role).filter(Role.code.in_(REGISTER_ROLES)).all()


def submit_request(
    db: Session,
    employee_id: str,
    first_name: str,
    last_name: str,
    email: str,
    role: str
) -> None:
    """ตอบเหมือนกันเสมอ ไม่บอกว่ามีบัญชีหรือมีคำขออยู่แล้ว (กันคนนอกใช้เช็ครายชื่อบัญชี)"""
    employee_id = employee_id.strip()
    first_name, last_name, email = format_name(first_name), format_name(last_name), email.strip().lower()

    if not EMPLOYEE_ID_PATTERN.fullmatch(employee_id):
        raise ValueError(EMPLOYEE_ID_ERROR)
    if not valid_name(first_name, last_name):
        raise ValueError(NAME_ERROR)
    if not english_name(first_name, last_name):
        raise ValueError(ENGLISH_NAME_ERROR)
    if not valid_email(email):
        raise ValueError(EMAIL_ERROR)

    role_row = db.query(Role).filter(Role.code == role).first()
    if role not in REGISTER_ROLES or not role_row:
        raise ValueError("Invalid role selected")

    # มีบัญชีหรือมีคำขออยู่แล้ว: ไม่สร้างคำขอ แต่ตอบเหมือนส่งสำเร็จ
    if db.query(User).filter(
        (User.user_id == employee_id) | (User.email == email)
    ).first():
        return

    if db.query(RegisterRequest).filter(
        RegisterRequest.status != "rejected",
        (RegisterRequest.employee_id == employee_id)
        | (func.lower(RegisterRequest.email) == email)
    ).first():
        return

    db.add(RegisterRequest(
        employee_id=employee_id,
        first_name=first_name,
        last_name=last_name,
        email=email,
        role_id=role_row.id
    ))
    try:
        db.commit()
    except IntegrityError:
        # ส่งซ้ำพร้อมกัน ชน unique index ถือว่ามีคำขออยู่แล้ว
        db.rollback()


def list_requests(db: Session, status: str | None = None) -> list[RegisterRequest]:
    query = db.query(RegisterRequest)
    if status:
        query = query.filter(RegisterRequest.status == status)
    return query.order_by(RegisterRequest.created_at.desc()).all()


def _get_pending(db: Session, request_id: int) -> RegisterRequest:
    req = db.get(RegisterRequest, request_id, with_for_update=True)
    if not req:
        raise NotFound("Request not found")
    if req.status != "pending":
        raise Conflict(f"This request has already been processed ({req.status})")
    return req


def _issue_token(db: Session, user: User, admin: User) -> str:
    """ยกเลิกลิงก์เก่าที่ยังไม่ใช้ แล้วออกลิงก์ใหม่ (ใช้ได้ครั้งเดียว หมดอายุใน SETUP_TOKEN_AGE)"""
    db.query(PasswordSetupToken).filter(
        PasswordSetupToken.user_id == user.user_id,
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None)
    ).update({"revoked_at": _now()})

    token = secrets.token_urlsafe(32)
    db.add(PasswordSetupToken(
        token_hash=_hash_token(token),
        user_id=user.user_id,
        created_by=admin.user_id,
        expires_at=_now() + SETUP_TOKEN_AGE
    ))
    return token


def approve_request(
    db: Session,
    request_id: int,
    admin: User,
    role: str | None = None
) -> tuple[RegisterRequest, User, str]:
    """แอดมินเปลี่ยนตำแหน่งงานก่อนอนุมัติได้"""
    req = _get_pending(db, request_id)
    if (role or req.role_ref.code) == "admin" and not admin.is_superadmin:
        raise Forbidden("You do not have permission to create admin accounts")

    try:
        user = create_user(
            db,
            req.employee_id,
            req.first_name,
            req.last_name,
            req.email,
            None,  # ยังไม่มีรหัสผ่าน
            role or req.role_ref.code,
            ROLES,
            commit=False
        )
    except UsernameTaken as error:
        raise Conflict(str(error))

    user.register_id = req.id
    req.status = "approved"
    req.reviewed_by = admin.user_id
    req.reviewed_at = _now()
    token = _issue_token(db, user, admin)
    db.commit()
    return req, user, token


def reject_request(db: Session, request_id: int, admin: User, reason: str | None = None) -> None:
    """ปฏิเสธ = ลบคำขอทิ้ง ไม่เก็บไว้ (ผู้ใช้ส่งคำขอใหม่ได้)"""
    db.delete(_get_pending(db, request_id))
    db.commit()


def reissue_setup_link(db: Session, user_id: str, admin: User) -> tuple[User, str]:
    """ออกลิงก์ใหม่ (เช่น ผู้ใช้ทำลิงก์หาย หรือลืมรหัสผ่าน) ลิงก์เก่าจะใช้ไม่ได้"""
    user = db.get(User, user_id)
    if not user:
        raise NotFound("User not found")
    if not user.is_active:
        raise ValueError("This account is disabled")
    check_can_manage(admin, user)
    check_not_superadmin(user)
    token = _issue_token(db, user, admin)
    db.commit()
    return user, token


def latest_link_times(db: Session) -> dict[str, datetime]:
    """เวลาที่สร้างลิงก์ตั้งรหัสผ่านล่าสุดของแต่ละบัญชี (รหัสพนักงาน -> เวลา)"""
    return dict(
        db.query(PasswordSetupToken.user_id, func.max(PasswordSetupToken.created_at))
        .group_by(PasswordSetupToken.user_id)
        .all()
    )


def revoke_setup_links(db: Session, user_id: str) -> int:
    count = db.query(PasswordSetupToken).filter(
        PasswordSetupToken.user_id == user_id,
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None)
    ).update({"revoked_at": _now()})
    db.commit()
    return count


LINK_INVALID = "This link cannot be used. Please request a new link from an administrator"


def _valid_token(db: Session, token: str, lock: bool = False) -> PasswordSetupToken:
    query = db.query(PasswordSetupToken).filter(
        PasswordSetupToken.token_hash == _hash_token(token),
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None)
    )
    row = (query.with_for_update() if lock else query).first()
    if not row:
        raise NotFound(LINK_INVALID)
    # ลิงก์หมดอายุ (null = ลิงก์เก่าก่อนมีกฎนี้ ยังใช้ได้)
    if row.expires_at and _now() > row.expires_at:
        raise NotFound(LINK_INVALID)
    if not row.user.is_active:
        raise NotFound("This account is disabled. Please contact an administrator")
    # กันลิงก์เก่าของ superadmin ที่ออกไว้ก่อนมีกฎนี้ ตอบเหมือนลิงก์ใช้ไม่ได้ ไม่บอกว่าเป็นบัญชีอะไร
    if row.user.is_superadmin:
        raise NotFound(LINK_INVALID)
    return row


def check_setup_token(db: Session, token: str) -> User:
    return _valid_token(db, token).user


def set_password_with_token(db: Session, token: str, password: str) -> User:
    if not valid_password(password):
        raise ValueError(PASSWORD_ERROR)

    row = _valid_token(db, token, lock=True)
    user = row.user
    user.password_hash = hash_password(password)
    user.must_change_password = False
    row.used_at = _now()

    if user.register_id:
        req = db.get(RegisterRequest, user.register_id)
        if req and req.status == "approved":
            req.status = "completed"

    db.query(PasswordResetRequest).filter(
        PasswordResetRequest.user_id == user.user_id,
        PasswordResetRequest.status == "approved"
    ).update({"status": "completed"})

    # รหัสเปลี่ยนแล้ว ให้ทุกเครื่องที่ login ค้างไว้ต้อง login ใหม่
    db.query(UserSession).filter(UserSession.user_id == user.user_id).delete()

    db.commit()
    return user


# ---------- ลืมรหัสผ่าน ----------
def submit_reset_request(
    db: Session, employee_id: str, email: str, first_name: str, last_name: str
) -> None:
    """ตอบเหมือนกันเสมอ ไม่บอกว่ามีบัญชีนี้หรือไม่ ให้แอดมินเป็นคนตรวจ"""
    employee_id = employee_id.strip()
    email = email.strip().lower()
    first_name, last_name = format_name(first_name), format_name(last_name)

    if not employee_id or len(employee_id) > 50:
        raise ValueError("Please enter an employee ID")
    if not valid_email(email):
        raise ValueError(EMAIL_ERROR)
    if not valid_name(first_name, last_name):
        raise ValueError(NAME_ERROR)
    if not english_name(first_name, last_name):
        raise ValueError(ENGLISH_NAME_ERROR)

    # มีคำขอรออยู่แล้ว ไม่ต้องสร้างซ้ำ
    if db.query(PasswordResetRequest).filter(
        PasswordResetRequest.employee_id == employee_id,
        PasswordResetRequest.status == "pending"
    ).first():
        return

    user = db.get(User, employee_id)
    # superadmin / บัญชีที่ถูกปิดใช้งาน: ไม่รับคำขอ แต่ตอบเหมือนปกติ ไม่ให้รู้สถานะบัญชี
    if user and (user.is_superadmin or not user.is_active):
        return
    db.add(PasswordResetRequest(
        employee_id=employee_id,
        email=email,
        first_name=first_name,
        last_name=last_name,
        user_id=user.user_id if user else None
    ))
    db.commit()


def _same(a: str | None, b: str | None) -> bool:
    return (a or "").strip().casefold() == (b or "").strip().casefold()


def reset_request_view(req: PasswordResetRequest) -> dict:
    """ข้อมูลที่กรอก + ข้อมูลจริงของบัญชี + ช่องไหนตรงกันบ้าง"""
    user = req.user
    return {
        "id": req.id,
        "status": req.status,
        "created_at": req.created_at,
        "reviewed_by": req.reviewed_by,
        "reviewed_at": req.reviewed_at,
        "reject_reason": req.reject_reason,
        "submitted": {
            "employee_id": req.employee_id,
            "email": req.email,
            "first_name": req.first_name,
            "last_name": req.last_name,
        },
        "account": None if not user else {
            "user_id": user.user_id,
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "role": user.role,
            "is_active": user.is_active,
        },
        "matches": None if not user else {
            "email": _same(req.email, user.email),
            "first_name": _same(req.first_name, user.first_name),
            "last_name": _same(req.last_name, user.last_name),
        },
    }


def list_reset_requests(db: Session, status: str | None = None) -> list[PasswordResetRequest]:
    query = db.query(PasswordResetRequest)
    if status:
        query = query.filter(PasswordResetRequest.status == status)
    return query.order_by(PasswordResetRequest.created_at.desc()).all()


def _get_pending_reset(db: Session, request_id: int) -> PasswordResetRequest:
    req = db.get(PasswordResetRequest, request_id, with_for_update=True)
    if not req:
        raise NotFound("Request not found")
    if req.status != "pending":
        raise Conflict(f"This request has already been processed ({req.status})")
    return req


def approve_reset_request(db: Session, request_id: int, admin: User) -> tuple[PasswordResetRequest, User, str]:
    req = _get_pending_reset(db, request_id)
    if not req.user:
        raise Conflict("No account found for this employee ID. Cannot approve")
    if not req.user.is_active:
        raise Conflict("This account is disabled")
    check_can_manage(admin, req.user)
    check_not_superadmin(req.user)

    req.status = "approved"
    req.reviewed_by = admin.user_id
    req.reviewed_at = _now()
    token = _issue_token(db, req.user, admin)
    db.commit()
    return req, req.user, token


def reject_reset_request(db: Session, request_id: int, admin: User, reason: str | None = None) -> None:
    """ปฏิเสธ = ลบคำขอทิ้ง ไม่เก็บไว้"""
    db.delete(_get_pending_reset(db, request_id))
    db.commit()
