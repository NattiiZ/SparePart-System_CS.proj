# ขั้นตอน: ส่งคำขอ -> แอดมินอนุมัติ (สร้างบัญชีที่ยังไม่มีรหัสผ่าน + ลิงก์) -> ผู้ใช้ตั้งรหัสผ่านผ่านลิงก์
import re
import secrets
from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.user import (
    PasswordResetRequest, PasswordSetupToken, RegisterRequest, Role, User, UserSession
)
from app.services.auth_service import (
    MAX_PASSWORD, MIN_PASSWORD, REGISTER_ROLES, ROLES,
    UsernameTaken, _hash_token, create_user, hash_password
)


# รหัสพนักงาน: ตัวเลข 8 หลัก
EMPLOYEE_ID_PATTERN = re.compile(r"[0-9]{8}")


class NotFound(Exception):
    pass


class Forbidden(Exception):
    pass


def check_can_manage(admin: User, target: User):
    """superadmin จัดการได้ทุกคน (ยกเว้นปิด/ลดสิทธิ์ตัวเอง) แอดมินทั่วไปจัดการแอดมินคนอื่นไม่ได้"""
    if target.is_admin and not admin.is_superadmin and target.user_id != admin.user_id:
        raise Forbidden("เฉพาะ superadmin เท่านั้นที่จัดการบัญชีแอดมินได้")


class Conflict(Exception):
    pass


SUPERADMIN_PASSWORD_LOCKED = "รหัสผ่านของ superadmin เปลี่ยนผ่านระบบไม่ได้"


def check_not_superadmin(target: User):
    """กันคนแอบอ้างขอรีเซ็ตรหัส superadmin: เปลี่ยนได้ทางเซิร์ฟเวอร์เท่านั้น (python -m app.reset_superadmin)"""
    if target.is_superadmin:
        raise Forbidden(SUPERADMIN_PASSWORD_LOCKED)


def _now():
    return datetime.now(timezone.utc)


def list_register_roles(db: Session) -> list[Role]:
    return db.query(Role).filter(Role.is_active, Role.code.in_(REGISTER_ROLES)).all()


def submit_request(
    db: Session,
    employee_id: str,
    first_name: str,
    last_name: str,
    email: str,
    role: str
) -> RegisterRequest:
    employee_id = employee_id.strip()
    first_name, last_name, email = first_name.strip(), last_name.strip(), email.strip().lower()

    if not EMPLOYEE_ID_PATTERN.fullmatch(employee_id):
        raise ValueError("รหัสพนักงานต้องเป็นตัวเลข 8 หลัก")
    if not (1 <= len(first_name) <= 150 and 1 <= len(last_name) <= 150):
        raise ValueError("ชื่อและนามสกุลต้องมี 1-150 ตัวอักษร")
    if "@" not in email or len(email) > 255:
        raise ValueError("อีเมลไม่ถูกต้อง")

    role_row = db.query(Role).filter(Role.code == role, Role.is_active).first()
    if role not in REGISTER_ROLES or not role_row:
        raise ValueError("แผนกไม่ถูกต้อง")

    if db.query(User).filter(
        (User.user_id == employee_id) | (User.email == email)
    ).first():
        raise Conflict("รหัสพนักงานหรืออีเมลนี้มีบัญชีอยู่แล้ว")

    if db.query(RegisterRequest).filter(
        RegisterRequest.status != "rejected",
        (RegisterRequest.employee_id == employee_id)
        | (func.lower(RegisterRequest.email) == email)
    ).first():
        raise Conflict("มีคำขอของรหัสพนักงานหรืออีเมลนี้อยู่แล้ว")

    req = RegisterRequest(
        employee_id=employee_id,
        first_name=first_name,
        last_name=last_name,
        email=email,
        role_id=role_row.id
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


def list_requests(db: Session, status: str | None = None) -> list[RegisterRequest]:
    query = db.query(RegisterRequest)
    if status:
        query = query.filter(RegisterRequest.status == status)
    return query.order_by(RegisterRequest.created_at.desc()).all()


def _get_pending(db: Session, request_id: int) -> RegisterRequest:
    req = db.get(RegisterRequest, request_id, with_for_update=True)
    if not req:
        raise NotFound("ไม่พบคำขอ")
    if req.status != "pending":
        raise Conflict(f"คำขอนี้ถูกดำเนินการแล้ว ({req.status})")
    return req


def _issue_token(db: Session, user: User, admin: User) -> str:
    """ยกเลิกลิงก์เก่าที่ยังไม่ใช้ แล้วออกลิงก์ใหม่ (ไม่มีวันหมดอายุ ใช้ได้ครั้งเดียว)"""
    db.query(PasswordSetupToken).filter(
        PasswordSetupToken.user_id == user.user_id,
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None)
    ).update({"revoked_at": _now()})

    token = secrets.token_urlsafe(32)
    db.add(PasswordSetupToken(
        token_hash=_hash_token(token),
        user_id=user.user_id,
        created_by=admin.user_id
    ))
    return token


def approve_request(
    db: Session,
    request_id: int,
    admin: User,
    role: str | None = None
) -> tuple[RegisterRequest, User, str]:
    """แอดมินเปลี่ยนแผนกก่อนอนุมัติได้"""
    req = _get_pending(db, request_id)
    if (role or req.role_ref.code) == "admin" and not admin.is_superadmin:
        raise Forbidden("เฉพาะ superadmin เท่านั้นที่สร้างบัญชีแอดมินได้")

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
        raise NotFound("ไม่พบผู้ใช้")
    if not user.is_active:
        raise ValueError("บัญชีนี้ถูกปิดใช้งาน ไม่สามารถเปลี่ยนรหัสผ่านได้")
    check_not_superadmin(user)
    check_can_manage(admin, user)
    token = _issue_token(db, user, admin)
    db.commit()
    return user, token


def revoke_setup_links(db: Session, user_id: str) -> int:
    count = db.query(PasswordSetupToken).filter(
        PasswordSetupToken.user_id == user_id,
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None)
    ).update({"revoked_at": _now()})
    db.commit()
    return count


def _valid_token(db: Session, token: str, lock: bool = False) -> PasswordSetupToken:
    query = db.query(PasswordSetupToken).filter(
        PasswordSetupToken.token_hash == _hash_token(token),
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None)
    )
    row = (query.with_for_update() if lock else query).first()
    if not row:
        raise NotFound("ลิงก์ไม่ถูกต้อง ถูกใช้ไปแล้ว หรือถูกยกเลิก")
    if not row.user.is_active:
        raise NotFound("บัญชีนี้ถูกปิดใช้งาน ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาติดต่อผู้ดูแลระบบ")
    # กันลิงก์เก่าที่ออกไว้ก่อนมีกฎนี้
    if row.user.is_superadmin:
        raise NotFound(SUPERADMIN_PASSWORD_LOCKED)
    return row


def check_setup_token(db: Session, token: str) -> User:
    return _valid_token(db, token).user


def set_password_with_token(db: Session, token: str, password: str) -> User:
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        raise ValueError(f"รหัสผ่านต้องมี {MIN_PASSWORD}-{MAX_PASSWORD} ตัวอักษร")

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
    first_name, last_name = first_name.strip(), last_name.strip()

    if not employee_id or len(employee_id) > 50:
        raise ValueError("กรุณากรอกรหัสพนักงาน")
    if "@" not in email or len(email) > 255:
        raise ValueError("อีเมลไม่ถูกต้อง")
    if not (1 <= len(first_name) <= 150 and 1 <= len(last_name) <= 150):
        raise ValueError("ชื่อและนามสกุลต้องมี 1-150 ตัวอักษร")

    # มีคำขอรออยู่แล้ว ไม่ต้องสร้างซ้ำ
    if db.query(PasswordResetRequest).filter(
        PasswordResetRequest.employee_id == employee_id,
        PasswordResetRequest.status == "pending"
    ).first():
        return

    user = db.get(User, employee_id)
    # superadmin: ไม่รับคำขอ แต่ตอบเหมือนปกติ ไม่ให้รู้ว่าเป็นบัญชี superadmin
    if user and user.is_superadmin:
        return
    if user and not user.is_active:
        raise ValueError("บัญชีนี้ถูกปิดใช้งาน ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาติดต่อผู้ดูแลระบบ")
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
        raise NotFound("ไม่พบคำขอ")
    if req.status != "pending":
        raise Conflict(f"คำขอนี้ถูกดำเนินการแล้ว ({req.status})")
    return req


def approve_reset_request(db: Session, request_id: int, admin: User) -> tuple[PasswordResetRequest, User, str]:
    req = _get_pending_reset(db, request_id)
    if not req.user:
        raise Conflict("ไม่พบบัญชีของรหัสพนักงานนี้ อนุมัติไม่ได้")
    if not req.user.is_active:
        raise Conflict("บัญชีนี้ถูกปิดใช้งาน")
    check_not_superadmin(req.user)
    check_can_manage(admin, req.user)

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
