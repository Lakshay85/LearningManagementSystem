"""What teachers earn. Everything is worked out from the sales, in paise, so there is no balance that could be wrong.

A sale is shared by the percentage that applied on its day. Refunds reduce both shares. Fees of the payment provider
are carried by the platform. A sale can be paid out after a few days, which leaves time for refunds.
"""
import csv
import io
import uuid
from datetime import date, timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import Integer, and_, case, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.settings_store import get_setting
from app.clock import local_offset, to_iso, utcnow
from app.models.enums import NotificationType, UserRole
from app.models.models import User
from app.notifications.service import notification_service
from app.payments.models import PaymentOrder, PaymentStatus, Payout

PAGE_SIZE = 20
SOLD = PaymentOrder.status.in_([PaymentStatus.PAID, PaymentStatus.REFUNDED])

KEPT = PaymentOrder.amountPaise - PaymentOrder.refundedPaise
COMMISSION = cast(func.round(KEPT * PaymentOrder.commissionPercent / 100), Integer)
SHARE = KEPT - COMMISSION
SALES = func.count().filter(PaymentOrder.status == PaymentStatus.PAID)  # without those that were refunded completely


def rupees(paise: int) -> str:
    return f"{'-' if paise < 0 else ''}₹{abs(paise) / 100:,.2f}"


def _sum(expression, *when):
    return func.coalesce(func.sum(case((and_(*when), expression), else_=0) if when else expression), 0)


async def _hold_until(db: AsyncSession):
    """Sales after this moment cannot be paid out yet."""
    return utcnow() - timedelta(days=await get_setting(db, "payoutHoldDays"))


async def balance(db: AsyncSession, teacher_id: UUID) -> Dict[str, int]:
    held_after = await _hold_until(db)
    row = (await db.execute(select(
        SALES.label("sales"), _sum(PaymentOrder.amountPaise).label("gross"),
        _sum(PaymentOrder.refundedPaise).label("refunded"), _sum(COMMISSION).label("commission"), _sum(SHARE).label("share"),
        _sum(SHARE, PaymentOrder.paidAt > held_after).label("pending"),
    ).where(SOLD, PaymentOrder.teacherId == teacher_id))).one()
    paid_out = await db.scalar(select(_sum(Payout.amountPaise)).where(Payout.teacherId == teacher_id))
    return {"sales": row.sales, "gross": int(row.gross), "refunded": int(row.refunded), "commission": int(row.commission),
            "share": int(row.share), "pending": int(row.pending), "paidOut": int(paid_out),
            "available": int(row.share) - int(row.pending) - int(paid_out)}


def _payout(p: Payout) -> Dict[str, Any]:
    return {"id": str(p.id), "amountPaise": p.amountPaise, "reference": p.reference, "note": p.note, "paidAt": to_iso(p.paidAt)}


def _months(today: date, count: int = 12) -> List[str]:
    first = today.year * 12 + today.month - 1
    return [f"{m // 12}-{m % 12 + 1:02}" for m in range(first - count + 1, first + 1)]


async def _by_month(db: AsyncSession, *conditions) -> List[Dict[str, Any]]:
    month = func.to_char(PaymentOrder.paidAt + local_offset(), "YYYY-MM")
    rows = {m: (int(gross), int(share), sales) for m, gross, share, sales in await db.execute(
        select(month, _sum(KEPT), _sum(SHARE), SALES).where(
            SOLD, PaymentOrder.paidAt > utcnow() - timedelta(days=400), *conditions).group_by(month))}
    empty = (0, 0, 0)
    return [{"month": m, "salesPaise": rows.get(m, empty)[0], "sharePaise": rows.get(m, empty)[1],
             "sales": rows.get(m, empty)[2]} for m in _months((utcnow() + local_offset()).date())]


async def statement(db: AsyncSession, teacher_id: UUID) -> Dict[str, Any]:
    courses = await db.execute(
        select(PaymentOrder.courseTitle, SALES, _sum(KEPT), _sum(SHARE)).where(SOLD, PaymentOrder.teacherId == teacher_id)
        .group_by(PaymentOrder.courseId, PaymentOrder.courseTitle).order_by(_sum(SHARE).desc()).limit(50))
    payouts = (await db.execute(select(Payout).where(Payout.teacherId == teacher_id).order_by(Payout.paidAt.desc()))).scalars()
    return {
        "commissionPercent": await get_setting(db, "platformCommissionPercent"),
        "holdDays": await get_setting(db, "payoutHoldDays"),
        "totals": await balance(db, teacher_id),
        "months": await _by_month(db, PaymentOrder.teacherId == teacher_id),
        "courses": [{"title": title, "sales": n, "salesPaise": int(kept), "sharePaise": int(share)} for title, n, kept, share in courses],
        "payouts": [_payout(p) for p in payouts],
    }


def _sales_query(teacher_id: UUID):
    return (select(PaymentOrder, User.firstName, User.lastName, COMMISSION.label("commission"), SHARE.label("share"))
            .outerjoin(User, User.id == PaymentOrder.userId).where(SOLD, PaymentOrder.teacherId == teacher_id)
            .order_by(PaymentOrder.paidAt.desc()))


def _buyer(first: Optional[str], last: Optional[str]) -> str:
    return f"{first} {last}".strip() if first else "Deleted account"


async def sales(db: AsyncSession, teacher_id: UUID, page: int) -> Dict[str, Any]:
    rows = (await db.execute(_sales_query(teacher_id).offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE + 1))).all()
    return {"hasMore": len(rows) > PAGE_SIZE, "sales": [{
        "id": str(o.id), "paidAt": to_iso(o.paidAt), "courseTitle": o.courseTitle, "studentName": _buyer(first, last),
        "couponCode": o.couponCode, "discountPaise": o.discountPaise, "amountPaise": o.amountPaise,
        "refundedPaise": o.refundedPaise, "commissionPercent": float(o.commissionPercent), "commissionPaise": commission,
        "sharePaise": share} for o, first, last, commission, share in rows[:PAGE_SIZE]]}


def _cell(value: Any) -> str:
    """Spreadsheets run text that starts like a formula, and names and titles are typed by users."""
    text = str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


async def as_csv(db: AsyncSession, teacher_id: UUID) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Date", "Course", "Student", "Coupon", "Discount", "Paid", "Refunded", "Commission %", "Commission", "Teacher's share"])
    for o, first, last, commission, share in await db.execute(_sales_query(teacher_id)):
        writer.writerow([(o.paidAt + local_offset()).strftime("%Y-%m-%d %H:%M"), _cell(o.courseTitle or ""), _cell(_buyer(first, last)),
                         _cell(o.couponCode or ""), *(f"{p / 100:.2f}" for p in (o.discountPaise, o.amountPaise, o.refundedPaise)),
                         f"{float(o.commissionPercent):g}", f"{commission / 100:.2f}", f"{share / 100:.2f}"])
    return "\ufeff" + out.getvalue()  # the mark tells Excel that names are UTF-8


# ---------- administrators ----------

async def overview(db: AsyncSession) -> Dict[str, Any]:
    held_after = await _hold_until(db)
    sold = (select(PaymentOrder.teacherId, SALES.label("sales"), _sum(KEPT).label("kept"), _sum(COMMISSION).label("commission"),
                   _sum(SHARE).label("share"), _sum(SHARE, PaymentOrder.paidAt > held_after).label("pending"))
            .where(SOLD).group_by(PaymentOrder.teacherId).subquery())
    paid = select(Payout.teacherId, _sum(Payout.amountPaise).label("paid")).group_by(Payout.teacherId).subquery()
    rows = (await db.execute(
        select(User, sold, func.coalesce(paid.c.paid, 0).label("paid")).join(sold, sold.c.teacherId == User.id)
        .outerjoin(paid, paid.c.teacherId == User.id))).all()
    teachers = [{
        "id": str(r.User.id), "name": f"{r.User.firstName} {r.User.lastName}", "email": r.User.email, "sales": r.sales,
        "salesPaise": int(r.kept), "sharePaise": int(r.share), "pendingPaise": int(r.pending), "paidOutPaise": int(r.paid),
        "availablePaise": int(r.share) - int(r.pending) - int(r.paid)} for r in rows]
    total = (await db.execute(select(SALES, _sum(KEPT), _sum(COMMISSION), _sum(SHARE)).where(SOLD))).one()
    return {
        "commissionPercent": await get_setting(db, "platformCommissionPercent"),
        "holdDays": await get_setting(db, "payoutHoldDays"),
        "totals": {"sales": total[0], "salesPaise": int(total[1]), "commissionPaise": int(total[2]), "sharePaise": int(total[3]),
                   "availablePaise": sum(max(0, t["availablePaise"]) for t in teachers)},
        "months": await _by_month(db),
        "teachers": sorted(teachers, key=lambda t: -t["availablePaise"]),
    }


async def record_payout(db: AsyncSession, teacher_id: UUID, amount: int, reference: Optional[str], note: Optional[str],
                        admin_id: str) -> Payout:
    # The lock keeps two administrators from recording the same payout at the same time
    teacher = (await db.execute(select(User).where(User.id == teacher_id).with_for_update())).scalar_one_or_none()
    if not teacher or teacher.role in (UserRole.STUDENT.value, UserRole.PARENT.value):
        raise HTTPException(status_code=404, detail="Teacher not found")
    available = (await balance(db, teacher_id))["available"]
    if amount > available:
        raise HTTPException(status_code=409, detail=f"Only {rupees(max(0, available))} can be paid out right now")
    payout = Payout(id=uuid.uuid4(), teacherId=teacher_id, teacherName=f"{teacher.firstName} {teacher.lastName}",
                    amountPaise=amount, reference=(reference or "").strip() or None, note=(note or "").strip() or None,
                    createdBy=UUID(admin_id), paidAt=utcnow())
    db.add(payout)
    await db.commit()
    notification_service.tell_later(
        [teacher_id], NotificationType.SYSTEM_ANNOUNCEMENT, "A payout is on its way",
        f"{rupees(amount)} of your earnings was paid out." + (f" Reference: {payout.reference}." if payout.reference else ""))
    return payout
