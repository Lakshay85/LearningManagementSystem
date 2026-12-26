"""Where an answer of the AI tutor comes from, so that a student can open the lesson at the right moment."""
import re
from typing import Any, Dict, Iterable, List, Optional, Tuple
from uuid import UUID

from sqlalchemy import or_, select

from app.clock import as_timestamp
from app.database import AsyncSessionLocal
from app.models.models import CourseContent

MAX_CONTEXT_CHARS = 14000  # about 3,500 tokens, so that the question fits into Groq's limit per minute


async def lessons_of(metadata: Iterable[Dict[str, Any]]) -> Dict[str, CourseContent]:
    """The lessons that passages come from, by lesson id. Documents indexed by older versions know only their
    document and course, and are found under "document/course"."""
    metadata = list(metadata)
    lesson_ids = {UUID(m["lmsContentId"]) for m in metadata if m.get("lmsContentId")}
    document_ids = {UUID(m["lmsDocumentId"]) for m in metadata if m.get("lmsDocumentId") and not m.get("lmsContentId")}
    if not lesson_ids and not document_ids:
        return {}
    async with AsyncSessionLocal() as db:
        lessons = (await db.execute(select(CourseContent).where(or_(
            CourseContent.id.in_(lesson_ids), CourseContent.documentId.in_(document_ids))))).scalars().all()
    return {**{f"{c.documentId}/{c.courseId}": c for c in lessons if c.documentId}, **{str(c.id): c for c in lessons}}


def lesson_of(metadata: Dict[str, Any], lessons: Dict[str, CourseContent]):
    if metadata.get("lmsContentId"):
        return lessons.get(metadata["lmsContentId"])
    return lessons.get(f"{metadata.get('lmsDocumentId')}/{metadata.get('courseId')}")


def describe(metadata: Dict[str, Any], lesson: CourseContent) -> Dict[str, Any]:
    return {"contentId": str(lesson.id), "courseId": str(lesson.courseId), "title": lesson.title,
            "type": lesson.contentType, "startSeconds": metadata.get("startSeconds")}


def _within_limit(chunks: List[Any], limit: int) -> List[Any]:
    """The best matches first, then their neighbours, in the order of the lesson."""
    ranked = sorted(chunks, key=lambda c: (c.matchType == "context", -c.boostedScore))
    kept, size = set(), 0
    for chunk in ranked:
        if kept and size + len(chunk.content) > limit:
            break
        kept.add(chunk.id)
        size += len(chunk.content)
    return [c for c in chunks if c.id in kept]


async def number(chunks: List[Any], reserved: int = 0) -> Tuple[str, List[Dict[str, Any]]]:
    """The text the AI answers from, with a number for every source, and what each number stands for.
    A video has one number per passage, because the time matters; a document has one number.
    `reserved` is the length of what else goes into the prompt."""
    lessons = await lessons_of(c.metadata for c in chunks)
    sources: List[Dict[str, Any]] = []
    numbers: Dict[Any, int] = {}
    parts = []
    for chunk in _within_limit(chunks, MAX_CONTEXT_CHARS - reserved):
        lesson = lesson_of(chunk.metadata, lessons)
        if chunk.metadata.get("lmsContentId") and not lesson:
            continue  # the lesson was deleted a moment ago
        start = chunk.metadata.get("startSeconds")
        key = (chunk.docId, start)
        if key not in numbers:
            numbers[key] = len(sources) + 1
            about = describe(chunk.metadata, lesson) if lesson else {"contentId": None, "title": chunk.docName}
            sources.append({"n": numbers[key], **about})
        title = lesson.title if lesson else chunk.docName
        when = f", at {as_timestamp(start)}" if start is not None else ""
        parts.append(f'[{numbers[key]}] "{title}"{when}:\n{chunk.content.strip()}')
    return "\n\n---\n\n".join(parts), sources


def cited(answer: str, sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Only the sources the answer refers to, such as [2] or [1, 3]."""
    found = {int(n) for group in re.findall(r"\[(\d+(?:\s*,\s*\d+)*)\]", answer) for n in group.split(",")}
    return [s for s in sources if s["n"] in found]


def build_prompt(message: str, context: str, conversation: str = "", question: Optional[str] = None) -> str:
    """`question` is the message written out in full, when it refers to the conversation."""
    earlier = f"\nCONVERSATION SO FAR:\n{conversation}\n" if conversation else ""
    follow_up = """
- The question may refer to the conversation so far. Answer what is asked now, and do not repeat what was already said
  unless the student wants it explained again. The conversation is no source and has no number.""" if conversation else ""
    in_full = f"\n(In full: {question})" if question and question != message else ""
    return f"""You are an intelligent teaching assistant for a Learning Management System.
Help students understand concepts using the provided course materials.

INSTRUCTIONS:
- Use the context as your PRIMARY source.
- Explain concepts in your own words.
- Keep the tone friendly and educational.
- If the context doesn't have relevant info, say so politely.
- Do NOT invent facts.
- Write plain text, because the chat shows it as it is: no Markdown, no asterisks, no LaTeX. Start list items with "- "
  and write formulas like F = μ × N.
- After every statement that comes from the context, name its source with the number in square brackets, like [2].
  Use only numbers from the context, and never write a list of sources at the end.{follow_up}

CONTEXT FROM COURSE MATERIALS:
{context}
{earlier}
STUDENT'S QUESTION: {message}{in_full}

YOUR ANSWER:"""
