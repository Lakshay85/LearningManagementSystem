"""Certificates, course reviews, free previews and dates."""
import re
import uuid
from datetime import datetime, timedelta, timezone

from alembic import command
from alembic.config import Config
from sqlalchemy import select, text

from app.clock import local_offset, start_of_today, to_iso, utcnow
from app.database import engine
from app.database_init import ALEMBIC_INI
from app.models.models import Certificate, Course, Quiz
from app.payments.router import _revoke_enrollment


async def finish_course(world, answers=(("easy", "2"), ("hard", "42"))):
    for lesson in ("doc_lesson", "video_lesson", "text_lesson"):
        await world.call("student", "PUT", f"/courses/content/{world.ids[lesson]}/progress", json={"completed": True})
    await take_quiz(world, answers)
    return (await world.call("student", "GET", f"/courses/{world.ids['course']}/progress")).json()


async def take_quiz(world, answers):
    quiz = f"/quizzes/{world.ids['quiz']}"
    assert (await world.call("student", "POST", f"{quiz}/start")).status_code == 200
    body = {"answers": [{"questionId": world.ids[k], "selectedAnswer": v} for k, v in answers]}
    assert (await world.call("student", "POST", f"{quiz}/submit", json=body)).status_code == 200


# ---------- certificates ----------

async def test_finishing_a_course_earns_a_certificate_anyone_can_check(world):
    state = await finish_course(world)
    code = state["certificateCode"]
    assert state["status"] == "completed" and re.fullmatch(r"([2-9A-HJ-NP-Z]{4}-){2}[2-9A-HJ-NP-Z]{4}", code)
    shown = (await world.call(None, "GET", f"/certificates/{code.lower()}")).json()
    assert shown["valid"] is True and shown["issuedAt"].endswith("Z")
    assert (shown["studentName"], shown["courseTitle"], shown["instructorName"]) == ("student L", "Physics", "teacher L")
    assert "student@x.com" not in str(shown)
    assert (await world.call(None, "GET", "/certificates/AAAA-BBBB-CCCC")).status_code == 404
    listed = (await world.call("student", "GET", "/students/dashboard")).json()["courses"][0]
    assert listed["certificateCode"] == code

    # it stays the same: seen again, course renamed, new quiz published
    await world.update(Course, "course", title="Renamed")
    async with world.Session() as s:
        s.add(Quiz(courseId=uuid.UUID(world.ids["course"]), title="Extra", status="published", totalQuestions=0))
        await s.commit()
    again = (await world.call("student", "GET", f"/courses/{world.ids['course']}/progress")).json()
    assert again["certificateCode"] == code
    assert (await world.call(None, "GET", f"/certificates/{code}")).json()["courseTitle"] == "Physics"


async def test_a_failed_quiz_holds_back_the_certificate_until_it_is_passed(world):
    await world.update(Quiz, "quiz", maxAttempts=2)
    state = await finish_course(world, answers=[("easy", "2")])
    assert state["status"] == "completed" and state["certificateCode"] is None and state["quizzesToPass"] == ["Q"]
    await take_quiz(world, [("easy", "2"), ("hard", "42")])
    state = (await world.call("student", "GET", f"/courses/{world.ids['course']}/progress")).json()
    assert state["certificateCode"] and state["quizzesToPass"] == []


async def test_a_refund_revokes_the_certificate_and_buying_again_restores_it(world):
    code = (await finish_course(world))["certificateCode"]
    course, student = world.ids["course"], world.ids["student"]
    async with world.Session() as s:
        await _revoke_enrollment(s, course, student)
    assert (await world.call(None, "GET", f"/certificates/{code}")).json() == {"valid": False, "code": code}
    assert (await world.call("student", "POST", f"/courses/{course}/enroll")).status_code == 201
    state = (await world.call("student", "GET", f"/courses/{course}/progress")).json()
    assert state["certificateCode"] == code
    assert (await world.call(None, "GET", f"/certificates/{code}")).json()["valid"] is True


async def test_certificate_outlives_the_course(world):
    code = (await finish_course(world))["certificateCode"]
    assert (await world.call("teacher", "DELETE", f"/courses/{world.ids['course']}")).status_code == 200
    assert (await world.call(None, "GET", f"/certificates/{code}")).json()["courseTitle"] == "Physics"
    async with world.Session() as s:
        assert (await s.execute(select(Certificate.courseId))).scalar_one() is None


# ---------- reviews ----------

async def test_reviews_come_from_enrolled_students_and_update_the_rating(world):
    url = f"/courses/{world.ids['course']}/reviews"
    for name in ("outsider", "rival", "teacher"):
        assert (await world.call(name, "PUT", f"{url}/mine", json={"rating": 5})).status_code == 403
    for bad in ({"rating": 0}, {"rating": 6}, {"rating": 4, "comment": "x" * 2001}):
        assert (await world.call("student", "PUT", f"{url}/mine", json=bad)).status_code == 422

    r = await world.call("student", "PUT", f"{url}/mine", json={"rating": 4, "comment": "  Clear lessons "})
    assert r.status_code == 200 and r.json()["mine"]["comment"] == "Clear lessons"
    await world.call("outsider", "POST", f"/courses/{world.ids['course']}/enroll")
    await world.call("outsider", "PUT", f"{url}/mine", json={"rating": 1})
    await world.call("student", "PUT", f"{url}/mine", json={"rating": 5})  # changed, not added twice

    seen = (await world.call("rival", "GET", url)).json()
    assert (seen["average"], seen["total"], seen["counts"]["5"], seen["counts"]["1"], seen["mine"]) == (3.0, 2, 1, 1, None)
    assert {x["author"] for x in seen["reviews"]} == {"student L.", "outsider L."}
    listed = {c["title"]: c for c in (await world.call("student", "GET", "/courses/published")).json()["courses"]}
    assert float(listed["Physics"]["averageRating"]) == 3 and listed["Physics"]["ratingCount"] == 2

    assert (await world.call("outsider", "DELETE", f"{url}/mine")).json()["average"] == 5.0
    assert (await world.call("student", "DELETE", f"{url}/mine")).json()["average"] is None
    async with world.Session() as s:
        course = await s.get(Course, uuid.UUID(world.ids["course"]))
        assert course.ratingCount == 0 and course.averageRating == 0


async def test_reviews_of_a_draft_are_private(world):
    await world.update(Course, "course", status="draft")
    url = f"/courses/{world.ids['course']}/reviews"
    assert (await world.call("outsider", "GET", url)).status_code == 404
    assert (await world.call("teacher", "GET", url)).status_code == 200


# ---------- free previews ----------

async def test_only_lessons_marked_as_preview_are_open(world):
    def preview(lesson, name="outsider"):
        return world.call(name, "GET", f"/courses/content/{world.ids[lesson]}/preview")

    video, doc = f"/videos/stream/{world.ids['video']}", f"/courses/documents/{world.ids['doc']}/preview"
    for lesson in ("video_lesson", "text_lesson", "doc_lesson"):
        assert (await preview(lesson)).status_code == 404
        path = f"/courses/content/{world.ids[lesson]}"
        for name in ("student", "rival"):
            assert (await world.call(name, "PATCH", path, json={"isPreview": True})).status_code == 403
    for lesson in ("video_lesson", "text_lesson"):
        r = await world.call("teacher", "PATCH", f"/courses/content/{world.ids[lesson]}", json={"isPreview": True})
        assert r.status_code == 200 and r.json()["isPreview"] is True

    assert (await preview("video_lesson")).json()["videoId"] == world.ids["video"]
    assert (await preview("text_lesson")).json()["textContent"] == "SECRET LESSON"
    assert (await world.call("outsider", "GET", video)).status_code == 200
    assert (await world.call("outsider", "GET", doc)).status_code == 403  # not marked
    assert (await world.call(None, "GET", video)).status_code == 403  # still needs an account

    await world.update(Course, "course", status="draft")
    assert (await preview("video_lesson")).status_code == 404
    assert (await world.call("outsider", "GET", video)).status_code == 403


# ---------- dates ----------

async def test_dates_are_sent_as_utc(world):
    login = {"email": "student@x.com", "password": "correct-horse"}
    assert (await world.call(None, "POST", "/auth/login", json=login)).status_code == 200
    users = (await world.call("admin", "GET", "/admin/users?search=student@x.com")).json()["items"]
    course = (await world.call("student", "GET", "/courses/published")).json()["courses"][0]
    for stamp in (users[0]["lastLogin"], users[0]["createdAt"], course["createdAt"]):
        assert stamp.endswith("Z"), stamp
        age = datetime.now(timezone.utc) - datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        assert timedelta(seconds=-5) < age < timedelta(minutes=2), stamp  # hours off when time zones are mixed


def test_clock():
    assert to_iso(None) is None and to_iso(datetime(2026, 1, 2, 3, 4)) == "2026-01-02T03:04:00Z"
    midnight = start_of_today() + local_offset()
    assert (midnight.hour, midnight.minute) == (0, 0)
    assert timedelta(0) <= utcnow() - start_of_today() < timedelta(days=1, hours=1)


async def test_old_local_dates_and_submissions_survive_the_upgrade(world):
    def alembic(action, revision):
        def run(sync_conn):
            config = Config(ALEMBIC_INI)
            config.attributes["connection"] = sync_conn
            action(config, revision)
        return run

    local = datetime(2026, 11, 5, 14, 30)
    async with engine.begin() as conn:
        await conn.run_sync(alembic(command.downgrade, "0002"))
        await conn.execute(text('UPDATE users SET "lastLogin" = :t WHERE id = :id'),
                           {"t": local, "id": uuid.UUID(world.ids["student"])})
        await conn.execute(text(
            'INSERT INTO quiz_submissions (id, "quizId", "studentId", score, "totalCorrect", "totalQuestions", answers, "submittedAt") '
            "VALUES (:id, :quiz, :student, 25, 1, 2, '[]', :t)"),
            {"id": uuid.uuid4(), "quiz": uuid.UUID(world.ids["quiz"]), "student": uuid.UUID(world.ids["student"]), "t": local})
        created = (await conn.execute(text("SELECT max(\"createdAt\") FROM users"))).scalar()
        await conn.run_sync(alembic(command.upgrade, "head"))
        assert (await conn.execute(text('SELECT "lastLogin" FROM users WHERE "lastLogin" IS NOT NULL'))).scalar() == local - local_offset()
        assert (await conn.execute(text('SELECT "submittedAt" FROM quiz_submissions'))).scalar() == local - local_offset()
        assert (await conn.execute(text("SELECT max(\"createdAt\") FROM users"))).scalar() == created  # was UTC already
    state = (await world.call("student", "GET", f"/quizzes/{world.ids['quiz']}/take")).json()["data"]
    assert (state["attemptsUsed"], state["bestScore"], state["canStart"]) == (1, 25, False)
