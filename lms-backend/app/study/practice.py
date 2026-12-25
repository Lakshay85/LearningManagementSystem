"""Practice questions made for one student, about what they got wrong in quizzes or about the whole course.

Only quizzes that the student cannot take again are used. Practising the others would give their answers away.
Practice has no grade and does not count towards the course.
"""
import random
from difflib import SequenceMatcher
from typing import Any, Dict, List, Literal, Optional, Tuple
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import to_iso, utcnow
from app.courses.access import parse_id
from app.llm import groq_calls
from app.llm.providers import UsageTracker
from app.models.enums import QuizStatus
from app.models.models import Course, PracticeSet, Quiz
from app.progress.service import add_activity
from app.quiz.attempts import state_of
from app.rag import lessons as rag_lessons
from app.rag.db_service import rag_db_service
from app.rag.sources import describe, lesson_of, lessons_of
from app.study.material import plain

QUESTIONS = 5
TO_WRITE = 7  # some do not pass the check
MISSED_PER_SET = 4
KNOWN_AFTER = 2  # right answers in practice until a missed question counts as understood
TOO_SIMILAR = 0.85
MATERIAL_CHARS = 9000
MAX_SECONDS = 600  # learning time counted for one set


class WrittenQuestion(BaseModel):
    question: str = ""
    options: List[str] = []
    answer: str = ""
    explanation: str = ""
    about: Optional[str] = None
    source: Optional[int] = None


class Written(BaseModel):
    questions: List[WrittenQuestion]


class Solved(BaseModel):
    answers: Dict[str, Optional[str]]


async def _missed(db: AsyncSession, course_id: UUID, student_id: UUID) -> Tuple[List[Dict[str, Any]], int, List[str]]:
    """Questions this student got wrong and has not understood since, the number of quizzes that can still be
    taken, and the text of every quiz question in the course."""
    quizzes = (await db.execute(select(Quiz).where(
        Quiz.courseId == course_id, Quiz.status != QuizStatus.DRAFT.value)
        .options(selectinload(Quiz.questions)))).scalars().all()
    sets = (await db.execute(select(PracticeSet).where(
        PracticeSet.courseId == course_id, PracticeSet.studentId == student_id,
        PracticeSet.completedAt.is_not(None)))).scalars().all()
    missed, still_open = [], 0
    for quiz in quizzes:
        state = await state_of(db, quiz, student_id)
        if not state["reveal"]:
            still_open += quiz.status == QuizStatus.PUBLISHED.value
            continue
        best = state["best"]
        for answer in best.answers:
            if answer["isCorrect"]:
                continue
            right = sum(q["about"] == answer["questionId"] and s.answers.get(q["id"]) == q["answer"]
                        for s in sets if s.completedAt > best.submittedAt for q in s.questions)
            if right < KNOWN_AFTER:
                missed.append({"questionId": answer["questionId"], "questionText": answer["questionText"],
                               "correctAnswer": answer["correctAnswer"], "explanation": answer.get("explanation"),
                               "quizTitle": quiz.title, "right": right})
    return missed, still_open, [q.questionText for quiz in quizzes for q in quiz.questions]


def _shown(practice: PracticeSet) -> Dict[str, Any]:
    return {
        "id": str(practice.id), "questions": practice.questions, "answers": practice.answers,
        "correct": sum(practice.answers.get(q["id"]) == q["answer"] for q in practice.questions),
        "createdAt": to_iso(practice.createdAt), "completedAt": to_iso(practice.completedAt),
    }


async def overview(db: AsyncSession, course_id: UUID, student_id: UUID) -> Dict[str, Any]:
    missed, still_open, _ = await _missed(db, course_id, student_id)
    newest = (await db.execute(select(PracticeSet).where(
        PracticeSet.courseId == course_id, PracticeSet.studentId == student_id)
        .order_by(PracticeSet.createdAt.desc()).limit(1))).scalar_one_or_none()
    return {
        "missed": [{"questionText": m["questionText"], "quizTitle": m["quizTitle"]} for m in missed],
        "openQuizzes": still_open,
        "current": _shown(newest) if newest and not newest.completedAt else None,
    }


async def _material(db: AsyncSession, course_id: UUID, missed: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Passages of the course to write questions from: those about the missed questions, or any."""
    if missed:
        vectors = await rag_lessons.embed([f"{m['questionText']} {m['correctAnswer']}" for m in missed])
        found = [p for v in vectors for p in await rag_db_service.similarity_search(v, 2, {"courseIds": [str(course_id)]})]
    else:
        found = [dict(r._mapping) for r in await db.execute(text(
            "SELECT id, content, metadata FROM rag_documents WHERE metadata->>'courseId' = :course "
            "AND length(content) > 150 ORDER BY random() LIMIT 8"), {"course": str(course_id)})]
    passages, size = [], 0
    for passage in {p["id"]: p for p in found}.values():
        if size + len(passage["content"]) <= MATERIAL_CHARS:
            passages.append(passage)
            size += len(passage["content"])
    return passages


def _prompt(course: str, missed: List[Dict[str, Any]], passages: List[Dict[str, Any]]) -> str:
    letters = "ABCDEFGH"
    mistakes = "\n".join(f"{letters[i]}. {m['questionText']} (right answer: {m['correctAnswer']})"
                         for i, m in enumerate(missed))
    material = "\n\n".join(f"[{i}] {p['content']}" for i, p in enumerate(passages, 1))
    task = (f"The student got these quiz questions wrong:\n{mistakes}\n\nWrite {TO_WRITE} new questions that practise "
            "the ideas behind them from another angle, for example with another situation or number. Never repeat one of "
            'these questions. "about" is the letter of the question it helps with.'
            if missed else f'Write {TO_WRITE} questions about different ideas from the material. "about" is null.')
    return f"""You write multiple choice questions for a student of the course "{course}" to practise with.

{task}

Every question has exactly 4 options and one right answer. "answer" is an exact copy of that option. "explanation" says
in one or two sentences why it is right. "source" is the number of the passage it comes from, or null. Stay with what the
course teaches, and write in its language. Never mention "the passage", "the material" or "the lesson".
A question contains everything needed to answer it. Numbers are realistic, and
you have checked every calculation, without mentioning it.

Answer with one JSON object:
{{"questions": [{{"question": "...", "options": ["...", "...", "...", "..."], "answer": "...", "explanation": "...",
"about": "A", "source": 1}}]}}

COURSE MATERIAL:
{material or "(none)"}"""


def _usable(written: Written, quiz_questions: List[str]) -> List[Dict[str, Any]]:
    """Drops questions without a clear answer, and those that repeat a quiz question of this course."""
    known = [plain(q) for q in quiz_questions]
    questions = []
    for q in written.questions:
        options = list(dict.fromkeys(o.strip() for o in q.options if o.strip()))
        answer = q.answer.strip()
        if len(answer) == 1 and answer in "ABCD" and answer not in options and len(options) == 4:
            answer = options["ABCD".index(answer)]
        words = plain(q.question)
        if not words or len(options) != 4 or answer not in options or any(
                SequenceMatcher(None, words, k).ratio() > TOO_SIMILAR for k in known):
            continue
        known.append(words)
        random.shuffle(options)  # the AI likes to put the right one first
        questions.append({"id": str(uuid4()), "question": q.question.strip(), "options": options, "answer": answer,
                          "explanation": q.explanation.strip(), "about": q.about, "source": q.source})
    return questions


async def _checked(questions: List[Dict[str, Any]], user_id: str) -> List[Dict[str, Any]]:
    """Let the AI solve the questions without the answers, and keep those where it gets the same result.
    This finds wrong calculations and questions that cannot be answered."""
    listed = "\n\n".join(f"{i}. {q['question']}\n" + "\n".join(f"- {o}" for o in q["options"])
                         for i, q in enumerate(questions, 1))
    try:
        solved = await groq_calls.ask(f"""Solve these multiple choice questions. Work each one out yourself, step by step.
The answer is an exact copy of the right option. It is null if information is missing, if no option or more than one is
right, or if the question states something that is false.

Answer with one JSON object: {{"answers": {{"1": "...", "2": null}}}}

{listed}""", Solved, max_tokens=3000, user_id=user_id, feature="practice", effort="medium")
    except (groq_calls.Busy, groq_calls.NoAnswer):
        return questions  # better than no practice; the page says that AI makes mistakes
    return [q for i, q in enumerate(questions, 1) if (solved.answers.get(str(i)) or "").strip() == q["answer"]]


async def create(db: AsyncSession, course: Course, user_id: str, focus: Literal["missed", "course"]) -> Dict[str, Any]:
    student_id = parse_id(user_id, "User")
    await UsageTracker.check_quota(user_id, db)
    missed, _, quiz_questions = await _missed(db, course.id, student_id)
    missed = sorted(missed, key=lambda m: m["right"])[:MISSED_PER_SET] if focus == "missed" else []
    if focus == "missed" and not missed:
        raise HTTPException(status_code=409, detail="There are no missed questions to practise")
    passages = await _material(db, course.id, missed)
    if not missed and not passages:
        raise HTTPException(status_code=409, detail="There is no lesson in this course yet that the AI can read")
    title = course.title
    course_id = course.id
    await db.commit()  # do not hold a connection while the AI writes
    try:
        written = await groq_calls.ask(_prompt(title, missed, passages), Written, max_tokens=4000,
                                       user_id=user_id, feature="practice", effort="medium")
        questions = _usable(written, quiz_questions)
        if questions:
            questions = (await _checked(questions, user_id))[:QUESTIONS]
    except groq_calls.Busy as e:
        raise HTTPException(status_code=503, detail=f"The AI is busy. Try again in {max(1, round(e.seconds / 60))} min.",
                            headers={"Retry-After": str(int(e.seconds))})
    except groq_calls.Refused as e:
        print(f"[Practice] {e}")
        raise HTTPException(status_code=503, detail="The AI is not available. Please tell your teacher.")
    except groq_calls.NoAnswer:
        questions = []
    if len(questions) < 2:
        raise HTTPException(status_code=503, detail="The AI could not write good questions this time. Please try again.")

    by_letter = {"ABCDEFGH"[i]: m["questionId"] for i, m in enumerate(missed)}
    lessons = await lessons_of(p["metadata"] for p in passages)
    for q in questions:
        q["about"] = by_letter.get((q["about"] or "").strip(" .").upper())
        passage = passages[q["source"] - 1] if q["source"] and 0 < q["source"] <= len(passages) else None
        lesson = lesson_of(passage["metadata"], lessons) if passage else None
        q["source"] = describe(passage["metadata"], lesson) if lesson else None
    practice = PracticeSet(id=uuid4(), studentId=student_id, courseId=course_id, questions=questions, answers={},
                           createdAt=utcnow())
    db.add(practice)
    await db.commit()
    return _shown(practice)


async def answer(db: AsyncSession, set_id: str, user_id: str, answers: Dict[str, str]) -> Dict[str, Any]:
    """Save answers. The first answer to a question stays, and the set ends with the last one."""
    practice = await db.get(PracticeSet, parse_id(set_id, "Practice"), with_for_update=True)
    if not practice or str(practice.studentId) != user_id:
        raise HTTPException(status_code=404, detail="Practice not found")
    options = {q["id"]: q["options"] for q in practice.questions}
    practice.answers = {**{k: v for k, v in answers.items() if v in options.get(k, ())}, **practice.answers}
    if len(practice.answers) == len(practice.questions) and not practice.completedAt:
        practice.completedAt = utcnow()
        spent = int((practice.completedAt - practice.createdAt).total_seconds())
        await add_activity(db, practice.studentId, practice.courseId, seconds=min(MAX_SECONDS, max(10, spent)))
    await db.commit()
    return _shown(practice)
