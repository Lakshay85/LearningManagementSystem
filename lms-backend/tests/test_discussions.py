"""Questions under lessons, the teacher's inbox, and moderation by administrators."""
import asyncio

import pytest
from sqlalchemy import select

from app.models.models import AuditLog, Course
from test_assignments import wait_for


class Talk:
    def __init__(self, world):
        self.world, self.url = world, f"/courses/content/{world.ids['text_lesson']}/posts"

    async def write(self, name, body="Why is that?", parent=None, status=201):
        r = await self.world.call(name, "POST", self.url, json={"body": body, "parentId": parent})
        assert r.status_code == status, r.text
        return r.json()

    async def read(self, name="student"):
        r = await self.world.call(name, "GET", self.url)
        assert r.status_code == 200, r.text
        return r.json()["questions"]

    async def join(self, name="outsider"):
        await self.world.call(name, "POST", f"/courses/{self.world.ids['course']}/enroll")


@pytest.fixture
def talk(world):
    return Talk(world)


async def test_question_and_answers(talk):
    await talk.join()
    asked = await talk.write("student", "  Why does it stay at rest?  ")
    assert asked["body"] == "Why does it stay at rest?" and asked["isOwn"] is True
    await talk.write("teacher", "Because no force acts on it.", parent=asked["id"])
    question = (await talk.write("outsider", "Thanks!", parent=asked["id"]))
    assert [(r["body"], r["isTeacher"]) for r in question["replies"]] == [("Because no force acts on it.", True), ("Thanks!", False)]

    seen, = await talk.read("outsider")
    assert (seen["author"], seen["isOwn"], seen["canDelete"]) == ("student L.", False, False)
    assert "@x.com" not in str(seen)
    assert (await talk.read("teacher"))[0]["author"] == "student L"  # the teacher sees the full name
    reply = question["replies"][0]["id"]
    await talk.write("student", "Nested", parent=reply, status=404)  # one level only


async def test_only_course_members_take_part(talk):
    question = await talk.write("student")
    for name, code in (("outsider", 403), ("rival", 403), (None, 401)):
        assert (await talk.world.call(name, "GET", talk.url)).status_code == code
        assert (await talk.world.call(name, "POST", talk.url, json={"body": "x"})).status_code == code
        assert (await talk.world.call(name, "DELETE", f"/posts/{question['id']}")).status_code == code
    for body in ("", "   ", "x" * 5001):
        await talk.write("student", body, status=422)


async def test_authors_edit_and_delete_their_own(talk):
    await talk.join()
    question = await talk.write("student")
    url = f"/posts/{question['id']}"
    assert (await talk.world.call("outsider", "PATCH", url, json={"body": "hacked"})).status_code == 403
    assert (await talk.world.call("teacher", "PATCH", url, json={"body": "hacked"})).status_code == 403
    assert (await talk.world.call("outsider", "DELETE", url)).status_code == 403
    r = await talk.world.call("student", "PATCH", url, json={"body": "Better question"})
    assert r.json()["body"] == "Better question" and r.json()["editedAt"]

    await talk.write("outsider", "An answer", parent=question["id"])
    assert (await talk.world.call("student", "DELETE", url)).status_code == 204
    left, = await talk.read()  # the answer of someone else stays
    assert (left["body"], left["author"], left["replies"][0]["body"]) == (None, None, "An answer")
    await talk.write("outsider", "More", parent=question["id"], status=404)
    lonely = await talk.write("student", "Never mind")
    assert (await talk.world.call("student", "DELETE", f"/posts/{lonely['id']}")).status_code == 204
    assert len(await talk.read()) == 1


async def test_the_teacher_can_remove_anything_in_the_course(talk):
    question = await talk.write("student", "Spam")
    await talk.write("student", "More spam", parent=question["id"])
    assert (await talk.world.call("teacher", "DELETE", f"/posts/{question['id']}")).status_code == 204
    assert await talk.read() == []


async def test_teacher_inbox(talk):
    async def inbox(name="teacher", query=""):
        return (await talk.world.call(name, "GET", f"/faculty/questions{query}")).json()
    first, second = await talk.write("student", "First"), await talk.write("student", "Second")
    await talk.write("teacher", "Note from me")
    box = await inbox()
    assert [q["body"] for q in box["questions"]] == ["Second", "First"] and box["unanswered"] == 2
    assert (box["questions"][0]["lessonTitle"], box["questions"][0]["courseTitle"]) == ("Text", "Physics")
    await talk.write("teacher", "Here is why", parent=first["id"])
    box = await inbox()
    assert [q["body"] for q in box["questions"]] == ["Second"] and box["unanswered"] == 1
    assert len((await inbox(query="?unanswered=false"))["questions"]) == 2
    assert (await inbox(query=f"?courseId={talk.world.ids['other']}"))["questions"] == []
    assert (await inbox("rival"))["questions"] == []
    assert (await talk.world.call("student", "GET", "/faculty/questions")).status_code == 403


async def test_who_is_told(talk):
    await talk.join()
    await wait_for(talk.world, "teacher", 1)  # the new enrollment
    question = await talk.write("student")
    assert (await wait_for(talk.world, "teacher", 2))[1] == "New question about Text"
    await talk.write("outsider", "Maybe because", parent=question["id"])
    assert (await wait_for(talk.world, "student", 1)) == ["New answer to your question about Text"]
    await talk.write("teacher", "Right", parent=question["id"])
    await wait_for(talk.world, "student", 2)
    await talk.write("student", "Thank you", parent=question["id"])
    assert (await wait_for(talk.world, "teacher", 3))[2] == "New reply about Text"
    await asyncio.sleep(0.2)
    await wait_for(talk.world, "student", 2)  # nobody hears about their own posts


async def test_admins_can_remove_posts_and_reviews(talk):
    world = talk.world
    question = await talk.write("student", "Rude 100% words")
    await talk.write("teacher", "Please stop", parent=question["id"])
    await world.call("student", "PUT", f"/courses/{world.ids['course']}/reviews/mine", json={"rating": 1, "comment": "Rude review"})
    posts = (await world.call("admin", "GET", "/admin/moderation/posts?search=100%25")).json()
    assert [(p["text"], p["authorEmail"], p["isReply"]) for p in posts["items"]] == [("Rude 100% words", "student@x.com", False)]
    review, = (await world.call("admin", "GET", "/admin/moderation/reviews?search=physics")).json()["items"]
    assert (review["text"], review["rating"], review["courseTitle"]) == ("Rude review", 1, "Physics")

    paths = f"/admin/moderation/posts/{question['id']}", f"/admin/moderation/reviews/{review['id']}"
    for path in paths:
        for name in ("student", "teacher"):
            assert (await world.call(name, "DELETE", path)).status_code == 403
        assert (await world.call("admin", "DELETE", path)).status_code == 200
        assert (await world.call("admin", "DELETE", path)).status_code == 404
    assert await talk.read() == []
    async with world.Session() as s:
        course = (await s.execute(select(Course).where(Course.title == "Physics"))).scalar_one()
        assert course.ratingCount == 0
        logged = (await s.execute(select(AuditLog.action, AuditLog.details))).all()
    assert sorted(a for a, _ in logged) == ["post.removed", "review.removed"]
    assert {d["text"] for _, d in logged} == {"Rude 100% words", "Rude review"}
