from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.config import settings
from app.models.enums import UserRole
from app.auth.schemas import (
    SignupSchema, FacultySignupSchema, LoginSchema,
    UpdatePasswordSchema, UpdateProfileSchema, ForgotPasswordSchema,
    ResetPasswordWithTokenSchema, VerifyEmailSchema
)
from app.auth.service import AuthService
from app.auth.dependencies import get_current_user, get_refresh_token_user
from app.auth.rate_limit import client_ip, limiter

router = APIRouter(prefix="/auth", tags=["Auth"])
service = AuthService()

QUARTER_HOUR = 15 * 60
HOUR = 60 * 60

def set_auth_cookies(response: Response, access_token: str, refresh_token: str):
    is_prod = settings.NODE_ENV == "production"
    
    response.set_cookie(
        key="accessToken",
        value=access_token,
        httponly=True,
        secure=is_prod,
        samesite="strict",
        max_age=30 * 60  # 30 minutes
    )
    response.set_cookie(
        key="refreshToken",
        value=refresh_token,
        httponly=True,
        secure=is_prod,
        samesite="strict",
        max_age=7 * 24 * 60 * 60  # 7 days
    )

def clear_auth_cookies(response: Response):
    response.delete_cookie(key="accessToken")
    response.delete_cookie(key="refreshToken")


@router.post("/student/signup", status_code=status.HTTP_201_CREATED)
async def student_signup(request: Request, response: Response, dto: SignupSchema, db: AsyncSession = Depends(get_db)):
    limiter.hit(f"signup:{client_ip(request)}", 20, HOUR)
    result = await service.signup(db, dto)
    set_auth_cookies(response, result["accessToken"], result["refreshToken"])
    return {
        "message": result["message"],
        "user": result["user"]
    }


@router.post("/parent/signup", status_code=status.HTTP_201_CREATED)
async def parent_signup(request: Request, response: Response, dto: SignupSchema, db: AsyncSession = Depends(get_db)):
    limiter.hit(f"signup:{client_ip(request)}", 20, HOUR)
    result = await service.signup(db, dto, UserRole.PARENT)
    set_auth_cookies(response, result["accessToken"], result["refreshToken"])
    return {"message": result["message"], "user": result["user"]}


@router.post("/faculty/signup", status_code=status.HTTP_201_CREATED)
async def faculty_signup(request: Request, response: Response, dto: FacultySignupSchema, db: AsyncSession = Depends(get_db)):
    limiter.hit(f"signup:{client_ip(request)}", 20, HOUR)
    result = await service.faculty_signup(db, dto)
    if result.get("pendingApproval"):
        return result
    set_auth_cookies(response, result["accessToken"], result["refreshToken"])
    return {
        "message": result["message"],
        "user": result["user"]
    }


@router.post("/login", status_code=status.HTTP_200_OK)
async def login(request: Request, response: Response, dto: LoginSchema, db: AsyncSession = Depends(get_db)):
    # Counted per account and address together: a stranger's guesses must not lock the owner out
    ip = client_ip(request)
    account = f"login:{ip}:{dto.email.lower()}"
    limiter.check(account, 5, QUARTER_HOUR)
    limiter.check(f"login:{ip}", 50, QUARTER_HOUR)
    try:
        result = await service.login(db, dto)
    except HTTPException as error:
        if error.status_code == status.HTTP_401_UNAUTHORIZED:
            limiter.count(account)
            limiter.count(f"login:{ip}")
        raise
    limiter.forget(account)
    set_auth_cookies(response, result["accessToken"], result["refreshToken"])
    return {
        "message": result["message"],
        "user": result["user"]
    }


# Aliases for backward compatibility
@router.post("/student/login", status_code=status.HTTP_200_OK)
async def student_login(request: Request, response: Response, dto: LoginSchema, db: AsyncSession = Depends(get_db)):
    return await login(request, response, dto, db)


@router.post("/refresh", status_code=status.HTTP_200_OK)
async def refresh(response: Response, current_refresh_user: dict = Depends(get_refresh_token_user), db: AsyncSession = Depends(get_db)):
    tokens = await service.refresh_tokens(
        db, 
        current_refresh_user["userId"], 
        current_refresh_user["refreshToken"]
    )
    set_auth_cookies(response, tokens["accessToken"], tokens["refreshToken"])
    return {
        "message": "Tokens refreshed successfully"
    }


@router.post("/student/refresh", status_code=status.HTTP_200_OK)
async def student_refresh(response: Response, current_refresh_user: dict = Depends(get_refresh_token_user), db: AsyncSession = Depends(get_db)):
    return await refresh(response, current_refresh_user, db)


@router.post("/logout", status_code=status.HTTP_200_OK)
async def logout(response: Response, current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await service.logout(db, current_user["userId"])
    clear_auth_cookies(response)
    return result


@router.post("/student/logout", status_code=status.HTTP_200_OK)
async def student_logout(response: Response, current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await logout(response, current_user, db)


@router.put("/update-password", status_code=status.HTTP_200_OK)
async def update_password(response: Response, dto: UpdatePasswordSchema, current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    limiter.hit(f"password:{current_user['userId']}", 10, QUARTER_HOUR)
    result = await service.update_password(db, current_user["userId"], dto)
    set_auth_cookies(response, result["accessToken"], result["refreshToken"])
    return {"message": result["message"]}


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(request: Request, dto: ForgotPasswordSchema, db: AsyncSession = Depends(get_db)):
    limiter.hit(f"forgot:{client_ip(request)}", 20, HOUR)
    limiter.hit(f"forgot:{dto.email.lower()}", 3, HOUR)
    await service.forgot_password(db, dto.email)
    return {"message": "If an account uses this address, we sent it a link to choose a new password."}


@router.post("/reset-password", status_code=status.HTTP_200_OK)
async def reset_password(request: Request, dto: ResetPasswordWithTokenSchema, db: AsyncSession = Depends(get_db)):
    limiter.hit(f"reset:{client_ip(request)}", 20, HOUR)
    await service.reset_password(db, dto.token, dto.newPassword)
    return {"message": "Your password was changed. You can sign in now."}


@router.post("/verify-email", status_code=status.HTTP_200_OK)
async def verify_email(request: Request, dto: VerifyEmailSchema, db: AsyncSession = Depends(get_db)):
    limiter.hit(f"verify:{client_ip(request)}", 30, HOUR)
    await service.verify_email(db, dto.token)
    return {"message": "Your email address is confirmed."}


@router.post("/resend-verification", status_code=status.HTTP_202_ACCEPTED)
async def resend_verification(current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    limiter.hit(f"resend:{current_user['userId']}", 3, HOUR)
    await service.resend_verification(db, current_user["userId"])
    return {"message": "We sent you a new link."}


@router.delete("/delete-account", status_code=status.HTTP_200_OK)
async def delete_account(response: Response, current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await service.delete_account(db, current_user["userId"])
    clear_auth_cookies(response)
    return result


@router.put("/update-profile", status_code=status.HTTP_200_OK)
async def update_profile(dto: UpdateProfileSchema, current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await service.update_profile(db, current_user["userId"], dto)


@router.get("/me", status_code=status.HTTP_200_OK)
async def get_me(current_user: dict = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await service.get_current_user(db, current_user["userId"])
