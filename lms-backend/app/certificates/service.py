"""Certificates for finished courses.

A certificate needs the course finished and every published quiz passed. Finishing alone is not enough:
a quiz also counts as done when it was failed, so that nobody is stuck in a course forever.
"""
import secrets
import uuid
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.admin.settings_store import get_setting
from app.clock import to_iso, utcnow
from app.models.enums import QuizStatus
from app.models.models import Certificate, Course, Quiz, QuizSubmission, User
from app.quiz.rules import DEFAULT_PASS_MARK

CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # without 0/O and 1/I, which get misread


def new_code() -> str:
    """Three groups of four. Anyone with the code can view the certificate, so it must not be guessable."""
    return "-".join("".join(secrets.choice(CODE_ALPHABET) for _ in range(4)) for _ in range(3))


async def quizzes_to_pass(db: AsyncSession, course_id: UUID, student_id: UUID) -> List[str]:
    """Titles of the published quizzes this student has not passed."""
    best = (select(QuizSubmission.quizId, func.max(QuizSubmission.score).label("score"))
            .where(QuizSubmission.studentId == student_id).group_by(QuizSubmission.quizId).subquery())
    rows = await db.execute(
        select(Quiz.title).outerjoin(best, best.c.quizId == Quiz.id)
        .where(Quiz.courseId == course_id, Quiz.status == QuizStatus.PUBLISHED.value,
               func.coalesce(best.c.score, -1) < func.coalesce(Quiz.passingScore, DEFAULT_PASS_MARK))
        .order_by(Quiz.createdAt))
    return list(rows.scalars())


async def for_finished_course(db: AsyncSession, course_id: UUID, student_id: UUID) -> Dict[str, Any]:
    """The certificate for a finished course, issued now if it has just been earned."""
    owned = and_(Certificate.studentId == student_id, Certificate.courseId == course_id,
                 Certificate.revokedAt.is_(None))
    code = await db.scalar(select(Certificate.code).where(owned))
    if code:  # a quiz published later does not take it away
        return {"code": code, "quizzesToPass": []}
    missing = await quizzes_to_pass(db, course_id, student_id)
    if missing:
        return {"code": None, "quizzesToPass": missing}

    student = await db.get(User, student_id)
    course = (await db.execute(select(Course).where(Course.id == course_id)
                               .options(selectinload(Course.instructor)))).scalar_one()
    values = {
        "studentName": f"{student.firstName} {student.lastName}".strip(),
        "courseTitle": course.title,
        "instructorName": f"{course.instructor.firstName} {course.instructor.lastName}".strip(),
        "issuedAt": utcnow(),
    }
    row = insert(Certificate).values(id=uuid.uuid4(), code=new_code(), studentId=student_id, courseId=course_id, **values)
    # Bought again after a refund: the old certificate becomes valid again
    await db.execute(row.on_conflict_do_update(
        constraint="uq_certificates_student_course", set_={**values, "revokedAt": None},
        where=Certificate.revokedAt.is_not(None)))
    return {"code": await db.scalar(select(Certificate.code).where(owned)), "quizzesToPass": []}


async def revoke(db: AsyncSession, course_id: UUID, student_id: UUID) -> None:
    await db.execute(update(Certificate).where(
        Certificate.courseId == course_id, Certificate.studentId == student_id, Certificate.revokedAt.is_(None)
    ).values(revokedAt=utcnow()))


async def verify(db: AsyncSession, code: str) -> Dict[str, Any]:
    """Public: what the certificate page shows to anyone who has the code."""
    certificate: Optional[Certificate] = (await db.execute(
        select(Certificate).where(Certificate.code == code.strip().upper()))).scalar_one_or_none()
    if not certificate:
        raise HTTPException(status_code=404, detail="No certificate has this code")
    if certificate.revokedAt:
        return {"valid": False, "code": certificate.code}
    return {
        "valid": True,
        "code": certificate.code,
        "studentName": certificate.studentName,
        "courseTitle": certificate.courseTitle,
        "instructorName": certificate.instructorName,
        "issuedAt": to_iso(certificate.issuedAt),
        "platformName": await get_setting(db, "platformName"),
    }
