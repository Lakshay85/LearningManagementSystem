"""Parents who follow a student's progress.

The student decides: they create a code, and whoever enters it while signed in as a parent is linked. A code works
once, for a week. Both sides can end the link, and the other one is always told.
"""
import secrets
from datetime import timedelta
from typing import Any, Dict, List
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import to_iso, utcnow
from app.courses.access import ENROLLED_STATUSES, parse_id
from app.live import service as live
from app.models.enums import NotificationType, UserRole
from app.models.models import (
    Assignment, AssignmentSubmission, Course, CourseEnrollment, ParentInvite, ParentLink, Quiz, QuizSubmission, User)
from app.notifications.service import notification_service
from app.progress.service import student_dashboard
from app.quiz.rules import DEFAULT_PASS_MARK

INVITE_DAYS = 7
CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # without 0/O and 1/I, which get misread
RECENT_RESULTS = 10


def _name(user: User) -> str:
    return f"{user.firstName} {user.lastName}".strip()


def _invite(invite: ParentInvite) -> Dict[str, Any]:
    return {"code": invite.code, "expiresAt": to_iso(invite.expiresAt)}


# ---------- student ----------

async def parents_of(db: AsyncSession, student_id: UUID) -> Dict[str, Any]:
    rows = (await db.execute(
        select(User, ParentLink.createdAt).join(ParentLink, ParentLink.parentId == User.id)
        .where(ParentLink.studentId == student_id).order_by(ParentLink.createdAt))).all()
    invite = await db.get(ParentInvite, student_id)
    return {
        "parents": [{"id": str(u.id), "name": _name(u), "email": u.email, "since": to_iso(at)} for u, at in rows],
        "invite": _invite(invite) if invite and invite.expiresAt > utcnow() else None,
    }


async def create_invite(db: AsyncSession, student_id: UUID) -> Dict[str, Any]:
    """A new code. The one before stops working."""
    code = "-".join("".join(secrets.choice(CODE_ALPHABET) for _ in range(4)) for _ in range(2))
    values = {"code": code, "expiresAt": utcnow() + timedelta(days=INVITE_DAYS)}
    await db.execute(insert(ParentInvite).values(studentId=student_id, **values)
                     .on_conflict_do_update(index_elements=["studentId"], set_=values))
    await db.commit()
    return {"code": code, "expiresAt": to_iso(values["expiresAt"])}


# ---------- parent ----------

async def link(db: AsyncSession, parent_id: UUID, code: str) -> Dict[str, Any]:
    plain = "".join(c for c in code.upper() if c.isalnum())
    row = (await db.execute(
        select(ParentInvite, User).join(User, User.id == ParentInvite.studentId)
        .where(func.replace(ParentInvite.code, "-", "") == plain, ParentInvite.expiresAt > utcnow(),
               User.isActive.is_(True), User.role == UserRole.STUDENT.value)
        .with_for_update(of=ParentInvite))).first()
    if not row:
        raise HTTPException(status_code=404, detail="This code is not valid. Ask for a new one: a code works once, for 7 days.")
    invite, student = row
    if await db.get(ParentLink, (parent_id, student.id)):
        raise HTTPException(status_code=409, detail=f"You are already linked to {_name(student)}")
    parent = await db.get(User, parent_id)
    db.add(ParentLink(parentId=parent_id, studentId=student.id, createdAt=utcnow()))
    await db.delete(invite)
    await db.commit()
    notification_service.tell_later(
        [student.id], NotificationType.FAMILY, "A parent was linked to your account",
        f"{_name(parent)} ({parent.email}) can now see your progress, grades and calendar. "
        "If you do not know this person, remove the link under Settings, Parents.")
    return {"id": str(student.id), "name": _name(student)}


async def unlink(db: AsyncSession, user: dict, other_id: str) -> None:
    """End a link, from either side."""
    me, other = UUID(user["userId"]), parse_id(other_id, "Link")
    parent_id, student_id = (me, other) if user["role"] == UserRole.PARENT.value else (other, me)
    removed = await db.execute(delete(ParentLink).where(
        ParentLink.parentId == parent_id, ParentLink.studentId == student_id))
    if not removed.rowcount:
        raise HTTPException(status_code=404, detail="Link not found")
    name = _name(await db.get(User, me))
    await db.commit()
    notification_service.tell_later([other], NotificationType.FAMILY, "A link was removed",
                                    f"{name} ended the link between your accounts.")


async def children_ids(db: AsyncSession, parent_id: UUID) -> Dict[UUID, str]:
    rows = await db.execute(select(User).join(ParentLink, ParentLink.studentId == User.id).where(
        ParentLink.parentId == parent_id, User.isActive.is_(True)).order_by(User.firstName, User.lastName))
    return {u.id: _name(u) for u in rows.scalars()}


async def children(db: AsyncSession, parent_id: UUID) -> List[Dict[str, Any]]:
    result = []
    for student_id, name in (await children_ids(db, parent_id)).items():
        data = await student_dashboard(db, str(student_id))
        result.append({
            "id": str(student_id), "name": name, "streakDays": data["streakDays"],
            "secondsThisWeek": data["summary"]["secondsThisWeek"], "activeCourses": data["summary"]["activeCourses"],
            "completedCourses": data["summary"]["completedCourses"],
            "overdue": sum(a["isPastDue"] for a in data["assignments"]),
        })
    return result


async def _results(db: AsyncSession, student_id: UUID) -> List[Dict[str, Any]]:
    """The newest grades: the best attempt at every quiz, and graded assignments."""
    enrolled = select(CourseEnrollment.courseId).where(
        CourseEnrollment.studentId == student_id, CourseEnrollment.status.in_(ENROLLED_STATUSES))
    quizzes = await db.execute(
        select(Quiz.title, Quiz.passingScore, Course.title.label("course"), func.max(QuizSubmission.score).label("score"),
               func.max(QuizSubmission.submittedAt).label("at"))
        .join(QuizSubmission, QuizSubmission.quizId == Quiz.id).join(Course, Course.id == Quiz.courseId)
        .where(QuizSubmission.studentId == student_id, Quiz.courseId.in_(enrolled)).group_by(Quiz.id, Course.title)
        .order_by(func.max(QuizSubmission.submittedAt).desc()).limit(RECENT_RESULTS))
    work = await db.execute(
        select(Assignment.title, Assignment.maxPoints, Course.title.label("course"), AssignmentSubmission.points,
               AssignmentSubmission.feedback, AssignmentSubmission.reviewedAt)
        .join(AssignmentSubmission, AssignmentSubmission.assignmentId == Assignment.id)
        .join(Course, Course.id == Assignment.courseId)
        .where(AssignmentSubmission.studentId == student_id, AssignmentSubmission.status == "graded",
               Assignment.courseId.in_(enrolled))
        .order_by(AssignmentSubmission.reviewedAt.desc()).limit(RECENT_RESULTS))
    results = [{"kind": "quiz", "title": q.title, "courseTitle": q.course, "percent": float(q.score),
                "passed": q.score >= (q.passingScore if q.passingScore is not None else DEFAULT_PASS_MARK),
                "at": to_iso(q.at)} for q in quizzes]
    results += [{"kind": "assignment", "title": w.title, "courseTitle": w.course, "points": float(w.points),
                 "maxPoints": w.maxPoints, "feedback": w.feedback, "at": to_iso(w.reviewedAt)} for w in work]
    return sorted(results, key=lambda r: r["at"], reverse=True)[:RECENT_RESULTS]


async def child(db: AsyncSession, parent_id: UUID, student_id: str) -> Dict[str, Any]:
    """Progress and results only. What the student writes to classmates, teachers or the AI stays private."""
    found = await children_ids(db, parent_id)
    child_id = parse_id(student_id, "Student")
    if child_id not in found:
        raise HTTPException(status_code=404, detail="Student not found")
    data = await student_dashboard(db, student_id)
    return {
        "id": student_id, "name": found[child_id],
        **{key: data[key] for key in ("summary", "streakDays", "activity", "assignments", "courses")},
        "results": await _results(db, child_id),
        "attendance": await live.attendance_of(db, child_id),
    }
