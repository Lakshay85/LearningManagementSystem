"""Summaries, flashcards, practice questions, and the sources of the AI tutor's answers."""
import uuid
from datetime import timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import select, text, update

from app.clock import utcnow
from app.llm import groq_calls
from app.models.models import (
    BackgroundJob, FlashcardReview, LLMUsageLog, LearningActivity, PracticeSet, Quiz, VideoTranscript)
from app.rag import lessons as rag_lessons
from app.rag import sources
from app.study import material, practice
from tests.helpers import VECTOR, drain


class Ai:
    """Answers what the test puts into `answers`, in order. The last one repeats."""

    def __init__(self):
        self.answers, self.prompts, self.solved = [], [], groq_calls.Busy(60)

    async def ask(self, prompt, shape, *, max_tokens, user_id, feature, effort="low"):
        if shape is practice.Solved:
            if isinstance(self.solved, Exception):
                raise self.solved
            assert "Because." not in prompt  # it must not see the solution
            return shape(answers=self.solved)
        self.prompts.append(prompt)
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, Exception):
            raise answer
        return shape.model_validate(answer)


NOTES = {"summary": "Forces change motion.",
         "points": [{"text": "Friction slows things down.", "at": "0:20"}, {"text": "Invented time.", "at": "9:99"}],
         "cards": [{"front": "", "back": "Empty"}, {"front": "What does friction do?", "back": "It slows things down."},
                   {"front": "What does friction do", "back": "Twice."},
                   {"front": "Unit of force?", "back": "Newton"}]}


@pytest.fixture
def ai(monkeypatch):
    fake = Ai()
    fake.answers = [NOTES]
    monkeypatch.setattr(groq_calls, "ask", fake.ask)

    async def embed(texts):
        return [VECTOR for _ in texts]
    monkeypatch.setattr(rag_lessons, "embed", embed)
    return fake


@pytest.fixture
async def course(world, ai):
    """The video lesson has a transcript, 40 seconds long, and the tutor has read it."""
    async with world.Session() as s:
        s.add(VideoTranscript(videoId=uuid.UUID(world.ids["video"]), language="English", transcribedUntil=40,
                              createdAt=utcnow(), completedAt=utcnow(), segments=[
            {"start": i * 10.0, "end": i * 10.0 + 10, "text": f"Sentence {i} explains how friction works on a ball. " * 3}
            for i in range(4)]))
        await s.commit()
    await world.call("teacher", "POST", f"/courses/content/{world.ids['video_lesson']}/read", json={})
    await drain()
    world.lesson = f"/courses/content/{world.ids['video_lesson']}/study-material"
    world.url = f"/courses/{world.ids['course']}"
    return world


async def published(world):
    await world.call("teacher", "POST", world.lesson)
    await drain()
    r = await world.call("teacher", "PUT", f"{world.lesson}/published", json={"published": True})
    assert r.status_code == 200, r.text
    return r.json()


async def test_material_is_a_draft_until_the_teacher_publishes_it(course, ai):
    assert (await course.call("teacher", "GET", course.lesson)).json() is None
    assert (await course.call("teacher", "POST", course.lesson)).status_code == 202
    await drain()
    assert "[0:20] Sentence 2" in ai.prompts[0]
    draft = (await course.call("teacher", "GET", course.lesson)).json()
    assert draft["publishedAt"] is None and draft["summary"] == "Forces change motion."
    assert [p["startSeconds"] for p in draft["points"]] == [20, None]  # only times that are in the transcript
    assert [c["front"] for c in draft["cards"]] == ["What does friction do", "Unit of force?"]  # no duplicate
    assert (await course.call("student", "GET", course.lesson)).json() is None
    assert (await course.call("student", "GET", f"{course.url}/flashcards")).json() == []

    await course.call("teacher", "PUT", f"{course.lesson}/published", json={"published": True})
    assert len((await course.call("student", "GET", course.lesson)).json()["cards"]) == 2
    (row,) = [r for r in (await course.call("teacher", "GET", f"{course.url}/ai-lessons")).json() if r["material"]]
    assert row["material"] == {"cards": 2, "isPublished": True} and row["making"] is None


async def test_editing_keeps_what_students_know(course, ai):
    cards = (await published(course))["cards"]
    await course.call("student", "PUT", f"/flashcards/{cards[0]['id']}/review", json={"knew": True})
    body = {"summary": "Better.", "points": [], "cards": [
        {"front": "New?", "back": "Yes"}, {**cards[0], "back": "Slows motion"}, {"id": str(uuid.uuid4()), "front": "f", "back": "b"}]}
    r = await course.call("teacher", "PUT", course.lesson, json=body)
    assert r.status_code == 200, r.text
    assert [c["front"] for c in r.json()["cards"]] == ["New?", cards[0]["front"], "f"]
    assert r.json()["cards"][1]["id"] == cards[0]["id"] and r.json()["publishedAt"]
    (lesson,) = (await course.call("student", "GET", f"{course.url}/flashcards")).json()
    assert (lesson["cards"], lesson["due"]) == (3, 2)
    bad = {"summary": "", "points": [], "cards": []}
    assert (await course.call("teacher", "PUT", course.lesson, json=bad)).status_code == 422
    for who in ("student", "rival", "outsider"):
        for method, url in (("PUT", course.lesson), ("POST", course.lesson), ("PUT", f"{course.lesson}/published")):
            assert (await course.call(who, method, url, json={**body, "published": True})).status_code == 403


async def test_a_long_lesson_is_done_in_parts_and_continues_after_a_pause(course, ai, monkeypatch):
    monkeypatch.setattr(material, "PART_CHARS", 300)
    second = {"summary": "Part two.", "points": [], "cards": [{"front": "Q2", "back": "A2"}]}
    ai.answers = [NOTES, groq_calls.Busy(60)]
    await course.call("teacher", "POST", course.lesson)
    await drain()
    row = next(r for r in (await course.call("teacher", "GET", f"{course.url}/ai-lessons")).json() if r["making"])
    assert row["making"]["state"] == "waiting" and row["making"]["progress"] > 0
    ai.answers = [second, {"summary": "All of it."}]
    async with course.Session() as s:
        await s.execute(update(BackgroundJob).values(runAt=utcnow()))
        await s.commit()
    await drain()
    done = (await course.call("teacher", "GET", course.lesson)).json()
    assert done["summary"] == "All of it." and [c["front"] for c in done["cards"]][-1] == "Q2"
    assert "part 1 of 2" in ai.prompts[0] and "part 2 of 2" in ai.prompts[2] and "Part two." in ai.prompts[3]


async def test_material_needs_text_a_quota_and_permission(course, ai):
    note = f"/courses/content/{course.ids['text_lesson']}/study-material"
    assert (await course.call("teacher", "POST", note)).status_code == 409  # not read yet
    await course.call("teacher", "POST", f"/courses/content/{course.ids['text_lesson']}/read", json={})
    await drain()
    assert (await course.call("teacher", "POST", note)).status_code == 202
    await drain()
    row = next(r for r in (await course.call("teacher", "GET", f"{course.url}/ai-lessons")).json()
               if r["contentId"] == course.ids["text_lesson"])
    assert "too little text" in row["making"]["message"] and ai.prompts == []
    await course.setting("enableStudyAI", False)
    assert (await course.call("teacher", "POST", course.lesson)).status_code == 403
    assert (await course.call("student", "POST", f"{course.url}/practice", json={"focus": "course"})).status_code == 403


async def test_cards_come_back_after_growing_pauses(course, ai):
    first, second = (await published(course))["cards"]
    session = f"{course.url}/flashcards/session"
    cards = (await course.call("student", "GET", session)).json()
    assert [c["id"] for c in cards] == [first["id"], second["id"]] and cards[0]["isNew"] and cards[0]["lessonTitle"] == "Vid"

    async def review(card, knew):
        r = await course.call("student", "PUT", f"/flashcards/{card['id']}/review", json={"knew": knew})
        assert r.status_code == 200, r.text

    async def box():
        async with course.Session() as s:
            row = (await s.execute(select(FlashcardReview).where(FlashcardReview.cardId == uuid.UUID(first["id"])))).scalar_one()
            return row.box, round((row.dueAt - utcnow()).total_seconds() / 86400)

    async def later():
        async with course.Session() as s:
            await s.execute(update(FlashcardReview).values(dueAt=utcnow() - timedelta(minutes=1)))
            await s.commit()
    await review(first, True)
    await review(first, True)  # sent twice
    assert await box() == (1, 1)
    assert [c["id"] for c in (await course.call("student", "GET", session)).json()] == [second["id"]]
    assert (await course.call("student", "GET", "/students/dashboard")).json()["flashcards"] == []
    await later()
    assert (await course.call("student", "GET", "/students/dashboard")).json()["flashcards"] == [
        {"courseId": course.ids["course"], "courseTitle": "Physics", "due": 1}]
    await review(first, True)
    assert await box() == (2, 3)
    await later()
    await review(first, False)
    assert await box() == (0, 0)
    assert (await course.call("student", "GET", session)).json()[0]["id"] == first["id"]  # again, and first
    async with course.Session() as s:
        assert (await s.execute(select(LearningActivity))).scalar_one().seconds >= 15  # keeps the streak

    assert (await course.call("student", "GET", f"{session}?contentId={course.ids['text_lesson']}")).json() == []
    assert (await course.call("outsider", "PUT", f"/flashcards/{first['id']}/review", json={"knew": True})).status_code == 404
    assert (await course.call("outsider", "GET", session)).status_code == 403
    await course.call("teacher", "PUT", f"{course.lesson}/published", json={"published": False})
    assert (await course.call("student", "PUT", f"/flashcards/{first['id']}/review", json={"knew": True})).status_code == 404
    assert (await course.call("student", "GET", "/students/dashboard")).json()["flashcards"] == []


def question(words, answer="Yes", **more):
    return {"question": words, "options": ["Yes", "No", "Maybe", "Never"], "answer": answer, "explanation": "Because.",
            "about": "A", "source": 1, **more}


async def take_quiz(world, **answers):
    quiz = world.ids["quiz"]
    await world.call("student", "POST", f"/quizzes/{quiz}/start")
    r = await world.call("student", "POST", f"/quizzes/{quiz}/submit", json={"answers": [
        {"questionId": world.ids[k], "selectedAnswer": v} for k, v in answers.items()]})
    assert r.status_code == 200, r.text


async def test_practice_is_about_missed_questions_until_they_are_understood(course, ai):
    url = f"{course.url}/practice"
    assert (await course.call("student", "POST", url, json={"focus": "missed"})).status_code == 409
    await take_quiz(course, easy="3", hard="42")  # one attempt only, so the answers are known
    shown = (await course.call("student", "GET", url)).json()
    assert shown == {"missed": [{"questionText": "1+1?", "quizTitle": "Q"}], "openQuizzes": 0, "current": None}

    ai.answers = [{"questions": [
        question("1 + 1 ?"), question("6*7?"),  # both are quiz questions
        question("Which one is right?", answer="Sometimes"), question("Three options?", options=["Yes", "No", "Maybe"]),
        question("What is two plus zero?"), question("What is the sum of one and one apple?", answer="B"),
        question("How many wheels does a bicycle have?", source=99, about=None)]}]
    r = await course.call("student", "POST", url, json={"focus": "missed"})
    assert r.status_code == 201, r.text
    made = r.json()
    assert "1+1? (right answer: 2)" in ai.prompts[-1] and "Sentence 0" in ai.prompts[-1]
    assert [q["question"] for q in made["questions"]] == [
        "What is two plus zero?", "What is the sum of one and one apple?", "How many wheels does a bicycle have?"]
    first, second, third = made["questions"]
    assert first["about"] == course.ids["easy"] and second["answer"] == "No" and third["about"] is third["source"] is None
    assert first["source"] == {"contentId": course.ids["video_lesson"], "courseId": course.ids["course"], "title": "Vid",
                               "type": "video", "startSeconds": 0}

    answers = f"/practice/{made['id']}/answers"
    r = await course.call("student", "PUT", answers, json={"answers": {first["id"]: "Yes", "nonsense": "Yes", second["id"]: "7"}})
    assert r.json()["answers"] == {first["id"]: "Yes"} and r.json()["completedAt"] is None
    assert (await course.call("student", "GET", url)).json()["current"]["id"] == made["id"]
    r = await course.call("student", "PUT", answers, json={"answers": {first["id"]: "No", second["id"]: "No", third["id"]: "No"}})
    assert (r.json()["correct"], r.json()["answers"][first["id"]]) == (2, "Yes") and r.json()["completedAt"]
    after = (await course.call("student", "GET", url)).json()
    assert (after["missed"], after["current"]) == ([], None)  # two right answers about it
    assert (await course.call("outsider", "PUT", answers, json={"answers": {}})).status_code == 404


async def test_practice_never_uses_a_quiz_that_can_be_taken_again(course, ai):
    await course.update(Quiz, "quiz", maxAttempts=3)
    await take_quiz(course, easy="3", hard="41")
    shown = (await course.call("student", "GET", f"{course.url}/practice")).json()
    assert (shown["missed"], shown["openQuizzes"]) == ([], 1)
    ai.answers = [{"questions": [question("1+1?"), question("What slows a ball?"), question("Is friction a force?")]}]
    made = (await course.call("student", "POST", f"{course.url}/practice", json={"focus": "course"})).json()
    assert "1+1" not in ai.prompts[-1] and [q["question"] for q in made["questions"]] == ["What slows a ball?", "Is friction a force?"]


async def test_questions_that_the_ai_cannot_solve_itself_are_dropped(course, ai):
    ai.answers = [{"questions": [question("What slows a ball?"), question("Is friction a force?"), question("Which box is it?"),
                                 question("Does a rough floor slow a box down?")]}]
    ai.solved = {"1": "Yes", "2": "No", "3": None, "4": "Yes"}
    made = (await course.call("student", "POST", f"{course.url}/practice", json={"focus": "course"})).json()
    assert [q["question"] for q in made["questions"]] == ["What slows a ball?", "Does a rough floor slow a box down?"]


async def test_practice_when_the_ai_cannot_help(course, ai):
    url = f"{course.url}/practice"
    for trouble, code in ((groq_calls.Busy(90), 503), (groq_calls.NoAnswer(), 503), (groq_calls.Refused("secret key"), 503),
                          ({"questions": []}, 503)):
        ai.answers = [trouble]
        r = await course.call("student", "POST", url, json={"focus": "course"})
        assert r.status_code == code and "secret" not in r.text
    async with course.Session() as s:
        assert (await s.execute(select(PracticeSet))).first() is None
        await s.execute(text("UPDATE users SET \"llmDailyLimit\" = 1"))
        s.add(LLMUsageLog(userId=uuid.UUID(course.ids["student"]), feature="practice"))
        await s.commit()
    assert (await course.call("student", "POST", url, json={"focus": "course"})).status_code == 429
    assert (await course.call("outsider", "POST", url, json={"focus": "course"})).status_code == 403


def chunk(id, content, score, neighbour=False, **metadata):
    return SimpleNamespace(id=id, docId=metadata.get("lmsContentId") or "d", docName="file.pdf", content=content,
                           boostedScore=score, matchType="context" if neighbour else "vector", metadata=metadata)


async def test_tutor_answers_name_the_lesson_and_the_moment(course, ai, monkeypatch):
    lesson, home = course.ids["video_lesson"], course.ids["course"]
    found = [chunk(1, "a", .9, lmsContentId=lesson, startSeconds=0), chunk(2, "b", .5, True, lmsContentId=lesson, startSeconds=750),
             chunk(3, "c", .8, lmsDocumentId=course.ids["doc"], courseId=home),
             chunk(4, "d", .5, True, lmsDocumentId=course.ids["doc"], courseId=home),
             chunk(5, "e", .7, lmsContentId=str(uuid.uuid4())), chunk(6, "f", .6)]
    found[-1].docId = "another"
    context, numbered = await sources.number(found)
    assert [(s["n"], s["contentId"], s["title"], s.get("startSeconds")) for s in numbered] == [
        (1, lesson, "Vid", 0), (2, lesson, "Vid", 750), (3, course.ids["doc_lesson"], "Doc", None), (4, None, "file.pdf", None)]
    assert '[2] "Vid", at 12:30:\nb' in context and "\ne" not in context
    assert [s["n"] for s in sources.cited("It slows down [2]. See [1, 4], not (3) or [x] or [99].", numbered)] == [1, 2, 4]
    assert "[2]" in sources.build_prompt("Why?", context)

    monkeypatch.setattr(sources, "MAX_CONTEXT_CHARS", 3)
    context, _ = await sources.number(found[:4])
    assert '\na' in context and '\nc' in context and '\nd' not in context  # the matches before their neighbours


def test_times_and_parts():
    assert material.seconds_of("[1:02:05]", [3725]) == 3725 and material.seconds_of("12:30", [750]) == 750
    assert material.seconds_of("12:31", [750]) is None and material.seconds_of("soon", [1]) is None
    parts = material.split([(None, "x" * 5000)] * 5)
    assert [len(p) for p in parts] == [2, 2, 1]
