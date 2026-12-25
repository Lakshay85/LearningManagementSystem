"""Assignments: handing in, due dates, grading, and who may open which file."""
import asyncio
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import select

from app.clock import to_iso, utcnow
from app.config import settings
from app.models.models import Assignment, AssignmentFile, CourseEnrollment, Notification, User
from app.storage import private_files


def stored():
    root = Path(settings.PRIVATE_FILES_PATH)
    return sorted(p.read_bytes() for p in root.rglob("*") if p.is_file())


def files(*names):
    return [("files", (name, f"content of {name}".encode(), "application/x-whatever")) for name in names]


class Homework:
    def __init__(self, world):
        self.world = world

    async def create(self, publish=True, **values):
        body = {"courseId": self.world.ids["course"], "title": "Essay", **values}
        r = await self.world.call("teacher", "POST", "/assignments", json=body)
        assert r.status_code == 201, r.text
        self.world.ids["essay"] = r.json()["id"]
        self.url = f"/assignments/{r.json()['id']}"
        if publish:
            assert (await self.world.call("teacher", "POST", f"{self.url}/publish")).status_code == 200
        return self

    async def hand_in(self, name="student", text=None, keep=(), attach=()):
        data = {"keep": list(keep), **({"text": text} if text is not None else {})}
        return await self.world.call(name, "PUT", f"{self.url}/submission", data=data, files=files(*attach) or None)

    async def look(self, name="student"):
        return await self.world.call(name, "GET", self.url)

    async def submissions(self, name="teacher"):
        return await self.world.call(name, "GET", f"{self.url}/submissions")

    async def review(self, how, name="teacher", **body):
        sub = (await self.submissions()).json()["submissions"][0]["id"]
        return await self.world.call(name, "PUT", f"/assignments/submissions/{sub}/{how}", json=body)

    async def due(self, minutes):
        await self.world.update(Assignment, "essay", dueAt=utcnow() + timedelta(minutes=minutes))

    async def enroll(self, name):
        await self.world.call(name, "POST", f"/courses/{self.world.ids['course']}/enroll")


@pytest.fixture
def homework(world):
    return Homework(world)


async def test_handing_in_and_grading(homework):
    await homework.create(instructions="Write 200 words", maxPoints=20)
    before = (await homework.look()).json()
    assert before["canSubmit"] is True and before["submission"] is None
    r = await homework.hand_in(text=" My essay ", attach=["essay.pdf", "photo.PNG"])
    assert r.status_code == 200, r.text
    sent = r.json()["submission"]
    assert (sent["text"], sent["status"], sent["isLate"]) == ("My essay", "submitted", False)
    assert [f["name"] for f in sent["files"]] == ["essay.pdf", "photo.png"]

    seen = (await homework.submissions()).json()
    assert seen["submissions"][0]["studentName"] == "student L" and seen["missing"] == []
    listed = (await homework.world.call("teacher", "GET", f"/assignments/course/{homework.world.ids['course']}")).json()
    assert (listed[0]["handedIn"], listed[0]["toGrade"]) == (1, 1)

    assert (await homework.review("grade", points=20.5)).status_code == 400
    assert (await homework.review("grade", points=-1)).status_code == 422
    assert (await homework.review("grade", points=17.5, feedback="Good work")).status_code == 200
    done = (await homework.look()).json()
    assert (done["submission"]["points"], done["submission"]["feedback"], done["canSubmit"]) == (17.5, "Good work", False)
    assert (await homework.hand_in(text="Changed my mind")).status_code == 409
    assert (await homework.world.call("teacher", "PATCH", homework.url, json={"maxPoints": 10})).status_code == 400


async def test_drafts_and_other_courses_are_closed(homework):
    await homework.create(publish=False)
    course = f"/assignments/course/{homework.world.ids['course']}"
    assert (await homework.look()).status_code == 404 and (await homework.hand_in(text="x")).status_code == 404
    assert (await homework.world.call("student", "GET", course)).json() == []
    await homework.world.call("teacher", "POST", f"{homework.url}/publish")
    for name in ("outsider", "rival"):
        assert (await homework.look(name)).status_code == 403
        assert (await homework.hand_in(name, text="x")).status_code == 403
        assert (await homework.world.call(name, "GET", course)).status_code == 403
    new = {"courseId": homework.world.ids["course"], "title": "Mine"}
    for name in ("student", "rival"):
        assert (await homework.world.call(name, "POST", "/assignments", json=new)).status_code == 403
        assert (await homework.submissions(name)).status_code == 403
        for method, path in (("PATCH", ""), ("DELETE", ""), ("POST", "/publish")):
            r = await homework.world.call(name, method, homework.url + path, json={"title": "x"} if method == "PATCH" else None)
            assert r.status_code == 403, (name, method)
    assert (await homework.submissions("admin")).status_code == 200


async def test_only_the_author_and_the_teacher_open_homework(homework):
    await homework.create()
    r = await homework.world.call("teacher", "POST", f"{homework.url}/files", files=files("task.pdf"))
    task = r.json()[0]["id"]
    await homework.enroll("outsider")  # a classmate now
    mine = (await homework.hand_in(attach=["secret.docx"])).json()["submission"]["files"][0]["id"]

    async def open_file(name, file_id):
        return await homework.world.call(name, "GET", f"/assignments/files/{file_id}")
    for name in ("student", "teacher", "admin"):
        r = await open_file(name, mine)
        assert r.status_code == 200 and r.content == b"content of secret.docx"
    assert [(await open_file(n, mine)).status_code for n in ("outsider", "rival", None)] == [404, 403, 401]
    assert [(await open_file(n, task)).status_code for n in ("student", "outsider", "rival")] == [200, 200, 403]
    # a classmate cannot adopt the file either, and students cannot remove the teacher's
    assert (await homework.hand_in("outsider", keep=[mine])).status_code == 400
    assert (await homework.world.call("student", "DELETE", f"/assignments/files/{task}")).status_code == 403
    assert (await homework.world.call("teacher", "DELETE", f"/assignments/files/{mine}")).status_code == 404
    assert "student" not in (await homework.look("outsider")).text


async def test_uploads_are_always_downloads(homework, monkeypatch):
    await homework.create()
    assert private_files.clean_name("../../..\\evil\r\nX: y.PDF") == "evilX: y.pdf"
    file = (await homework.hand_in(attach=["../../..\\evil.pdf"])).json()["submission"]["files"][0]
    assert file["name"] == "evil.pdf"
    r = await homework.world.call("student", "GET", f"/assignments/files/{file['id']}")
    assert r.headers["content-type"] == "application/octet-stream" and r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["content-disposition"].startswith("attachment")
    for bad in ("page.html", "run.exe", "image.svg", "noextension"):
        r = await homework.hand_in(attach=["ok.pdf", bad])
        assert r.status_code == 400 and bad in r.json()["detail"]
    monkeypatch.setattr(private_files, "MAX_FILE_BYTES", 10)
    assert (await homework.hand_in(attach=["big.pdf"])).status_code == 413
    assert len(stored()) == 1  # nothing is left behind by the refused ones


async def test_a_new_version_replaces_the_old_one(homework):
    await homework.create()
    first = (await homework.hand_in(text="v1", attach=["a.pdf", "b.pdf"])).json()["submission"]
    keep = [f["id"] for f in first["files"] if f["name"] == "b.pdf"]
    second = (await homework.hand_in(text="v2", keep=keep, attach=["c.pdf"])).json()["submission"]
    assert second["id"] == first["id"] and second["text"] == "v2"
    assert [f["name"] for f in second["files"]] == ["b.pdf", "c.pdf"]
    assert stored() == [b"content of b.pdf", b"content of c.pdf"]
    assert (await homework.hand_in()).status_code == 400  # nothing at all
    assert (await homework.hand_in(attach=[f"{i}.pdf" for i in range(6)])).status_code == 400
    assert stored() == [b"content of b.pdf", b"content of c.pdf"]


async def test_due_dates(homework):
    due = to_iso(utcnow() + timedelta(days=2)).replace("Z", "+00:00")
    await homework.create(dueAt=due, allowLate=False)
    assert (await homework.look()).json()["isPastDue"] is False
    assert (await homework.hand_in(text="in time")).json()["submission"]["isLate"] is False
    await homework.due(-1)
    state = (await homework.look()).json()
    assert state["isPastDue"] is True and state["canSubmit"] is False
    assert (await homework.hand_in(text="late")).status_code == 409
    await homework.world.call("teacher", "PATCH", homework.url, json={"allowLate": True})
    assert (await homework.hand_in(text="late")).json()["submission"]["isLate"] is True
    r = await homework.world.call("teacher", "PATCH", homework.url, json={"dueAt": None, "title": "Longer essay"})
    assert (r.json()["dueAt"], r.json()["title"], r.json()["maxPoints"]) == (None, "Longer essay", 100)


async def test_returned_work_can_be_improved_after_the_due_date(homework):
    await homework.create(allowLate=False)
    await homework.due(5)
    await homework.hand_in(text="draft")
    await homework.due(-1)
    assert (await homework.review("return")).status_code == 422  # the student has to know why
    assert (await homework.review("return", feedback="Add sources")).status_code == 200
    state = (await homework.look()).json()
    assert (state["canSubmit"], state["submission"]["status"], state["submission"]["feedback"]) == (True, "returned", "Add sources")
    again = (await homework.hand_in(text="with sources")).json()
    assert (again["submission"]["status"], again["submission"]["isLate"], again["canSubmit"]) == ("submitted", False, False)


async def test_assignments_count_towards_the_course(homework):
    await homework.create()
    progress = f"/courses/{homework.world.ids['course']}/progress"

    async def state():
        return (await homework.world.call("student", "GET", progress)).json()
    assert ((await state())["totalItems"], (await state())["assignmentsLeft"]) == (5, 1)  # 3 lessons, a quiz, this
    await homework.hand_in(text="x")
    assert ((await state())["progress"], (await state())["assignmentsLeft"]) == (20, 0)
    await homework.review("return", feedback="Again")
    assert (await state())["progress"] == 0
    await homework.hand_in(text="y")
    await homework.review("grade", points=1)
    assert (await state())["progress"] == 20


async def test_work_that_closed_before_joining_does_not_count(homework):
    """Otherwise a student who joins later could never finish the course."""
    world = homework.world
    await homework.create(allowLate=False)
    await homework.due(-5)
    progress = f"/courses/{world.ids['course']}/progress"

    async def left(name):
        state = (await world.call(name, "GET", progress)).json()
        return state["totalItems"], state["assignmentsLeft"]

    await homework.enroll("outsider")
    assert await left("outsider") == (4, 0)

    # Someone who was there and missed it still has it open; the teacher can accept it late
    async with world.Session() as s:
        row = (await s.execute(select(CourseEnrollment).where(
            CourseEnrollment.studentId == uuid.UUID(world.ids["student"])))).scalar_one()
        row.enrolledAt = utcnow() - timedelta(days=1)
        await s.commit()
    assert await left("student") == (5, 1)
    assert (await homework.hand_in(text="x")).status_code == 409
    assert (await world.call("teacher", "PATCH", homework.url, json={"allowLate": True})).status_code == 200
    assert (await homework.hand_in(text="x")).status_code == 200
    assert await left("student") == (5, 0)
    assert await left("outsider") == (5, 1)


async def test_dashboard_lists_what_is_still_to_do(homework):
    async def due():
        return [(a["title"], a["isReturned"]) for a in
                (await homework.world.call("student", "GET", "/students/dashboard")).json()["assignments"]]
    await homework.create(title="Later")
    await homework.create(title="Closed", allowLate=False)
    await homework.due(-1)
    await homework.create(title="Soon")
    await homework.due(60)
    assert await due() == [("Soon", False), ("Later", False)]
    await homework.hand_in(text="x")
    assert await due() == [("Later", False)]
    await homework.review("return", feedback="Again")
    assert await due() == [("Soon", True), ("Later", False)]
    assert (await homework.world.call("outsider", "GET", "/students/dashboard")).json()["assignments"] == []


async def test_two_tabs_hand_in_one_submission(homework):
    await homework.create()
    results = await asyncio.gather(*[homework.hand_in(text=f"tab {i}", attach=[f"{i}.pdf"]) for i in range(4)])
    assert [r.status_code for r in results] == [200] * 4
    assert len((await homework.submissions()).json()["submissions"]) == 1 and len(stored()) == 1


async def test_files_go_with_the_assignment_the_course_and_the_student(homework):
    for remove in (lambda: homework.world.call("teacher", "DELETE", homework.url),
                   lambda: homework.world.call("admin", "DELETE", f"/admin/users/{homework.world.ids['outsider']}"),
                   lambda: homework.world.call("teacher", "DELETE", f"/courses/{homework.world.ids['course']}")):
        await homework.create()
        if (await homework.look("outsider")).status_code == 403:
            await homework.enroll("outsider")
        name = "outsider" if (await homework.hand_in("outsider", attach=["o.pdf"])).status_code == 200 else "student"
        if name == "student":
            await homework.hand_in("student", attach=["s.pdf"])
        assert len(stored()) == 1
        assert (await remove()).status_code in (200, 204)
        assert stored() == []
        async with homework.world.Session() as s:
            assert (await s.execute(select(AssignmentFile.id))).all() == []


async def test_people_hear_about_assignments(homework, mailbox):
    world = homework.world
    await world.update(User, "student", isEmailVerified=True)
    await homework.create()
    await wait_for(world, "student", 1)
    await homework.hand_in(text="x")
    await wait_for(world, "teacher", 1)
    await homework.review("grade", points=80)
    titles = await wait_for(world, "student", 2)
    assert titles == ["New assignment in Physics", "Your work was graded"]
    assert [e.to for e in mailbox] == ["student@x.com"] * 2 and "80 of 100 points" in mailbox[1].text
    await world.call("teacher", "POST", f"{homework.url}/publish")  # already published: no second message
    await asyncio.sleep(0.2)
    await wait_for(world, "student", 2)


async def wait_for(world, name, count):
    for _ in range(60):
        async with world.Session() as s:
            rows = (await s.execute(select(Notification.title).where(
                Notification.userId == uuid.UUID(world.ids[name])).order_by(Notification.createdAt))).scalars().all()
        if len(rows) >= count:
            break
        await asyncio.sleep(0.05)
    assert len(rows) == count, rows
    return rows


async def test_missing_students_are_listed(homework):
    await homework.create()
    await homework.enroll("outsider")
    await homework.hand_in(text="x")
    assert [m["name"] for m in (await homework.submissions()).json()["missing"]] == ["outsider L"]
    async with homework.world.Session() as s:
        row = (await s.execute(select(CourseEnrollment).where(
            CourseEnrollment.studentId == uuid.UUID(homework.world.ids["outsider"])))).scalar_one()
        row.status = "dropped"
        await s.commit()
    assert (await homework.submissions()).json()["missing"] == []
