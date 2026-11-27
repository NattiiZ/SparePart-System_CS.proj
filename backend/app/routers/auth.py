from fastapi import APIRouter, Depends, HTTPException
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
from app.services.auth_service import AccountDisabled, authenticate, create_session, delete_session
from app.services.registration_service import (
    Conflict, NotFound, check_setup_token, list_register_roles,
    set_password_with_token, submit_request, submit_reset_request
)


router = APIRouter(
    prefix="/auth",
    tags=["Auth"]
)


# 1. ส่งคำขอสร้างบัญชี (รอแอดมินอนุมัติ)
@router.get("/roles", response_model=list[RoleResponse])
def register_roles(db: Session = Depends(get_db)):
    return [{"id": r.id, "name": r.code, "name_th": r.name_th, "name_en": r.name_en} for r in list_register_roles(db)]


@router.post("/register-requests", status_code=201)
def create_register_request(body: RegisterRequestCreate, db: Session = Depends(get_db)):
    try:
        req = submit_request(
            db, body.employee_id, body.first_name,
            body.last_name, body.email, body.role
        )
    except ValueError as error:
        raise HTTPException(400, str(error))
    except Conflict as error:
        raise HTTPException(409, str(error))

    return {"id": req.id, "status": req.status, "message": "ส่งคำขอแล้ว รอแอดมินอนุมัติ"}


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

    # ตอบเหมือนกันเสมอ ไม่บอกว่ามีบัญชีนี้หรือไม่
    return {"message": "ส่งคำขอแล้ว ผู้ดูแลระบบจะตรวจสอบข้อมูลและส่งลิงก์ตั้งรหัสผ่านใหม่ให้"}


# 2. LOGIN
@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    try:
        user = authenticate(db, body.user_id, body.password)
    except AccountDisabled as error:
        raise HTTPException(403, str(error))

    if not user:
        raise HTTPException(401, "รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง")

    token = create_session(db, user, body.remember)
    return {"access_token": token, "user": user}


# 3. CURRENT USER
@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)):
    return user


# 4. LOGOUT
@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db)
):
    if credentials:
        delete_session(db, credentials.credentials)

    return {"message": "Logged out"}
