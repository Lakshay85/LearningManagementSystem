"""Every kind of background work, and the worker that does it."""
from app.jobs import queue
from app.jobs.worker import Handler, Worker
from app.rag.lessons import index_lesson
from app.study import transcripts
from app.study.material import make_material

worker = Worker({
    queue.INDEX_LESSON: Handler(index_lesson, lane="reading"),
    queue.TRANSCRIBE_VIDEO: Handler(transcripts.transcribe_video, lane="transcripts", failed=transcripts.failed),
    queue.STUDY_MATERIAL: Handler(make_material, lane="study"),
})


async def start_worker() -> None:
    await transcripts.tidy()
    await worker.start()
