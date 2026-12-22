# API ของผู้ดูแล: จัดการผู้ใช้ คำขอสมัคร และคำขอรีเซ็ตรหัสผ่าน
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import require_roles
from app.core.config import FRONTEND_URL
from app.database.connection import get_db
from pydantic import BaseModel

from app.models.user import PasswordSetupToken, RegisterRequest, Role, User, UserSession
from app.schemas.user import (
    ApproveRequest, RegisterRequestResponse, RejectRequest, SetupLinkResponse
)
from app.services.auth.sessions import ADMIN_ROLES, ROLES, UsernameTaken, create_user
from app.services.auth.registration import (
    _issue_token,
    Conflict, Forbidden, NotFound, approve_request, check_can_manage, approve_reset_request, latest_link_times, list_requests,
    list_reset_requests, reissue_setup_link, reject_request, reject_reset_request,
    reset_request_view, revoke_setup_links
)


router = APIRouter(prefix="/admin", tags=["Admin"])
admin_only = require_roles(*ADMIN_ROLES)


def _setup_url(token: str) -> str:
    # ใช้ # เพื่อไม่ให้ token ถูกส่งไปกับ request / ติด log ของเซิร์ฟเวอร์
    return f"{FRONTEND_URL}/set-password#token={token}"


def _request_out(req: RegisterRequest) -> dict:
    return {
        **{c: getattr(req, c) for c in RegisterRequestResponse.model_fields if c != "role"},
        "role": req.role_ref.code,
    }


@router.get("/register-requests", response_model=list[RegisterRequestResponse])
def get_requests(
    status: Literal["pending", "approved", "rejected", "completed"] | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(admin_only)
):
    return [_request_out(r) for r in list_requests(db, status)]


@router.post("/register-requests/{request_id}/approve", response_model=SetupLinkResponse)
def approve(
    request_id: int,
    body: ApproveRequest | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only)
):
    body = body or ApproveRequest()
    try:
        _, user, token = approve_request(db, request_id, admin, body.role)
    except Forbidden as error:
        raise HTTPException(403, str(error))
    except ValueError as error:
        raise HTTPException(400, str(error))
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return {"user": user, "setup_url": _setup_url(token)}


@router.post("/register-requests/{request_id}/reject")
def reject(
    request_id: int,
    body: RejectRequest | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only)
):
    try:
        reject_request(db, request_id, admin, body.reason if body else None)
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return {"deleted": True}


# ออกลิงก์ใหม่ (ลิงก์หาย / รีเซ็ตรหัสผ่าน) ลิงก์เก่าจะใช้ไม่ได้
@router.post("/users/{user_id}/setup-link", response_model=SetupLinkResponse)
def new_setup_link(user_id: str, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    try:
        user, token = reissue_setup_link(db, user_id, admin)
    except Forbidden as error:
        raise HTTPException(403, str(error))
    except ValueError as error:
        raise HTTPException(400, str(error))
    except NotFound as error:
        raise HTTPException(404, str(error))

    return {"user": user, "setup_url": _setup_url(token)}


@router.delete("/users/{user_id}/setup-link")
def cancel_setup_link(user_id: str, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    return {"revoked": revoke_setup_links(db, user_id)}


@router.get("/password-reset-requests")
def get_reset_requests(
    status: Literal["pending", "approved", "rejected", "completed"] | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(admin_only)
):
    link_times = latest_link_times(db)
    return [
        {**reset_request_view(r), "link_created_at": link_times.get(r.user_id)}
        for r in list_reset_requests(db, status)
    ]


@router.post("/password-reset-requests/{request_id}/approve", response_model=SetupLinkResponse)
def approve_reset(request_id: int, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    try:
        _, user, token = approve_reset_request(db, request_id, admin)
    except Forbidden as error:
        raise HTTPException(403, str(error))
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return {"user": user, "setup_url": _setup_url(token)}


@router.post("/password-reset-requests/{request_id}/reject")
def reject_reset(
    request_id: int,
    body: RejectRequest | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only)
):
    try:
        reject_reset_request(db, request_id, admin, body.reason if body else None)
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return {"deleted": True}


# ---------- roles (รวม superadmin / admin) ใช้แสดงชื่อและให้เลือกตำแหน่งงานตอนอนุมัติ ----------
@router.get("/roles")
def get_roles(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    return [
        {"id": r.id, "name": r.code, "name_th": r.name}
        for r in db.query(Role).order_by(Role.id)
    ]


# ---------- จัดการผู้ใช้ ----------
def _user_out(db: Session, u: User) -> dict:
    pending_link = db.query(PasswordSetupToken.id).filter(
        PasswordSetupToken.user_id == u.user_id,
        PasswordSetupToken.used_at.is_(None),
        PasswordSetupToken.revoked_at.is_(None),
    ).first() is not None
    return {
        "id": u.user_id,
        "first_name": u.first_name,
        "last_name": u.last_name,
        "full_name": u.full_name,
        "email": u.email,
        "role": u.role,
        "is_active": u.is_active,
        "is_superadmin": u.is_superadmin,
        "has_password": u.password_hash is not None,
        "pending_link": pending_link,
        "created_at": u.created_at,
    }


class UserUpdate(BaseModel):
    is_active: bool | None = None
    role: str | None = None


@router.get("/users")
def get_users(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    link_times = latest_link_times(db)
    return [
        {**_user_out(db, u), "link_created_at": link_times.get(u.user_id)}
        for u in db.query(User).order_by(User.created_at.desc())
    ]


@router.patch("/users/{user_id}")
def update_user(
    user_id: str,
    body: UserUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only)
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    try:
        check_can_manage(admin, user)
    except Forbidden as error:
        raise HTTPException(403, str(error))
    # superadmin มีคนเดียว ถึงตรงนี้ได้ก็คือแก้บัญชีตัวเอง (แอดมินอื่นติด check_can_manage ไปแล้ว)
    if (user.is_superadmin or user.user_id == admin.user_id) and (
        body.is_active is False or (body.role and body.role != user.role)
    ):
        raise HTTPException(400, "You cannot disable your own account or change its role")
    if body.role is not None and body.role != user.role and body.role not in ROLES:
        raise HTTPException(400, "Invalid role selected")
    if body.role == "admin" and user.role != "admin" and not admin.is_superadmin:
        raise HTTPException(403, "You do not have permission to make a user an admin")

    if body.role is not None:
        role = db.query(Role).filter(Role.code == body.role).first()
        if not role:
            raise HTTPException(400, "Invalid role selected")
        if role.id != user.role_id:
            # เปลี่ยนตำแหน่งงาน = ออกจากระบบทุกเครื่อง ต้อง login ใหม่ด้วยสิทธิ์ใหม่
            db.query(UserSession).filter(UserSession.user_id == user.user_id).delete()
        user.role_id = role.id

    if body.is_active is not None:
        user.is_active = body.is_active
        if not body.is_active:
            # ปิดใช้งาน = ออกจากระบบทุกเครื่อง
            db.query(UserSession).filter(UserSession.user_id == user.user_id).delete()

    db.commit()
    db.refresh(user)
    return _user_out(db, user)


class UserCreate(BaseModel):
    employee_id: str
    first_name: str
    last_name: str
    email: str
    role: str


# แอดมินสร้างบัญชีต้องใส่รหัสครบ 8 หลัก (คำขอสร้างบัญชีไม่บังคับ) ต้องตรงกับ users-create.jsx
NEW_USER_ID_PATTERN = re.compile(r"[0-9]{8}")


# แอดมินสร้างบัญชีให้เอง (ได้ลิงก์ตั้งรหัสผ่าน) สร้างแอดมินได้เฉพาะ superadmin
@router.post("/users", response_model=SetupLinkResponse, status_code=201)
def create_account(body: UserCreate, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    if body.role == "admin" and not admin.is_superadmin:
        raise HTTPException(403, "You do not have permission to create admin accounts")
    if not NEW_USER_ID_PATTERN.fullmatch(body.employee_id.strip()):
        raise HTTPException(400, "User ID must be 8 digits")
    try:
        user = create_user(
            db, body.employee_id, body.first_name, body.last_name, body.email,
            None, body.role, ROLES, commit=False
        )
    except ValueError as error:
        raise HTTPException(400, str(error))
    except UsernameTaken as error:
        raise HTTPException(409, str(error))

    token = _issue_token(db, user, admin)
    db.commit()
    return {"user": user, "setup_url": _setup_url(token)}


# ลบบัญชีได้เฉพาะที่ยังไม่เคยตั้งรหัสผ่าน (ยังไม่เคยใช้งาน) บัญชีที่ใช้งานแล้วให้ปิดใช้งานแทน
@router.delete("/users/{user_id}")
def delete_user(user_id: str, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if user.is_superadmin or user.user_id == admin.user_id:
        raise HTTPException(400, "This account cannot be deleted")
    try:
        check_can_manage(admin, user)
    except Forbidden as error:
        raise HTTPException(403, str(error))
    if user.password_hash is not None:
        raise HTTPException(400, "This account has been used and cannot be deleted. Disable it instead")

    register_id = user.register_id
    db.delete(user)  # session / ลิงก์ตั้งรหัสผ่าน / คำขอรีเซ็ต ถูกลบตาม (CASCADE)
    db.flush()
    # ลบคำขอสมัครที่มาของบัญชีนี้ด้วย ผู้ใช้จะได้ส่งคำขอใหม่ได้
    if register_id:
        req = db.get(RegisterRequest, register_id)
        if req:
            db.delete(req)
    db.commit()
    return {"deleted": True}
