# ตรงกับ sql/2_create_tables.sql
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database.connection import Base


class Role(Base):
    __tablename__ = "user_roles"

    id = Column(Integer, primary_key=True)
    # คอลัมน์ role: ใช้ตรวจสิทธิ์ในโค้ด (superadmin / admin / saler / packer) ห้ามเปลี่ยน
    code = Column("role", String(30), unique=True, nullable=False)
    # ชื่อที่แสดงบนเว็บ แก้ได้
    name_en = Column(String(100), nullable=False)
    name_th = Column(String(100), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)


class RegisterRequest(Base):
    __tablename__ = "user_register"

    id = Column(Integer, primary_key=True)
    employee_id = Column(String(50), nullable=False)
    first_name = Column(String(150), nullable=False)
    last_name = Column(String(150), nullable=False)
    email = Column(String(255), nullable=False)
    role_id = Column(Integer, ForeignKey("user_roles.id"), nullable=False)
    # pending / approved / rejected / completed
    status = Column(String(20), nullable=False, server_default="pending")
    reviewed_by = Column(String(50), ForeignKey("users.user_id", ondelete="SET NULL"))
    reviewed_at = Column(DateTime(timezone=True))
    reject_reason = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    role_ref = relationship("Role")


class User(Base):
    __tablename__ = "users"

    user_id = Column(String(50), primary_key=True)  # รหัสพนักงาน
    password_hash = Column(String(255), nullable=True)  # NULL = ยังไม่ได้ตั้งรหัสผ่าน
    role_id = Column(Integer, ForeignKey("user_roles.id"), nullable=False)
    email = Column(String(255), unique=True, nullable=False)
    first_name = Column(String(150), nullable=False)
    last_name = Column(String(150), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    must_change_password = Column(Boolean, nullable=False, default=False)
    register_id = Column(Integer, ForeignKey("user_register.id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    role_ref = relationship("Role", lazy="joined")

    # ให้ API / frontend เดิมที่ใช้ id, full_name, role ยังทำงานได้
    @property
    def id(self) -> str:
        return self.user_id

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()

    @property
    def role(self) -> str | None:
        return self.role_ref.code if self.role_ref else None

    # superadmin มีได้คนเดียว: ปิดใช้งานไม่ได้ เป็นคนเดียวที่สร้าง/จัดการแอดมินอื่นได้
    @property
    def is_superadmin(self) -> bool:
        return self.role == "superadmin"

    @property
    def is_admin(self) -> bool:
        return self.role in ("superadmin", "admin")

    @property
    def role_name_th(self) -> str | None:
        return self.role_ref.name_th if self.role_ref else None

    @property
    def role_name_en(self) -> str | None:
        return self.role_ref.name_en if self.role_ref else None


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(Integer, primary_key=True)
    # เก็บเฉพาะ hash ของ token ไม่เก็บ token จริง
    token_hash = Column(String(64), unique=True, nullable=False)
    user_id = Column(
        String(50),
        ForeignKey("users.user_id", ondelete="CASCADE"),
        index=True,
        nullable=False
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    # ใช้งานล่าสุด ไว้ตัด session ที่ idle เกิน IDLE_TIMEOUT
    last_seen_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User")


class PasswordSetupToken(Base):
    __tablename__ = "password_setup_tokens"

    id = Column(Integer, primary_key=True)
    token_hash = Column(String(64), unique=True, nullable=False)
    user_id = Column(String(50), ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False)
    created_by = Column(String(50), ForeignKey("users.user_id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    used_at = Column(DateTime(timezone=True))  # ใช้แล้ว = ลิงก์ใช้ไม่ได้อีก
    revoked_at = Column(DateTime(timezone=True))

    user = relationship("User", foreign_keys=[user_id])


class PasswordResetRequest(Base):
    __tablename__ = "password_reset_requests"

    id = Column(Integer, primary_key=True)
    # ข้อมูลที่ผู้ใช้กรอกมา ไว้ให้แอดมินเทียบกับบัญชีจริง
    employee_id = Column(String(50), nullable=False)
    email = Column(String(255), nullable=False)
    first_name = Column(String(150), nullable=False)
    last_name = Column(String(150), nullable=False)
    # บัญชีที่ตรงกับรหัสพนักงาน (None = ไม่พบ)
    user_id = Column(String(50), ForeignKey("users.user_id", ondelete="CASCADE"))
    # pending / approved / rejected / completed
    status = Column(String(20), nullable=False, server_default="pending")
    reviewed_by = Column(String(50), ForeignKey("users.user_id", ondelete="SET NULL"))
    reviewed_at = Column(DateTime(timezone=True))
    reject_reason = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", foreign_keys=[user_id])
