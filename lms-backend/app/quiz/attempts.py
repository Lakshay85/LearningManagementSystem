"""Taking a quiz.

The server owns the clock: an attempt gets its deadline when it starts, and answers count only until then.
Answers are saved while the student works, so a closed tab or a lost connection does not lose them.

A quiz can be retaken until it is passed or the attempts run out. The correct answers are shown only once
no retake is possible, otherwise the first attempt would give away the next one.
"""
import random
import uuid
from datetime import timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import to_iso, utcnow
from app.courses.access import is_enrolled, parse_id
from app.models.enums import QuizStatus
from app.models.models import Quiz, QuizAttempt, QuizSubmission
from app.progress.service import record_quiz_submission
from app.quiz.rules import pass_mark

SUBMIT_GRACE = timedelta(seconds=10)  # the automatic submit at zero still has to arrive


def grade(quiz: Quiz, question_ids: List[str], answers: Dict[str, str]) -> Dict[str, Any]:
    """Only questions this student was given count, in the order they were given."""
    by_id = {str(q.id): q for q in quiz.questions}
    questions = [by_id[i] for i in question_ids if i in by_id]
    graded, earned, possible, correct_count = [], 0, 0, 0
    for q in questions:
        selected = answers.get(str(q.id)) or ""
        correct = bool(selected) and selected.strip().lower() == q.correctAnswer.strip().lower()
        points = q.points if q.points is not None else 1
        possible += points
        if correct:
            earned += points
            correct_count += 1
        graded.append({
            "questionId": str(q.id), "questionText": q.questionText, "options": q.options,
            "selectedAnswer": selected, "correctAnswer": q.correctAnswer, "explanation": q.explanation,
            "isCorrect": correct, "points": points if correct else 0,
        })
    return {"score": round(earned * 100 / possible, 2) if possible else 0, "totalCorrect": correct_count,
            "totalQuestions": len(questions), "answers": graded}


async def _load_quiz(db: AsyncSession, quiz_id) -> Quiz:
    quiz = (await db.execute(
        select(Quiz).where(Quiz.id == parse_id(quiz_id, "Quiz")).options(selectinload(Quiz.questions))
        .execution_options(populate_existing=True))).scalar_one_or_none()
    if not quiz or quiz.status == QuizStatus.DRAFT.value:
        raise HTTPException(status_code=404, detail="Quiz not found")
    return quiz


async def _quiz_for_student(db: AsyncSession, quiz_id, student_id: UUID) -> Quiz:
    quiz = await _load_quiz(db, quiz_id)
    if not await is_enrolled(db, quiz.courseId, student_id):
        raise HTTPException(status_code=403, detail="You are not enrolled in this course")
    return quiz


async def _close(db: AsyncSession, quiz: Quiz, attempt: QuizAttempt, at) -> None:
    attempt.submittedAt = at
    db.add(QuizSubmission(quizId=quiz.id, studentId=attempt.studentId, attemptNumber=attempt.number,
                          startedAt=attempt.startedAt, submittedAt=at,
                          **grade(quiz, attempt.questionIds, attempt.answers)))
    await db.flush()
    await record_quiz_submission(db, quiz.courseId, attempt.studentId)


async def close_expired(db: AsyncSession, quiz: Quiz, student_id: Optional[UUID] = None) -> None:
    """Hand in attempts whose time ran out while the student was away, with the answers saved so far."""
    overdue = select(QuizAttempt).where(
        QuizAttempt.quizId == quiz.id, QuizAttempt.submittedAt.is_(None),
        QuizAttempt.expiresAt < utcnow() - SUBMIT_GRACE)
    if student_id:
        overdue = overdue.where(QuizAttempt.studentId == student_id)
    attempts = (await db.execute(
        overdue.with_for_update().execution_options(populate_existing=True))).scalars().all()
    for attempt in attempts:
        await _close(db, quiz, attempt, attempt.expiresAt)
    await db.commit()


def _attempt_payload(quiz: Quiz, attempt: QuizAttempt) -> Dict[str, Any]:
    by_id = {str(q.id): q for q in quiz.questions}
    questions = []
    for question_id in attempt.questionIds:
        q = by_id.get(question_id)
        if not q:
            continue  # the teacher removed it meanwhile
        options = list(q.options)
        if quiz.shuffleQuestions:
            random.Random(f"{attempt.id}{q.id}").shuffle(options)  # the same order after a reload
        questions.append({"id": question_id, "questionText": q.questionText, "options": options, "points": q.points})
    return {
        "id": str(attempt.id),
        "number": attempt.number,
        "startedAt": to_iso(attempt.startedAt),
        "expiresAt": to_iso(attempt.expiresAt),
        # counted here, because the clock on the student's device may be wrong
        "secondsLeft": max(0, int((attempt.expiresAt - utcnow()).total_seconds())) if attempt.expiresAt else None,
        "questions": questions,
        "answers": attempt.answers,
    }


async def state_of(db: AsyncSession, quiz: Quiz, student_id: UUID) -> Dict[str, Any]:
    submissions = (await db.execute(
        select(QuizSubmission).where(QuizSubmission.quizId == quiz.id, QuizSubmission.studentId == student_id)
        .order_by(QuizSubmission.attemptNumber))).scalars().all()
    attempts = (await db.execute(
        select(QuizAttempt).where(QuizAttempt.quizId == quiz.id, QuizAttempt.studentId == student_id)
        .execution_options(populate_existing=True))).scalars().all()
    open_attempt = next((a for a in attempts if a.submittedAt is None), None)
    best = max(submissions, key=lambda s: s.score, default=None)
    used = max([a.number for a in attempts] + [s.attemptNumber for s in submissions], default=0)
    left = None if quiz.maxAttempts is None else max(0, quiz.maxAttempts - used)
    passed = best is not None and best.score >= pass_mark(quiz)
    can_start = (quiz.status == QuizStatus.PUBLISHED.value and open_attempt is None and not passed
                 and (left is None or left > 0))
    return {"submissions": submissions, "open": open_attempt, "best": best, "used": used, "left": left,
            "passed": passed, "can_start": can_start,
            "reveal": best is not None and open_attempt is None and not can_start}


def _summary(quiz: Quiz, state: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(quiz.id),
        "courseId": str(quiz.courseId),
        "title": quiz.title,
        "description": quiz.description,
        "status": quiz.status,
        "timeLimitMinutes": quiz.timeLimitMinutes,
        "totalQuestions": len(quiz.questions),
        "passingScore": pass_mark(quiz),
        "maxAttempts": quiz.maxAttempts,
        "attemptsUsed": state["used"],
        "attemptsLeft": state["left"],
        "canStart": state["can_start"],
        "inProgress": state["open"] is not None,
        "hasSubmitted": bool(state["submissions"]),
        "passed": state["passed"],
        "bestScore": float(state["best"].score) if state["best"] else None,
    }


async def overview(db: AsyncSession, quiz_id: str, user_id: str) -> Dict[str, Any]:
    student_id = parse_id(user_id, "User")
    quiz = await _quiz_for_student(db, quiz_id, student_id)
    await close_expired(db, quiz, student_id)
    state = await state_of(db, quiz, student_id)
    return {
        **_summary(quiz, state),
        "attempt": _attempt_payload(quiz, state["open"]) if state["open"] else None,
        "submissions": [{
            "attemptNumber": s.attemptNumber, "score": float(s.score), "totalCorrect": s.totalCorrect,
            "totalQuestions": s.totalQuestions, "passed": s.score >= pass_mark(quiz),
            "submittedAt": to_iso(s.submittedAt),
        } for s in state["submissions"]],
        "review": state["best"].answers if state["reveal"] else None,
    }


async def course_quizzes(db: AsyncSession, course_id: str, user_id: str) -> List[Dict[str, Any]]:
    student_id = parse_id(user_id, "User")
    quizzes = (await db.execute(
        select(Quiz).where(Quiz.courseId == parse_id(course_id), Quiz.status == QuizStatus.PUBLISHED.value)
        .options(selectinload(Quiz.questions)).order_by(Quiz.createdAt.desc()))).scalars().all()
    result = []
    for quiz in quizzes:
        await close_expired(db, quiz, student_id)
        result.append(_summary(quiz, await state_of(db, quiz, student_id)))
    return result


async def start(db: AsyncSession, quiz_id: str, user_id: str) -> Dict[str, Any]:
    """Start a new attempt, or return the one that is already running."""
    student_id = parse_id(user_id, "User")
    quiz = await _quiz_for_student(db, quiz_id, student_id)
    await close_expired(db, quiz, student_id)
    state = await state_of(db, quiz, student_id)
    if state["open"]:
        return _attempt_payload(quiz, state["open"])
    if not state["can_start"]:
        if state["passed"]:
            detail = "You have already passed this quiz"
        elif quiz.status != QuizStatus.PUBLISHED.value:
            detail = "This quiz is not open"
        else:
            detail = "You have used all your attempts"
        raise HTTPException(status_code=409, detail=detail)

    question_ids = [str(q.id) for q in quiz.questions]
    if quiz.shuffleQuestions:
        random.shuffle(question_ids)
    now = utcnow()
    attempt = QuizAttempt(
        id=uuid.uuid4(), quizId=quiz.id, studentId=student_id, number=state["used"] + 1,
        questionIds=question_ids, answers={}, startedAt=now,
        expiresAt=now + timedelta(minutes=quiz.timeLimitMinutes) if quiz.timeLimitMinutes else None)
    db.add(attempt)
    try:
        await db.commit()
    except IntegrityError:  # started in two tabs at once: both get the same attempt
        await db.rollback()
        quiz = await _load_quiz(db, quiz_id)
        attempt = (await state_of(db, quiz, student_id))["open"]
        if not attempt:
            raise HTTPException(status_code=409, detail="This attempt has already ended")
    return _attempt_payload(quiz, attempt)


async def _open_attempt(db: AsyncSession, quiz: Quiz, student_id: UUID) -> QuizAttempt:
    attempt = (await db.execute(
        select(QuizAttempt).where(QuizAttempt.quizId == quiz.id, QuizAttempt.studentId == student_id,
                                  QuizAttempt.submittedAt.is_(None))
        .with_for_update().execution_options(populate_existing=True))).scalar_one_or_none()
    if not attempt:
        raise HTTPException(status_code=409, detail="This attempt has already ended")
    return attempt


def _accept(quiz: Quiz, attempt: QuizAttempt, answers: Dict[str, str]) -> None:
    """Take in answers that arrived in time and belong to this attempt."""
    if attempt.expiresAt and utcnow() > attempt.expiresAt + SUBMIT_GRACE:
        return
    options = {str(q.id): q.options for q in quiz.questions if str(q.id) in attempt.questionIds}
    attempt.answers = {**attempt.answers, **{k: v for k, v in answers.items() if v in options.get(k, ())}}


async def save_answers(db: AsyncSession, quiz_id: str, user_id: str, answers: Dict[str, str]) -> Dict[str, Any]:
    student_id = parse_id(user_id, "User")
    quiz = await _quiz_for_student(db, quiz_id, student_id)
    attempt = await _open_attempt(db, quiz, student_id)
    _accept(quiz, attempt, answers)
    payload = {"secondsLeft": _attempt_payload(quiz, attempt)["secondsLeft"]}
    await db.commit()
    return payload


async def submit(db: AsyncSession, quiz_id: str, user_id: str, answers: Dict[str, str]) -> Dict[str, Any]:
    student_id = parse_id(user_id, "User")
    quiz = await _quiz_for_student(db, quiz_id, student_id)
    attempt = await _open_attempt(db, quiz, student_id)
    _accept(quiz, attempt, answers)
    now = utcnow()
    await _close(db, quiz, attempt, min(now, attempt.expiresAt) if attempt.expiresAt else now)
    await db.commit()
    return await overview(db, quiz_id, user_id)


async def list_submissions(db: AsyncSession, quiz: Quiz) -> List[Dict[str, Any]]:
    """Every attempt by every student, for the teacher."""
    await close_expired(db, quiz)
    rows = (await db.execute(
        select(QuizSubmission).where(QuizSubmission.quizId == quiz.id).options(selectinload(QuizSubmission.student))
        .order_by(QuizSubmission.submittedAt.desc()))).scalars().all()
    return [{
        "id": str(s.id), "quizId": str(s.quizId), "studentId": str(s.studentId),
        "studentName": f"{s.student.firstName} {s.student.lastName}", "studentEmail": s.student.email,
        "attemptNumber": s.attemptNumber, "score": float(s.score), "totalCorrect": s.totalCorrect,
        "totalQuestions": s.totalQuestions, "passed": s.score >= pass_mark(quiz), "answers": s.answers,
        "secondsTaken": int((s.submittedAt - s.startedAt).total_seconds()) if s.startedAt else None,
        "submittedAt": to_iso(s.submittedAt),
    } for s in rows]
