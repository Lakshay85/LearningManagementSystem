"""Live classes and due dates in one place, on the screen and as a feed for calendar apps."""
import secrets
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import to_iso, utcnow
from app.courses.access import ENROLLED_STATUSES
from app.family.service import children_ids
from app.live.service import shown
from app.models.models import (
    Assignment, AssignmentSubmission, CalendarFeed, Course, CourseEnrollment, LiveClass, User)

FEED_PAST, FEED_AHEAD = timedelta(days=30), timedelta(days=180)


async def _events(db: AsyncSession, course_ids, start: datetime, end: datetime, student_id: Optional[UUID] = None) -> List[Dict[str, Any]]:
    classes = await db.execute(
        select(LiveClass, Course.title).join(Course, Course.id == LiveClass.courseId)
        .where(LiveClass.courseId.in_(course_ids), LiveClass.startsAt < end, LiveClass.endsAt > start))
    events = [{"kind": "class", **shown(item, title)} for item, title in classes]
    work = select(Assignment, Course.title).join(Course, Course.id == Assignment.courseId).where(
        Assignment.courseId.in_(course_ids), Assignment.publishedAt.is_not(None), Assignment.dueAt >= start, Assignment.dueAt < end)
    status = {}
    if student_id:
        status = dict((await db.execute(select(AssignmentSubmission.assignmentId, AssignmentSubmission.status).where(
            AssignmentSubmission.studentId == student_id))).all())
    events += [{
        "kind": "assignment", "id": str(a.id), "courseId": str(a.courseId), "courseTitle": title, "title": a.title,
        "startsAt": to_iso(a.dueAt), "endsAt": to_iso(a.dueAt),
        **({"isDone": status.get(a.id) in ("submitted", "graded")} if student_id else {}),
    } for a, title in await db.execute(work)]
    return sorted(events, key=lambda e: (e["startsAt"], e["title"]))


def _taken_by(student_id: UUID):
    return select(CourseEnrollment.courseId).where(
        CourseEnrollment.studentId == student_id, CourseEnrollment.status.in_(ENROLLED_STATUSES))


async def events_for(db: AsyncSession, user_id: UUID, role: str, start: datetime, end: datetime) -> List[Dict[str, Any]]:
    if role != "parent":
        if role == "student":
            return await _events(db, _taken_by(user_id), start, end, user_id)
        return await _events(db, select(Course.id).where(Course.instructorId == user_id), start, end)
    merged: Dict[tuple, Dict[str, Any]] = {}
    for child_id, name in (await children_ids(db, user_id)).items():
        for event in await _events(db, _taken_by(child_id), start, end, child_id):
            event.pop("joinUrl", None)  # the class is for the student
            seen = merged.setdefault((event["kind"], event["id"]), {**event, "children": []})
            seen["children"].append(name)
            if not event.get("isDone", True):
                seen["isDone"] = False
    return sorted(merged.values(), key=lambda e: (e["startsAt"], e["title"]))


# ---------- feed ----------

async def feed_token(db: AsyncSession, user_id: UUID, renew: bool) -> str:
    """The secret part of the user's feed address. A new one makes the old address useless."""
    row = insert(CalendarFeed).values(userId=user_id, token=secrets.token_urlsafe(32))
    row = row.on_conflict_do_update(index_elements=["userId"], set_={"token": row.excluded.token}) if renew else row.on_conflict_do_nothing()
    await db.execute(row)
    await db.commit()
    return await db.scalar(select(CalendarFeed.token).where(CalendarFeed.userId == user_id))


def _text(value: str) -> str:
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r", "").replace("\n", "\\n")


def _line(name: str, value: str) -> str:
    """Lines are limited to 75 bytes and go on in the next one after a space."""
    rest, lines = f"{name}:{value}", []
    while len(rest.encode()) > 74:
        cut = 74
        while len(rest[:cut].encode()) > 74:
            cut -= 1
        lines.append(rest[:cut])
        rest = " " + rest[cut:]
    return "\r\n".join([*lines, rest])


def _stamp(iso: str) -> str:
    return datetime.fromisoformat(iso.rstrip("Z")).strftime("%Y%m%dT%H%M%SZ")


def as_ics(name: str, events: List[Dict[str, Any]]) -> str:
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LMS Enterprise//Calendar//EN", "METHOD:PUBLISH",
             _line("X-WR-CALNAME", _text(name)), "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"]
    now = _stamp(to_iso(utcnow().replace(microsecond=0)))
    for e in events:
        is_class = e["kind"] == "class"
        who = f" ({', '.join(e['children'])})" if e.get("children") else ""
        about = [e["courseTitle"], e.get("description") or "", f"Join: {e['joinUrl']}" if e.get("joinUrl") else ""]
        lines += ["BEGIN:VEVENT", f"UID:{e['kind']}-{e['id']}@lms", f"DTSTAMP:{now}", f"DTSTART:{_stamp(e['startsAt'])}",
                  f"DTEND:{_stamp(e['endsAt'])}", _line("SUMMARY", _text(e["title"] + who if is_class else f"Due: {e['title']}{who}")),
                  _line("DESCRIPTION", _text("\n".join(a for a in about if a)))]
        if e.get("joinUrl"):
            lines.append(_line("URL", e["joinUrl"]))
        if e.get("isCancelled"):
            lines.append("STATUS:CANCELLED")
        lines.append("END:VEVENT")
    return "\r\n".join([*lines, "END:VCALENDAR", ""])


async def feed(db: AsyncSession, token: str) -> Optional[str]:
    user = (await db.execute(select(User).join(CalendarFeed, CalendarFeed.userId == User.id).where(
        CalendarFeed.token == token, User.isActive.is_(True)))).scalar_one_or_none()
    if not user:
        return None
    now = utcnow()
    return as_ics("LMS classes and due dates", await events_for(db, user.id, user.role, now - FEED_PAST, now + FEED_AHEAD))
