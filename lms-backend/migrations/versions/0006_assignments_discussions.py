"""Assignments with files and grades, and questions under lessons"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def _fk(column: str, target: str, nullable: bool = False, ondelete: str = "CASCADE") -> sa.Column:
    return sa.Column(column, UUID, sa.ForeignKey(target, ondelete=ondelete), nullable=nullable)


def upgrade() -> None:
    op.create_table(
        "assignments",
        sa.Column("id", UUID, primary_key=True),
        _fk("courseId", "courses.id"),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("instructions", sa.Text(), nullable=True),
        sa.Column("dueAt", sa.DateTime(), nullable=True),
        sa.Column("allowLate", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("maxPoints", sa.Integer(), server_default="100", nullable=False),
        sa.Column("publishedAt", sa.DateTime(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_assignments_courseId", "assignments", ["courseId"])

    op.create_table(
        "assignment_submissions",
        sa.Column("id", UUID, primary_key=True),
        _fk("assignmentId", "assignments.id"),
        _fk("studentId", "users.id"),
        sa.Column("text", sa.Text(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("submittedAt", sa.DateTime(), nullable=False),
        sa.Column("isLate", sa.Boolean(), nullable=False),
        sa.Column("points", sa.Numeric(6, 2), nullable=True),
        sa.Column("feedback", sa.Text(), nullable=True),
        sa.Column("reviewedAt", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("assignmentId", "studentId", name="uq_assignment_submissions_student"),
        sa.CheckConstraint("status IN ('submitted', 'returned', 'graded')", name="ck_assignment_submissions_status"),
    )
    op.create_index("ix_assignment_submissions_studentId", "assignment_submissions", ["studentId"])

    op.create_table(
        "assignment_files",
        sa.Column("id", UUID, primary_key=True),
        _fk("assignmentId", "assignments.id"),
        _fk("submissionId", "assignment_submissions.id", nullable=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("path", sa.String(), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_assignment_files_assignmentId", "assignment_files", ["assignmentId"])
    op.create_index("ix_assignment_files_submissionId", "assignment_files", ["submissionId"])

    op.create_table(
        "lesson_posts",
        sa.Column("id", UUID, primary_key=True),
        _fk("courseId", "courses.id"),
        _fk("contentId", "course_contents.id"),
        _fk("authorId", "users.id"),
        _fk("parentId", "lesson_posts.id", nullable=True),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
        sa.Column("editedAt", sa.DateTime(), nullable=True),
        sa.Column("deletedAt", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_lesson_posts_contentId_createdAt", "lesson_posts", ["contentId", "createdAt"])
    op.create_index("ix_lesson_posts_courseId_createdAt", "lesson_posts", ["courseId", "createdAt"])
    op.create_index("ix_lesson_posts_parentId", "lesson_posts", ["parentId"])

    for value in ("assignment", "discussion"):
        op.execute(f"ALTER TYPE notifications_type_enum ADD VALUE IF NOT EXISTS '{value}'")
    for column in ("assignmentAlerts", "discussionAlerts"):
        op.add_column("notification_preferences", sa.Column(column, sa.Boolean(), server_default="true", nullable=False))


def downgrade() -> None:
    for column in ("discussionAlerts", "assignmentAlerts"):
        op.drop_column("notification_preferences", column)
    # PostgreSQL cannot remove enum values. Unused ones do no harm.
    op.execute("DELETE FROM notifications WHERE type::text IN ('assignment', 'discussion')")
    for table in ("lesson_posts", "assignment_files", "assignment_submissions", "assignments"):
        op.drop_table(table)
