# รูปแบบข้อมูลผู้ใช้ / คำขอ ที่รับส่งกับหน้าเว็บ
from pydantic import BaseModel, ConfigDict


class LoginRequest(BaseModel):
    user_id: str  # รหัสพนักงาน
    password: str
    remember: bool = False


class UserResponse(BaseModel):
    id: str  # รหัสพนักงาน (ใช้เข้าระบบ)
    first_name: str
    last_name: str
    full_name: str
    role: str  # code: superadmin / admin / sales / packer
    role_name_th: str | None = None
    is_superadmin: bool = False
    email: str | None = None

    model_config = ConfigDict(from_attributes=True)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ---- คำขอสร้างบัญชี / ตั้งรหัสผ่าน ----
from datetime import datetime  # noqa: E402


class RegisterRequestCreate(BaseModel):
    employee_id: str
    first_name: str
    last_name: str
    email: str
    role: str


class RegisterRequestResponse(BaseModel):
    id: int
    employee_id: str
    first_name: str
    last_name: str
    email: str
    role: str
    status: str
    reviewed_by: str | None
    reviewed_at: datetime | None
    reject_reason: str | None
    created_at: datetime


class ApproveRequest(BaseModel):
    role: str | None = None      # แอดมินเปลี่ยนตำแหน่งงานได้


class RejectRequest(BaseModel):
    reason: str | None = None


class SetupLinkResponse(BaseModel):
    user: UserResponse
    setup_url: str


class SetPasswordRequest(BaseModel):
    token: str
    password: str


class RoleResponse(BaseModel):
    id: int
    name: str  # code
    name_th: str
