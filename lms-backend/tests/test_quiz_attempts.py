"""Quiz timer, saved answers, retakes, and when the correct answers may be seen."""
import asyncio
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select

from app.clock import utcnow
from app.models.models import Quiz, QuizAttempt, QuizSubmission


class QuizClient:
    def __init__(self, world):
        self.world, self.url = world, f"/quizzes/{world.ids['quiz']}"

    async def rules(self, **values):
        await self.world.update(Quiz, "quiz", **values)

    async def start(self, name="student"):
        return await self.world.call(name, "POST", f"{self.url}/start")

    async def look(self, name="student"):
        r = await self.world.call(name, "GET", f"{self.url}/take")
        assert r.status_code == 200, r.text
        return r.json()["data"]

    async def send(self, how, name="student", **answers):
        body = {"answers": [{"questionId": self.world.ids[k], "selectedAnswer": v} for k, v in answers.items()]}
        method, path = ("PUT", "answers") if how == "save" else ("POST", "submit")
        return await self.world.call(name, method, f"{self.url}/{path}", json=body)

    async def move_deadline(self, seconds):
        """Pretend the attempt runs out this many seconds from now."""
        async with self.world.Session() as s:
            attempt = (await s.execute(select(QuizAttempt).where(QuizAttempt.submittedAt.is_(None)))).scalar_one()
            attempt.expiresAt = utcnow() + timedelta(seconds=seconds)
            await s.commit()


@pytest.fixture
def quiz(world):
    return QuizClient(world)


async def test_questions_stay_hidden_until_the_quiz_starts(quiz):
    await quiz.rules(timeLimitMinutes=30)
    before = await quiz.look()
    assert before["attempt"] is None and before["canStart"] is True and "1+1?" not in str(before)
    assert (before["timeLimitMinutes"], before["maxAttempts"], before["passingScore"]) == (30, 1, 50)

    r = await quiz.start()
    attempt = r.json()["data"]
    assert r.status_code == 200 and [q["questionText"] for q in attempt["questions"]] == ["1+1?", "6*7?"]
    assert 1790 <= attempt["secondsLeft"] <= 1800
    assert "correctAnswer" not in r.text and "explanation" not in r.text


async def test_quiz_must_be_started_and_only_by_enrolled_students(quiz):
    assert (await quiz.send("submit", easy="2")).status_code == 409
    for name in ("outsider", "rival"):
        assert (await quiz.start(name)).status_code == 403
        assert (await quiz.send("save", name)).status_code == 403
    await quiz.rules(status="draft")
    assert (await quiz.start()).status_code == 404


async def test_reopening_continues_the_same_attempt(quiz):
    await quiz.rules(timeLimitMinutes=10, shuffleQuestions=True)
    first = (await quiz.start()).json()["data"]
    assert (await quiz.send("save", easy="2")).status_code == 200
    await quiz.move_deadline(100)
    again = (await quiz.start()).json()["data"]
    assert again["id"] == first["id"] and again["questions"] == first["questions"]  # same shuffled order
    assert again["answers"] == {quiz.world.ids["easy"]: "2"}
    assert again["secondsLeft"] <= 100  # the clock did not start over
    assert (await quiz.look())["attempt"]["id"] == first["id"]


async def test_late_answers_do_not_count(quiz):
    await quiz.rules(timeLimitMinutes=10)
    await quiz.start()
    await quiz.send("save", easy="2")
    await quiz.move_deadline(-5)  # the automatic submit arrives a moment late: accepted
    assert (await quiz.send("save", hard="42")).status_code == 200
    await quiz.move_deadline(-60)
    r = await quiz.send("submit", easy="3", hard="41")
    assert r.status_code == 200
    assert r.json()["data"]["bestScore"] == 100  # what was saved in time, not the late change


async def test_an_abandoned_attempt_is_handed_in_with_its_saved_answers(quiz):
    await quiz.rules(timeLimitMinutes=10)
    await quiz.start()
    await quiz.send("save", hard="42")
    await quiz.move_deadline(-3600)
    rows = (await quiz.world.call("teacher", "GET", f"{quiz.url}/submissions")).json()["data"]
    assert [(r["score"], r["attemptNumber"], r["passed"]) for r in rows] == [(75.0, 1, True)]
    state = await quiz.look()
    assert state["attempt"] is None and state["passed"] is True
    progress = await quiz.world.call("student", "GET", f"/courses/{quiz.world.ids['course']}/progress")
    assert progress.json()["completedQuizIds"] == [quiz.world.ids["quiz"]]


async def test_retakes_until_passed_and_answers_only_at_the_end(quiz):
    await quiz.rules(maxAttempts=3)
    await quiz.start()
    failed = (await quiz.send("submit", easy="2")).json()["data"]
    assert (failed["bestScore"], failed["passed"], failed["attemptsLeft"], failed["canStart"]) == (25, False, 2, True)
    assert failed["review"] is None  # would give away the next attempt
    assert "correctAnswer" not in str(failed) and "'42'" not in str(failed)

    await quiz.start()
    passed = (await quiz.send("submit", easy="3", hard="42")).json()["data"]
    assert (passed["bestScore"], passed["passed"], passed["canStart"]) == (75, True, False)
    assert [s["score"] for s in passed["submissions"]] == [25, 75]
    assert [a["correctAnswer"] for a in passed["review"]] == ["2", "42"]
    r = await quiz.start()
    assert r.status_code == 409 and "passed" in r.json()["detail"]


async def test_attempts_run_out(quiz):
    await quiz.start()
    done = (await quiz.send("submit")).json()["data"]
    assert (done["bestScore"], done["attemptsLeft"], done["canStart"]) == (0, 0, False)
    assert done["review"] is not None
    r = await quiz.start()
    assert r.status_code == 409 and "all your attempts" in r.json()["detail"]
    await quiz.rules(maxAttempts=None)  # the teacher allows more
    assert (await quiz.look())["review"] is None
    assert (await quiz.start()).status_code == 200


async def test_a_lower_retake_does_not_lower_the_result(quiz):
    await quiz.rules(maxAttempts=None, passingScore=90)
    for answers in ({"hard": "42"}, {"easy": "2"}):
        await quiz.start()
        await quiz.send("submit", **answers)
    assert (await quiz.look())["bestScore"] == 75
    dashboard = (await quiz.world.call("student", "GET", "/students/dashboard")).json()
    assert dashboard["summary"]["quizzesTaken"] == 1 and dashboard["summary"]["averageQuizScore"] == 75


async def test_made_up_answers_are_ignored(quiz):
    await quiz.start()
    body = {"answers": [{"questionId": str(uuid.uuid4()), "selectedAnswer": "2"},
                        {"questionId": quiz.world.ids["easy"], "selectedAnswer": "not an option"}]}
    assert (await quiz.world.call("student", "PUT", f"{quiz.url}/answers", json=body)).status_code == 200
    assert (await quiz.look())["attempt"]["answers"] == {}


async def test_two_tabs_share_one_attempt_and_one_result(quiz):
    started = await asyncio.gather(*[quiz.start() for _ in range(4)])
    assert [r.status_code for r in started] == [200] * 4
    assert len({r.json()["data"]["id"] for r in started}) == 1
    sent = await asyncio.gather(*[quiz.send("submit", easy="2", hard="42") for _ in range(4)])
    assert sorted(r.status_code for r in sent) == [200, 409, 409, 409]
    async with quiz.world.Session() as s:
        assert len((await s.execute(select(QuizSubmission.id))).all()) == 1


async def test_teacher_sets_and_clears_the_rules(quiz):
    async def patch(**body):
        r = await quiz.world.call("teacher", "PATCH", quiz.url, json=body)
        return r.status_code, r.json().get("data")
    code, data = await patch(timeLimitMinutes=20, maxAttempts=2, shuffleQuestions=True)
    assert code == 200 and (data["timeLimitMinutes"], data["maxAttempts"], data["shuffleQuestions"]) == (20, 2, True)
    code, data = await patch(timeLimitMinutes=None, maxAttempts=None, title="New name")
    assert (data["timeLimitMinutes"], data["maxAttempts"], data["title"], data["passingScore"]) == (None, None, "New name", 50)
    for bad in ({"timeLimitMinutes": 0}, {"maxAttempts": 0}, {"passingScore": 101}):
        assert (await patch(**bad))[0] == 422
