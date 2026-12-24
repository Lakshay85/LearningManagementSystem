"""Star ratings and comments from students who are enrolled in a course."""
import uuid
from typing import Any, Dict, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import to_iso, utcnow
from app.courses.access import can_manage, is_enrolled, parse_id
from app.models.enums import CourseStatus
from app.models.models import Course, CourseReview


def _payload(review: CourseReview) -> Dict[str, Any]:
    student = review.student
    return {
        "id": str(review.id),
        "rating": review.rating,
        "comment": review.comment,
        "author": f"{student.firstName} {student.lastName[:1]}.".replace(" .", ""),  # not the full name
        "updatedAt": to_iso(review.updatedAt),
    }


async def _refresh_course_rating(db: AsyncSession, course_id: UUID) -> None:
    count, average = (await db.execute(select(func.count(CourseReview.id), func.avg(CourseReview.rating))
                                       .where(CourseReview.courseId == course_id))).one()
    await db.execute(update(Course).where(Course.id == course_id).values(ratingCount=count, averageRating=average or 0))


async def list_reviews(db: AsyncSession, course_id: str, user: dict, page: int, limit: int) -> Dict[str, Any]:
    course = await db.get(Course, parse_id(course_id))
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    if (course.status != CourseStatus.PUBLISHED.value and not can_manage(course, user)
            and not await is_enrolled(db, course.id, user["userId"])):
        raise HTTPException(status_code=404, detail="Course not found")

    counts = dict((await db.execute(select(CourseReview.rating, func.count()).where(
        CourseReview.courseId == course.id).group_by(CourseReview.rating))).all())
    total = sum(counts.values())
    with_student = select(CourseReview).where(CourseReview.courseId == course.id).options(selectinload(CourseReview.student))
    reviews = (await db.execute(with_student.order_by(CourseReview.updatedAt.desc())
                                .offset((page - 1) * limit).limit(limit))).scalars().all()
    mine = (await db.execute(with_student.where(
        CourseReview.studentId == parse_id(user["userId"], "User")))).scalar_one_or_none()
    return {
        "average": round(sum(stars * n for stars, n in counts.items()) / total, 1) if total else None,
        "total": total,
        "counts": {str(stars): counts.get(stars, 0) for stars in range(5, 0, -1)},
        "mine": _payload(mine) if mine else None,
        "reviews": [_payload(r) for r in reviews],
        "hasMore": page * limit < total,
    }


async def save_review(db: AsyncSession, course_id: str, user_id: str, rating: int, comment: Optional[str]) -> None:
    course_uuid, student_id = parse_id(course_id), parse_id(user_id, "User")
    if not await is_enrolled(db, course_uuid, student_id):
        raise HTTPException(status_code=403, detail="Only students enrolled in this course can review it")
    now = utcnow()
    changes = {"rating": rating, "comment": (comment or "").strip() or None, "updatedAt": now}
    await db.execute(insert(CourseReview).values(
        id=uuid.uuid4(), courseId=course_uuid, studentId=student_id, createdAt=now, **changes
    ).on_conflict_do_update(constraint="uq_course_reviews_course_student", set_=changes))
    await _refresh_course_rating(db, course_uuid)
    await db.commit()


async def delete_review(db: AsyncSession, course_id: str, user_id: str) -> None:
    course_uuid = parse_id(course_id)
    await db.execute(delete(CourseReview).where(
        CourseReview.courseId == course_uuid, CourseReview.studentId == parse_id(user_id, "User")))
    await _refresh_course_rating(db, course_uuid)
    await db.commit()
