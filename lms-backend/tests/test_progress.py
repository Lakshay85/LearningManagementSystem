"""Lesson progress, course completion and the dashboards built on them."""
import asyncio
import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.clock import utcnow
from app.models.models import (
    ContentProgress, CourseContent, LearningActivity, Quiz,
)
from app.progress.service import _streak


@pytest.fixture
def learn(world):
    async def report(lesson, name="student", **body):
        return await world.call(name, "PUT", f"/courses/content/{world.ids[lesson]}/progress", json=body)
    return report


async def rewind(world, seconds):
    """Pretend the last report was sent this long ago."""
    async with world.Session() as s:
        for row in (await s.execute(select(ContentProgress))).scalars():
            row.lastViewedAt = utcnow() - timedelta(seconds=seconds)
        await s.commit()


async def submit_quiz(world, name="student"):
    assert (await world.call(name, "POST", f"/quizzes/{world.ids['quiz']}/start")).status_code == 200
    r = await world.call(name, "POST", f"/quizzes/{world.ids['quiz']}/submit", json={"answers": []})
    assert r.status_code == 200, r.text


async def test_course_is_finished_only_when_everything_is_done(world, learn):
    url = f"/courses/{world.ids['course']}/progress"
    start = (await world.call("student", "GET", url)).json()
    assert (start["progress"], start["completedItems"], start["totalItems"]) == (0, 0, 4)  # 3 lessons + 1 quiz

    r = await learn("doc_lesson", completed=True)
    assert r.status_code == 200 and r.json()["progress"] == 25
    assert (await learn("doc_lesson", completed=True)).json()["progress"] == 25  # not counted twice
    await learn("text_lesson", completed=True)
    assert (await learn("video_lesson", positionSeconds=50, durationSeconds=100)).json()["progress"] == 50
    state = (await learn("video_lesson", positionSeconds=90, durationSeconds=100)).json()
    assert state["progress"] == 75 and state["status"] == "active"
    assert state["lessons"][world.ids["video_lesson"]] == {"positionSeconds": 90, "completed": True}

    await submit_quiz(world)
    done = (await world.call("student", "GET", url)).json()
    assert done["progress"] == 100 and done["status"] == "completed" and done["completedAt"]
    assert done["completedQuizIds"] == [world.ids["quiz"]]
    listed = (await world.call("student", "GET", "/courses/enrolled/my-courses")).json()[0]
    assert float(listed["progress"]) == 100

    # a lesson added later must not take the completion away
    async with world.Session() as s:
        s.add(CourseContent(title="New", contentType="text", order=9, sectionId=uuid.UUID(world.ids["section"]),
                            courseId=uuid.UUID(world.ids["course"])))
        await s.commit()
    after = (await world.call("student", "GET", url)).json()
    assert (after["progress"], after["status"], after["totalItems"]) == (100, "completed", 5)


async def test_only_things_a_student_can_finish_are_counted(world, learn):
    await world.update(Quiz, "quiz", status="draft")
    await world.update(CourseContent, "video_lesson", videoId=None)  # the teacher deleted the video
    assert (await learn("doc_lesson", completed=True)).json()["totalItems"] == 2


async def test_progress_cannot_be_set_from_the_browser(world, learn):
    c = world.ids["course"]
    assert (await world.call("student", "PATCH", f"/courses/{c}/progress", json={"progress": 100})).status_code == 405
    for name in ("outsider", "rival"):
        assert (await learn("doc_lesson", name=name, completed=True)).status_code == 403
        assert (await world.call(name, "GET", f"/courses/{c}/progress")).status_code == 403
    assert (await learn("doc_lesson", name=None)).status_code == 401
    assert (await learn("doc_lesson", positionSeconds=-5)).status_code == 422
    async with world.Session() as s:
        quiz_lesson = CourseContent(title="Q", contentType="quiz", order=5, quizId=uuid.UUID(world.ids["quiz"]),
                                    sectionId=uuid.UUID(world.ids["section"]), courseId=uuid.UUID(c))
        s.add(quiz_lesson)
        await s.commit()
        world.ids["quiz_lesson"] = str(quiz_lesson.id)
    assert (await learn("quiz_lesson", completed=True)).status_code == 400


async def test_learning_time_is_limited_to_time_that_passed(world, learn):
    async def seconds():
        async with world.Session() as s:
            return (await s.execute(select(LearningActivity.seconds))).scalar()

    await learn("video_lesson", learnedSeconds=50)  # nothing to measure from on the first report
    assert await seconds() is None
    await rewind(world, 15)
    await learn("video_lesson", learnedSeconds=15)
    assert await seconds() == 15
    await learn("video_lesson", learnedSeconds=60)  # straight after: only the small slack is credited
    assert await seconds() <= 21
    await rewind(world, 5000)
    before = await seconds()
    await learn("video_lesson", learnedSeconds=5000)
    assert await seconds() == before + 60


async def test_reports_arriving_together_are_all_kept(world, learn):
    results = await asyncio.gather(*[learn(x, completed=True) for x in
                                     ("doc_lesson", "text_lesson", "video_lesson", "doc_lesson")])
    assert [r.status_code for r in results] == [200] * 4
    state = (await world.call("student", "GET", f"/courses/{world.ids['course']}/progress")).json()
    assert state["completedItems"] == 3
    async with world.Session() as s:
        assert (await s.execute(select(LearningActivity.itemsCompleted))).scalars().all() == [3]


async def test_resume_points_at_the_last_open_lesson(world, learn):
    async def resume():
        return (await world.call("student", "GET", "/students/dashboard")).json()["continueLearning"]

    assert (await resume())["lesson"]["contentId"] == world.ids["doc_lesson"]  # nothing opened: the first lesson
    await learn("doc_lesson")
    await learn("video_lesson", positionSeconds=42, durationSeconds=100)
    here = await resume()
    assert here["courseTitle"] == "Physics"
    assert here["lesson"] == {"contentId": world.ids["video_lesson"], "title": "Vid", "contentType": "video",
                              "positionSeconds": 42}
    await learn("video_lesson", completed=True)
    assert (await resume())["lesson"]["contentId"] == world.ids["doc_lesson"]
    for lesson in ("doc_lesson", "text_lesson"):
        await learn(lesson, completed=True)
    assert await resume() is None  # only the quiz is left


async def test_student_dashboard_shows_real_numbers(world, learn):
    today = date.today()
    async with world.Session() as s:
        me, course = uuid.UUID(world.ids["student"]), uuid.UUID(world.ids["course"])
        for ago, secs in ((1, 600), (2, 300), (4, 60), (30, 9999)):
            s.add(LearningActivity(studentId=me, courseId=course, day=today - timedelta(days=ago), seconds=secs))
        await s.commit()
    await learn("doc_lesson", completed=True)
    await submit_quiz(world)

    d = (await world.call("student", "GET", "/students/dashboard")).json()
    assert d["summary"] == {"activeCourses": 1, "completedCourses": 0, "lessonsCompleted": 1, "quizzesTaken": 1,
                            "averageQuizScore": 0.0, "secondsThisWeek": 960}
    assert d["streakDays"] == 3
    assert [a["seconds"] for a in d["activity"]] == [0, 0, 60, 0, 300, 600, 0]
    assert d["activity"][-1]["date"] == today.isoformat()
    assert d["courses"] == [{"courseId": world.ids["course"], "title": "Physics", "instructor": "teacher L",
                             "progress": 50.0, "status": "active", "certificateCode": None}]

    empty = (await world.call("outsider", "GET", "/students/dashboard")).json()
    assert empty["courses"] == [] and empty["continueLearning"] is None and empty["streakDays"] == 0
    assert empty["summary"]["averageQuizScore"] is None
    assert (await world.call("teacher", "GET", "/students/dashboard")).status_code == 403


def test_streak():
    t = date(2026, 12, 24)
    ago = lambda *days: [t - timedelta(days=d) for d in days]  # noqa: E731
    assert _streak([], t) == 0
    assert _streak(ago(0), t) == 1
    assert _streak(ago(1, 2, 3), t) == 3  # not studied yet today
    assert _streak(ago(2, 3), t) == 0
    assert _streak(ago(0, 1, 3), t) == 2


async def test_faculty_engagement_covers_only_their_courses(world):
    today = date.today()
    async with world.Session() as s:
        student, outsider = uuid.UUID(world.ids["student"]), uuid.UUID(world.ids["outsider"])
        mine, other = uuid.UUID(world.ids["course"]), uuid.UUID(world.ids["other"])
        for who, course, ago, secs in ((student, mine, 0, 100), (student, mine, 3, 50), (outsider, mine, 29, 10),
                                       (student, mine, 30, 7), (student, mine, 60, 1000), (student, other, 0, 500)):
            s.add(LearningActivity(studentId=who, courseId=course, day=today - timedelta(days=ago), seconds=secs))
        await s.commit()
    r = await world.call("teacher", "GET", "/faculty/engagement")
    assert r.json() == {"days": 30, "activeStudents": 2, "activeStudentsBefore": 1, "learningSeconds": 160,
                        "learningSecondsBefore": 7}
    assert (await world.call("student", "GET", "/faculty/engagement")).status_code == 403
