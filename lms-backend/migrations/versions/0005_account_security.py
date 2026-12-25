"""Expiring verification links, and when a password was last changed"""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("emailVerificationExpires", sa.DateTime(), nullable=True))
    op.add_column("users", sa.Column("passwordChangedAt", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "passwordChangedAt")
    op.drop_column("users", "emailVerificationExpires")
