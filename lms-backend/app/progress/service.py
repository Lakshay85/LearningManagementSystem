"""Learning progress. The browser reports what a student viewed; completion, percentages and time are
worked out here, so a page cannot simply claim that a course is finished.

A course is made of its lessons (videos, documents, text), its published quizzes and its published assignments.
A lesson is done when the student marks it or watches 90% of the video; a quiz when it is submitted; an
assignment when it is handed in, until the teacher returns it for changes. An assignment that closed before the
student joined does not count for them.
"""
import uuid
from datetime import date, timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import to_iso, utcnow
from app.certificates import service as certificates
from app.courses.access import ENROLLED_STATUSES, is_enrolled, parse_id
from app.live.service import next_classes
from app.models.enums import ContentType, EnrollmentStatus, QuizStatus
from app.models.models import (
    Assignment, AssignmentSubmission, Certificate, ContentProgress, Course, CourseContent, CourseEnrollment, CourseSection, Flashcard,
    FlashcardReview, LearningActivity, LessonSummary,
    Quiz, QuizSubmission, Video,
)

MAX_REPORT_SECONDS = 60  # players report every 15 seconds; anything longer is not believable
REPORT_SLACK_SECONDS = 5
VIDEO_DONE_AT = 0.9
ENGAGEMENT_DAYS = 30

# A video or document lesson whose file was removed cannot be finished, so it does not count
COUNTS_AS_LESSON = or_(
    and_(CourseContent.contentType == ContentType.VIDEO.value, CourseContent.videoId.is_not(None)),
    and_(CourseContent.contentType == ContentType.DOCUMENT.value, CourseContent.documentId.is_not(None)),
    CourseContent.contentType == ContentType.TEXT.value,
)


async def add_activity(db: AsyncSession, student_id: UUID, course_id: UUID, seconds: int = 0, items: int = 0) -> None:
    if seconds <= 0 and items <= 0:
        return
    row = insert(LearningActivity).values(
        id=uuid.uuid4(), studentId=student_id, courseId=course_id, day=date.today(),
        seconds=seconds, itemsCompleted=items)
    await db.execute(row.on_conflict_do_update(
        constraint="uq_learning_activity_student_course_day",
        set_={"seconds": LearningActivity.seconds + row.excluded.seconds,
              "itemsCompleted": LearningActivity.itemsCompleted + row.excluded.itemsCompleted}))


async def _course_items(db: AsyncSession, enrollment: CourseEnrollment) -> Dict[str, Any]:
    course_id, student_id = enrollment.courseId, enrollment.studentId
    lessons = set((await db.execute(select(CourseContent.id).where(
        CourseContent.courseId == course_id, COUNTS_AS_LESSON))).scalars())
    quizzes = set((await db.execute(select(Quiz.id).where(
        Quiz.courseId == course_id, Quiz.status == QuizStatus.PUBLISHED.value))).scalars())
    viewed = (await db.execute(select(ContentProgress).where(
        ContentProgress.courseId == course_id, ContentProgress.studentId == student_id
    ).order_by(ContentProgress.lastViewedAt.desc().nulls_last()))).scalars().all()
    submitted = set((await db.execute(
        select(QuizSubmission.quizId).join(Quiz, Quiz.id == QuizSubmission.quizId)
        .where(Quiz.courseId == course_id, QuizSubmission.studentId == student_id))).scalars())
    assignments = set((await db.execute(select(Assignment.id).where(
        Assignment.courseId == course_id, Assignment.publishedAt.is_not(None),
        or_(Assignment.allowLate, Assignment.dueAt.is_(None), Assignment.dueAt > enrollment.enrolledAt)))).scalars())
    handed_in = set((await db.execute(select(AssignmentSubmission.assignmentId).where(
        AssignmentSubmission.studentId == student_id, AssignmentSubmission.assignmentId.in_(assignments),
        AssignmentSubmission.status != "returned"))).scalars())
    done = {p.contentId for p in viewed if p.completedAt} & lessons
    return {
        "viewed": viewed, "submitted": submitted,
        "total": len(lessons) + len(quizzes) + len(assignments),
        "done": len(done) + len(submitted & quizzes) + len(handed_in),
        "quizzes_left": len(quizzes - submitted), "assignments_left": len(assignments - handed_in),
    }


async def refresh_course(db: AsyncSession, course_id: UUID, student_id: UUID) -> tuple:
    """Recalculate the stored percentage, and issue the certificate once it is earned.
    Finishing is permanent: later lessons do not undo it."""
    enrollment = (await db.execute(
        select(CourseEnrollment).where(and_(
            CourseEnrollment.courseId == course_id, CourseEnrollment.studentId == student_id,
            CourseEnrollment.status.in_(ENROLLED_STATUSES)))
        .with_for_update().execution_options(populate_existing=True)
    )).scalar_one_or_none()
    if not enrollment:
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    items = await _course_items(db, enrollment)
    if enrollment.status != EnrollmentStatus.COMPLETED.value:
        enrollment.progress = round(items["done"] * 100 / items["total"], 2) if items["total"] else 0
        if items["total"] and items["done"] == items["total"]:
            enrollment.status = EnrollmentStatus.COMPLETED.value
            enrollment.completedAt = enrollment.completedAt or utcnow()
            await db.flush()
    items["certificate"] = None
    if enrollment.status == EnrollmentStatus.COMPLETED.value:
        items["certificate"] = await certificates.for_finished_course(db, course_id, student_id)
    return enrollment, items


def _course_state(enrollment: CourseEnrollment, items: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "courseId": str(enrollment.courseId),
        "progress": float(enrollment.progress or 0),
        "status": enrollment.status,
        "completedAt": to_iso(enrollment.completedAt),
        "completedItems": items["done"],
        "totalItems": items["total"],
        "quizzesLeft": items["quizzes_left"],
        "assignmentsLeft": items["assignments_left"],
        "lessons": {str(p.contentId): {"positionSeconds": p.positionSeconds, "completed": p.completedAt is not None}
                    for p in items["viewed"]},
        "completedQuizIds": sorted(str(q) for q in items["submitted"]),
        "certificateCode": (items["certificate"] or {}).get("code"),
        "quizzesToPass": (items["certificate"] or {}).get("quizzesToPass", []),
        "lastContentId": next((str(p.contentId) for p in items["viewed"] if p.lastViewedAt), None),
    }


async def get_course_progress(db: AsyncSession, course_id: str, user_id: str) -> Dict[str, Any]:
    enrollment, items = await refresh_course(db, parse_id(course_id), parse_id(user_id, "User"))
    state = _course_state(enrollment, items)
    await db.commit()
    return state


async def report_lesson(db: AsyncSession, content_id: str, user_id: str, *, position: Optional[int] = None,
                        duration: Optional[int] = None, learned: int = 0, completed: bool = False) -> Dict[str, Any]:
    student_id = parse_id(user_id, "User")
    content = await db.get(CourseContent, parse_id(content_id, "Lesson"))
    if not content:
        raise HTTPException(status_code=404, detail="Lesson not found")
    if not await is_enrolled(db, content.courseId, student_id):
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    if content.contentType == ContentType.QUIZ.value:
        raise HTTPException(status_code=400, detail="A quiz is completed by submitting it")

    await db.execute(insert(ContentProgress).values(
        id=uuid.uuid4(), studentId=student_id, courseId=content.courseId, contentId=content.id
    ).on_conflict_do_nothing(constraint="uq_content_progress_student_content"))
    row = (await db.execute(select(ContentProgress).where(
        ContentProgress.studentId == student_id, ContentProgress.contentId == content.id
    ).with_for_update().execution_options(populate_existing=True))).scalar_one()

    now = utcnow()
    # Never credit more time than has passed since the last report
    passed = int((now - row.lastViewedAt).total_seconds()) + REPORT_SLACK_SECONDS if row.lastViewedAt else 0
    learned = max(0, min(learned, MAX_REPORT_SECONDS, passed))
    row.learnedSeconds += learned
    row.lastViewedAt = now
    if position is not None:
        row.positionSeconds = position

    if content.videoId and position is not None:
        video = await db.get(Video, content.videoId)
        length = float(video.duration) if video and video.duration else duration
        completed = completed or bool(length and position >= length * VIDEO_DONE_AT)
    newly_completed = completed and row.completedAt is None
    if newly_completed:
        row.completedAt = now

    await add_activity(db, student_id, content.courseId, seconds=learned, items=int(newly_completed))
    await db.flush()
    enrollment, items = await refresh_course(db, content.courseId, student_id)
    enrollment.lastAccessedAt = now
    state = _course_state(enrollment, items)
    await db.commit()
    return state


async def record_quiz_submission(db: AsyncSession, course_id: UUID, student_id: UUID) -> None:
    """The caller commits."""
    await add_activity(db, student_id, course_id, items=1)
    if await is_enrolled(db, course_id, student_id):  # an expired attempt may be closed after a refund
        await refresh_course(db, course_id, student_id)


async def record_work(db: AsyncSession, course_id: UUID, student_id: UUID, *, counts: bool) -> None:
    """An assignment was handed in, returned or graded. The caller commits."""
    if counts:
        await add_activity(db, student_id, course_id, items=1)
    if await is_enrolled(db, course_id, student_id):
        await refresh_course(db, course_id, student_id)


async def _due_soon(db: AsyncSession, student_id: UUID) -> List[Dict[str, Any]]:
    """Assignments still to hand in: returned ones first, then by due date."""
    rows = (await db.execute(
        select(Assignment, Course.title, AssignmentSubmission.status)
        .join(Course, Course.id == Assignment.courseId)
        .join(CourseEnrollment, and_(CourseEnrollment.courseId == Assignment.courseId,
                                     CourseEnrollment.studentId == student_id,
                                     CourseEnrollment.status.in_(ENROLLED_STATUSES)))
        .outerjoin(AssignmentSubmission, and_(AssignmentSubmission.assignmentId == Assignment.id,
                                              AssignmentSubmission.studentId == student_id))
        .where(Assignment.publishedAt.is_not(None),
               or_(AssignmentSubmission.status == "returned",
                   and_(AssignmentSubmission.id.is_(None),
                        or_(Assignment.allowLate, Assignment.dueAt.is_(None), Assignment.dueAt > utcnow()))))
        .order_by(AssignmentSubmission.status.nulls_last(), Assignment.dueAt.asc().nulls_last(), Assignment.publishedAt)
        .limit(5))).all()
    return [{"id": str(a.id), "title": a.title, "courseId": str(a.courseId), "courseTitle": title,
             "dueAt": to_iso(a.dueAt), "isPastDue": bool(a.dueAt and a.dueAt < utcnow()),
             "isReturned": status == "returned"} for a, title, status in rows]


async def _cards_due(db: AsyncSession, student_id: UUID) -> List[Dict[str, Any]]:
    """For the dashboard: cards the student has started with that are due again. New ones are not a duty."""
    rows = await db.execute(
        select(Course.id, Course.title, func.count().label("due")).select_from(FlashcardReview)
        .join(Flashcard, Flashcard.id == FlashcardReview.cardId)
        .join(LessonSummary, LessonSummary.contentId == Flashcard.contentId)
        .join(Course, Course.id == LessonSummary.courseId)
        .join(CourseEnrollment, and_(CourseEnrollment.courseId == Course.id, CourseEnrollment.studentId == student_id,
                                     CourseEnrollment.status.in_(ENROLLED_STATUSES)))
        .where(FlashcardReview.studentId == student_id, FlashcardReview.dueAt <= utcnow(),
               LessonSummary.publishedAt.is_not(None))
        .group_by(Course.id).order_by(func.count().desc()))
    return [{"courseId": str(r.id), "courseTitle": r.title, "due": r.due} for r in rows]


def _streak(days: List[date], today: date) -> int:
    """Days in a row up to today. Not having studied yet today does not break it."""
    studied = set(days)
    day = today if today in studied else today - timedelta(days=1)
    count = 0
    while day in studied:
        count += 1
        day -= timedelta(days=1)
    return count


async def _next_lesson(db: AsyncSession, course_id: UUID, student_id: UUID) -> Optional[Dict[str, Any]]:
    """The unfinished lesson opened most recently, or else the first unfinished one in course order."""
    row = (await db.execute(
        select(CourseContent.id, CourseContent.title, CourseContent.contentType, ContentProgress.positionSeconds)
        .join(CourseSection, CourseSection.id == CourseContent.sectionId)
        .outerjoin(ContentProgress, and_(
            ContentProgress.contentId == CourseContent.id, ContentProgress.studentId == student_id))
        .where(CourseContent.courseId == course_id, COUNTS_AS_LESSON, ContentProgress.completedAt.is_(None))
        .order_by(ContentProgress.lastViewedAt.desc().nulls_last(), CourseSection.order, CourseContent.order)
        .limit(1))).first()
    return {"contentId": str(row.id), "title": row.title, "contentType": row.contentType,
            "positionSeconds": row.positionSeconds or 0} if row else None


async def student_dashboard(db: AsyncSession, user_id: str) -> Dict[str, Any]:
    student_id, today = parse_id(user_id, "User"), date.today()
    enrollments = (await db.execute(
        select(CourseEnrollment)
        .where(CourseEnrollment.studentId == student_id, CourseEnrollment.status.in_(ENROLLED_STATUSES))
        .options(selectinload(CourseEnrollment.course).selectinload(Course.instructor))
        .order_by(CourseEnrollment.lastAccessedAt.desc().nulls_last()))).scalars().all()

    week = [today - timedelta(days=n) for n in range(6, -1, -1)]
    seconds = dict((await db.execute(
        select(LearningActivity.day, func.sum(LearningActivity.seconds))
        .where(LearningActivity.studentId == student_id, LearningActivity.day >= week[0])
        .group_by(LearningActivity.day))).all())
    days = (await db.execute(select(LearningActivity.day).distinct().where(
        LearningActivity.studentId == student_id))).scalars().all()
    lessons_done = await db.scalar(select(func.count(ContentProgress.id)).where(
        ContentProgress.studentId == student_id, ContentProgress.completedAt.is_not(None)))
    best = (select(func.max(QuizSubmission.score).label("score")).where(QuizSubmission.studentId == student_id)
            .group_by(QuizSubmission.quizId).subquery())
    quizzes, average = (await db.execute(select(func.count(), func.avg(best.c.score)).select_from(best))).one()
    codes = dict((await db.execute(select(Certificate.courseId, Certificate.code).where(
        Certificate.studentId == student_id, Certificate.revokedAt.is_(None)))).all())

    resume = None
    active = [e for e in enrollments if e.status == EnrollmentStatus.ACTIVE.value]
    for enrollment in active:
        lesson = await _next_lesson(db, enrollment.courseId, student_id)
        if lesson:
            resume = {"courseId": str(enrollment.courseId), "courseTitle": enrollment.course.title,
                      "progress": float(enrollment.progress or 0), "lesson": lesson}
            break

    return {
        "summary": {
            "activeCourses": len(active),
            "completedCourses": len(enrollments) - len(active),
            "lessonsCompleted": lessons_done or 0,
            "quizzesTaken": quizzes,
            "averageQuizScore": round(float(average), 1) if average is not None else None,
            "secondsThisWeek": int(sum(seconds.values())),
        },
        "streakDays": _streak(days, today),
        "activity": [{"date": d.isoformat(), "seconds": int(seconds.get(d, 0))} for d in week],
        "continueLearning": resume,
        "assignments": await _due_soon(db, student_id),
        "flashcards": await _cards_due(db, student_id),
        "classes": await next_classes(db, student_id),
        "courses": [{
            "courseId": str(e.courseId), "title": e.course.title,
            "instructor": f"{e.course.instructor.firstName} {e.course.instructor.lastName}",
            "progress": float(e.progress or 0), "status": e.status, "certificateCode": codes.get(e.courseId),
        } for e in enrollments],
    }


async def faculty_engagement(db: AsyncSession, user_id: str) -> Dict[str, Any]:
    """Students who learned something in this teacher's courses, for the last 30 days and the 30 before."""
    start = date.today() - timedelta(days=ENGAGEMENT_DAYS - 1)
    recent = LearningActivity.day >= start
    before = and_(LearningActivity.day < start, LearningActivity.day >= start - timedelta(days=ENGAGEMENT_DAYS))
    row = (await db.execute(
        select(
            func.count(func.distinct(LearningActivity.studentId)).filter(recent).label("students"),
            func.count(func.distinct(LearningActivity.studentId)).filter(before).label("students_before"),
            func.coalesce(func.sum(LearningActivity.seconds).filter(recent), 0).label("seconds"),
            func.coalesce(func.sum(LearningActivity.seconds).filter(before), 0).label("seconds_before"),
        ).join(Course, Course.id == LearningActivity.courseId)
        .where(Course.instructorId == parse_id(user_id, "User")))).one()
    return {
        "days": ENGAGEMENT_DAYS,
        "activeStudents": row.students, "activeStudentsBefore": row.students_before,
        "learningSeconds": int(row.seconds), "learningSecondsBefore": int(row.seconds_before),
    }
