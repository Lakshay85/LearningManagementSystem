"""Remove certificates: the feature is gone from the product"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.drop_table("certificates")
    op.drop_column("course_enrollments", "certificateId")  # from before the certificates table, never filled


def downgrade() -> None:
    op.add_column("course_enrollments", sa.Column("certificateId", sa.String(), nullable=True))
    op.create_table(
        "certificates",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("code", sa.String(20), nullable=False, unique=True),
        sa.Column("studentId", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("courseId", UUID, sa.ForeignKey("courses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("studentName", sa.String(), nullable=False),
        sa.Column("courseTitle", sa.String(), nullable=False),
        sa.Column("instructorName", sa.String(), nullable=False),
        sa.Column("issuedAt", sa.DateTime(), nullable=False),
        sa.Column("revokedAt", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("studentId", "courseId", name="uq_certificates_student_course"),
    )
