"""What the AI tutor knows about a lesson: its document, its text, or what is said in its video."""
import asyncio
import json
import os
import tempfile
from typing import Any, Dict, Iterable, List, Optional
from uuid import UUID

from langchain_core.documents import Document as Passage
from sqlalchemy import select, text
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal
from app.jobs.queue import JobFailed
from app.jobs.worker import Job
from app.models.enums import ContentType
from app.models.models import CourseContent, VideoTranscript
from app.rag.ingestion.embedder import Embedder
from app.rag.ingestion.office_text import extract_text
from app.rag.ingestion.structured_pipeline import StructuredIngestionPipeline
from app.storage.fetch import FileGone, save_copy

PASSAGE_CHARS = 900
PASSAGE_SECONDS = 90
EMBED_AT_ONCE = 32

_embedder: Optional[Embedder] = None


async def embed(texts: List[str]) -> List[List[float]]:
    global _embedder
    if _embedder is None:
        _embedder = Embedder.create_from_env()
    vectors = []
    for i in range(0, len(texts), EMBED_AT_ONCE):
        batch = [Passage(page_content=t, metadata={}) for t in texts[i:i + EMBED_AT_ONCE]]
        vectors += (await _embedder.embed_documents(batch)).embeddings
    return vectors


def spoken_passages(segments: List[dict], chars: int = PASSAGE_CHARS, seconds: int = PASSAGE_SECONDS) -> List[Dict[str, Any]]:
    """Group transcript lines into passages that are long enough to make sense on their own."""
    passages: List[Dict[str, Any]] = []
    for s in segments:
        last = passages[-1] if passages else None
        if last and len(last["text"]) + len(s["text"]) < chars and s["end"] - last["start"] <= seconds:
            last["text"] += " " + s["text"]
            last["end"] = s["end"]
        else:
            passages.append({"text": s["text"], "start": s["start"], "end": s["end"]})
    return passages


def _split(file_name: str, data: bytes) -> List[Passage]:
    """Reading a long PDF takes seconds of computing, so this runs in a thread with an event loop of its own."""
    pipeline = StructuredIngestionPipeline({"enableEnrichment": True, "chunkerConfig": {
        "maxChunkSize": int(os.getenv("CHUNK_SIZE", "1500")), "minChunkSize": int(os.getenv("MIN_CHUNK_SIZE", "100")),
        "sentenceOverlap": int(os.getenv("SENTENCE_OVERLAP", "2"))}})
    about = {"docId": file_name, "fileName": file_name, "docType": "text"}
    if data.startswith(b"%PDF"):
        result = asyncio.run(pipeline.process_pdf(data, about))
    else:
        result = asyncio.run(pipeline.process_text(extract_text(file_name, data), about))
    return [p for p in result.langchainDocuments if p.page_content.strip()]


async def _passages(content: CourseContent, transcript: Optional[VideoTranscript]) -> List[Passage]:
    if content.contentType == ContentType.VIDEO.value:
        return [Passage(page_content=p["text"], metadata={"startSeconds": int(p["start"]), "endSeconds": int(p["end"])})
                for p in spoken_passages(transcript.segments if transcript else [])]
    if content.contentType == ContentType.TEXT.value:
        return await asyncio.to_thread(_split, "lesson.txt", (content.textContent or "").encode())
    if not content.document:
        return []
    with tempfile.TemporaryDirectory() as folder:
        copy = os.path.join(folder, "document")
        try:
            await save_copy(content.document, copy)
        except FileGone:
            raise JobFailed("The file of this lesson could not be found.")
        with open(copy, "rb") as f:
            data = f.read()
    try:
        passages = await asyncio.to_thread(_split, content.document.originalFilename, data)
    except ValueError as e:
        raise JobFailed(str(e))
    if not passages:
        raise JobFailed("No text was found in this file. Scanned pages cannot be read.")
    return passages


async def index_lesson(job: Job) -> None:
    async with AsyncSessionLocal() as db:
        content = (await db.execute(select(CourseContent).where(CourseContent.id == UUID(job.key)).options(
            selectinload(CourseContent.document)))).scalar_one_or_none()
        if not content:
            return  # deleted meanwhile
        transcript = await db.get(VideoTranscript, content.videoId) if content.videoId else None
    if content.videoId and not (transcript and transcript.completedAt):
        return  # indexed when the transcript is ready
    passages = await _passages(content, transcript)
    vectors = await embed([p.page_content for p in passages]) if passages else []
    await _store(content, passages, vectors)


async def _store(content: CourseContent, passages: List[Passage], vectors: List[List[float]]) -> None:
    """Replace everything known about this lesson in one step."""
    about = {"courseId": str(content.courseId), "lmsContentId": str(content.id)}
    if content.documentId:
        about["lmsDocumentId"] = str(content.documentId)
    name = content.document.originalFilename if content.document else content.title
    async with AsyncSessionLocal() as db:
        # Holds off a deletion of the lesson until this is done, so that nothing is left behind after it
        still_there = await db.execute(
            text("SELECT 1 FROM course_contents WHERE id = :id FOR KEY SHARE"), {"id": content.id})
        if not still_there.first():
            return
        await db.execute(text(
            "DELETE FROM rag_documents WHERE metadata->>'lmsContentId' = :lesson "
            "OR (metadata->>'lmsDocumentId' = :document AND metadata->>'courseId' = :course)"),
            {"lesson": str(content.id), "document": str(content.documentId or ""), "course": str(content.courseId)})
        if passages:
            await db.execute(text(
                "INSERT INTO rag_documents (doc_id, doc_name, doc_type, chunk_index, content, embedding, metadata) VALUES "
                "(:doc_id, :name, :type, :position, :content, CAST(:vector AS vector), CAST(:metadata AS jsonb))"),
                [{"doc_id": str(content.id), "name": name, "type": content.contentType, "position": i,
                  "content": p.page_content.replace("\x00", ""), "vector": f"[{','.join(map(str, v))}]",
                  "metadata": json.dumps({**p.metadata, **about}).replace("\\u0000", "")}
                 for i, (p, v) in enumerate(zip(passages, vectors))])
        await db.commit()


async def forget(lesson_ids: Iterable[Any]) -> None:
    """After lessons were deleted. A failure is logged only: the lessons are gone already."""
    ids = [str(i) for i in lesson_ids]
    if not ids:
        return
    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("DELETE FROM rag_documents WHERE metadata->>'lmsContentId' = ANY(:ids)"), {"ids": ids})
            await db.commit()
    except Exception as e:
        print(f"Failed to remove AI content of {len(ids)} lessons: {type(e).__name__}: {e}")
