# API เข้าสู่ระบบ / ออกจากระบบ / สมัคร / ตั้งรหัสผ่าน
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.auth import bearer, get_current_user
from app.database.connection import get_db
from app.models.user import User
from pydantic import BaseModel

from app.schemas.user import (
    LoginRequest, LoginResponse, RegisterRequestCreate, RoleResponse,
    SetPasswordRequest, UserResponse
)
from app.services.auth.sessions import AccountDisabled, authenticate, create_session, delete_session
from app.services.auth.login_limit import login_succeeded, reserve_attempt
from app.services.auth.registration import (
    NotFound, check_setup_token, list_register_roles,
    set_password_with_token, submit_request, submit_reset_request
)


router = APIRouter(
    prefix="/auth",
    tags=["Auth"]
)


# 1. ส่งคำขอสร้างบัญชี (รอแอดมินอนุมัติ)
@router.get("/roles", response_model=list[RoleResponse])
def register_roles(db: Session = Depends(get_db)):
    return [{"id": r.id, "name": r.code, "name_th": r.name} for r in list_register_roles(db)]


@router.post("/register-requests", status_code=201)
def create_register_request(body: RegisterRequestCreate, db: Session = Depends(get_db)):
    try:
        submit_request(
            db, body.employee_id, body.first_name,
            body.last_name, body.email, body.role
        )
    except ValueError as error:
        raise HTTPException(400, str(error))

    # ตอบเหมือนกันทุกกรณี ไม่ส่ง id / status ที่ใช้แยกได้ว่ามีบัญชีอยู่แล้ว
    return {"message": "Request submitted. Waiting for admin approval"}


# 1.1 ตั้งรหัสผ่านจากลิงก์ (token ส่งใน body ไม่ใส่ใน URL ของ API เพื่อไม่ให้ติด log)
class TokenBody(BaseModel):
    token: str


@router.post("/setup-password/check")
def check_setup_password(body: TokenBody, db: Session = Depends(get_db)):
    try:
        user = check_setup_token(db, body.token)
    except NotFound as error:
        raise HTTPException(404, str(error))

    return {"user_id": user.user_id, "full_name": user.full_name}


@router.post("/setup-password", response_model=UserResponse)
def setup_password(body: SetPasswordRequest, db: Session = Depends(get_db)):
    try:
        return set_password_with_token(db, body.token, body.password)
    except ValueError as error:
        raise HTTPException(400, str(error))
    except NotFound as error:
        raise HTTPException(404, str(error))


# 1.2 ลืมรหัสผ่าน: ส่งข้อมูลเดิมให้แอดมินตรวจ
class ResetRequestBody(BaseModel):
    employee_id: str
    email: str
    first_name: str
    last_name: str


@router.post("/password-reset-requests", status_code=202)
def create_reset_request(body: ResetRequestBody, db: Session = Depends(get_db)):
    try:
        submit_reset_request(db, body.employee_id, body.email, body.first_name, body.last_name)
    except ValueError as error:
        raise HTTPException(400, str(error))

    return {"message": "Request submitted. An administrator will review it and send a new password link"}


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else ""
    wait = reserve_attempt(ip, body.user_id)
    if wait:
        minutes = -(-wait // 60)
        raise HTTPException(
            429,
            f"Too many failed sign-in attempts. Please try again in {minutes} minute{'s' if minutes > 1 else ''}",
            headers={"Retry-After": str(wait)}
        )

    try:
        user = authenticate(db, body.user_id, body.password)
    except AccountDisabled as error:
        raise HTTPException(403, str(error))

    if not user:
        raise HTTPException(401, "Invalid employee ID or password")

    login_succeeded(ip, body.user_id)
    token = create_session(db, user, body.remember)
    return {"access_token": token, "user": user}


# 3. CURRENT USER
@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db)
):
    if credentials:
        delete_session(db, credentials.credentials)

    return {"message": "Logged out"}
