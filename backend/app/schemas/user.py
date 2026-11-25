from pydantic import BaseModel, ConfigDict


class RegisterRequest(BaseModel):
    username: str
    full_name: str
    password: str
    role: str


class LoginRequest(BaseModel):
    username: str
    password: str
    remember: bool = False


class UserResponse(BaseModel):
    id: int
    username: str
    full_name: str
    role: str

    model_config = ConfigDict(from_attributes=True)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
