from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User
from app.services.auth_service import get_session_user


bearer = HTTPBearer(auto_error=False)


# ใส่ Depends(get_current_user) ใน endpoint ที่ต้อง login ก่อน
def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db)
) -> User:
    user = get_session_user(db, credentials.credentials) if credentials else None

    if not user:
        raise HTTPException(
            401,
            "กรุณาเข้าสู่ระบบ",
            headers={"WWW-Authenticate": "Bearer"}
        )

    return user


# ใช้จำกัดสิทธิ์ เช่น Depends(require_roles("admin"))
def require_roles(*roles):
    def check(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "ไม่มีสิทธิ์ใช้งานส่วนนี้")
        return user

    return check
