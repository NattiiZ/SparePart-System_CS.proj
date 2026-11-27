# จัดการคำขอสร้างบัญชี (เฉพาะ admin)
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import require_roles
from app.core.config import FRONTEND_URL
from app.database.connection import get_db
from app.models.user import RegisterRequest, Role, User
from app.schemas.user import (
    ApproveRequest, RegisterRequestResponse, RejectRequest, SetupLinkResponse
)
from app.services.registration_service import (
    Conflict, NotFound, approve_request, approve_reset_request, list_requests,
    list_reset_requests, reissue_setup_link, reject_request, reject_reset_request,
    reset_request_view, revoke_setup_links
)


router = APIRouter(prefix="/admin", tags=["Admin"])
admin_only = require_roles("admin")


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
    except ValueError as error:
        raise HTTPException(400, str(error))
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return {"user": user, "setup_url": _setup_url(token)}


@router.post("/register-requests/{request_id}/reject", response_model=RegisterRequestResponse)
def reject(
    request_id: int,
    body: RejectRequest | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only)
):
    try:
        req = reject_request(db, request_id, admin, body.reason if body else None)
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return _request_out(req)


# ออกลิงก์ใหม่ (ลิงก์หาย / รีเซ็ตรหัสผ่าน) ลิงก์เก่าจะใช้ไม่ได้
@router.post("/users/{user_id}/setup-link", response_model=SetupLinkResponse)
def new_setup_link(user_id: str, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    try:
        user, token = reissue_setup_link(db, user_id, admin)
    except NotFound as error:
        raise HTTPException(404, str(error))

    return {"user": user, "setup_url": _setup_url(token)}


@router.delete("/users/{user_id}/setup-link")
def cancel_setup_link(user_id: str, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    return {"revoked": revoke_setup_links(db, user_id)}


# ---------- คำขอรีเซ็ตรหัสผ่าน ----------
@router.get("/password-reset-requests")
def get_reset_requests(
    status: Literal["pending", "approved", "rejected", "completed"] | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(admin_only)
):
    return [reset_request_view(r) for r in list_reset_requests(db, status)]


@router.post("/password-reset-requests/{request_id}/approve", response_model=SetupLinkResponse)
def approve_reset(request_id: int, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    try:
        _, user, token = approve_reset_request(db, request_id, admin)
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
        req = reject_reset_request(db, request_id, admin, body.reason if body else None)
    except NotFound as error:
        raise HTTPException(404, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return reset_request_view(req)


# ---------- roles (รวม admin) ใช้แสดงชื่อและให้เลือกแผนกตอนอนุมัติ ----------
@router.get("/roles")
def get_roles(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    return [
        {"id": r.id, "name": r.code, "name_th": r.name_th, "name_en": r.name_en}
        for r in db.query(Role).filter(Role.is_active).order_by(Role.id)
    ]
