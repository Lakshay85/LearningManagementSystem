from typing import Dict, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.settings_store import require_setting
from app.auth.dependencies import get_current_user
from app.clock import to_iso, utcnow
from app.courses.access import can_manage, is_enrolled, parse_id, require_course_manager, require_course_member
from app.database import get_db
from app.jobs import queue
from app.llm.providers import UsageTracker
from app.models.models import Course, CourseContent, VideoTranscript
from app.study import flashcards, lessons, material, practice

router = APIRouter(tags=["Study tools"])

AI_OFF = "AI study tools are turned off by the administrator"


class ReadIn(BaseModel):
    again: bool = False


class PublishIn(BaseModel):
    published: bool


class ReviewIn(BaseModel):
    knew: bool


class PracticeIn(BaseModel):
    focus: Literal["missed", "course"]


class PracticeAnswersIn(BaseModel):
    answers: Dict[str, str]


async def _lesson(db: AsyncSession, content_id: str) -> CourseContent:
    lesson = await db.get(CourseContent, parse_id(content_id, "Lesson"))
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return lesson


async def _managed_lesson(contentId: str, db: AsyncSession = Depends(get_db),
                          user: dict = Depends(get_current_user)) -> CourseContent:
    lesson = await _lesson(db, contentId)
    await require_course_manager(db, lesson.courseId, user)
    return lesson


async def _student(courseId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)) -> UUID:
    """The signed-in student, if enrolled in the course."""
    if not await is_enrolled(db, courseId, user["userId"]):
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    return UUID(user["userId"])


# ---------- teacher ----------

@router.get("/courses/{courseId}/ai-lessons")
async def ai_lessons(courseId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    course = await require_course_manager(db, courseId, user)
    return await lessons.overview(db, course.id)


@router.post("/courses/content/{contentId}/read", status_code=status.HTTP_202_ACCEPTED)
async def read_lesson(body: ReadIn, lesson: CourseContent = Depends(_managed_lesson),
                      db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    await lessons.read(db, lesson, user["userId"], body.again)
    await db.commit()
    return {"queued": True}


@router.post("/courses/content/{contentId}/study-material", status_code=status.HTTP_202_ACCEPTED)
async def make_material(lesson: CourseContent = Depends(_managed_lesson), db: AsyncSession = Depends(get_db),
                        user: dict = Depends(get_current_user)):
    await require_setting(db, "enableStudyAI", AI_OFF)
    await UsageTracker.check_quota(user["userId"], db)
    if not await material.lesson_lines(db, lesson):
        raise HTTPException(status_code=409, detail="The AI has to read this lesson first")
    await queue.enqueue(db, queue.STUDY_MATERIAL, lesson.id, user["userId"])
    await db.commit()
    return {"queued": True}


@router.put("/courses/content/{contentId}/study-material")
async def save_material(body: material.MaterialIn, lesson: CourseContent = Depends(_managed_lesson),
                        db: AsyncSession = Depends(get_db)):
    await material.update(db, await material.load_or_404(db, lesson.id), body)
    return material.shown(await material.load_or_404(db, lesson.id))


@router.put("/courses/content/{contentId}/study-material/published")
async def publish_material(body: PublishIn, lesson: CourseContent = Depends(_managed_lesson),
                           db: AsyncSession = Depends(get_db)):
    found = await material.load_or_404(db, lesson.id)
    found.publishedAt = (found.publishedAt or utcnow()) if body.published else None
    await db.commit()
    return material.shown(found)


# ---------- everyone in the course ----------

@router.get("/courses/content/{contentId}/study-material")
async def get_material(contentId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    """Null while there is nothing to show. Drafts are only for the teacher."""
    lesson = await _lesson(db, contentId)
    course = await require_course_member(db, lesson.courseId, user)
    found = await material.load(db, lesson.id)
    return material.shown(found) if found and (found.publishedAt or can_manage(course, user)) else None


@router.get("/courses/content/{contentId}/transcript")
async def get_transcript(contentId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    """Null until the transcript is complete."""
    lesson = await _lesson(db, contentId)
    await require_course_member(db, lesson.courseId, user)
    found = await db.get(VideoTranscript, lesson.videoId) if lesson.videoId else None
    if not found or not found.completedAt:
        return None
    return {"language": found.language, "segments": found.segments, "createdAt": to_iso(found.completedAt)}


# ---------- student ----------

@router.get("/courses/{courseId}/flashcards")
async def flashcard_lessons(courseId: str, db: AsyncSession = Depends(get_db), student_id: UUID = Depends(_student)):
    return await flashcards.by_lesson(db, UUID(courseId), student_id)


@router.get("/courses/{courseId}/flashcards/session")
async def flashcard_session(courseId: str, contentId: Optional[str] = None, db: AsyncSession = Depends(get_db),
                            student_id: UUID = Depends(_student)):
    return await flashcards.session(db, UUID(courseId), student_id, contentId)


@router.put("/flashcards/{cardId}/review")
async def review_flashcard(cardId: str, body: ReviewIn, db: AsyncSession = Depends(get_db),
                           user: dict = Depends(get_current_user)):
    return await flashcards.review(db, cardId, UUID(user["userId"]), body.knew)


@router.get("/courses/{courseId}/practice")
async def practice_overview(courseId: str, db: AsyncSession = Depends(get_db), student_id: UUID = Depends(_student)):
    return await practice.overview(db, UUID(courseId), student_id)


@router.post("/courses/{courseId}/practice", status_code=status.HTTP_201_CREATED)
async def create_practice(courseId: str, body: PracticeIn, db: AsyncSession = Depends(get_db),
                          student_id: UUID = Depends(_student)):
    await require_setting(db, "enableStudyAI", AI_OFF)
    return await practice.create(db, await db.get(Course, UUID(courseId)), str(student_id), body.focus)


@router.put("/practice/{setId}/answers")
async def answer_practice(setId: str, body: PracticeAnswersIn, db: AsyncSession = Depends(get_db),
                          user: dict = Depends(get_current_user)):
    return await practice.answer(db, setId, user["userId"], body.answers)
