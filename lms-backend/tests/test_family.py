"""Parents: how they are linked, what they see, and what stays private."""
import asyncio
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select, text, update

from app.clock import to_iso, utcnow
from app.models.enums import NotificationType
from app.models.models import Notification, Parent, ParentInvite, User
from app.notifications.service import notification_service


async def link(world, student="student", parent="parent"):
    code = (await world.call(student, "POST", "/family/invite")).json()["code"]
    r = await world.call(parent, "POST", "/family/children", json={"code": code})
    assert r.status_code == 201, r.text
    return code


async def notes(world, name):
    await asyncio.sleep(0.2)
    async with world.Session() as s:
        return [(n.title, n.message) for n in (await s.execute(select(Notification).where(
            Notification.userId == uuid.UUID(world.ids[name])))).scalars()]


async def test_signing_up_as_a_parent(world):
    body = {"email": "Mum@x.com", "password": "long-enough", "firstName": "Mum", "lastName": "L"}
    r = await world.call(None, "POST", "/auth/parent/signup", json=body)
    assert r.status_code == 201 and r.json()["user"]["role"] == "parent"
    async with world.Session() as s:
        user = (await s.execute(select(User).where(User.email == "mum@x.com"))).scalar_one()
        assert (await s.execute(select(Parent).where(Parent.userId == user.id))).scalar_one()
    r = await world.call(None, "POST", "/auth/student/signup", json={**body, "email": "kid@x.com"})
    assert r.json()["user"]["role"] == "student"
    await world.setting("allowRegistrations", False)
    assert (await world.call(None, "POST", "/auth/parent/signup", json={**body, "email": "b@x.com"})).status_code == 403


async def test_a_code_links_once_and_the_student_hears_about_it(world, mailbox):
    async with world.Session() as s:
        await s.execute(update(User).values(isEmailVerified=True))
        await s.commit()
    first = (await world.call("student", "POST", "/family/invite")).json()["code"]
    code = (await world.call("student", "POST", "/family/invite")).json()["code"]
    assert (await world.call("parent", "POST", "/family/children", json={"code": first})).status_code == 404  # replaced
    assert (await world.call("student", "GET", "/family/parents")).json()["invite"]["code"] == code
    r = await world.call("parent", "POST", "/family/children", json={"code": f" {code.lower().replace('-', ' ')} "})
    assert r.status_code == 201 and r.json() == {"id": world.ids["student"], "name": "student L"}
    assert (await world.call("parent", "POST", "/family/children", json={"code": code})).status_code == 404
    shown = (await world.call("student", "GET", "/family/parents")).json()
    assert shown["invite"] is None and [p["email"] for p in shown["parents"]] == ["parent@x.com"]
    ((title, message),) = await notes(world, "student")
    assert "parent@x.com" in message and [m.to for m in mailbox] == ["student@x.com"]

    again = (await world.call("student", "POST", "/family/invite")).json()["code"]
    assert (await world.call("parent", "POST", "/family/children", json={"code": again})).status_code == 409


async def test_codes_expire_and_cannot_be_guessed(world):
    code = (await world.call("student", "POST", "/family/invite")).json()["code"]
    async with world.Session() as s:
        await s.execute(update(ParentInvite).values(expiresAt=utcnow() - timedelta(seconds=1)))
        await s.commit()
    assert (await world.call("student", "GET", "/family/parents")).json()["invite"] is None
    assert (await world.call("parent", "POST", "/family/children", json={"code": code})).status_code == 404
    tries = [(await world.call("parent", "POST", "/family/children", json={"code": f"AAAA-{i:04}"})).status_code for i in range(10)]
    assert tries[-1] == 429
    for who in ("student", "teacher", "admin"):
        assert (await world.call(who, "POST", "/family/children", json={"code": code})).status_code == 403
    assert (await world.call("parent", "POST", "/family/invite")).status_code == 403


async def test_a_parent_sees_progress_and_results(world):
    await link(world)
    quiz, home = world.ids["quiz"], world.ids["course"]
    await world.call("student", "POST", f"/quizzes/{quiz}/start")
    await world.call("student", "POST", f"/quizzes/{quiz}/submit", json={"answers": [
        {"questionId": world.ids["hard"], "selectedAnswer": "42"}]})
    essay = (await world.call("teacher", "POST", "/assignments", json={"courseId": home, "title": "Essay", "maxPoints": 10})).json()["id"]
    late = (await world.call("teacher", "POST", "/assignments", json={
        "courseId": home, "title": "Late", "dueAt": to_iso(utcnow() - timedelta(days=1))})).json()["id"]
    for i in (essay, late):
        await world.call("teacher", "POST", f"/assignments/{i}/publish")
    await world.call("student", "PUT", f"/assignments/{essay}/submission", data={"text": "PRIVATE ESSAY"})
    sub = (await world.call("teacher", "GET", f"/assignments/{essay}/submissions")).json()["submissions"][0]["id"]
    await world.call("teacher", "PUT", f"/assignments/submissions/{sub}/grade", json={"points": 8, "feedback": "Well done"})

    (row,) = (await world.call("parent", "GET", "/family/children")).json()
    assert (row["name"], row["activeCourses"], row["overdue"]) == ("student L", 1, 1)
    r = await world.call("parent", "GET", f"/family/children/{world.ids['student']}")
    child = r.json()
    assert [c["title"] for c in child["courses"]] == ["Physics"] and child["attendance"] == {"held": 0, "joined": 0}
    results = {x["title"]: x for x in child["results"]}
    assert (results["Q"]["percent"], results["Q"]["passed"]) == (75, True)
    assert (results["Essay"]["points"], results["Essay"]["feedback"]) == (8, "Well done")
    assert "PRIVATE ESSAY" not in r.text


async def test_a_parent_sees_only_linked_children_and_no_course_material(world):
    child = f"/family/children/{world.ids['student']}"
    assert (await world.call("parent", "GET", child)).status_code == 404
    await link(world)
    assert (await world.call("parent", "GET", child)).status_code == 200
    assert (await world.call("parent", "GET", f"/family/children/{world.ids['outsider']}")).status_code == 404
    ids = world.ids
    for method, url in [
        ("GET", f"/courses/{ids['course']}/enrolled-content"), ("GET", f"/courses/content/{ids['text_lesson']}/posts"),
        ("GET", f"/courses/{ids['course']}/live-classes"), ("GET", f"/assignments/course/{ids['course']}"),
        ("GET", f"/quizzes/{ids['quiz']}/take"), ("GET", f"/courses/{ids['course']}/flashcards"),
        ("POST", f"/courses/{ids['course']}/enroll"), ("POST", f"/payments/courses/{ids['course']}/order"),
        ("GET", "/students/dashboard"), ("GET", "/admin/users"),
    ]:
        assert (await world.call("parent", method, url)).status_code == 403, url
    r = await world.call("parent", "POST", "/v1/rag/query/stream", json={"query": "What did my child ask?"})
    assert r.status_code == 403


@pytest.mark.parametrize("who, other", [("student", "parent"), ("parent", "student")])
async def test_both_sides_can_end_the_link(world, who, other):
    await link(world)
    assert (await world.call("outsider", "DELETE", f"/family/links/{world.ids['parent']}")).status_code == 404
    assert (await world.call(who, "DELETE", f"/family/links/{world.ids[other]}")).status_code == 204
    assert (await world.call("parent", "GET", "/family/children")).json() == []
    assert any("ended the link" in message for _, message in await notes(world, other))


async def test_two_parents_two_children_and_closed_accounts(world):
    async with world.Session() as s:
        await s.execute(update(User).where(User.email == "rival@x.com").values(role="parent"))
        await s.commit()
    await link(world, "student", "parent")
    await link(world, "outsider", "parent")
    await link(world, "student", "rival")
    assert len((await world.call("student", "GET", "/family/parents")).json()["parents"]) == 2
    assert [c["name"] for c in (await world.call("parent", "GET", "/family/children")).json()] == ["outsider L", "student L"]
    async with world.Session() as s:
        await s.execute(update(User).where(User.email == "student@x.com").values(isActive=False))
        await s.commit()
    assert [c["name"] for c in (await world.call("parent", "GET", "/family/children")).json()] == ["outsider L"]
    assert (await world.call("parent", "GET", f"/family/children/{world.ids['student']}")).status_code == 404


async def test_messages_at_the_same_moment_all_arrive(world):
    """The first message also creates the user's settings, which only one of them can do."""
    for i in range(6):
        notification_service.tell_later([uuid.UUID(world.ids["outsider"])], NotificationType.FAMILY, f"n{i}", "x")
    await asyncio.sleep(0.5)
    assert sorted(title for title, _ in await notes(world, "outsider")) == [f"n{i}" for i in range(6)]


async def test_admins_can_create_parents(world):
    r = await world.call("admin", "POST", "/admin/users", json={
        "email": "dad@x.com", "password": "long-enough", "firstName": "Dad", "lastName": "L", "role": "parent"})
    assert r.status_code == 201 and r.json()["role"] == "parent"
    r = await world.call("admin", "PATCH", f"/admin/users/{world.ids['outsider']}/role", json={"role": "parent"})
    assert r.status_code == 200
    async with world.Session() as s:
        assert await s.scalar(text("SELECT count(*) FROM parents")) == 2
