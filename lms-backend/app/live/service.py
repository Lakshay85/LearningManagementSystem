"""Live classes. The meeting itself runs on Zoom, Google Meet or whatever the teacher's link leads to."""
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import urlparse
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import as_utc, to_iso, utcnow
from app.courses.access import ENROLLED_STATUSES, can_manage, is_enrolled, parse_id, require_course_manager, require_course_member
from app.database import AsyncSessionLocal
from app.jobs import queue
from app.jobs.worker import Job
from app.models.enums import CourseStatus, NotificationType
from app.models.models import ClassAttendance, Course, CourseEnrollment, LiveClass, User
from app.notifications.service import notification_service

REMIND_BEFORE = timedelta(minutes=30)
OPEN_BEFORE = timedelta(minutes=15)  # joining counts from here until the end
MAX_IN_SERIES = 30


def _link(value: Optional[str]) -> Optional[str]:
    """Only https addresses: students click on them, and "javascript:" is an address too."""
    if value is None or not value.strip():
        return None
    value = value.strip()
    parts = urlparse(value)
    if parts.scheme != "https" or "." not in (parts.hostname or "") or any(c.isspace() for c in value):
        raise ValueError("Use the full link, starting with https://")
    return value


class NewClasses(BaseModel):
    """One class, or a series: the browser works out the dates, because only it knows the teacher's time zone."""
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=5000)
    starts: List[datetime] = Field(min_length=1, max_length=MAX_IN_SERIES)
    durationMinutes: int = Field(ge=5, le=600)
    joinUrl: str = Field(max_length=1000)

    @field_validator("joinUrl")
    @classmethod
    def check_link(cls, value):
        checked = _link(value)
        if not checked:
            raise ValueError("Paste the link of the meeting")
        return checked


class ClassChanges(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=5000)
    startsAt: Optional[datetime] = None
    durationMinutes: Optional[int] = Field(None, ge=5, le=600)
    joinUrl: Optional[str] = Field(None, max_length=1000)
    recordingUrl: Optional[str] = Field(None, max_length=1000)

    check_links = field_validator("joinUrl", "recordingUrl")(lambda value: _link(value))


def shown(item: LiveClass, course_title: str, **more) -> Dict[str, Any]:
    return {
        "id": str(item.id), "courseId": str(item.courseId), "courseTitle": course_title, "title": item.title,
        "description": item.description, "startsAt": to_iso(item.startsAt), "endsAt": to_iso(item.endsAt),
        "joinUrl": None if item.cancelledAt else item.joinUrl, "recordingUrl": item.recordingUrl,
        "isCancelled": item.cancelledAt is not None, "isSeries": item.seriesId is not None, **more,
    }


async def _managed(db: AsyncSession, class_id: str, user: dict) -> tuple:
    item = await db.get(LiveClass, parse_id(class_id, "Class"))
    if not item:
        raise HTTPException(status_code=404, detail="Class not found")
    return item, await require_course_manager(db, item.courseId, user)


async def _students(db: AsyncSession, course_id: UUID) -> List[UUID]:
    return list((await db.execute(select(CourseEnrollment.studentId).where(
        CourseEnrollment.courseId == course_id, CourseEnrollment.status.in_(ENROLLED_STATUSES)))).scalars())


async def _tell_students(db: AsyncSession, course: Course, title: str, message: str) -> None:
    """Without a time: the server does not know the reader's time zone. The calendar does."""
    if course.status == CourseStatus.PUBLISHED.value:
        notification_service.tell_later(await _students(db, course.id), NotificationType.LIVE_CLASS, title, message, course.id)


async def _schedule_reminder(db: AsyncSession, item: LiveClass) -> None:
    remind_at = item.startsAt - REMIND_BEFORE
    if remind_at > utcnow():
        await queue.enqueue(db, queue.CLASS_REMINDER, item.id, run_at=remind_at)


async def for_course(db: AsyncSession, course_id: str, user: dict) -> List[Dict[str, Any]]:
    """Every class of the course, the next one first and then the past ones, newest first."""
    course = await require_course_member(db, course_id, user)
    items = (await db.execute(select(LiveClass).where(LiveClass.courseId == course.id)
                              .order_by(LiveClass.startsAt))).scalars().all()
    ids = [i.id for i in items]
    if can_manage(course, user):
        counts = dict((await db.execute(select(ClassAttendance.classId, func.count()).where(
            ClassAttendance.classId.in_(ids)).group_by(ClassAttendance.classId))).all())
        rows = [shown(i, course.title, joinedCount=counts.get(i.id, 0)) for i in items]
    else:
        joined = set((await db.execute(select(ClassAttendance.classId).where(
            ClassAttendance.classId.in_(ids), ClassAttendance.studentId == UUID(user["userId"])))).scalars())
        rows = [shown(i, course.title, joined=i.id in joined) for i in items]
    now = utcnow()
    coming = [r for i, r in zip(items, rows) if i.endsAt >= now]
    past = [r for i, r in zip(items, rows) if i.endsAt < now]
    return coming + past[::-1]


async def create(db: AsyncSession, course_id: str, user: dict, body: NewClasses) -> List[Dict[str, Any]]:
    course = await require_course_manager(db, course_id, user)
    starts = sorted({as_utc(s).replace(second=0, microsecond=0) for s in body.starts})
    if starts[0] < utcnow() - timedelta(minutes=5):
        raise HTTPException(status_code=400, detail="The class has to start in the future")
    series = uuid.uuid4() if len(starts) > 1 else None
    items = [LiveClass(
        id=uuid.uuid4(), courseId=course.id, seriesId=series, title=body.title.strip(), description=body.description,
        startsAt=start, endsAt=start + timedelta(minutes=body.durationMinutes), joinUrl=body.joinUrl, createdAt=utcnow())
        for start in starts]
    db.add_all(items)
    for item in items:
        await _schedule_reminder(db, item)
    await db.commit()
    await _tell_students(
        db, course, f"{'New live classes' if series else 'New live class'} in {course.title}",
        f"{items[0].title}: {f'{len(items)} classes are' if series else 'a class is'} planned. Your calendar shows when.")
    return [shown(i, course.title, joinedCount=0) for i in items]


async def change(db: AsyncSession, class_id: str, user: dict, body: ClassChanges) -> Dict[str, Any]:
    item, course = await _managed(db, class_id, user)
    if item.cancelledAt:
        raise HTTPException(status_code=409, detail="This class was cancelled")
    given = body.model_dump(exclude_unset=True)
    length = item.endsAt - item.startsAt
    starts = item.startsAt
    if given.get("startsAt"):
        starts = as_utc(given["startsAt"]).replace(second=0, microsecond=0)
    if given.get("durationMinutes"):
        length = timedelta(minutes=given["durationMinutes"])
    moved = starts != item.startsAt
    if moved and starts < utcnow() - timedelta(minutes=5):
        raise HTTPException(status_code=400, detail="The class has to start in the future")
    item.startsAt, item.endsAt = starts, starts + length
    for name in ("title", "joinUrl"):
        if given.get(name):
            setattr(item, name, given[name].strip())
    for name in ("description", "recordingUrl"):  # these may be cleared
        if name in given:
            setattr(item, name, given[name])
    if moved:
        await _schedule_reminder(db, item)
    await db.commit()
    if moved:
        await _tell_students(db, course, f"A live class in {course.title} was moved",
                             f"{item.title} has a new time. Your calendar shows when.")
    return shown(item, course.title)


async def cancel(db: AsyncSession, class_id: str, user: dict, following: bool) -> int:
    """Cancel a class, or with `following` also the later ones of its series."""
    item, course = await _managed(db, class_id, user)
    items = [item]
    if following and item.seriesId:
        items = (await db.execute(select(LiveClass).where(
            LiveClass.seriesId == item.seriesId, LiveClass.startsAt >= item.startsAt))).scalars().all()
    now = utcnow()
    items = [i for i in items if not i.cancelledAt and i.endsAt > now]
    if not items:
        raise HTTPException(status_code=409, detail="This class is over or already cancelled")
    for i in items:
        i.cancelledAt = now
    await db.commit()
    await _tell_students(db, course, f"Live class in {course.title} cancelled",
                         f"{item.title}: {'this class was' if len(items) == 1 else f'{len(items)} classes were'} cancelled.")
    return len(items)


async def join(db: AsyncSession, class_id: str, user: dict) -> None:
    """A student opened the meeting from here. Too early or too late does not count, and is no error either."""
    item = await db.get(LiveClass, parse_id(class_id, "Class"))
    if not item or not await is_enrolled(db, item.courseId, user["userId"]):
        raise HTTPException(status_code=404, detail="Class not found")
    now = utcnow()
    if not item.cancelledAt and item.startsAt - OPEN_BEFORE <= now <= item.endsAt:
        await db.execute(insert(ClassAttendance).values(classId=item.id, studentId=UUID(user["userId"]), joinedAt=now)
                         .on_conflict_do_nothing())
        await db.commit()


async def attendance(db: AsyncSession, class_id: str, user: dict) -> Dict[str, Any]:
    item, course = await _managed(db, class_id, user)
    rows = (await db.execute(
        select(User, ClassAttendance.joinedAt)
        .join(CourseEnrollment, and_(CourseEnrollment.studentId == User.id, CourseEnrollment.courseId == course.id,
                                     CourseEnrollment.status.in_(ENROLLED_STATUSES)))
        .outerjoin(ClassAttendance, and_(ClassAttendance.studentId == User.id, ClassAttendance.classId == item.id))
        .order_by(User.firstName, User.lastName))).all()
    people = [{"id": str(u.id), "name": f"{u.firstName} {u.lastName}", "joinedAt": to_iso(at)} for u, at in rows]
    return {"joined": [p for p in people if p["joinedAt"]], "missing": [p for p in people if not p["joinedAt"]]}


def _of_student(student_id: UUID):
    return (select(LiveClass, Course.title).join(Course, Course.id == LiveClass.courseId)
            .join(CourseEnrollment, and_(CourseEnrollment.courseId == Course.id, CourseEnrollment.studentId == student_id,
                                         CourseEnrollment.status.in_(ENROLLED_STATUSES))))


async def next_classes(db: AsyncSession, student_id: UUID) -> List[Dict[str, Any]]:
    """For the dashboard: running now, or within a week."""
    now = utcnow()
    rows = await db.execute(_of_student(student_id).where(
        LiveClass.cancelledAt.is_(None), LiveClass.endsAt > now, LiveClass.startsAt < now + timedelta(days=7))
        .order_by(LiveClass.startsAt).limit(3))
    return [shown(item, title) for item, title in rows]


async def attendance_of(db: AsyncSession, student_id: UUID) -> Dict[str, int]:
    """How many of the past classes the student joined, counted from when they enrolled."""
    held = (_of_student(student_id).with_only_columns(LiveClass.id).where(
        LiveClass.cancelledAt.is_(None), LiveClass.endsAt < utcnow(), LiveClass.startsAt > CourseEnrollment.enrolledAt).subquery())
    total = await db.scalar(select(func.count()).select_from(held))
    joined = await db.scalar(select(func.count()).select_from(ClassAttendance).where(
        ClassAttendance.studentId == student_id, ClassAttendance.classId.in_(select(held.c.id))))
    return {"held": total, "joined": joined}


async def remind(job: Job) -> None:
    async with AsyncSessionLocal() as db:
        item = await db.get(LiveClass, UUID(job.key))
        now = utcnow()
        if not item or item.cancelledAt or item.endsAt <= now or item.startsAt - REMIND_BEFORE > now + timedelta(minutes=5):
            return  # gone, over, or moved to later, which has a reminder of its own
        course = await db.get(Course, item.courseId)
        people: Iterable[UUID] = {course.instructorId, *await _students(db, course.id)}
    minutes = round((item.startsAt - now).total_seconds() / 60)
    when = f"starts in {minutes} minutes" if minutes > 1 else "starts now"
    notification_service.tell_later(list(people), NotificationType.REMINDER, f"{item.title} {when}",
                                    f"Your live class in {course.title} {when}. Join it from your calendar.", course.id)
