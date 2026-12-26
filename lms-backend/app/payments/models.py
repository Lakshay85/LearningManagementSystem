import uuid
from sqlalchemy import Boolean, CheckConstraint, Column, String, Integer, DateTime, ForeignKey, Index, Numeric, func, Uuid
from app.database import Base


class PaymentStatus:
    CREATED = "created"
    PAID = "paid"
    FAILED = "failed"
    CANCELLED = "cancelled"
    REFUNDED = "refunded"  # fully refunded: access revoked, can buy again


class PaymentOrder(Base):
    """One Razorpay order for one student buying one course.

    The amount is always computed on the server from the course price at the
    time the order is created and is never taken from the client.

    It is also the record of the sale, so it stays when the course or an account is deleted, and it keeps the
    terms of that day: teacher, title, discount and the platform's share.
    """
    __tablename__ = "payment_orders"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    courseId = Column(Uuid(as_uuid=True), ForeignKey("courses.id", ondelete="SET NULL"), nullable=True, index=True)
    teacherId = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    courseTitle = Column(String(200), nullable=True)
    couponId = Column(Uuid(as_uuid=True), ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True)
    couponCode = Column(String(30), nullable=True)
    discountPaise = Column(Integer, nullable=False, default=0, server_default="0")  # taken off by the coupon
    commissionPercent = Column(Numeric(5, 2), nullable=False, default=0, server_default="0")
    amountPaise = Column(Integer, nullable=False)  # what the student pays, after the discount
    currency = Column(String(3), nullable=False, default="INR")
    status = Column(String(20), nullable=False, default=PaymentStatus.CREATED)
    razorpayOrderId = Column(String(64), unique=True, nullable=False)
    razorpayPaymentId = Column(String(64), unique=True, nullable=True)
    refundedPaise = Column(Integer, nullable=False, default=0)
    failureReason = Column(String(300), nullable=True)
    paidAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        Index("ix_payment_orders_user_course_status", "userId", "courseId", "status"),
        Index("ix_payment_orders_teacherId_paidAt", "teacherId", "paidAt"),
        Index("ix_payment_orders_couponId", "couponId"),
        {"extend_existing": True},
    )


class Coupon(Base):
    """A discount code, for one course or, without a courseId, for all of them. Either a percentage or an amount."""
    __tablename__ = "coupons"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(30), unique=True, nullable=False)  # capital letters
    courseId = Column(Uuid(as_uuid=True), ForeignKey("courses.id", ondelete="CASCADE"), nullable=True)
    percentOff = Column(Integer, nullable=True)
    amountOffPaise = Column(Integer, nullable=True)
    maxUses = Column(Integer, nullable=True)  # None = unlimited; every student can use a code once
    expiresAt = Column(DateTime, nullable=True)
    isActive = Column(Boolean, nullable=False, default=True, server_default="true")
    createdBy = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    createdAt = Column(DateTime, nullable=False)

    __table_args__ = (
        CheckConstraint('("percentOff" IS NULL) <> ("amountOffPaise" IS NULL)', name="ck_coupons_one_discount"),
        CheckConstraint('"percentOff" BETWEEN 1 AND 100', name="ck_coupons_percent"),
        CheckConstraint('"amountOffPaise" > 0', name="ck_coupons_amount"),
        Index("ix_coupons_courseId", "courseId"),
        {"extend_existing": True},
    )


class Payout(Base):
    """Money an administrator sent to a teacher outside of this app, for example by bank transfer."""
    __tablename__ = "payouts"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    teacherId = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    teacherName = Column(String(200), nullable=False)
    amountPaise = Column(Integer, nullable=False)
    reference = Column(String(100), nullable=True)
    note = Column(String(500), nullable=True)
    createdBy = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    paidAt = Column(DateTime, nullable=False)

    __table_args__ = (
        CheckConstraint('"amountPaise" > 0', name="ck_payouts_amount"),
        Index("ix_payouts_teacherId", "teacherId", "paidAt"),
        {"extend_existing": True},
    )
