"""Per-lesson progress and daily learning time"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "content_progress",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("studentId", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("courseId", postgresql.UUID(as_uuid=True), sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("contentId", postgresql.UUID(as_uuid=True), sa.ForeignKey("course_contents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("positionSeconds", sa.Integer(), server_default="0", nullable=False),
        sa.Column("learnedSeconds", sa.Integer(), server_default="0", nullable=False),
        sa.Column("lastViewedAt", sa.DateTime(), nullable=True),
        sa.Column("completedAt", sa.DateTime(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), server_default=sa.func.now(), nullable=True),
        sa.UniqueConstraint("studentId", "contentId", name="uq_content_progress_student_content"),
    )
    op.create_index("ix_content_progress_studentId_courseId", "content_progress", ["studentId", "courseId"])
    op.create_index("ix_content_progress_contentId", "content_progress", ["contentId"])
    op.create_table(
        "learning_activity",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("studentId", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("courseId", postgresql.UUID(as_uuid=True), sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("seconds", sa.Integer(), server_default="0", nullable=False),
        sa.Column("itemsCompleted", sa.Integer(), server_default="0", nullable=False),
        sa.UniqueConstraint("studentId", "courseId", "day", name="uq_learning_activity_student_course_day"),
    )
    op.create_index("ix_learning_activity_courseId_day", "learning_activity", ["courseId", "day"])


def downgrade() -> None:
    op.drop_table("learning_activity")
    op.drop_table("content_progress")
