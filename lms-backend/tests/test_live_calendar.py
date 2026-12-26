"""Live classes, reminders and the calendar."""
import asyncio
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select, text, update

from app.calendar.service import as_ics
from app.clock import to_iso, utcnow
from app.models.models import (
    Assignment, BackgroundJob, ClassAttendance, CourseEnrollment, LiveClass, Notification)
from tests.helpers import drain
from tests.test_family import link

MEET = "https://meet.google.com/abc-defg-hij"


@pytest.fixture
def live(world):
    class Live:
        url = f"/courses/{world.ids['course']}/live-classes"

        async def plan(self, *hours, who="teacher", **values):
            body = {"title": "Forces", "durationMinutes": 60, "joinUrl": MEET,
                    "starts": [to_iso(utcnow() + timedelta(hours=h)) for h in hours], **values}
            return await world.call(who, "POST", self.url, json=body)

        async def list(self, who="student"):
            return (await world.call(who, "GET", self.url)).json()

        async def move(self, class_id, minutes):
            """Change the time behind the app's back, as if time had passed."""
            start = utcnow() + timedelta(minutes=minutes)
            async with world.Session() as s:
                await s.execute(update(LiveClass).where(LiveClass.id == uuid.UUID(class_id)).values(
                    startsAt=start, endsAt=start + timedelta(hours=1)))
                await s.commit()

        async def notes(self, who, wipe=False):
            await asyncio.sleep(0.2)
            async with world.Session() as s:
                found = (await s.execute(select(Notification.title).where(Notification.userId == uuid.UUID(world.ids[who])))).scalars().all()
                if wipe:
                    await s.execute(text("DELETE FROM notifications"))
                    await s.commit()
            return found

        async def jobs(self):
            async with world.Session() as s:
                return (await s.execute(select(BackgroundJob).order_by(BackgroundJob.runAt))).scalars().all()

        async def due_now(self):
            async with world.Session() as s:
                await s.execute(update(BackgroundJob).values(runAt=utcnow()))
                await s.commit()
            await drain()
    return Live()


async def test_planning_changing_and_cancelling(world, live):
    r = await live.plan(24, description="Bring a ball")
    assert r.status_code == 201, r.text
    (made,) = r.json()
    (seen,) = await live.list()
    assert (seen["title"], seen["joinUrl"], seen["joined"], seen["isSeries"]) == ("Forces", MEET, False, False)
    assert await live.notes("student", wipe=True) == ["New live class in Physics"]
    assert (await live.jobs())[0].kind == "class_reminder"

    url = f"/live-classes/{made['id']}"
    later = to_iso(utcnow() + timedelta(hours=48))
    r = await world.call("teacher", "PATCH", url, json={"startsAt": later, "durationMinutes": 90, "title": "Forces II"})
    assert r.status_code == 200 and r.json()["title"] == "Forces II" and r.json()["joinUrl"] == MEET
    assert await live.notes("student", wipe=True) == ["A live class in Physics was moved"]
    (job,) = await live.jobs()  # moved along, not doubled
    assert abs((job.runAt - utcnow()).total_seconds() - 47.5 * 3600) < 120
    await world.call("teacher", "PATCH", url, json={"description": None})  # nothing students need to hear about
    assert await live.notes("student") == []

    assert (await world.call("teacher", "POST", f"{url}/cancel", json={})).json() == {"cancelled": 1}
    assert await live.notes("student") == ["Live class in Physics cancelled"]
    (seen,) = await live.list()
    assert seen["isCancelled"] and seen["joinUrl"] is None
    assert (await world.call("teacher", "POST", f"{url}/cancel", json={})).status_code == 409
    assert (await world.call("teacher", "PATCH", url, json={"title": "x"})).status_code == 409


async def test_a_weekly_series(world, live):
    made = (await live.plan(24, 24 + 168, 24 + 336)).json()
    assert len(made) == 3 and all(c["isSeries"] for c in made)
    assert await live.notes("student") == ["New live classes in Physics"]
    r = await world.call("teacher", "POST", f"/live-classes/{made[1]['id']}/cancel", json={"following": True})
    assert r.json() == {"cancelled": 2}
    assert [c["isCancelled"] for c in await live.list()] == [False, True, True]


@pytest.mark.parametrize("values", [
    {"joinUrl": "javascript:alert(1)"}, {"joinUrl": "http://meet.google.com/abc"}, {"joinUrl": "https://localhost/x"},
    {"joinUrl": " "}, {"joinUrl": "https://a.b/ onclick=x"}, {"durationMinutes": 0}, {"title": ""}, {"starts": []}])
async def test_bad_input_is_refused(live, values):
    assert (await live.plan(24, **values)).status_code == 422


async def test_only_the_course_gets_in(world, live):
    assert (await live.plan(-2)).status_code == 400
    for who in ("student", "rival", "outsider", "parent"):
        assert (await live.plan(24, who=who)).status_code == 403
    (made,) = (await live.plan(24)).json()
    url = f"/live-classes/{made['id']}"
    for who in ("student", "rival"):
        assert (await world.call(who, "PATCH", url, json={"title": "x"})).status_code == 403
        assert (await world.call(who, "GET", f"{url}/attendance")).status_code == 403
        assert (await world.call(who, "POST", f"{url}/cancel", json={})).status_code == 403
    assert (await world.call("outsider", "GET", live.url)).status_code == 403
    assert (await world.call("outsider", "POST", f"{url}/join")).status_code == 404
    r = await world.call("teacher", "PATCH", url, json={"recordingUrl": "javascript:alert(1)"})
    assert r.status_code == 422


async def test_joining_counts_only_while_the_class_is_on(world, live):
    (made,) = (await live.plan(24)).json()
    url = f"/live-classes/{made['id']}"
    assert (await world.call("student", "POST", f"{url}/join")).status_code == 204  # a day early
    assert (await world.call("teacher", "GET", f"{url}/attendance")).json()["joined"] == []
    await live.move(made["id"], 10)
    await world.call("student", "POST", f"{url}/join")
    await world.call("student", "POST", f"{url}/join")
    shown = (await world.call("teacher", "GET", f"{url}/attendance")).json()
    assert [p["name"] for p in shown["joined"]] == ["student L"] and shown["missing"] == []
    assert (await live.list("teacher"))[0]["joinedCount"] == 1 and (await live.list())[0]["joined"] is True

    # over, and seen by a parent: one of two classes since the student enrolled
    await link(world)
    (other,) = (await live.plan(24)).json()
    for class_id in (made["id"], other["id"]):
        await live.move(class_id, -120)
    async with world.Session() as s:
        await s.execute(update(CourseEnrollment).values(enrolledAt=utcnow() - timedelta(days=1)))
        await s.commit()
    child = (await world.call("parent", "GET", f"/family/children/{world.ids['student']}")).json()
    assert child["attendance"] == {"held": 2, "joined": 1}


async def test_reminders_reach_the_right_people_at_the_right_time(world, live):
    (made,) = (await live.plan(24)).json()
    await live.notes("student", wipe=True)
    await live.due_now()  # the job ran although the class is a day away: it was moved meanwhile
    assert await live.notes("student") == []

    await world.call("teacher", "PATCH", f"/live-classes/{made['id']}", json={"startsAt": to_iso(utcnow() + timedelta(hours=30))})
    await live.notes("student", wipe=True)
    await live.move(made["id"], 30)
    await live.due_now()
    assert await live.notes("student") == ["Forces starts in 30 minutes"]
    assert await live.notes("teacher") == ["Forces starts in 30 minutes"] and await live.notes("outsider") == []

    (soon,) = (await live.plan(0.2)).json()  # too late for a reminder
    assert soon["id"] not in [j.key for j in await live.jobs()]


async def test_reminder_for_work_that_is_not_handed_in(world, live):
    due = to_iso(utcnow() + timedelta(days=3))
    ids = []
    for title in ("Done", "Open"):
        made = (await world.call("teacher", "POST", "/assignments", json={
            "courseId": world.ids["course"], "title": title, "dueAt": due})).json()["id"]
        assert await live.jobs() == [] or title == "Open"
        await world.call("teacher", "POST", f"/assignments/{made}/publish")
        ids.append(made)
    assert [j.kind for j in await live.jobs()] == ["assignment_reminder"] * 2
    await world.call("student", "PUT", f"/assignments/{ids[0]}/submission", data={"text": "x"})
    await world.call("teacher", "PATCH", f"/assignments/{ids[1]}", json={"dueAt": to_iso(utcnow() + timedelta(days=5))})
    assert len(await live.jobs()) == 2  # moved, not added
    async with world.Session() as s:
        await s.execute(update(Assignment).values(dueAt=utcnow() + timedelta(hours=23)))
        await s.commit()
    await live.notes("student", wipe=True)
    await live.due_now()
    assert await live.notes("student") == ["Open is due in about 23 hours"]


async def test_the_calendar_of_everyone(world, live):
    (made,) = (await live.plan(24)).json()
    due = to_iso(utcnow() + timedelta(days=2))
    essay = (await world.call("teacher", "POST", "/assignments", json={
        "courseId": world.ids["course"], "title": "Essay", "dueAt": due})).json()["id"]

    async def titles(who):
        return [(e["kind"], e["title"]) for e in (await world.call(who, "GET", "/calendar")).json()]
    assert await titles("student") == [("class", "Forces")]  # the draft is not shown
    await world.call("teacher", "POST", f"/assignments/{essay}/publish")
    both = [("class", "Forces"), ("assignment", "Essay")]
    assert await titles("student") == await titles("teacher") == both
    assert await titles("outsider") == await titles("rival") == await titles("parent") == []
    await link(world)
    await world.call("outsider", "POST", f"/courses/{world.ids['course']}/enroll")
    await link(world, "outsider")
    await world.call("student", "PUT", f"/assignments/{essay}/submission", data={"text": "x"})
    lesson, work = (await world.call("parent", "GET", "/calendar")).json()
    assert lesson["children"] == ["outsider L", "student L"] and "joinUrl" not in lesson
    assert work["isDone"] is False  # one of the two has not
    assert (await world.call("student", "GET", "/calendar")).json()[1]["isDone"] is True
    r = await world.call("student", "GET", "/calendar", params={"start": due, "end": to_iso(utcnow() + timedelta(days=200))})
    assert r.status_code == 400
    assert (await world.call("student", "GET", "/students/dashboard")).json()["classes"][0]["id"] == made["id"]


async def test_the_feed_for_calendar_apps(world, live):
    await live.plan(24, title="Forces; part 1, " + "é" * 60, description="Line 1\nLine 2")
    path = (await world.call("student", "POST", "/calendar/feed", json={})).json()["path"]
    assert (await world.call("student", "POST", "/calendar/feed", json={})).json()["path"] == path
    r = await world.call(None, "GET", path)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert all(len(line.encode()) <= 75 for line in r.text.split("\r\n"))
    plain = r.text.replace("\r\n ", "")
    assert "SUMMARY:Forces\\; part 1\\, é" in plain and "Line 1\\nLine 2" in plain and f"URL:{MEET}" in plain
    renewed = (await world.call("student", "POST", "/calendar/feed", json={"renew": True})).json()["path"]
    assert renewed != path and (await world.call(None, "GET", path)).status_code == 404
    async with world.Session() as s:
        await s.execute(text("UPDATE users SET \"isActive\" = false"))
        await s.commit()
    assert (await world.call(None, "GET", renewed)).status_code == 404


def test_cancelled_classes_in_the_feed():
    ics = as_ics("n", [{"kind": "class", "id": "1", "title": "T", "courseTitle": "C", "isCancelled": True,
                        "startsAt": "2027-01-05T10:00:00Z", "endsAt": "2027-01-05T11:00:00Z"}])
    assert "STATUS:CANCELLED" in ics and "DTSTART:20270105T100000Z" in ics and ics.endswith("END:VCALENDAR\r\n")
