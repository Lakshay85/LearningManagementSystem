"""Studying flashcards with growing pauses: a card that was known comes back after 1, 3, 7, 14, 30 and 60 days,
one that was not known right away."""
from datetime import timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import to_iso, utcnow
from app.courses.access import is_enrolled, parse_id
from app.models.models import CourseContent, CourseSection, Flashcard, FlashcardReview, LessonSummary
from app.progress.service import add_activity

PAUSE_DAYS = [0, 1, 3, 7, 14, 30, 60]
SESSION_SIZE = 20
SECONDS_PER_CARD = (5, 60)  # learning time counted for one card, at least and at most


def _cards(student_id: UUID, *columns):
    """Published cards, with this student's review of each."""
    return (select(*columns).select_from(Flashcard)
            .join(LessonSummary, and_(LessonSummary.contentId == Flashcard.contentId,
                                      LessonSummary.publishedAt.is_not(None)))
            .join(CourseContent, CourseContent.id == Flashcard.contentId)
            .outerjoin(FlashcardReview, and_(FlashcardReview.cardId == Flashcard.id,
                                             FlashcardReview.studentId == student_id)))


def _is_due():
    return or_(FlashcardReview.dueAt.is_(None), FlashcardReview.dueAt <= utcnow())


async def by_lesson(db: AsyncSession, course_id: UUID, student_id: UUID) -> List[Dict[str, Any]]:
    rows = await db.execute(
        _cards(student_id, CourseContent.id, CourseContent.title, func.count().label("cards"),
               func.count().filter(_is_due()).label("due"), func.min(FlashcardReview.dueAt).label("next"))
        .join(CourseSection, CourseSection.id == CourseContent.sectionId)
        .where(LessonSummary.courseId == course_id)
        .group_by(CourseContent.id, CourseSection.order).order_by(CourseSection.order, CourseContent.order))
    return [{"contentId": str(r.id), "title": r.title, "cards": r.cards, "due": r.due,
             "nextAt": None if r.due else to_iso(r.next)} for r in rows]


async def session(db: AsyncSession, course_id: UUID, student_id: UUID, content_id: Optional[str]) -> List[Dict[str, Any]]:
    """The cards to study now: those that are due first, then new ones in course order."""
    query = (_cards(student_id, Flashcard, CourseContent.title, FlashcardReview.box)
             .join(CourseSection, CourseSection.id == CourseContent.sectionId)
             .where(LessonSummary.courseId == course_id, _is_due())
             .order_by(FlashcardReview.dueAt.asc().nulls_last(), CourseSection.order, CourseContent.order, Flashcard.order)
             .limit(SESSION_SIZE))
    if content_id:
        query = query.where(Flashcard.contentId == parse_id(content_id, "Lesson"))
    return [{"id": str(card.id), "front": card.front, "back": card.back, "contentId": str(card.contentId),
             "lessonTitle": title, "isNew": box is None} for card, title, box in await db.execute(query)]


async def review(db: AsyncSession, card_id: str, student_id: UUID, knew: bool) -> Dict[str, Any]:
    row = (await db.execute(_cards(student_id, Flashcard.id, LessonSummary.courseId, FlashcardReview).where(
        Flashcard.id == parse_id(card_id, "Card")))).first()
    if not row or not await is_enrolled(db, row.courseId, student_id):
        raise HTTPException(status_code=404, detail="Card not found")
    now, last = utcnow(), row.FlashcardReview
    if last and knew and last.dueAt > now:  # sent twice: one answer moves the card only once
        return {"dueAt": to_iso(last.dueAt)}
    box = min((last.box if last else 0) + 1, len(PAUSE_DAYS) - 1) if knew else 0
    values = {"box": box, "reviewedAt": now, "dueAt": now + timedelta(days=PAUSE_DAYS[box])}
    previous = await db.scalar(select(func.max(FlashcardReview.reviewedAt)).where(FlashcardReview.studentId == student_id))
    await db.execute(insert(FlashcardReview).values(studentId=student_id, cardId=row.id, **values)
                     .on_conflict_do_update(index_elements=["studentId", "cardId"], set_=values))
    least, most = SECONDS_PER_CARD
    passed = int((now - previous).total_seconds()) if previous else least
    await add_activity(db, student_id, row.courseId, seconds=max(least, passed) if passed <= most else least)
    await db.commit()
    return {"dueAt": to_iso(values["dueAt"])}
