"""Store every date in UTC

These columns were written by the app in the server's local time, while the database filled the others
(createdAt, updatedAt) in UTC. They are shifted by this server's offset, so run it where the app runs.
"""
from datetime import datetime

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

LOCAL_TIME_COLUMNS = {
    "users": ["lastLogin"],
    "courses": ["publishedAt"],
    "quizzes": ["publishedAt"],
    "quiz_submissions": ["submittedAt"],
    "course_enrollments": ["enrolledAt", "lastAccessedAt", "completedAt"],
    "content_progress": ["lastViewedAt", "completedAt"],
    "notifications": ["readAt"],
}


def _shift(sign: str) -> None:
    seconds = int(datetime.now().astimezone().utcoffset().total_seconds())
    if not seconds:
        return
    for table, columns in LOCAL_TIME_COLUMNS.items():
        for column in columns:
            op.execute(f'UPDATE {table} SET "{column}" = "{column}" {sign} interval \'{seconds} seconds\' '
                       f'WHERE "{column}" IS NOT NULL')


def upgrade() -> None:
    _shift("-")


def downgrade() -> None:
    _shift("+")
