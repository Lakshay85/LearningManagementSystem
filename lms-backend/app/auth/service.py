import os
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, Tuple, Optional
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from jose import jwt, JWTError

from app.clock import utcnow
from app.config import settings
from app.models.models import User, Parent, Student, Teacher, NotificationPreference
from app.models.enums import UserRole, UserStatus
from app.email import templates
from app.email.mailer import is_configured, mailer
from app.admin.settings_store import default_llm_limits, get_setting, require_setting
from app.auth.schemas import SignupSchema, FacultySignupSchema, LoginSchema, UpdatePasswordSchema, UpdateProfileSchema

VERIFICATION_DAYS = 3
RESET_HOURS = 1

# Simple HTTP exception class to raise inside services or caught in endpoints
from fastapi import HTTPException, status

class AuthService:
    @staticmethod
    def hash_password(password: str) -> str:
        # Replicates Node.js scrypt behavior
        salt = os.urandom(16)
        # N=16384, r=8, p=1, dklen=64 are default Node.js crypto.scrypt options
        derived_key = hashlib.scrypt(
            password.encode('utf-8'),
            salt=salt,
            n=16384,
            r=8,
            p=1,
            dklen=64
        )
        return f"{salt.hex()}:{derived_key.hex()}"

    @staticmethod
    def verify_password(password: str, hashed: str) -> bool:
        try:
            salt_hex, key_hex = hashed.split(":")
            salt = bytes.fromhex(salt_hex)
            derived_key = hashlib.scrypt(
                password.encode('utf-8'),
                salt=salt,
                n=16384,
                r=8,
                p=1,
                dklen=64
            )
            return hmac.compare_digest(derived_key.hex(), key_hex)
        except Exception:
            return False

    @classmethod
    async def generate_tokens(cls, user: User) -> Tuple[str, str]:
        # Encode UUID as string for JWT
        user_id_str = str(user.id)
        
        access_payload = {
            "sub": user_id_str,
            "email": user.email,
            "role": user.role,
            "iat": int(datetime.now(timezone.utc).timestamp()),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30)
        }
        
        refresh_payload = {
            "sub": user_id_str,
            "email": user.email,
            "role": user.role,
            "exp": datetime.now(timezone.utc) + timedelta(days=7)
        }

        access_token = jwt.encode(
            access_payload,
            settings.JWT_ACCESS_SECRET,
            algorithm="HS256"
        )
        
        refresh_token = jwt.encode(
            refresh_payload,
            settings.JWT_REFRESH_SECRET,
            algorithm="HS256"
        )
        
        return access_token, refresh_token

    @staticmethod
    async def find_by_email(db: AsyncSession, email: str) -> Optional[User]:
        """Ignores case. An exact match wins, in case older accounts differ only by case."""
        result = await db.execute(
            select(User)
            .where(func.lower(User.email) == email.lower())
            .order_by((User.email == email).desc(), User.createdAt)
            .limit(1)
        )
        return result.scalar_one_or_none()

    @staticmethod
    def _new_link_token() -> Tuple[str, str]:
        """A token for a link, and the hash that is stored: a copy of the database must not open accounts."""
        token = secrets.token_urlsafe(32)
        return token, hashlib.sha256(token.encode()).hexdigest()

    def _start_verification(self, user: User) -> str:
        token, user.emailVerificationToken = self._new_link_token()
        user.emailVerificationExpires = utcnow() + timedelta(days=VERIFICATION_DAYS)
        return token

    def change_password(self, user: User, new_password: str) -> None:
        """Every way of changing a password ends here, so that all of them sign other devices out."""
        user.password = self.hash_password(new_password)
        user.passwordChangedAt = utcnow().replace(microsecond=0)  # sign-in times have no fractions either
        user.refreshToken = None
        user.passwordResetToken = None
        user.passwordResetExpires = None

    async def resend_verification(self, db: AsyncSession, user_id: str) -> None:
        user = await db.get(User, UUID(user_id))
        if user.isEmailVerified:
            return
        token = self._start_verification(user)
        await db.commit()
        mailer.send_later(templates.verify_email(user, token))

    async def verify_email(self, db: AsyncSession, token: str) -> None:
        user = (await db.execute(select(User).where(
            User.emailVerificationToken == hashlib.sha256(token.encode()).hexdigest()))).scalar_one_or_none()
        if not user or not user.emailVerificationExpires or user.emailVerificationExpires < utcnow():
            raise HTTPException(status_code=400, detail="This link has expired or is not complete. Please ask for a new one.")
        # The token stays until it expires: opening the link twice should not look like an error
        user.isEmailVerified = True
        await db.commit()

    async def forgot_password(self, db: AsyncSession, email: str) -> None:
        """Says nothing about whether the account exists; the caller always answers the same."""
        user = await self.find_by_email(db, email)
        if not user or not user.isActive:
            return
        token, user.passwordResetToken = self._new_link_token()
        user.passwordResetExpires = utcnow() + timedelta(hours=RESET_HOURS)
        await db.commit()
        mailer.send_later(templates.reset_password(user, token))

    async def reset_password(self, db: AsyncSession, token: str, new_password: str) -> None:
        user = (await db.execute(select(User).where(
            User.passwordResetToken == hashlib.sha256(token.encode()).hexdigest()
        ).with_for_update())).scalar_one_or_none()
        if not user or not user.isActive or not user.passwordResetExpires or user.passwordResetExpires < utcnow():
            raise HTTPException(status_code=400, detail="This link has expired or was already used. Please ask for a new one.")
        self.change_password(user, new_password)
        user.isEmailVerified = True  # the link was sent to this address
        await db.commit()
        mailer.send_later(templates.password_changed(user))

    async def signup(self, db: AsyncSession, signup_dto: SignupSchema, role: UserRole = UserRole.STUDENT) -> Dict[str, Any]:
        """A new student, or a new parent."""
        await require_setting(db, "allowRegistrations", "New registrations are currently closed")
        if await self.find_by_email(db, signup_dto.email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User with this email already exists"
            )

        hashed_password = self.hash_password(signup_dto.password)

        # Create user
        user = User(
            email=signup_dto.email.lower(),
            password=hashed_password,
            firstName=signup_dto.firstName,
            lastName=signup_dto.lastName,
            role=role,
            **await default_llm_limits(db)
        )
        db.add(user)
        await db.flush()  # To populate user.id

        db.add(Parent(userId=user.id) if role == UserRole.PARENT else Student(userId=user.id))

        # Create default notification preferences
        pref = NotificationPreference(
            userId=user.id
        )
        db.add(pref)

        verification = self._start_verification(user)

        # Generate tokens
        access_token, refresh_token = await self.generate_tokens(user)
        user.refreshToken = refresh_token

        await db.commit()
        await db.refresh(user)
        mailer.send_later(templates.verify_email(user, verification))

        return {
            "message": "Your account was created",
            "user": {
                "id": str(user.id),
                "email": user.email,
                "firstName": user.firstName,
                "lastName": user.lastName,
                "role": user.role,
            },
            "accessToken": access_token,
            "refreshToken": refresh_token,
        }

    async def faculty_signup(self, db: AsyncSession, signup_dto: FacultySignupSchema) -> Dict[str, Any]:
        await require_setting(db, "allowRegistrations", "New registrations are currently closed")
        if await self.find_by_email(db, signup_dto.email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User with this email already exists"
            )

        hashed_password = self.hash_password(signup_dto.password)

        needs_approval = bool(await get_setting(db, "requireFacultyApproval"))

        user = User(
            email=signup_dto.email.lower(),
            password=hashed_password,
            firstName=signup_dto.firstName,
            lastName=signup_dto.lastName,
            role=UserRole.FACULTY,
            isActive=not needs_approval,
            status=UserStatus.PENDING if needs_approval else UserStatus.ACTIVE,
            **await default_llm_limits(db)
        )
        db.add(user)
        await db.flush()

        # Create teacher record
        teacher = Teacher(
            userId=user.id,
            department=signup_dto.department,
            specialization=signup_dto.specialization,
            qualification=signup_dto.qualification
        )
        db.add(teacher)

        # Create default notification preferences
        pref = NotificationPreference(
            userId=user.id
        )
        db.add(pref)

        verification = self._start_verification(user)
        if needs_approval:
            await db.commit()
            mailer.send_later(templates.verify_email(user, verification))
            return {
                "message": "Your account was created. An administrator needs to approve it before you can sign in.",
                "pendingApproval": True,
            }

        # Generate tokens
        access_token, refresh_token = await self.generate_tokens(user)
        user.refreshToken = refresh_token

        await db.commit()
        await db.refresh(user)
        mailer.send_later(templates.verify_email(user, verification))

        return {
            "message": "Faculty registered successfully",
            "user": {
                "id": str(user.id),
                "email": user.email,
                "firstName": user.firstName,
                "lastName": user.lastName,
                "role": user.role,
            },
            "accessToken": access_token,
            "refreshToken": refresh_token,
        }

    async def login(self, db: AsyncSession, login_dto: LoginSchema) -> Dict[str, Any]:
        user = await self.find_by_email(db, login_dto.email)

        # Check the password first, so account status is only revealed to its owner. An unknown address does
        # the same work, or the faster answer would reveal which addresses have an account.
        correct = self.verify_password(login_dto.password, user.password if user else UNKNOWN_USER_PASSWORD)
        if not user or not correct:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid credentials"
            )

        if not user.isActive:
            if user.status == UserStatus.PENDING:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Your account is waiting for administrator approval"
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account is inactive"
            )

        # Update last login
        user.lastLogin = utcnow()
        
        # Generate tokens
        access_token, refresh_token = await self.generate_tokens(user)
        user.refreshToken = refresh_token
        
        await db.commit()
        await db.refresh(user)

        return {
            "message": "Login successful",
            "user": {
                "id": str(user.id),
                "email": user.email,
                "firstName": user.firstName,
                "lastName": user.lastName,
                "role": user.role,
            },
            "accessToken": access_token,
            "refreshToken": refresh_token,
        }

    async def refresh_tokens(self, db: AsyncSession, user_id: str, refresh_token: str) -> Dict[str, str]:
        try:
            user_uuid = UUID(user_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Access denied"
            )

        result = await db.execute(select(User).where(User.id == user_uuid))
        user = result.scalar_one_or_none()

        if not user or not user.isActive or not user.refreshToken:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Access denied"
            )

        if user.refreshToken != refresh_token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Access denied"
            )

        access_token, new_refresh_token = await self.generate_tokens(user)
        user.refreshToken = new_refresh_token
        
        await db.commit()

        return {
            "accessToken": access_token,
            "refreshToken": new_refresh_token,
        }

    async def logout(self, db: AsyncSession, user_id: str) -> Dict[str, str]:
        try:
            user_uuid = UUID(user_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        user = await db.get(User, user_uuid)
        if user:
            user.refreshToken = None
            await db.commit()

        return {"message": "Logout successful"}

    async def get_current_user(self, db: AsyncSession, user_id: str) -> Dict[str, Any]:
        try:
            user_uuid = UUID(user_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or inactive"
            )

        user = await db.get(User, user_uuid)
        if not user or not user.isActive:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or inactive"
            )

        if not user.refreshToken:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired"
            )

        return {
            "id": str(user.id),
            "email": user.email,
            "firstName": user.firstName,
            "lastName": user.lastName,
            "role": user.role,
            "profilePictureUrl": user.profilePicture,
            "isEmailVerified": bool(user.isEmailVerified),
            # Without a mail account no link can arrive, so there is no point in asking for it
            "shouldConfirmEmail": is_configured() and not user.isEmailVerified,
        }

    async def update_password(self, db: AsyncSession, user_id: str, dto: UpdatePasswordSchema) -> Dict[str, str]:
        try:
            user_uuid = UUID(user_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        user = await db.get(User, user_uuid)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        if not self.verify_password(dto.currentPassword, user.password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect"
            )

        self.change_password(user, dto.newPassword)
        access_token, user.refreshToken = await self.generate_tokens(user)  # this device stays signed in
        await db.commit()
        mailer.send_later(templates.password_changed(user))

        return {"message": "Password updated successfully", "accessToken": access_token, "refreshToken": user.refreshToken}

    async def delete_account(self, db: AsyncSession, user_id: str) -> Dict[str, str]:
        try:
            user_uuid = UUID(user_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        user = await db.get(User, user_uuid)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        user.isActive = False
        user.status = UserStatus.INACTIVE
        user.refreshToken = None
        await db.commit()

        return {"message": "Account deleted successfully"}

    async def update_profile(self, db: AsyncSession, user_id: str, dto: UpdateProfileSchema) -> Dict[str, Any]:
        try:
            user_uuid = UUID(user_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        user = await db.get(User, user_uuid)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        user.firstName = dto.firstName
        user.lastName = dto.lastName
        await db.commit()

        return {
            "message": "Profile updated successfully",
            "user": {
                "id": str(user.id),
                "email": user.email,
                "firstName": user.firstName,
                "lastName": user.lastName,
                "role": user.role,
            }
        }


UNKNOWN_USER_PASSWORD = AuthService.hash_password(secrets.token_hex(16))
