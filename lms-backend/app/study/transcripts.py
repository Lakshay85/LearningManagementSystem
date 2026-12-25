"""Turning the speech in a video into a transcript with times.

The sound is sent to Groq in parts of ten minutes. Every finished part is saved, because Groq limits how much
sound it accepts per hour: a long lecture on the free plan pauses and goes on by itself later.
"""
import os
import shutil
from typing import Any, Callable, Dict, List
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.settings_store import get_setting
from app.clock import utcnow
from app.config import settings
from app.database import AsyncSessionLocal
from app.jobs import queue
from app.jobs.queue import JobFailed, RetryLater
from app.jobs.worker import Job
from app.llm import groq_calls
from app.media import audio
from app.models.enums import NotificationType
from app.models.models import BackgroundJob, Course, CourseContent, Video, VideoTranscript
from app.notifications.service import notification_service
from app.storage.fetch import FileGone, save_copy

PART_SECONDS = 585
OVERLAP_SECONDS = 15  # so that the sentence at the end of a part is heard completely


async def request(db: AsyncSession, video_id: Any, user_id: Any) -> None:
    """Have a video transcribed, unless that is switched off. The caller commits."""
    if settings.GROQ_API_KEY and await get_setting(db, "enableTranscripts"):
        await queue.enqueue(db, queue.TRANSCRIBE_VIDEO, video_id, user_id)


def _work_folder(job: Job) -> str:
    return os.path.join(settings.WORK_PATH, str(job.id))


def usable(segments: List[dict], offset: int, after: float) -> List[Dict[str, Any]]:
    """Lines of one part, with their time in the whole video. Leaves out what the part before already has, and
    the sentences the model makes up when it hears only silence."""
    lines = []
    for s in segments:
        words = (s.get("text") or "").strip()
        start, end = s["start"] + offset, s["end"] + offset
        # Measured: silence comes back as "you" (no speech 0.7, confidence -0.7) and noise as "."; clear speech
        # has 0.0 and -0.1 to -0.4
        if not any(c.isalnum() for c in words) or (s.get("no_speech_prob", 0) > 0.6 and s.get("avg_logprob", 0) < -0.5):
            continue
        if (start + end) / 2 <= after or s["start"] >= PART_SECONDS:  # the last one is in the next part
            continue
        lines.append({"start": round(max(start, after), 2), "end": round(end, 2), "text": words})
    return lines


async def transcribe_video(job: Job) -> None:
    video_id = UUID(job.key)
    async with AsyncSessionLocal() as db:
        video = await db.get(Video, video_id)
        if video:
            await db.execute(insert(VideoTranscript).values(
                videoId=video_id, createdAt=utcnow()).on_conflict_do_nothing())
            await db.commit()
        transcript = await db.get(VideoTranscript, video_id)
    if transcript and not transcript.completedAt:
        # Kept until the job is over, so that a pause or a restart does not fetch the video again
        os.makedirs(_work_folder(job), exist_ok=True)
        await _transcribe(job, video, transcript, _work_folder(job))
        await _tell(video_id, "Transcript ready",
                    lambda lesson: f'Students can now read along with "{lesson}", and the AI tutor knows what it says.')
    shutil.rmtree(_work_folder(job), ignore_errors=True)
    if transcript:
        async with AsyncSessionLocal() as db:
            for lesson_id in (await db.execute(
                    select(CourseContent.id).where(CourseContent.videoId == video_id))).scalars().all():
                await queue.enqueue(db, queue.INDEX_LESSON, lesson_id, job.user_id)
            await db.commit()


async def _transcribe(job: Job, video: Video, transcript: VideoTranscript, folder: str) -> None:
    sound = os.path.join(folder, "sound.flac")
    if not os.path.exists(sound):
        copy = os.path.join(folder, "video")
        try:
            await save_copy(video, copy)
        except FileGone:
            raise JobFailed("The video file could not be found.")
        await audio.extract(copy, sound)
        os.remove(copy)
    length = await audio.duration(sound)
    async with AsyncSessionLocal() as db:
        await db.execute(update(Video).where(Video.id == video.id).values(duration=round(length, 1)))
        await db.commit()

    segments, start, language = list(transcript.segments), transcript.transcribedUntil, transcript.language
    part = os.path.join(folder, "part.flac")
    while start < length:
        await audio.cut(sound, start, PART_SECONDS + OVERLAP_SECONDS, part)
        try:
            heard = await groq_calls.transcribe(part)
        except groq_calls.Busy as e:
            raise RetryLater(e.seconds, "Groq's limit for this hour is reached. The transcript goes on by itself.")
        except groq_calls.Refused as e:
            raise JobFailed(str(e))
        segments += usable(heard["segments"], start, segments[-1]["end"] if segments else -1)
        language = language or heard["language"]
        start += PART_SECONDS
        await job.save(progress=min(99, int(start * 100 / length)))  # stops here if another process took over
        await _save(video.id, segments=segments, transcribedUntil=start, language=language)
    if not segments:
        raise JobFailed("No speech was found in this video.")
    await _save(video.id, completedAt=utcnow())


async def _save(video_id: UUID, **values) -> None:
    async with AsyncSessionLocal() as db:
        await db.execute(update(VideoTranscript).where(VideoTranscript.videoId == video_id).values(**values))
        await db.commit()


async def failed(job: Job, message: str) -> None:
    shutil.rmtree(_work_folder(job), ignore_errors=True)
    await _tell(UUID(job.key), "Transcript not possible", lambda lesson: f'"{lesson}": {message}')


async def _tell(video_id: UUID, title: str, message: Callable[[str], str]) -> None:
    """Tell the teachers whose courses use this video."""
    async with AsyncSessionLocal() as db:
        rows = (await db.execute(
            select(Course.id, Course.instructorId, CourseContent.title).join(Course, Course.id == CourseContent.courseId)
            .where(CourseContent.videoId == video_id))).all()
    for course_id, teacher_id, lesson in rows:
        notification_service.tell_later([teacher_id], NotificationType.VIDEO_PROCESSED, title, message(lesson), course_id)


async def tidy() -> None:
    """Remove the working files of jobs that no longer exist, after a crash."""
    if not os.path.isdir(settings.WORK_PATH):
        return
    async with AsyncSessionLocal() as db:
        active = {str(i) for i in (await db.execute(select(BackgroundJob.id).where(
            BackgroundJob.status.in_(["queued", "running"])))).scalars()}
    for name in os.listdir(settings.WORK_PATH):
        if name not in active:
            shutil.rmtree(os.path.join(settings.WORK_PATH, name), ignore_errors=True)
