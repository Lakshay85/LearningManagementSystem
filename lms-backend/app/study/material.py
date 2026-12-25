"""A summary and flashcards for a lesson. AI writes a draft; students see it once the teacher publishes it."""
import re
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import as_timestamp, to_iso, utcnow
from app.database import AsyncSessionLocal
from app.jobs.queue import JobFailed, RetryLater
from app.jobs.worker import Job
from app.llm import groq_calls
from app.models.models import Course, CourseContent, Flashcard, LessonSummary, VideoTranscript
from app.rag.lessons import spoken_passages

PART_CHARS = 12000  # with the answer, about 6,500 tokens; Groq's free plan allows 8,000 per minute
MAX_PARTS = 20
MIN_CHARS = 200
MAX_POINTS, MAX_CARDS = 15, 30

Line = Tuple[Optional[int], str]  # when it is said in the video, and the words


class NotePoint(BaseModel):
    text: str = ""
    at: Optional[str] = None


class NoteCard(BaseModel):
    front: str = ""
    back: str = ""


class Notes(BaseModel):
    """What the AI is asked for, for one part of a lesson. Empty points and cards are left out later, so that
    one of them does not spoil the rest."""
    summary: str = Field(min_length=1)
    points: List[NotePoint]
    cards: List[NoteCard]


class Overall(BaseModel):
    summary: str = Field(min_length=1)


def plain(words: str) -> str:
    """For comparing texts: without punctuation and capital letters."""
    return re.sub(r"\W+", " ", words).strip().lower()


def seconds_of(written: Optional[str], times: List[int]) -> Optional[int]:
    """The moment the AI refers to. It has to be one that is in the text, or the link would lead anywhere."""
    if not written or not re.fullmatch(r"\[?\d+(:\d\d){1,2}\]?", written.strip()):
        return None
    seconds = 0
    for number in written.strip("[] ").split(":"):
        seconds = seconds * 60 + int(number)
    return seconds if seconds in times else None


async def lesson_lines(db: AsyncSession, content: CourseContent) -> List[Line]:
    if content.videoId:
        transcript = await db.get(VideoTranscript, content.videoId)
        segments = transcript.segments if transcript and transcript.completedAt else []
        return [(int(p["start"]), p["text"]) for p in spoken_passages(segments, chars=250, seconds=15)]
    rows = await db.execute(text(
        "SELECT content FROM rag_documents WHERE metadata->>'lmsContentId' = :lesson OR "
        "(metadata->>'lmsDocumentId' = :document AND metadata->>'courseId' = :course) ORDER BY chunk_index"),
        {"lesson": str(content.id), "document": str(content.documentId or ""), "course": str(content.courseId)})
    return [(None, passage) for passage in rows.scalars()]


def split(lines: List[Line]) -> List[List[Line]]:
    parts: List[List[Line]] = [[]]
    size = 0
    for line in lines:
        if parts[-1] and size + len(line[1]) > PART_CHARS:
            parts.append([])
            size = 0
        parts[-1].append(line)
        size += len(line[1])
    return parts


def _prompt(course: str, lesson: str, part: List[Line], number: int, total: int, cards: int) -> str:
    timed = part[0][0] is not None
    body = "\n".join(f"[{as_timestamp(at)}] {words}" if timed else words for at, words in part)
    where = f" This is part {number} of {total}." if total > 1 else ""
    at = 'the time in front of the line where it is explained, such as "12:30"' if timed else "always null"
    return f"""You help a teacher write study material for the lesson "{lesson}" of the course "{course}".{where}
Use only what the lesson says, never your own knowledge. Leave out greetings, announcements and anything that is not
about the subject. Write in the language of the lesson, in plain words for a student.

Answer with one JSON object:
{{"summary": "...", "points": [{{"text": "...", "at": "..."}}], "cards": [{{"front": "...", "back": "..."}}]}}

summary: 3 to 5 sentences with the facts that are taught. Do not describe the lesson itself ("the lesson explains...").
points: the 3 to 6 most important things to remember, one sentence each. "at" is {at}.
cards: {cards} flashcards. "front" is a question that makes sense without the lesson at hand, "back" its answer in
one or two short sentences. Every card is about another idea.

LESSON:
{body}"""


async def make_material(job: Job) -> None:
    async with AsyncSessionLocal() as db:
        content = await db.get(CourseContent, UUID(job.key))
        if not content:
            return  # deleted meanwhile
        course = await db.get(Course, content.courseId)
        lines = await lesson_lines(db, content)
    parts = split(lines)
    if sum(len(words) for _, words in lines) < MIN_CHARS:
        raise JobFailed("This lesson has too little text to make study material from.")
    if len(parts) > MAX_PARTS:
        raise JobFailed("This lesson is too long. Split it into several lessons.")

    notes: List[Dict[str, Any]] = list(job.payload.get("notes", []))
    cards = min(8, max(3, 24 // len(parts)))
    try:
        for i, part in enumerate(parts[len(notes):], len(notes) + 1):
            answer = await groq_calls.ask(_prompt(course.title, content.title, part, i, len(parts), cards), Notes,
                                          max_tokens=3000, user_id=job.user_id, feature="study_material")
            times = [at for at, _ in part if at is not None]
            notes.append({
                "summary": answer.summary.strip(),
                "points": [{"text": p.text.strip()[:500], "startSeconds": seconds_of(p.at, times)} for p in answer.points if p.text.strip()],
                "cards": [{"front": c.front.strip()[:500], "back": c.back.strip()[:1000]} for c in answer.cards
                          if c.front.strip() and c.back.strip()],
            })
            await job.save(progress=len(notes) * 95 // len(parts), notes=notes)
        summary = notes[0]["summary"]
        if len(notes) > 1:
            told = "\n\n".join(n["summary"] for n in notes)
            summary = (await groq_calls.ask(
                f'These are summaries of the parts of the lesson "{content.title}", in order. Write one summary of the '
                f'whole lesson in 4 to 6 sentences, in the same language, without adding anything.\n'
                f'Answer with one JSON object: {{"summary": "..."}}\n\n{told}',
                Overall, max_tokens=1200, user_id=job.user_id, feature="study_material")).summary.strip()
    except groq_calls.Busy as e:
        raise RetryLater(e.seconds, "Groq's limit is reached for now. This goes on by itself.")
    except groq_calls.Refused as e:
        raise JobFailed(str(e))

    points = [p for n in notes for p in n["points"][:max(1, MAX_POINTS // len(notes))]][:MAX_POINTS]
    unique = {plain(c["front"]): c for n in notes for c in n["cards"]}
    async with AsyncSessionLocal() as db:
        if not await db.get(CourseContent, content.id, with_for_update={"read": True, "key_share": True}):
            return
        await db.execute(delete(LessonSummary).where(LessonSummary.contentId == content.id))
        db.add(LessonSummary(contentId=content.id, courseId=content.courseId, summary=summary, points=points,
                             createdAt=utcnow(), cards=[
                                 Flashcard(id=uuid4(), front=c["front"], back=c["back"], order=i)
                                 for i, c in enumerate(list(unique.values())[:MAX_CARDS])]))
        await db.commit()


# ---------- reading and editing ----------

class PointIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    startSeconds: Optional[int] = Field(None, ge=0)


class CardIn(BaseModel):
    id: Optional[UUID] = None
    front: str = Field(min_length=1, max_length=500)
    back: str = Field(min_length=1, max_length=1000)


class MaterialIn(BaseModel):
    summary: str = Field(min_length=1, max_length=5000)
    points: List[PointIn] = Field(max_length=30)
    cards: List[CardIn] = Field(max_length=60)


async def load(db: AsyncSession, content_id: UUID) -> Optional[LessonSummary]:
    return (await db.execute(select(LessonSummary).where(LessonSummary.contentId == content_id)
                             .options(selectinload(LessonSummary.cards))
                             .execution_options(populate_existing=True))).scalar_one_or_none()


async def load_or_404(db: AsyncSession, content_id: UUID) -> LessonSummary:
    material = await load(db, content_id)
    if not material:
        raise HTTPException(status_code=404, detail="This lesson has no study material yet")
    return material


def shown(material: LessonSummary) -> Dict[str, Any]:
    return {
        "summary": material.summary,
        "points": material.points,
        "cards": [{"id": str(c.id), "front": c.front, "back": c.back} for c in material.cards],
        "publishedAt": to_iso(material.publishedAt),
    }


async def update(db: AsyncSession, material: LessonSummary, body: MaterialIn) -> None:
    """A changed card keeps its id, and with it how well every student knows it."""
    existing = {c.id: c for c in material.cards}
    cards = []
    for order, given in enumerate(body.cards):
        card = existing.pop(given.id, None) or Flashcard(id=uuid4())
        card.front, card.back, card.order = given.front.strip(), given.back.strip(), order
        cards.append(card)
    material.summary = body.summary.strip()
    material.points = [p.model_dump() for p in body.points]
    material.cards = cards
    await db.commit()
