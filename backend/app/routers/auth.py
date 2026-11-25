from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.auth import bearer, get_current_user
from app.database.connection import get_db
from app.models.user import User
from app.schemas.user import (LoginRequest, LoginResponse, RegisterRequest, UserResponse)
from app.services.auth_service import (
    UsernameTaken, authenticate, create_session, create_user, delete_session
)


router = APIRouter(
    prefix="/auth",
    tags=["Auth"]
)


# 1. REGISTER
@router.post("/register", response_model=UserResponse, status_code=201)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    try:
        return create_user(db, body.username, body.full_name, body.password, body.role)
    except ValueError as error:
        raise HTTPException(400, str(error))
    except UsernameTaken as error:
        raise HTTPException(409, str(error))


# 2. LOGIN
@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate(db, body.username, body.password)

    if not user:
        raise HTTPException(401, "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง")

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
