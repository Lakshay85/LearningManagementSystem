"""Parents linked to students, live classes, and calendars to subscribe to"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def _fk(column: str, target: str, **kw) -> sa.Column:
    return sa.Column(column, UUID, sa.ForeignKey(target, ondelete="CASCADE"), nullable=False, **kw)


def upgrade() -> None:
    op.execute("ALTER TYPE notifications_type_enum ADD VALUE IF NOT EXISTS 'live_class'")
    op.execute("ALTER TYPE notifications_type_enum ADD VALUE IF NOT EXISTS 'family'")

    op.create_table(
        "parent_links",
        _fk("parentId", "users.id", primary_key=True),
        _fk("studentId", "users.id", primary_key=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_parent_links_studentId", "parent_links", ["studentId"])
    op.create_table(
        "parent_invites",
        _fk("studentId", "users.id", primary_key=True),
        sa.Column("code", sa.String(20), nullable=False, unique=True),
        sa.Column("expiresAt", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "live_classes",
        sa.Column("id", UUID, primary_key=True),
        _fk("courseId", "courses.id"),
        sa.Column("seriesId", UUID, nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("startsAt", sa.DateTime(), nullable=False),
        sa.Column("endsAt", sa.DateTime(), nullable=False),
        sa.Column("joinUrl", sa.String(1000), nullable=False),
        sa.Column("recordingUrl", sa.String(1000), nullable=True),
        sa.Column("cancelledAt", sa.DateTime(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
        sa.CheckConstraint('"endsAt" > "startsAt"', name="ck_live_classes_times"),
    )
    op.create_index("ix_live_classes_courseId_startsAt", "live_classes", ["courseId", "startsAt"])
    op.create_index("ix_live_classes_seriesId", "live_classes", ["seriesId"])
    op.create_table(
        "class_attendance",
        _fk("classId", "live_classes.id", primary_key=True),
        _fk("studentId", "users.id", primary_key=True),
        sa.Column("joinedAt", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_class_attendance_studentId", "class_attendance", ["studentId"])

    op.create_table(
        "calendar_feeds",
        _fk("userId", "users.id", primary_key=True),
        sa.Column("token", sa.String(64), nullable=False, unique=True),
    )


def downgrade() -> None:
    for table in ("calendar_feeds", "class_attendance", "live_classes", "parent_invites", "parent_links"):
        op.drop_table(table)
    # PostgreSQL cannot remove values from an enum; the two new ones stay and do no harm
