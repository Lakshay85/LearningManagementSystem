"""The background queue: nothing is lost, nothing runs twice, and failures end in words for the teacher."""
import asyncio
from datetime import timedelta

import pytest
from sqlalchemy import select, update

from app.clock import utcnow
from app.jobs import queue
from app.jobs.queue import JobFailed, RetryLater, describe, enqueue
from app.jobs.worker import Handler, Worker
from app.models.models import BackgroundJob


@pytest.fixture
def jobs(pg_session):
    class Jobs:
        ran, reported, then = [], [], None

        def __init__(self):
            async def run(job):
                self.ran.append((job.key, dict(job.payload)))
                if self.then:
                    await self.then(job)

            async def failed(job, message):
                self.reported.append(message)

            self.ran, self.reported = [], []
            self.worker = Worker({"test": Handler(run, lane="a", failed=failed), "other": Handler(run, lane="b")})

        async def add(self, key="k", kind="test"):
            async with pg_session() as db:
                await enqueue(db, kind, key)
                await db.commit()

        async def rows(self):
            async with pg_session() as db:
                return (await db.execute(select(BackgroundJob).order_by(BackgroundJob.createdAt))).scalars().all()

        async def set(self, **values):
            async with pg_session() as db:
                await db.execute(update(BackgroundJob).values(**values))
                await db.commit()
    return Jobs()


async def test_a_job_runs_once(jobs):
    await jobs.add()
    await jobs.add()  # already waiting
    assert await jobs.worker.run_next() and not await jobs.worker.run_next()
    assert jobs.ran == [("k", {})]
    (job,) = await jobs.rows()
    assert (job.status, job.progress) == ("done", 100) and describe(job) is None
    await jobs.add()  # done earlier, so this is new work
    assert await jobs.worker.run_next()


async def test_two_workers_never_share_a_job(jobs):
    for i in range(6):
        await jobs.add(f"k{i}")
    other = Worker(jobs.worker.handlers)
    done = await asyncio.gather(*[w.run_next() for w in (jobs.worker, other) for _ in range(3)])
    assert all(done) and sorted(k for k, _ in jobs.ran) == [f"k{i}" for i in range(6)]


async def test_waiting_keeps_the_finished_steps_and_is_not_a_failure(jobs):
    async def then(job):
        if "step" not in job.payload:
            await job.save(progress=40, step=1)
        raise RetryLater(600, "Busy")
    jobs.then = then
    await jobs.add()
    for _ in range(6):  # more often than a failing job may be tried
        assert await jobs.worker.run_next() and not await jobs.worker.run_next()
        shown = describe((await jobs.rows())[0])
        assert (shown["state"], shown["progress"], shown["message"]) == ("waiting", 40, "Busy") and shown["resumesAt"]
        await jobs.set(runAt=utcnow())
    assert jobs.ran[-1] == ("k", {"step": 1}) and jobs.reported == []
    await jobs.set(createdAt=utcnow() - timedelta(days=4))  # but not forever
    await jobs.worker.run_next()
    assert describe((await jobs.rows())[0])["state"] == "failed" and jobs.reported == ["Busy"]


async def test_errors_are_retried_and_then_reported_without_internals(jobs, capsys):
    async def then(job):
        raise RuntimeError("password=hunter2")
    jobs.then = then
    await jobs.add()
    for attempt in range(1, 5):
        assert await jobs.worker.run_next()
        (job,) = await jobs.rows()
        assert (job.attempts, job.status) == (attempt, "failed" if attempt == 4 else "queued")
        assert "hunter2" not in job.message
        await jobs.set(runAt=utcnow())
    assert not await jobs.worker.run_next()
    assert len(jobs.reported) == 1 and "hunter2" in capsys.readouterr().out


async def test_a_known_problem_is_not_retried(jobs):
    async def then(job):
        raise JobFailed("This video has no sound.")
    jobs.then = then
    await jobs.add()
    await jobs.worker.run_next()
    assert describe((await jobs.rows())[0]) == {
        "state": "failed", "progress": 0, "message": "This video has no sound.", "resumesAt": None}


async def test_work_of_a_dead_process_is_taken_over(jobs):
    await jobs.add()
    lost = await queue.claim(["test"], [])
    assert not await jobs.worker.run_next()  # its heartbeat is recent
    await jobs.set(heartbeatAt=utcnow() - timedelta(minutes=5))
    assert await queue.claim(["test"], [lost.id]) is None  # the same process, after the laptop slept
    assert await jobs.worker.run_next()
    with pytest.raises(queue.LostJob):  # the old owner comes back and must not write any more
        await queue.change(lost, progress=5)
    assert (await jobs.rows())[0].status == "done"


async def test_a_job_that_kills_the_process_ends(jobs):
    await jobs.add()
    await jobs.set(attempts=4, status="running", heartbeatAt=utcnow() - timedelta(minutes=5))
    assert await jobs.worker.run_next()
    assert jobs.ran == [] and (await jobs.rows())[0].status == "failed"


async def test_running_worker_starts_new_work_at_once_and_stops_cleanly(jobs):
    started = asyncio.Event()

    async def then(job):
        started.set()
        await asyncio.sleep(60)
    jobs.then = then
    await jobs.worker.start()
    await asyncio.sleep(0.3)  # idle now; it would look again in 15 seconds
    await jobs.add()
    await asyncio.wait_for(started.wait(), 3)
    await jobs.worker.stop()
    (job,) = await jobs.rows()
    assert (job.status, job.attempts) == ("queued", 0)  # continues after the restart
