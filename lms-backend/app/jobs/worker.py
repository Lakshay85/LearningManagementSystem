"""Runs background jobs, inside the web server or on its own with `python -m app.worker`."""
import asyncio
import traceback
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, Awaitable, Callable, Dict, List, Optional
from uuid import UUID

from sqlalchemy import delete

from app.clock import utcnow
from app.config import settings
from app.database import WorkerSession
from app.jobs import queue
from app.jobs.queue import JobFailed, LostJob, RetryLater
from app.models.models import BackgroundJob

RETRY_AFTER = [30, 120, 600]  # seconds; after that many retries the job has failed
GIVE_UP_AFTER = timedelta(days=3)  # for jobs that keep being told to wait
HEARTBEAT_SECONDS = 30
KEEP_FINISHED = timedelta(days=30)
UNEXPECTED = "Something went wrong while preparing this lesson."


class Job:
    """What a handler gets to work with."""

    def __init__(self, row: BackgroundJob):
        self._row = row
        self.id: UUID = row.id
        self.key: str = row.key
        self.user_id: Optional[UUID] = row.userId
        self.payload: Dict[str, Any] = dict(row.payload)

    async def save(self, progress: Optional[int] = None, **steps) -> None:
        """Keep finished steps, so that a retry continues from here."""
        self.payload.update(steps)
        values = {"payload": self.payload} if steps else {}
        if progress is not None:
            values["progress"] = progress
        await queue.change(self._row, heartbeatAt=utcnow(), **values)


@dataclass
class Handler:
    run: Callable[[Job], Awaitable[None]]
    lane: str  # lanes run side by side, one job at a time in each
    failed: Optional[Callable[[Job, str], Awaitable[None]]] = None


class Worker:
    def __init__(self, handlers: Dict[str, Handler]):
        self.handlers = handlers
        self._running: set = set()
        self._tasks: List[asyncio.Task] = []

    async def start(self) -> None:
        async with WorkerSession() as db:
            await db.execute(delete(BackgroundJob).where(BackgroundJob.finishedAt < utcnow() - KEEP_FINISHED))
            await db.commit()
        for lane in sorted({h.lane for h in self.handlers.values()}):
            self._tasks.append(asyncio.create_task(self._loop([k for k, h in self.handlers.items() if h.lane == lane])))
        print(f"[Worker] Started ({', '.join(self.handlers)})")

    async def stop(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()

    async def _loop(self, kinds: List[str]) -> None:
        listener = asyncio.Event()
        queue._listeners.append(listener)
        try:
            while True:
                listener.clear()
                try:
                    if await self.run_next(kinds):
                        continue
                    wait = await queue.seconds_to_next(kinds)
                except Exception as e:  # the database may be restarting
                    print(f"[Worker] Cannot reach the queue: {type(e).__name__}: {e}")
                    wait = None
                pause = min(settings.WORKER_POLL_SECONDS, settings.WORKER_POLL_SECONDS if wait is None else wait + 0.1)
                try:
                    await asyncio.wait_for(listener.wait(), pause)
                except asyncio.TimeoutError:
                    pass
        finally:
            queue._listeners.remove(listener)

    async def run_next(self, kinds: Optional[List[str]] = None) -> bool:
        """Run one job if any is due."""
        row = await queue.claim(kinds or list(self.handlers), self._running)
        if not row:
            return False
        self._running.add(row.id)
        heartbeat = asyncio.create_task(self._heartbeat(row))
        try:
            await self._run(row)
        except LostJob:
            print(f"[Worker] {row.kind} {row.key} was taken over by another process")
        finally:
            heartbeat.cancel()
            self._running.discard(row.id)
        return True

    @staticmethod
    async def _heartbeat(row: BackgroundJob) -> None:
        while True:
            await asyncio.sleep(HEARTBEAT_SECONDS)
            try:
                await queue.change(row, heartbeatAt=utcnow())
            except LostJob:
                return
            except Exception:
                pass  # tried again at the next beat

    async def _run(self, row: BackgroundJob) -> None:
        handler, job, now = self.handlers[row.kind], Job(row), utcnow
        try:
            if row.attempts > len(RETRY_AFTER) + 1:  # it kept taking the whole process down
                raise JobFailed(UNEXPECTED)
            await handler.run(job)
            await queue.change(row, status="done", progress=100, message=None, payload={}, finishedAt=now())
        except asyncio.CancelledError:  # the server is stopping
            await queue.change(row, status="queued", runAt=now(), attempts=row.attempts - 1)
            raise
        except LostJob:
            raise
        except RetryLater as e:
            if now() - row.createdAt > GIVE_UP_AFTER:
                await self._fail(row, job, handler, str(e))
            else:
                await queue.change(row, status="queued", runAt=now() + timedelta(seconds=e.seconds), message=str(e),
                                   attempts=row.attempts - 1)
        except JobFailed as e:
            await self._fail(row, job, handler, str(e))
        except Exception:
            print(f"[Worker] {row.kind} {row.key} failed (attempt {row.attempts}):\n{traceback.format_exc()}")
            if row.attempts > len(RETRY_AFTER):
                await self._fail(row, job, handler, UNEXPECTED)
            else:
                await queue.change(row, status="queued", runAt=now() + timedelta(seconds=RETRY_AFTER[row.attempts - 1]),
                                   message=f"{UNEXPECTED} It is tried again.")

    @staticmethod
    async def _fail(row: BackgroundJob, job: Job, handler: Handler, message: str) -> None:
        await queue.change(row, status="failed", message=message, finishedAt=utcnow())
        if handler.failed:
            try:
                await handler.failed(job, message)
            except Exception as e:
                print(f"[Worker] Could not report a failure: {type(e).__name__}: {e}")
