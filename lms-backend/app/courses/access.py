"""Who may see or change what in a course. Every route that exposes course material uses these checks."""
from typing import List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import CourseStatus, EnrollmentStatus
from app.models.models import Course, CourseContent, CourseEnrollment

# A student who finished a course keeps access to it
ENROLLED_STATUSES = [EnrollmentStatus.ACTIVE.value, EnrollmentStatus.COMPLETED.value]


def parse_id(value, name: str = "Course") -> UUID:
    try:
        return UUID(str(value))
    except ValueError:
        raise HTTPException(status_code=404, detail=f"{name} not found")


def can_manage(course: Course, user: dict) -> bool:
    return user["role"] == "admin" or str(course.instructorId) == user["userId"]


async def is_enrolled(db: AsyncSession, course_id, user_id) -> bool:
    row = await db.execute(select(CourseEnrollment.id).where(and_(
        CourseEnrollment.courseId == parse_id(course_id),
        CourseEnrollment.studentId == parse_id(user_id, "User"),
        CourseEnrollment.status.in_(ENROLLED_STATUSES),
    )).limit(1))
    return row.first() is not None


async def require_course_manager(db: AsyncSession, course_id, user: dict) -> Course:
    course = await db.get(Course, parse_id(course_id))
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    if not can_manage(course, user):
        raise HTTPException(status_code=403, detail="You do not have access to this course")
    return course


async def require_course_member(db: AsyncSession, course_id, user: dict) -> Course:
    """The course's instructor, an admin, or an enrolled student."""
    course = await db.get(Course, parse_id(course_id))
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    if not can_manage(course, user) and not await is_enrolled(db, course.id, user["userId"]):
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    return course


async def accessible_course_ids(db: AsyncSession, user: dict) -> Optional[List[str]]:
    """Ids of the courses this user teaches or takes. None means every course (admin)."""
    if user["role"] == "admin":
        return None
    user_id = parse_id(user["userId"], "User")
    enrolled = select(CourseEnrollment.courseId).where(and_(
        CourseEnrollment.studentId == user_id, CourseEnrollment.status.in_(ENROLLED_STATUSES)))
    rows = await db.execute(select(Course.id).where(or_(Course.instructorId == user_id, Course.id.in_(enrolled))))
    return [str(course_id) for course_id in rows.scalars()]


async def can_open_attachment(db: AsyncSession, user_id: str, role: Optional[str], *,
                              video_id=None, document_id=None) -> bool:
    """True when the video or document is part of a course this user teaches or takes, or is a free preview."""
    if role == "admin":
        return True
    user_uuid = parse_id(user_id, "User")
    attached = CourseContent.videoId == video_id if video_id else CourseContent.documentId == document_id
    row = await db.execute(
        select(CourseContent.id)
        .join(Course, Course.id == CourseContent.courseId)
        .outerjoin(CourseEnrollment, and_(
            CourseEnrollment.courseId == Course.id,
            CourseEnrollment.studentId == user_uuid,
            CourseEnrollment.status.in_(ENROLLED_STATUSES),
        ))
        .where(and_(attached, or_(
            Course.instructorId == user_uuid,
            CourseEnrollment.id.is_not(None),
            and_(CourseContent.isPreview.is_(True), Course.status == CourseStatus.PUBLISHED.value),
        )))
        .limit(1)
    )
    return row.first() is not None
