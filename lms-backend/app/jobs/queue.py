"""The queue of the background worker, kept in PostgreSQL so that a restart loses nothing.

A request adds a job in its own transaction with `enqueue`. The worker (app/jobs/worker.py) runs it.
"""
import asyncio
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, Iterable, List, Optional

from sqlalchemy import event, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import to_iso, utcnow
from app.database import WorkerSession
from app.models.models import BackgroundJob

INDEX_LESSON = "index_lesson"          # key: lesson id
TRANSCRIBE_VIDEO = "transcribe_video"  # key: video id
STUDY_MATERIAL = "study_material"      # key: lesson id
CLASS_REMINDER = "class_reminder"      # key: live class id
ASSIGNMENT_REMINDER = "assignment_reminder"  # key: assignment id

LOST_AFTER = timedelta(minutes=2)  # a running job without a heartbeat for this long is taken over


class JobFailed(Exception):
    """Trying again will not help. The message is shown to the teacher."""


class RetryLater(Exception):
    """Not a failure, for example a rate limit. Finished steps are kept."""

    def __init__(self, seconds: float, message: str):
        super().__init__(message)
        self.seconds = seconds


class LostJob(Exception):
    """Another process took this job over, so this one must stop."""


_listeners: List[asyncio.Event] = []


def wake() -> None:
    for listener in _listeners:
        listener.set()


async def enqueue(db: AsyncSession, kind: str, key: Any, user_id: Any = None, run_at: Optional[datetime] = None) -> None:
    """The caller commits. Runs now, or at `run_at`. That also moves a job that is already waiting; one that is
    running is left alone."""
    now = utcnow()
    run_at = run_at or now
    row = insert(BackgroundJob).values(
        id=uuid.uuid4(), kind=kind, key=str(key), status="queued", payload={}, runAt=run_at, createdAt=now,
        userId=uuid.UUID(str(user_id)) if user_id else None)
    await db.execute(row.on_conflict_do_update(
        index_elements=["kind", "key"], index_where=text("status IN ('queued', 'running')"),
        set_={"runAt": run_at}, where=BackgroundJob.status == "queued"))
    event.listen(db.sync_session, "after_commit", lambda _: wake(), once=True)


async def latest(db: AsyncSession, keys: Iterable[Any]) -> Dict[tuple, BackgroundJob]:
    """The newest job for every (kind, key)."""
    rows = (await db.execute(
        select(BackgroundJob).where(BackgroundJob.key.in_([str(k) for k in keys]))
        .order_by(BackgroundJob.createdAt))).scalars()
    return {(job.kind, job.key): job for job in rows}


def describe(job: Optional[BackgroundJob]) -> Optional[Dict[str, Any]]:
    """What a screen shows about a job: queued, waiting (until resumesAt), running, failed. None: nothing to do."""
    if job is None or job.status == "done":
        return None
    waiting = job.status == "queued" and job.runAt > utcnow() + timedelta(seconds=1)
    return {
        "state": "waiting" if waiting else job.status,
        "progress": job.progress,
        "message": job.message,
        "resumesAt": to_iso(job.runAt) if waiting else None,
    }


# ---------- used by the worker ----------

async def claim(kinds: List[str], running: Iterable[uuid.UUID]) -> Optional[BackgroundJob]:
    """Take the next due job. Processes skip each other's rows, so no job is handed out twice.
    `running` are this process's own jobs: after a sleeping laptop wakes up, they only look abandoned."""
    now = utcnow()
    due = (select(BackgroundJob.id).where(
        BackgroundJob.kind.in_(kinds), BackgroundJob.id.not_in(list(running)),
        or_((BackgroundJob.status == "queued") & (BackgroundJob.runAt <= now),
            (BackgroundJob.status == "running") & (BackgroundJob.heartbeatAt < now - LOST_AFTER)))
        .order_by(BackgroundJob.runAt).limit(1).with_for_update(skip_locked=True).scalar_subquery())
    async with WorkerSession() as db:
        job = (await db.execute(
            update(BackgroundJob).where(BackgroundJob.id == due)
            .values(status="running", claimedBy=uuid.uuid4(), heartbeatAt=now, message=None,
                    attempts=BackgroundJob.attempts + 1)
            .returning(BackgroundJob).execution_options(synchronize_session=False))).scalar_one_or_none()
        await db.commit()
        return job


async def change(job: BackgroundJob, **values) -> None:
    """Write to a job this process has claimed."""
    async with WorkerSession() as db:
        changed = await db.execute(
            update(BackgroundJob).where(BackgroundJob.id == job.id, BackgroundJob.claimedBy == job.claimedBy)
            .values(**values).execution_options(synchronize_session=False))
        await db.commit()
    if not changed.rowcount:
        raise LostJob()


async def seconds_to_next(kinds: List[str]) -> Optional[float]:
    async with WorkerSession() as db:
        run_at = await db.scalar(select(BackgroundJob.runAt).where(
            BackgroundJob.kind.in_(kinds), BackgroundJob.status == "queued").order_by(BackgroundJob.runAt).limit(1))
    return max(0.0, (run_at - utcnow()).total_seconds()) if run_at else None
