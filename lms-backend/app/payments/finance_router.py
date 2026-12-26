"""Coupons, earnings and payouts."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.router import get_client_ip
from app.admin.service import admin_service
from app.auth.dependencies import PermissionChecker, RoleChecker, require_faculty
from app.courses.access import parse_id
from app.database import get_db
from app.models.enums import AuditAction, Permission
from app.payments import coupons, earnings
from app.payments.models import Payout

router = APIRouter(tags=["Finance"])
can_view = PermissionChecker(Permission.FINANCE_VIEW.value)
can_manage = PermissionChecker(Permission.FINANCE_MANAGE.value)


async def coupon_manager(user: dict = Depends(RoleChecker(["faculty", "teacher", "admin"])), db: AsyncSession = Depends(get_db)) -> dict:
    return await can_manage(user, db) if user["role"] == "admin" else user


class PayoutIn(BaseModel):
    teacherId: UUID
    amountPaise: int = Field(ge=1, le=2_000_000_000)
    reference: Optional[str] = Field(None, max_length=100)
    note: Optional[str] = Field(None, max_length=500)


def _csv(text: str) -> Response:
    return Response(text, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="sales.csv"'})


# ---------- coupons ----------

@router.get("/coupons")
async def list_coupons(db: AsyncSession = Depends(get_db), user: dict = Depends(coupon_manager)):
    return await coupons.listed(db, user)


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
async def create_coupon(body: coupons.NewCoupon, db: AsyncSession = Depends(get_db), user: dict = Depends(coupon_manager)):
    return await coupons.create(db, user, body)


@router.patch("/coupons/{couponId}", status_code=status.HTTP_204_NO_CONTENT)
async def change_coupon(couponId: str, body: coupons.CouponChanges, db: AsyncSession = Depends(get_db),
                        user: dict = Depends(coupon_manager)):
    await coupons.change(db, couponId, user, body)


@router.delete("/coupons/{couponId}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_coupon(couponId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(coupon_manager)):
    await coupons.remove(db, couponId, user)


# ---------- teacher ----------

@router.get("/faculty/earnings")
async def my_earnings(db: AsyncSession = Depends(get_db), user: dict = Depends(require_faculty)):
    return await earnings.statement(db, UUID(user["userId"]))


@router.get("/faculty/earnings/sales")
async def my_sales(page: int = Query(1, ge=1), db: AsyncSession = Depends(get_db), user: dict = Depends(require_faculty)):
    return await earnings.sales(db, UUID(user["userId"]), page)


@router.get("/faculty/earnings/export")
async def export_my_sales(db: AsyncSession = Depends(get_db), user: dict = Depends(require_faculty)):
    return _csv(await earnings.as_csv(db, UUID(user["userId"])))


# ---------- administrators ----------

@router.get("/admin/earnings")
async def all_earnings(db: AsyncSession = Depends(get_db), admin: dict = Depends(can_view)):
    return await earnings.overview(db)


@router.get("/admin/earnings/{teacherId}")
async def earnings_of(teacherId: str, db: AsyncSession = Depends(get_db), admin: dict = Depends(can_view)):
    return await earnings.statement(db, parse_id(teacherId, "Teacher"))


@router.get("/admin/earnings/{teacherId}/export")
async def export_sales_of(teacherId: str, db: AsyncSession = Depends(get_db), admin: dict = Depends(can_view)):
    return _csv(await earnings.as_csv(db, parse_id(teacherId, "Teacher")))


@router.post("/admin/payouts", status_code=status.HTTP_201_CREATED)
async def record_payout(body: PayoutIn, request: Request, db: AsyncSession = Depends(get_db), admin: dict = Depends(can_manage)):
    """Writes down a payout that was made outside of this app. It moves no money."""
    payout = await earnings.record_payout(db, body.teacherId, body.amountPaise, body.reference, body.note, admin["userId"])
    await admin_service.log_action(
        db=db, actor_id=admin["userId"], action=AuditAction.PAYOUT_RECORDED.value, target_type="user", target_id=str(body.teacherId),
        details={"payoutId": str(payout.id), "amountPaise": body.amountPaise, "reference": payout.reference}, ip_address=get_client_ip(request))
    return {"id": str(payout.id)}


@router.delete("/admin/payouts/{payoutId}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_payout(payoutId: str, request: Request, db: AsyncSession = Depends(get_db), admin: dict = Depends(can_manage)):
    """For a payout that was recorded by mistake."""
    payout = await db.get(Payout, parse_id(payoutId, "Payout"))
    if not payout:
        raise HTTPException(status_code=404, detail="Payout not found")
    details = {"amountPaise": payout.amountPaise, "reference": payout.reference, "teacher": payout.teacherName}
    teacher_id = str(payout.teacherId)
    await db.delete(payout)
    await db.commit()
    await admin_service.log_action(
        db=db, actor_id=admin["userId"], action=AuditAction.PAYOUT_REMOVED.value, target_type="user", target_id=teacher_id,
        details=details, ip_address=get_client_ip(request))
