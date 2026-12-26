"""Who can reach what: accounts, course material, quizzes and the AI endpoints."""
import uuid

import pytest
from jose import jwt
from sqlalchemy import select

from conftest import PASSWORD, fake_rag, fake_streaming
from app.config import Settings, settings
from app.models.models import Course, CourseContent, CourseEnrollment, User, Video

# ---------- accounts ----------

async def test_only_admin_routes_can_list_or_delete_users(world):
    for name in (None, "student", "teacher"):
        assert (await world.call(name, "DELETE", "/users")).status_code in (401, 403, 404, 405)
        assert (await world.call(name, "GET", "/users")).status_code in (401, 403, 404, 405)
        r = await world.call(name, "DELETE", f"/users/{world.ids['rival']}")
        assert r.status_code in (401, 403, 404, 405)
    async with world.Session() as s:
        assert len((await s.execute(select(User.id))).all()) == 6  # nobody was deleted


async def test_responses_never_carry_credentials(world):
    await world.update(Video, "video", visibility="public")
    paths = [("student", "/courses/published"), ("student", f"/courses/public/{world.ids['course']}"),
             ("student", f"/courses/{world.ids['course']}"), ("student", "/courses/enrolled/my-courses"),
             ("student", f"/courses/{world.ids['course']}/enrolled-content"),
             (None, "/videos/public"), (None, "/videos"), (None, f"/videos/{world.ids['video']}")]
    for name, path in paths:
        r = await world.call(name, "GET", path)
        assert r.status_code == 200, (path, r.text)
        assert "refresh-teacher" not in r.text and '"password"' not in r.text, path
        assert "teacher@x.com" not in r.text, path


async def test_deactivated_user_is_locked_out_at_once(world):
    assert (await world.call("student", "GET", "/courses/published")).status_code == 200
    await world.update(User, "student", isActive=False)
    assert (await world.call("student", "GET", "/courses/published")).status_code == 401
    refresh = jwt.encode({"sub": world.ids["student"], "role": "student"}, settings.JWT_REFRESH_SECRET, algorithm="HS256")
    await world.update(User, "student", refreshToken=refresh)
    assert (await world.call(None, "POST", "/auth/refresh", json={"refreshToken": refresh})).status_code == 401


async def test_role_comes_from_the_database_not_the_token(world):
    await world.update(User, "teacher", role="student")
    assert (await world.call("teacher", "GET", "/courses/my-courses")).status_code == 403


async def test_faculty_signup_waits_for_approval(world):
    body = dict(email="New.Teacher@x.com", password=PASSWORD, firstName="N", lastName="T")
    r = await world.call(None, "POST", "/auth/faculty/signup", json=body)
    assert r.status_code == 201 and r.json()["pendingApproval"] is True
    assert "accessToken" not in r.cookies
    login = dict(email=body["email"], password=PASSWORD)
    r = await world.call(None, "POST", "/auth/login", json=login)
    assert r.status_code == 403 and "approv" in r.json()["detail"]
    # a wrong password must not reveal that the account exists and is pending
    r = await world.call(None, "POST", "/auth/login", json=dict(login, password="nope"))
    assert r.status_code == 401 and r.json()["detail"] == "Invalid credentials"

    pending = (await world.call("admin", "GET", "/admin/users?status=pending")).json()["items"]
    assert [u["email"].lower() for u in pending] == ["new.teacher@x.com"]
    r = await world.call("admin", "PATCH", f"/admin/users/{pending[0]['id']}/status", json={"isActive": True})
    assert r.status_code == 200
    r = await world.call(None, "POST", "/auth/login", json=dict(login, email="new.teacher@X.com"))
    assert r.status_code == 200, r.text


async def test_admin_settings_take_effect(world):
    body = dict(email="a@x.com", password=PASSWORD, firstName="A", lastName="B")
    await world.setting("defaultDailyLLMLimit", 7)
    assert (await world.call(None, "POST", "/auth/student/signup", json=body)).status_code == 201
    async with world.Session() as s:
        assert (await s.execute(select(User.llmDailyLimit).where(User.email == "a@x.com"))).scalar() == 7

    await world.setting("requireFacultyApproval", False)
    r = await world.call(None, "POST", "/auth/faculty/signup", json=dict(body, email="b@x.com"))
    assert r.status_code == 201 and "accessToken" in r.cookies

    await world.setting("allowRegistrations", False)
    for kind in ("student", "faculty"):
        r = await world.call(None, "POST", f"/auth/{kind}/signup", json=dict(body, email=f"{kind}@y.com"))
        assert r.status_code == 403

    await world.setting("enableStudentRAG", False)
    r = await world.call("student", "POST", "/v1/rag/query/stream", json={"query": "hi"})
    assert r.status_code == 403
    await world.setting("enableQuizAI", False)
    r = await world.call("teacher", "POST", "/quizzes/generate", json={"courseId": world.ids["course"], "title": "x"})
    assert r.status_code == 403


# ---------- course material ----------

async def test_documents_and_videos_need_enrollment(world):
    doc, video = f"/courses/documents/{world.ids['doc']}", f"/videos/stream/{world.ids['video']}"
    for path in (f"{doc}/download", f"{doc}/preview", video):
        for name in ("student", "teacher", "admin"):
            assert (await world.call(name, "GET", path)).status_code == 200, (name, path)
        for name in ("outsider", "rival"):
            assert (await world.call(name, "GET", path)).status_code == 403, (name, path)


async def test_lesson_text_is_hidden_until_enrolled(world):
    for path in (f"/courses/public/{world.ids['course']}", f"/courses/{world.ids['course']}"):
        r = await world.call("outsider", "GET", path)
        assert r.status_code == 200 and "SECRET LESSON" not in r.text, path
    r = await world.call("student", "GET", f"/courses/{world.ids['course']}/enrolled-content")
    assert "SECRET LESSON" in r.text
    async with world.Session() as s:  # hiding it from a response must not erase it
        assert "SECRET LESSON" in (await s.execute(select(CourseContent.textContent))).scalars().all()


async def test_draft_course_is_hidden_from_students(world):
    await world.update(Course, "other", status="draft")
    assert (await world.call("student", "GET", f"/courses/{world.ids['other']}")).status_code == 404


async def test_finishing_a_course_keeps_access(world):
    c = world.ids["course"]
    async with world.Session() as session:
        enrollment = await session.get(CourseEnrollment, (await world.enrollment()).id)
        enrollment.status, enrollment.progress = "completed", 100
        await session.commit()
    assert (await world.call("student", "GET", f"/courses/{c}/enrolled-content")).status_code == 200
    assert len((await world.call("student", "GET", "/courses/enrolled/my-courses")).json()) == 1
    assert (await world.call("student", "GET", f"/courses/{c}/enrollment-status")).json()["isEnrolled"] is True
    assert (await world.call("student", "GET", f"/videos/stream/{world.ids['video']}")).status_code == 200
    assert (await world.call("student", "GET", f"/quizzes/{world.ids['quiz']}/take")).status_code == 200
    # enrolling again must not wipe the completion
    assert (await world.call("student", "POST", f"/courses/{c}/enroll")).status_code == 409
    assert (await world.enrollment()).status == "completed"


async def test_view_count_ignores_seeking(world):
    path = f"/videos/stream/{world.ids['video']}"
    for rng in ("bytes=0-", "bytes=4-", "bytes=7-9"):
        assert (await world.call("student", "GET", path, headers={"Range": rng})).status_code == 206
    async with world.Session() as s:
        assert (await s.get(Video, uuid.UUID(world.ids["video"]))).viewCount == 1


async def test_my_stats_works(world):
    r = await world.call("teacher", "GET", "/courses/my-stats")
    assert r.status_code == 200 and r.json()["publishedCourses"] == 1


async def test_discount_can_be_removed(world):
    path = f"/courses/{world.ids['course']}"
    r = await world.call("teacher", "PATCH", path, json={"isFree": False, "price": 500, "discountPrice": 300})
    assert r.status_code == 200, r.text
    r = await world.call("teacher", "PATCH", path, json={"discountPrice": None})
    assert r.status_code == 200 and r.json()["discountPrice"] is None and float(r.json()["price"]) == 500


# ---------- quizzes ----------

async def test_only_the_course_owner_manages_quizzes(world):
    quiz, question = f"/quizzes/{world.ids['quiz']}", f"/quizzes/questions/{world.ids['easy']}"
    new = {"questionText": "?", "options": ["a", "b"], "correctAnswer": "a"}
    attempts = [("GET", quiz, None), ("GET", f"{quiz}/submissions", None), ("PATCH", quiz, {"title": "hacked"}),
                ("GET", f"/quizzes/course/{world.ids['course']}", None), ("POST", f"{quiz}/questions", new),
                ("PATCH", question, {"points": 9}), ("DELETE", question, None),
                ("POST", "/quizzes", {"courseId": world.ids["course"], "title": "mine"}),
                ("POST", "/quizzes/generate", {"courseId": world.ids["course"], "title": "mine"}),
                ("POST", f"{quiz}/archive", None), ("POST", f"{quiz}/publish", None), ("DELETE", quiz, None)]
    for method, path, body in attempts:
        r = await world.call("rival", method, path, json=body)
        assert r.status_code == 403, (method, path, r.status_code)
    assert (await world.call("teacher", "GET", quiz)).json()["data"]["title"] == "Q"
    assert (await world.call("admin", "GET", quiz)).status_code == 200


async def test_quiz_needs_enrollment_and_scores_by_points(world):
    quiz = f"/quizzes/{world.ids['quiz']}"
    answers = {"answers": [{"questionId": world.ids["hard"], "selectedAnswer": "42"},
                           {"questionId": world.ids["easy"], "selectedAnswer": "3"}]}
    assert (await world.call("outsider", "POST", f"{quiz}/start")).status_code == 403
    assert (await world.call("outsider", "POST", f"{quiz}/submit", json=answers)).status_code == 403
    assert (await world.call("outsider", "GET", f"/quizzes/course/{world.ids['course']}/published")).status_code == 403

    assert (await world.call("student", "POST", f"{quiz}/start")).status_code == 200
    r = await world.call("student", "POST", f"{quiz}/submit", json=answers)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["submissions"][0]["totalCorrect"] == 1
    assert data["bestScore"] == 75.0 and data["passed"] is True  # 3 of 4 points
    assert (await world.call("student", "POST", f"{quiz}/submit", json=answers)).status_code == 409


# ---------- AI ----------

def stream_filters():
    return [kw["filters"] for name, _, kw in fake_streaming.calls if name == "query_stream"]


async def test_ai_chat_is_limited_to_the_students_courses(world):
    ask = "/v1/rag/query/stream"
    course, other = world.ids["course"], world.ids["other"]
    assert (await world.call(None, "POST", ask, json={"query": "hi"})).status_code == 401
    assert (await world.call("student", "POST", ask, json={"query": "hi", "filters": {"courseId": other}})).status_code == 403
    assert (await world.call("student", "POST", "/v1/rag/sessions", json={"courseId": other})).status_code == 403
    assert stream_filters() == []

    # the browser cannot widen its own search or speak as someone else
    sneaky = {"query": "hi", "filters": {"courseIds": [other], "userId": world.ids["admin"], "uploaderId": "x"}}
    assert (await world.call("student", "POST", ask, json=sneaky)).status_code == 200
    assert (await world.call("student", "POST", ask, json={"query": "hi", "filters": {"courseId": course}})).status_code == 200
    assert (await world.call("outsider", "POST", ask, json={"query": "hi"})).status_code == 200
    assert (await world.call("admin", "POST", ask, json={"query": "hi"})).status_code == 200
    mine, one, none, everything = stream_filters()
    assert mine == {"userId": world.ids["student"], "courseIds": [course]}
    assert one["courseIds"] == [course]
    assert none["courseIds"] == []
    assert everything.get("courseIds") is None


async def test_ai_ingestion_needs_the_course_owner(world):
    course = world.ids["course"]
    text = {"content": "c", "fileName": "f", "metadata": {"courseId": course}}
    video = {"transcript": "t", "videoName": "v", "metadata": {"courseId": course}}
    upload = {"files": {"file": ("a.txt", b"hello", "text/plain")}}
    for name, expected in ((None, 401), ("student", 403), ("rival", 403)):
        assert (await world.call(name, "POST", "/v1/rag/ingest/text", json=text)).status_code == expected
        assert (await world.call(name, "POST", "/v1/rag/ingest/video", json=video)).status_code == expected
        r = await world.call(name, "POST", "/v1/rag/ingest/document", data={"metadata": f'{{"courseId": "{course}"}}'}, **upload)
        assert r.status_code == expected
        assert (await world.call(name, "POST", "/ingest/upload", data={"courseId": course}, **upload)).status_code == expected
        r = await world.call(name, "DELETE", f"/v1/rag/document/{uuid.uuid4()}")
        assert r.status_code in ((expected,) if name != "rival" else (403, 404))
    assert [c for c in fake_rag.calls if c[0].startswith("ingest") or c[0].startswith("delete")] == []
    assert (await world.call("teacher", "POST", "/v1/rag/ingest/text", json=text)).status_code == 201
    assert (await world.call("teacher", "POST", "/v1/rag/ingest/text", json={"content": "c", "fileName": "f"})).status_code == 400


async def test_batch_ingestion_by_server_path_is_gone(world, tmp_path):
    victim = tmp_path / "victim.txt"
    victim.write_text("keep me")
    body = {"documents": [{"filePath": str(victim), "fileName": "x", "type": "text"}]}
    for name in (None, "student", "teacher", "admin"):
        assert (await world.call(name, "POST", "/ingest/batch", json=body)).status_code in (404, 405)
    assert victim.exists()


async def test_deleting_a_document_removes_it_from_the_ai(world):
    async with world.Session() as s:
        content = (await s.execute(select(CourseContent.id).where(CourseContent.contentType == "document"))).scalar()
    r = await world.call("teacher", "DELETE", f"/courses/content/{content}")
    assert r.status_code == 200, r.text
    assert ("delete_lms_document", (world.ids["doc"],), {}) in fake_rag.calls
    assert (await world.call("teacher", "DELETE", f"/courses/{world.ids['course']}")).status_code == 200
    assert ("delete_course_material", (world.ids["course"],), {}) in fake_rag.calls


# ---------- configuration ----------

def test_production_refuses_example_secrets():
    good = {"JWT_ACCESS_SECRET": "a" * 40, "JWT_REFRESH_SECRET": "b" * 40}
    Settings(NODE_ENV="production", **good).check_production_secrets()
    Settings(NODE_ENV="development", JWT_ACCESS_SECRET="short").check_production_secrets()
    for bad in ("", "short", "your-super-secret-jwt-key-change-in-production"):
        with pytest.raises(RuntimeError, match="JWT_ACCESS_SECRET"):
            Settings(NODE_ENV="production", **{**good, "JWT_ACCESS_SECRET": bad}).check_production_secrets()
