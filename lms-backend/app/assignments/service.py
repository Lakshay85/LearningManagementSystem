"""Assignments: the teacher sets work, students hand it in, the teacher grades it or returns it for changes.

A student can hand in again until the work is graded, and the new version replaces the old one. After the due
date that is only possible when the teacher accepts late work, or returned the work for changes.
"""
import uuid
from datetime import timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.assignments.schemas import AssignmentChanges, NewAssignment
from app.clock import as_utc, to_iso, utcnow
from app.courses.access import ENROLLED_STATUSES, can_manage, is_enrolled, parse_id, require_course_manager
from app.database import AsyncSessionLocal
from app.jobs import queue
from app.jobs.worker import Job
from app.models.enums import NotificationType
from app.models.models import (
    Assignment, AssignmentFile, AssignmentSubmission, Course, CourseEnrollment, User,
)
from app.notifications.service import notification_service
from app.progress.service import record_work
from app.storage import private_files

REMIND_BEFORE = timedelta(hours=24)
MAX_FILES = 5
SUBMITTED, RETURNED, GRADED = "submitted", "returned", "graded"


def _file(file: AssignmentFile) -> Dict[str, Any]:
    return {"id": str(file.id), "name": file.name, "size": file.size}


def _assignment(a: Assignment) -> Dict[str, Any]:
    return {
        "id": str(a.id), "courseId": str(a.courseId), "title": a.title, "instructions": a.instructions,
        "dueAt": to_iso(a.dueAt), "allowLate": a.allowLate, "maxPoints": a.maxPoints,
        "publishedAt": to_iso(a.publishedAt), "isPastDue": bool(a.dueAt and a.dueAt < utcnow()),
    }


def _submission(s: AssignmentSubmission, files: List[AssignmentFile]) -> Dict[str, Any]:
    return {
        "id": str(s.id), "text": s.text, "status": s.status, "submittedAt": to_iso(s.submittedAt),
        "isLate": s.isLate, "points": float(s.points) if s.points is not None else None,
        "feedback": s.feedback, "reviewedAt": to_iso(s.reviewedAt), "files": [_file(f) for f in files],
    }


def _can_submit(a: Assignment, submission: Optional[AssignmentSubmission]) -> bool:
    if submission and submission.status == GRADED:
        return False
    if submission and submission.status == RETURNED:
        return True
    return a.allowLate or not a.dueAt or utcnow() <= a.dueAt


async def _find(db: AsyncSession, assignment_id: str) -> tuple:
    assignment = await db.get(Assignment, parse_id(assignment_id, "Assignment"))
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return assignment, await db.get(Course, assignment.courseId)


async def _managed(db: AsyncSession, assignment_id: str, user: dict) -> Assignment:
    assignment, course = await _find(db, assignment_id)
    if not can_manage(course, user):
        raise HTTPException(status_code=403, detail="You do not have access to this assignment")
    return assignment


async def _for_student(db: AsyncSession, assignment_id: str, user: dict) -> Assignment:
    assignment, _ = await _find(db, assignment_id)
    if not assignment.publishedAt:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if not await is_enrolled(db, assignment.courseId, user["userId"]):
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    return assignment


async def _files(db: AsyncSession, *conditions) -> List[AssignmentFile]:
    return list((await db.execute(select(AssignmentFile).where(*conditions).order_by(AssignmentFile.createdAt))).scalars())


async def _own_submission(db: AsyncSession, assignment_id: UUID, user: dict) -> Optional[AssignmentSubmission]:
    return (await db.execute(select(AssignmentSubmission).where(
        AssignmentSubmission.assignmentId == assignment_id,
        AssignmentSubmission.studentId == parse_id(user["userId"], "User")))).scalar_one_or_none()


async def _store(db: AsyncSession, uploads: List[UploadFile], assignment_id: UUID, submission_id: Optional[UUID]) -> List[str]:
    """Save uploads and add their rows. Returns the paths, to delete them again if the request fails."""
    paths = []
    try:
        for upload in uploads:
            name, path, size = await private_files.save(upload)
            paths.append(path)
            db.add(AssignmentFile(id=uuid.uuid4(), assignmentId=assignment_id, submissionId=submission_id,
                                  name=name, path=path, size=size, createdAt=utcnow()))
    except BaseException:
        private_files.delete(paths)
        raise
    return paths


# ---------- teacher ----------

async def create(db: AsyncSession, user: dict, body: NewAssignment) -> Dict[str, Any]:
    course = await require_course_manager(db, body.courseId, user)
    assignment = Assignment(
        id=uuid.uuid4(), courseId=course.id, title=body.title.strip(), instructions=body.instructions,
        dueAt=as_utc(body.dueAt), allowLate=body.allowLate, maxPoints=body.maxPoints, createdAt=utcnow())
    db.add(assignment)
    await db.commit()
    return _assignment(assignment)


async def change(db: AsyncSession, assignment_id: str, user: dict, body: AssignmentChanges) -> Dict[str, Any]:
    assignment = await _managed(db, assignment_id, user)
    changes = body.model_dump(exclude_unset=True)
    if changes.get("maxPoints") is not None:
        highest = await db.scalar(select(func.max(AssignmentSubmission.points)).where(
            AssignmentSubmission.assignmentId == assignment.id))
        if highest is not None and changes["maxPoints"] < highest:
            raise HTTPException(status_code=400, detail=f"A student already has {float(highest):g} points")
    if "dueAt" in changes:
        changes["dueAt"] = as_utc(changes["dueAt"])
    for name, value in changes.items():
        if value is not None or name in ("instructions", "dueAt"):  # only these may be cleared
            setattr(assignment, name, value)
    if "dueAt" in changes:
        await _schedule_reminder(db, assignment)
    await db.commit()
    return _assignment(assignment)


async def publish(db: AsyncSession, assignment_id: str, user: dict) -> Dict[str, Any]:
    assignment = await _managed(db, assignment_id, user)
    if not assignment.publishedAt:
        assignment.publishedAt = utcnow()
        await _schedule_reminder(db, assignment)
        await db.commit()
        course = await db.get(Course, assignment.courseId)
        students = (await db.execute(select(CourseEnrollment.studentId).where(
            CourseEnrollment.courseId == course.id, CourseEnrollment.status.in_(ENROLLED_STATUSES)))).scalars().all()
        notification_service.tell_later(
            students, NotificationType.ASSIGNMENT, f"New assignment in {course.title}",
            f"{assignment.title} is ready in {course.title}." + (" Open it to see when it is due." if assignment.dueAt else ""), course.id)
    return _assignment(assignment)


async def _schedule_reminder(db: AsyncSession, assignment: Assignment) -> None:
    if assignment.publishedAt and assignment.dueAt and assignment.dueAt - REMIND_BEFORE > utcnow():
        await queue.enqueue(db, queue.ASSIGNMENT_REMINDER, assignment.id, run_at=assignment.dueAt - REMIND_BEFORE)


async def remind(job: Job) -> None:
    """Tell the students who have not handed in that the due date is close."""
    async with AsyncSessionLocal() as db:
        assignment = await db.get(Assignment, UUID(job.key))
        now = utcnow()
        if not assignment or not assignment.publishedAt or not assignment.dueAt or not (
                now < assignment.dueAt <= now + REMIND_BEFORE + timedelta(minutes=5)):
            return  # deleted, over, or moved to later, which has a reminder of its own
        course = await db.get(Course, assignment.courseId)
        done = select(AssignmentSubmission.studentId).where(
            AssignmentSubmission.assignmentId == assignment.id, AssignmentSubmission.status != RETURNED)
        students = (await db.execute(select(CourseEnrollment.studentId).where(
            CourseEnrollment.courseId == course.id, CourseEnrollment.status.in_(ENROLLED_STATUSES),
            CourseEnrollment.studentId.not_in(done)))).scalars().all()
    hours = round((assignment.dueAt - now).total_seconds() / 3600)
    left = f"in about {hours} hours" if hours > 1 else "within the hour"
    notification_service.tell_later(students, NotificationType.REMINDER, f"{assignment.title} is due {left}",
                                    f"You have not handed in {assignment.title} in {course.title} yet. It is due {left}.", course.id)


async def remove(db: AsyncSession, assignment_id: str, user: dict) -> None:
    assignment = await _managed(db, assignment_id, user)
    paths = [f.path for f in await _files(db, AssignmentFile.assignmentId == assignment.id)]
    await db.delete(assignment)
    await db.commit()
    private_files.delete(paths)


async def attach(db: AsyncSession, assignment_id: str, user: dict, uploads: List[UploadFile]) -> List[Dict[str, Any]]:
    assignment = await _managed(db, assignment_id, user)
    own = (AssignmentFile.assignmentId == assignment.id, AssignmentFile.submissionId.is_(None))
    if len(await _files(db, *own)) + len(uploads) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"An assignment can have up to {MAX_FILES} files")
    paths = await _store(db, uploads, assignment.id, None)
    try:
        await db.commit()
    except Exception:
        private_files.delete(paths)
        raise
    return [_file(f) for f in await _files(db, *own)]


async def detach(db: AsyncSession, file_id: str, user: dict) -> None:
    """Remove a file the teacher attached. Students change their files by handing in again."""
    file = await db.get(AssignmentFile, parse_id(file_id, "File"))
    if not file or file.submissionId:
        raise HTTPException(status_code=404, detail="File not found")
    await _managed(db, str(file.assignmentId), user)
    await db.delete(file)
    await db.commit()
    private_files.delete([file.path])


async def submissions(db: AsyncSession, assignment_id: str, user: dict) -> Dict[str, Any]:
    """Everything handed in, and who has not handed in yet."""
    assignment = await _managed(db, assignment_id, user)
    rows = (await db.execute(
        select(AssignmentSubmission).where(AssignmentSubmission.assignmentId == assignment.id)
        .options(selectinload(AssignmentSubmission.student)).order_by(AssignmentSubmission.submittedAt))).scalars().all()
    by_submission: Dict[UUID, List[AssignmentFile]] = {}
    attached = []
    for file in await _files(db, AssignmentFile.assignmentId == assignment.id):
        (by_submission.setdefault(file.submissionId, []) if file.submissionId else attached).append(file)
    missing = (await db.execute(
        select(User.id, User.firstName, User.lastName, User.email).join(CourseEnrollment, CourseEnrollment.studentId == User.id)
        .where(CourseEnrollment.courseId == assignment.courseId, CourseEnrollment.status.in_(ENROLLED_STATUSES),
               User.id.not_in([r.studentId for r in rows]))
        .order_by(User.firstName, User.lastName))).all()
    return {
        "assignment": {**_assignment(assignment), "files": [_file(f) for f in attached]},
        "submissions": [{**_submission(s, by_submission.get(s.id, [])),
                         "studentName": f"{s.student.firstName} {s.student.lastName}", "studentEmail": s.student.email}
                        for s in rows],
        "missing": [{"id": str(m.id), "name": f"{m.firstName} {m.lastName}", "email": m.email} for m in missing],
    }


async def review(db: AsyncSession, submission_id: str, user: dict, *, points: Optional[float],
                 feedback: Optional[str]) -> Dict[str, Any]:
    """Grade the work, or, without points, return it so that the student can improve it."""
    submission = (await db.execute(
        select(AssignmentSubmission).where(AssignmentSubmission.id == parse_id(submission_id, "Submission"))
        .with_for_update())).scalar_one_or_none()
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")
    assignment = await _managed(db, str(submission.assignmentId), user)
    if points is not None and points > assignment.maxPoints:
        raise HTTPException(status_code=400, detail=f"This assignment is worth {assignment.maxPoints} points at most")
    submission.status = RETURNED if points is None else GRADED
    submission.points = points
    submission.feedback = (feedback or "").strip() or None
    submission.reviewedAt = utcnow()
    await db.flush()
    await record_work(db, assignment.courseId, submission.studentId, counts=False)
    await db.commit()

    if points is None:
        title, message = "Your work was returned", f"Your teacher asked for changes to {assignment.title}. You can hand it in again."
    else:
        title, message = "Your work was graded", f"{assignment.title}: {points:g} of {assignment.maxPoints} points."
    notification_service.tell_later([submission.studentId], NotificationType.ASSIGNMENT, title, message, assignment.courseId)
    return _submission(submission, await _files(db, AssignmentFile.submissionId == submission.id))


# ---------- student ----------

async def detail(db: AsyncSession, assignment_id: str, user: dict) -> Dict[str, Any]:
    assignment = await _for_student(db, assignment_id, user)
    submission = await _own_submission(db, assignment.id, user)
    attached = await _files(db, AssignmentFile.assignmentId == assignment.id, AssignmentFile.submissionId.is_(None))
    handed_in = await _files(db, AssignmentFile.submissionId == submission.id) if submission else []
    return {
        **_assignment(assignment),
        "files": [_file(f) for f in attached],
        "submission": _submission(submission, handed_in) if submission else None,
        "canSubmit": _can_submit(assignment, submission),
    }


async def submit(db: AsyncSession, assignment_id: str, user: dict, text: Optional[str], keep: List[str],
                 uploads: List[UploadFile]) -> Dict[str, Any]:
    """Hand in, or replace what was handed in. `keep` lists the files of the last version to keep."""
    assignment = await _for_student(db, assignment_id, user)
    # Locks this student's enrollment, so two tabs handing in together are handled one after the other
    await db.execute(select(CourseEnrollment.id).where(
        CourseEnrollment.courseId == assignment.courseId,
        CourseEnrollment.studentId == parse_id(user["userId"], "User")).with_for_update())
    submission = await _own_submission(db, assignment.id, user)
    if not _can_submit(assignment, submission):
        graded = submission and submission.status == GRADED
        raise HTTPException(status_code=409, detail="This work is already graded" if graded else "The due date has passed")

    text = (text or "").strip() or None
    old_files = await _files(db, AssignmentFile.submissionId == submission.id) if submission else []
    kept = [f for f in old_files if str(f.id) in keep]
    if not text and not kept and not uploads:
        raise HTTPException(status_code=400, detail="Write an answer or add a file")
    if len(kept) + len(uploads) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"You can hand in up to {MAX_FILES} files")

    now, first = utcnow(), submission is None
    if first:
        submission = AssignmentSubmission(id=uuid.uuid4(), assignmentId=assignment.id,
                                          studentId=parse_id(user["userId"], "User"))
        db.add(submission)
    if first or submission.status != RETURNED:  # changes the teacher asked for are not late
        submission.isLate = bool(assignment.dueAt and now > assignment.dueAt)
    submission.text, submission.status, submission.submittedAt, submission.points = text, SUBMITTED, now, None
    await db.flush()
    paths = await _store(db, uploads, assignment.id, submission.id)
    removed = [f for f in old_files if f not in kept]
    try:
        for file in removed:
            await db.delete(file)
        await db.flush()
        await record_work(db, assignment.courseId, submission.studentId, counts=first)
        await db.commit()
    except Exception:
        private_files.delete(paths)
        raise
    private_files.delete([f.path for f in removed])

    student, course = await db.get(User, submission.studentId), await db.get(Course, assignment.courseId)
    notification_service.tell_later(
        [course.instructorId], NotificationType.ASSIGNMENT, f"Work handed in: {assignment.title}",
        f"{student.firstName} {student.lastName} handed in {assignment.title} in {course.title}.", course.id)
    return await detail(db, assignment_id, user)


# ---------- both ----------

async def for_course(db: AsyncSession, course_id: str, user: dict) -> List[Dict[str, Any]]:
    course = await db.get(Course, parse_id(course_id))
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    query = select(Assignment).where(Assignment.courseId == course.id).order_by(
        Assignment.dueAt.asc().nulls_last(), Assignment.createdAt)

    if can_manage(course, user):
        counts = {row.assignmentId: row for row in (await db.execute(
            select(AssignmentSubmission.assignmentId, func.count().label("handed_in"),
                   func.count().filter(AssignmentSubmission.status == SUBMITTED).label("to_grade"))
            .join(Assignment, Assignment.id == AssignmentSubmission.assignmentId).where(Assignment.courseId == course.id)
            .group_by(AssignmentSubmission.assignmentId)))}
        return [{**_assignment(a),
                 "handedIn": counts[a.id].handed_in if a.id in counts else 0,
                 "toGrade": counts[a.id].to_grade if a.id in counts else 0}
                for a in (await db.execute(query)).scalars()]

    if not await is_enrolled(db, course.id, user["userId"]):
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    assignments = (await db.execute(query.where(Assignment.publishedAt.is_not(None)))).scalars().all()
    own = {s.assignmentId: s for s in (await db.execute(select(AssignmentSubmission).where(
        AssignmentSubmission.studentId == parse_id(user["userId"], "User"),
        AssignmentSubmission.assignmentId.in_([a.id for a in assignments])))).scalars()}
    return [{**_assignment(a), "canSubmit": _can_submit(a, own.get(a.id)),
             "submission": _submission(own[a.id], []) if a.id in own else None} for a in assignments]


async def open_file(db: AsyncSession, file_id: str, user: dict):
    """Students may open the teacher's files and their own; the teacher may open all of them."""
    file = await db.get(AssignmentFile, parse_id(file_id, "File"))
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    assignment, course = await _find(db, str(file.assignmentId))
    if not can_manage(course, user):
        await _for_student(db, str(assignment.id), user)
        if file.submissionId:
            submission = await db.get(AssignmentSubmission, file.submissionId)
            if str(submission.studentId) != user["userId"]:
                raise HTTPException(status_code=404, detail="File not found")
    return private_files.download(file.path, file.name)
