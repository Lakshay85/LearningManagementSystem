from pydantic import BaseModel, EmailStr, Field
from typing import Optional

class SignupSchema(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=200)
    firstName: str
    lastName: str

class FacultySignupSchema(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=200)
    firstName: str
    lastName: str
    department: Optional[str] = None
    specialization: Optional[str] = None
    qualification: Optional[str] = None

class LoginSchema(BaseModel):
    email: EmailStr
    password: str = Field(..., max_length=200)

class UpdatePasswordSchema(BaseModel):
    currentPassword: str
    newPassword: str = Field(..., min_length=8, max_length=200)

class UpdateProfileSchema(BaseModel):
    firstName: str
    lastName: str

class ForgotPasswordSchema(BaseModel):
    email: EmailStr

class ResetPasswordWithTokenSchema(BaseModel):
    token: str = Field(..., min_length=20, max_length=200)
    newPassword: str = Field(..., min_length=8, max_length=200)

class VerifyEmailSchema(BaseModel):
    token: str = Field(..., min_length=20, max_length=200)
