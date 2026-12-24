"""Quiz timer and retakes, certificates, course reviews"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def _fk(column: str, target: str, ondelete: str = "CASCADE", nullable: bool = False) -> sa.Column:
    return sa.Column(column, UUID, sa.ForeignKey(target, ondelete=ondelete), nullable=nullable)


def upgrade() -> None:
    op.add_column("quizzes", sa.Column("maxAttempts", sa.Integer(), server_default="1", nullable=True))
    op.add_column("quizzes", sa.Column("shuffleQuestions", sa.Boolean(), server_default="false", nullable=False))

    op.add_column("quiz_submissions", sa.Column("attemptNumber", sa.Integer(), server_default="1", nullable=False))
    op.add_column("quiz_submissions", sa.Column("startedAt", sa.DateTime(), nullable=True))
    for constraint in sa.inspect(op.get_bind()).get_unique_constraints("quiz_submissions"):
        if set(constraint["column_names"]) == {"quizId", "studentId"}:  # the name depends on the database's age
            op.drop_constraint(constraint["name"], "quiz_submissions", type_="unique")
    op.create_unique_constraint("uq_quiz_submissions_attempt", "quiz_submissions", ["quizId", "studentId", "attemptNumber"])

    op.create_table(
        "quiz_attempts",
        sa.Column("id", UUID, primary_key=True),
        _fk("quizId", "quizzes.id"),
        _fk("studentId", "users.id"),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("questionIds", postgresql.JSONB(), nullable=False),
        sa.Column("answers", postgresql.JSONB(), server_default="{}", nullable=False),
        sa.Column("startedAt", sa.DateTime(), nullable=False),
        sa.Column("expiresAt", sa.DateTime(), nullable=True),
        sa.Column("submittedAt", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("quizId", "studentId", "number", name="uq_quiz_attempts_number"),
    )
    op.create_index("ix_quiz_attempts_studentId", "quiz_attempts", ["studentId"])

    op.create_table(
        "certificates",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("code", sa.String(20), nullable=False, unique=True),
        _fk("studentId", "users.id"),
        _fk("courseId", "courses.id", ondelete="SET NULL", nullable=True),
        sa.Column("studentName", sa.String(), nullable=False),
        sa.Column("courseTitle", sa.String(), nullable=False),
        sa.Column("instructorName", sa.String(), nullable=False),
        sa.Column("issuedAt", sa.DateTime(), nullable=False),
        sa.Column("revokedAt", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("studentId", "courseId", name="uq_certificates_student_course"),
    )

    op.create_table(
        "course_reviews",
        sa.Column("id", UUID, primary_key=True),
        _fk("courseId", "courses.id"),
        _fk("studentId", "users.id"),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
        sa.Column("updatedAt", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("courseId", "studentId", name="uq_course_reviews_course_student"),
        sa.CheckConstraint("rating BETWEEN 1 AND 5", name="ck_course_reviews_rating"),
    )
    op.create_index("ix_course_reviews_courseId_updatedAt", "course_reviews", ["courseId", "updatedAt"])


def downgrade() -> None:
    op.drop_table("course_reviews")
    op.drop_table("certificates")
    op.drop_table("quiz_attempts")
    op.execute('DELETE FROM quiz_submissions WHERE "attemptNumber" > 1')
    op.drop_constraint("uq_quiz_submissions_attempt", "quiz_submissions", type_="unique")
    op.create_unique_constraint("uq_quiz_submissions_quiz_student", "quiz_submissions", ["quizId", "studentId"])
    op.drop_column("quiz_submissions", "startedAt")
    op.drop_column("quiz_submissions", "attemptNumber")
    op.drop_column("quizzes", "shuffleQuestions")
    op.drop_column("quizzes", "maxAttempts")
