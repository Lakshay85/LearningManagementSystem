"""Background jobs, video transcripts, summaries, flashcards and practice questions"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)
JSONB = postgresql.JSONB()


def _fk(column: str, target: str, nullable: bool = False, ondelete: str = "CASCADE", **kw) -> sa.Column:
    return sa.Column(column, UUID, sa.ForeignKey(target, ondelete=ondelete), nullable=nullable, **kw)


def upgrade() -> None:
    op.create_table(
        "background_jobs",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("key", sa.String(80), nullable=False),
        sa.Column("payload", JSONB, server_default="{}", nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("progress", sa.Integer(), server_default="0", nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        _fk("userId", "users.id", nullable=True, ondelete="SET NULL"),
        sa.Column("runAt", sa.DateTime(), nullable=False),
        sa.Column("claimedBy", UUID, nullable=True),
        sa.Column("heartbeatAt", sa.DateTime(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
        sa.Column("finishedAt", sa.DateTime(), nullable=True),
        sa.CheckConstraint("status IN ('queued', 'running', 'done', 'failed')", name="ck_background_jobs_status"),
    )
    active = sa.text("status IN ('queued', 'running')")
    op.create_index("uq_background_jobs_active", "background_jobs", ["kind", "key"], unique=True, postgresql_where=active)
    op.create_index("ix_background_jobs_runAt", "background_jobs", ["runAt"], postgresql_where=active)
    op.create_index("ix_background_jobs_key", "background_jobs", ["key", "kind", "createdAt"])

    op.create_table(
        "video_transcripts",
        _fk("videoId", "videos.id", primary_key=True),
        sa.Column("language", sa.String(40), nullable=True),
        sa.Column("segments", JSONB, server_default="[]", nullable=False),
        sa.Column("transcribedUntil", sa.Integer(), server_default="0", nullable=False),
        sa.Column("completedAt", sa.DateTime(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "lesson_summaries",
        _fk("contentId", "course_contents.id", primary_key=True),
        _fk("courseId", "courses.id"),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("points", JSONB, server_default="[]", nullable=False),
        sa.Column("publishedAt", sa.DateTime(), nullable=True),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_lesson_summaries_courseId", "lesson_summaries", ["courseId"])

    op.create_table(
        "flashcards",
        sa.Column("id", UUID, primary_key=True),
        _fk("contentId", "lesson_summaries.contentId"),
        sa.Column("front", sa.Text(), nullable=False),
        sa.Column("back", sa.Text(), nullable=False),
        sa.Column("order", sa.Integer(), nullable=False),
    )
    op.create_index("ix_flashcards_contentId", "flashcards", ["contentId", "order"])

    op.create_table(
        "flashcard_reviews",
        _fk("studentId", "users.id", primary_key=True),
        _fk("cardId", "flashcards.id", primary_key=True),
        sa.Column("box", sa.Integer(), nullable=False),
        sa.Column("reviewedAt", sa.DateTime(), nullable=False),
        sa.Column("dueAt", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_flashcard_reviews_cardId", "flashcard_reviews", ["cardId"])

    op.create_table(
        "practice_sets",
        sa.Column("id", UUID, primary_key=True),
        _fk("studentId", "users.id"),
        _fk("courseId", "courses.id"),
        sa.Column("questions", JSONB, nullable=False),
        sa.Column("answers", JSONB, server_default="{}", nullable=False),
        sa.Column("createdAt", sa.DateTime(), nullable=False),
        sa.Column("completedAt", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_practice_sets_studentId_courseId", "practice_sets", ["studentId", "courseId", "createdAt"])

    # The old index was built while the table was empty, so it groups the vectors badly, and it looks at one
    # of its 100 groups before the course filter applies: with enough material, searches would miss most of a
    # course. Finding the course first and comparing all of its passages is exact, and fast at that size.
    op.execute("DROP INDEX IF EXISTS rag_documents_embedding_cosine_idx")
    op.execute("CREATE INDEX rag_documents_course_idx ON rag_documents ((metadata->>'courseId'))")
    op.execute("CREATE INDEX rag_documents_lesson_idx ON rag_documents ((metadata->>'lmsContentId'))")


def downgrade() -> None:
    op.execute("DROP INDEX rag_documents_lesson_idx")
    op.execute("DROP INDEX rag_documents_course_idx")
    op.execute("CREATE INDEX rag_documents_embedding_cosine_idx ON rag_documents "
               "USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)")
    for table in ("practice_sets", "flashcard_reviews", "flashcards", "lesson_summaries", "video_transcripts",
                  "background_jobs"):
        op.drop_table(table)
