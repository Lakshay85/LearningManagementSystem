"""Discount codes: what one is worth, whether it can be used, and managing them."""
import re
import secrets
import uuid
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import as_utc, to_iso, utcnow
from app.courses.access import parse_id, require_course_manager
from app.models.models import Course
from app.payments.models import Coupon, PaymentOrder, PaymentStatus
from app.payments.pricing import MIN_AMOUNT_PAISE

ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
HELD_FOR = timedelta(minutes=30)  # an open order keeps its use of the coupon for this long
UNKNOWN = "This code does not exist or is not valid for this course"


def normal(code: str) -> str:
    return re.sub(r"\s+", "", code).upper()


def discount(coupon: Coupon, price_paise: int) -> int:
    """What the coupon takes off. A rest too small to be charged is taken off as well."""
    if coupon.percentOff is not None:
        off = int((Decimal(price_paise) * coupon.percentOff / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    else:
        off = min(coupon.amountOffPaise, price_paise)
    return price_paise if price_paise - off < MIN_AMOUNT_PAISE else off


async def usable(db: AsyncSession, code: str, course_id: UUID, user_id: Any, lock: bool = False) -> Coupon:
    """The coupon, or the reason why this student cannot use it for this course."""
    query = select(Coupon).where(Coupon.code == normal(code))
    coupon = (await db.execute(query.with_for_update() if lock else query)).scalar_one_or_none()
    if not coupon or not coupon.isActive or coupon.courseId not in (None, course_id):
        raise HTTPException(status_code=404, detail=UNKNOWN)
    now, me = utcnow(), UUID(str(user_id))
    if coupon.expiresAt and coupon.expiresAt <= now:
        raise HTTPException(status_code=409, detail="This code has expired")
    paid = and_(PaymentOrder.couponId == coupon.id, PaymentOrder.status == PaymentStatus.PAID)
    if await db.scalar(select(PaymentOrder.id).where(paid, PaymentOrder.userId == me).limit(1)):
        raise HTTPException(status_code=409, detail="You have already used this code")
    if coupon.maxUses is not None:
        # Someone who is just paying counts too. An older open order can still be paid, and is then honoured
        taken = await db.scalar(select(func.count()).where(or_(paid, and_(
            PaymentOrder.couponId == coupon.id, PaymentOrder.status == PaymentStatus.CREATED,
            PaymentOrder.createdAt > now - HELD_FOR, PaymentOrder.userId != me))))
        if taken >= coupon.maxUses:
            raise HTTPException(status_code=409, detail="This code has been used up")
    return coupon


# ---------- managing ----------

class NewCoupon(BaseModel):
    code: Optional[str] = Field(None, max_length=30)
    courseId: Optional[UUID] = None
    percentOff: Optional[int] = Field(None, ge=1, le=100)
    amountOffPaise: Optional[int] = Field(None, ge=100, le=100_000_000)
    maxUses: Optional[int] = Field(None, ge=1, le=1_000_000)
    expiresAt: Optional[datetime] = None

    @model_validator(mode="after")
    def check(self):
        if (self.percentOff is None) == (self.amountOffPaise is None):
            raise ValueError("Give either a percentage or an amount")
        if self.code:
            self.code = normal(self.code)
            if not re.fullmatch(r"[A-Z0-9_-]{3,30}", self.code):
                raise ValueError("A code has 3 to 30 letters and digits")
        return self


class CouponChanges(BaseModel):
    isActive: Optional[bool] = None
    maxUses: Optional[int] = Field(None, ge=1, le=1_000_000)
    expiresAt: Optional[datetime] = None


def _shown(coupon: Coupon, course_title: Optional[str], uses: int = 0, revenue: int = 0) -> Dict[str, Any]:
    return {
        "id": str(coupon.id), "code": coupon.code, "courseId": str(coupon.courseId) if coupon.courseId else None,
        "courseTitle": course_title, "percentOff": coupon.percentOff, "amountOffPaise": coupon.amountOffPaise,
        "maxUses": coupon.maxUses, "uses": uses, "revenuePaise": revenue, "expiresAt": to_iso(coupon.expiresAt),
        "isActive": coupon.isActive, "isExpired": bool(coupon.expiresAt and coupon.expiresAt <= utcnow()),
    }


async def _course_for(db: AsyncSession, course_id: Optional[UUID], user: dict):
    """Teachers make coupons for their own courses, administrators for any course or for all."""
    if course_id:
        return await require_course_manager(db, course_id, user)
    if user["role"] != "admin":
        raise HTTPException(status_code=400, detail="Choose a course")
    return None


async def listed(db: AsyncSession, user: dict) -> List[Dict[str, Any]]:
    paid = and_(PaymentOrder.couponId == Coupon.id, PaymentOrder.status == PaymentStatus.PAID)
    query = (select(Coupon, Course.title, func.count(PaymentOrder.id),
                    func.coalesce(func.sum(PaymentOrder.amountPaise - PaymentOrder.refundedPaise), 0))
             .outerjoin(Course, Course.id == Coupon.courseId).outerjoin(PaymentOrder, paid)
             .group_by(Coupon.id, Course.title).order_by(Coupon.createdAt.desc()))
    if user["role"] != "admin":
        query = query.where(Course.instructorId == UUID(user["userId"]))
    return [_shown(coupon, title, uses, int(revenue)) for coupon, title, uses, revenue in await db.execute(query)]


async def create(db: AsyncSession, user: dict, body: NewCoupon) -> Dict[str, Any]:
    course = await _course_for(db, body.courseId, user)
    expires = as_utc(body.expiresAt)
    if expires and expires <= utcnow():
        raise HTTPException(status_code=400, detail="The last day has to be in the future")
    coupon = Coupon(
        id=uuid.uuid4(), code=body.code or "".join(secrets.choice(ALPHABET) for _ in range(8)),
        courseId=course.id if course else None, percentOff=body.percentOff, amountOffPaise=body.amountOffPaise,
        maxUses=body.maxUses, expiresAt=expires, isActive=True, createdBy=UUID(user["userId"]), createdAt=utcnow())
    title = course.title if course else None
    db.add(coupon)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="This code is taken. Choose another one.")
    return _shown(coupon, title)


async def _managed(db: AsyncSession, coupon_id: str, user: dict) -> tuple:
    coupon = await db.get(Coupon, parse_id(coupon_id, "Coupon"))
    if not coupon or (not coupon.courseId and user["role"] != "admin"):
        raise HTTPException(status_code=404, detail="Coupon not found")
    return coupon, await _course_for(db, coupon.courseId, user)


async def change(db: AsyncSession, coupon_id: str, user: dict, body: CouponChanges) -> None:
    """The discount itself stays: a code that was handed out should not change its worth."""
    coupon, _ = await _managed(db, coupon_id, user)
    given = body.model_dump(exclude_unset=True)
    if given.get("isActive") is not None:
        coupon.isActive = given["isActive"]
    if "maxUses" in given:
        coupon.maxUses = given["maxUses"]
    if "expiresAt" in given:
        coupon.expiresAt = as_utc(given["expiresAt"])
    await db.commit()


async def remove(db: AsyncSession, coupon_id: str, user: dict) -> None:
    """Sales made with it keep the code and the discount."""
    coupon, _ = await _managed(db, coupon_id, user)
    await db.delete(coupon)
    await db.commit()
