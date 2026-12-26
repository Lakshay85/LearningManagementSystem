"""Coupons, the platform's share of each sale, and payouts to teachers"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def _replace_foreign_key(column: str, target: str, ondelete: str) -> None:
    """The names of the old keys depend on how the database was created, so they are looked up."""
    op.execute(f"""
        DO $$
        DECLARE name text;
        BEGIN
            FOR name IN
                SELECT c.conname FROM pg_constraint c
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
                WHERE c.conrelid = 'payment_orders'::regclass AND c.contype = 'f' AND a.attname = '{column}'
            LOOP
                EXECUTE format('ALTER TABLE payment_orders DROP CONSTRAINT %I', name);
            END LOOP;
        END $$""")
    op.create_foreign_key(f"payment_orders_{column}_fkey", "payment_orders", target, [column], ["id"], ondelete=ondelete)


def upgrade() -> None:
    op.create_table(
        "coupons",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("code", sa.String(30), nullable=False, unique=True),
        sa.Column("courseId", UUID, sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=True),
        sa.Column("percentOff", sa.Integer(), nullable=True),
        sa.Column("amountOffPaise", sa.Integer(), nullable=True),
        sa.Column("maxUses", sa.Integer(), nullable=True),
        sa.Column("expiresAt", sa.DateTime(), nullable=True),
        sa.Column("isActive", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("createdBy", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
        sa.CheckConstraint('("percentOff" IS NULL) <> ("amountOffPaise" IS NULL)', name="ck_coupons_one_discount"),
        sa.CheckConstraint('"percentOff" BETWEEN 1 AND 100', name="ck_coupons_percent"),
        sa.CheckConstraint('"amountOffPaise" > 0', name="ck_coupons_amount"),
    )
    op.create_index("ix_coupons_courseId", "coupons", ["courseId"])

    # Deleting a course or an account must not delete the record of a sale
    for column, target in (("userId", "users"), ("courseId", "courses")):
        op.alter_column("payment_orders", column, existing_type=UUID, nullable=True)
        _replace_foreign_key(column, target, "SET NULL")
    op.add_column("payment_orders", sa.Column("teacherId", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("payment_orders", sa.Column("courseTitle", sa.String(200), nullable=True))
    op.add_column("payment_orders", sa.Column("couponId", UUID, sa.ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True))
    op.add_column("payment_orders", sa.Column("couponCode", sa.String(30), nullable=True))
    op.add_column("payment_orders", sa.Column("discountPaise", sa.Integer(), server_default="0", nullable=False))
    op.add_column("payment_orders", sa.Column("commissionPercent", sa.Numeric(5, 2), server_default="0", nullable=False))
    op.execute('UPDATE payment_orders o SET "teacherId" = c."instructorId", "courseTitle" = c.title '
               'FROM courses c WHERE c.id = o."courseId"')
    op.create_index("ix_payment_orders_teacherId_paidAt", "payment_orders", ["teacherId", "paidAt"])
    op.create_index("ix_payment_orders_couponId", "payment_orders", ["couponId"])

    op.create_table(
        "payouts",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("teacherId", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("teacherName", sa.String(200), nullable=False),
        sa.Column("amountPaise", sa.Integer(), nullable=False),
        sa.Column("reference", sa.String(100), nullable=True),
        sa.Column("note", sa.String(500), nullable=True),
        sa.Column("createdBy", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("paidAt", sa.DateTime(), nullable=False),
        sa.CheckConstraint('"amountPaise" > 0', name="ck_payouts_amount"),
    )
    op.create_index("ix_payouts_teacherId", "payouts", ["teacherId", "paidAt"])


def downgrade() -> None:
    op.drop_table("payouts")
    for column in ("commissionPercent", "discountPaise", "couponCode", "couponId", "courseTitle", "teacherId"):
        op.drop_column("payment_orders", column)
    op.execute('DELETE FROM payment_orders WHERE "userId" IS NULL OR "courseId" IS NULL')
    for column, target in (("userId", "users"), ("courseId", "courses")):
        _replace_foreign_key(column, target, "CASCADE")
        op.alter_column("payment_orders", column, existing_type=UUID, nullable=False)
    op.drop_table("coupons")
