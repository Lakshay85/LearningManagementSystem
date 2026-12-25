"""What the teacher sees: for every lesson, whether the AI has read it and whether study material exists."""
from typing import Any, Dict, List
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.settings_store import require_setting
from app.config import settings
from app.jobs import queue
from app.models.enums import ContentType
from app.models.models import CourseContent, CourseSection, Flashcard, LessonSummary, Video, VideoTranscript

READABLE = [ContentType.VIDEO.value, ContentType.DOCUMENT.value, ContentType.TEXT.value]


async def _indexed(db: AsyncSession, course_id: UUID) -> set:
    rows = await db.execute(text(
        "SELECT DISTINCT metadata->>'lmsContentId', metadata->>'lmsDocumentId' FROM rag_documents "
        "WHERE metadata->>'courseId' = :course"), {"course": str(course_id)})
    return {value for row in rows for value in row if value}


async def overview(db: AsyncSession, course_id: UUID) -> List[Dict[str, Any]]:
    rows = (await db.execute(
        select(CourseContent, CourseSection.title.label("section"), Video.duration,
               VideoTranscript.completedAt.label("transcribed"), LessonSummary)
        .join(CourseSection, CourseSection.id == CourseContent.sectionId)
        .outerjoin(Video, Video.id == CourseContent.videoId)
        .outerjoin(VideoTranscript, VideoTranscript.videoId == CourseContent.videoId)
        .outerjoin(LessonSummary, LessonSummary.contentId == CourseContent.id)
        .where(CourseContent.courseId == course_id, CourseContent.contentType.in_(READABLE))
        .order_by(CourseSection.order, CourseContent.order))).all()
    cards = dict((await db.execute(
        select(Flashcard.contentId, func.count()).join(LessonSummary, LessonSummary.contentId == Flashcard.contentId)
        .where(LessonSummary.courseId == course_id).group_by(Flashcard.contentId))).all())
    jobs = await queue.latest(db, [r.CourseContent.id for r in rows]
                              + [r.CourseContent.videoId for r in rows if r.CourseContent.videoId])
    indexed = await _indexed(db, course_id)

    result = []
    for r in rows:
        lesson = r.CourseContent
        is_video = lesson.contentType == ContentType.VIDEO.value
        has_file = is_video and lesson.videoId or lesson.documentId or lesson.contentType == ContentType.TEXT.value
        reading = None
        if is_video and not r.transcribed:
            reading = queue.describe(jobs.get((queue.TRANSCRIBE_VIDEO, str(lesson.videoId))))
        reading = reading or queue.describe(jobs.get((queue.INDEX_LESSON, str(lesson.id))))
        ready = bool(r.transcribed) if is_video else str(lesson.id) in indexed or str(lesson.documentId) in indexed
        material = r.LessonSummary
        result.append({
            "contentId": str(lesson.id), "title": lesson.title, "section": r.section, "type": lesson.contentType,
            "videoId": str(lesson.videoId) if lesson.videoId else None,
            "durationSeconds": float(r.duration) if r.duration is not None else None,
            "canRead": bool(has_file),
            "isRead": ready,  # the text is there; "reading" is what happens to it right now, or why it failed
            "reading": reading,
            "making": queue.describe(jobs.get((queue.STUDY_MATERIAL, str(lesson.id)))),
            "material": {"cards": cards.get(lesson.id, 0), "isPublished": material.publishedAt is not None}
            if material else None,
        })
    return result


async def read(db: AsyncSession, lesson: CourseContent, user_id: str, again: bool) -> None:
    """Have the AI read a lesson, or read it once more. The caller commits."""
    if lesson.contentType == ContentType.VIDEO.value and lesson.videoId:
        transcript = await db.get(VideoTranscript, lesson.videoId)
        if not transcript or not transcript.completedAt or again:
            await require_setting(db, "enableTranscripts", "Transcripts are turned off by the administrator")
            if not settings.GROQ_API_KEY:
                raise HTTPException(status_code=409, detail="The server has no Groq key, which transcripts need")
            if again:
                await db.execute(delete(VideoTranscript).where(
                    VideoTranscript.videoId == lesson.videoId, VideoTranscript.completedAt.is_not(None)))
            await queue.enqueue(db, queue.TRANSCRIBE_VIDEO, lesson.videoId, user_id)
            return
    elif lesson.contentType not in READABLE or (lesson.contentType != ContentType.TEXT.value and not lesson.documentId):
        raise HTTPException(status_code=409, detail="There is nothing to read in this lesson")
    await queue.enqueue(db, queue.INDEX_LESSON, lesson.id, user_id)
