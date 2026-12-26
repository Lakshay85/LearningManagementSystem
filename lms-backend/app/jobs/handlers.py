"""Every kind of background work, and the worker that does it."""
from app.assignments import service as assignments
from app.jobs import queue
from app.jobs.worker import Handler, Worker
from app.live import service as live
from app.rag.lessons import index_lesson
from app.study import transcripts
from app.study.material import make_material

worker = Worker({
    queue.INDEX_LESSON: Handler(index_lesson, lane="reading"),
    queue.TRANSCRIBE_VIDEO: Handler(transcripts.transcribe_video, lane="transcripts", failed=transcripts.failed),
    queue.STUDY_MATERIAL: Handler(make_material, lane="study"),
    queue.CLASS_REMINDER: Handler(live.remind, lane="reminders"),
    queue.ASSIGNMENT_REMINDER: Handler(assignments.remind, lane="reminders"),
})


async def start_worker() -> None:
    await transcripts.tidy()
    await worker.start()
