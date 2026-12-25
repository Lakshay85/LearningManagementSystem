"""From an uploaded video to a transcript that the AI tutor can point into. ffmpeg is real, Groq is not."""
import asyncio
import os
from pathlib import Path

import pytest
from sqlalchemy import select, text, update

from app.clock import utcnow
from app.config import settings
from app.llm import groq_calls
from app.models.models import BackgroundJob, Notification, Video, VideoTranscript
from app.rag import lessons as rag_lessons
from app.study import transcripts
from tests.helpers import VECTOR, drain, write_sound


@pytest.fixture
def groq(monkeypatch, world):
    """Groq hears "word N" in every second N of a part."""
    class Fake:
        heard, trouble = [], None

        async def transcribe(self, path):
            from app.media import audio
            if self.trouble:
                raise self.trouble
            length = await audio.duration(path)
            self.heard.append(round(length))
            return {"language": "English", "segments": [
                {"start": float(i), "end": i + 1.0, "text": f" word {i} of part {len(self.heard)}.", "no_speech_prob": 0.01,
                 "avg_logprob": -0.2} for i in range(round(length))]}
    fake = Fake()
    fake.heard = []

    async def embed(texts):
        return [VECTOR for _ in texts]
    monkeypatch.setattr(groq_calls, "transcribe", fake.transcribe)
    monkeypatch.setattr(rag_lessons, "embed", embed)
    monkeypatch.setattr(settings, "GROQ_API_KEY", "test")
    monkeypatch.setattr(transcripts, "PART_SECONDS", 4)
    monkeypatch.setattr(transcripts, "OVERLAP_SECONDS", 1)
    write_sound("uploads/v.mp4", 10)
    return fake


async def chunks(world):
    async with world.Session() as s:
        return [dict(r._mapping) for r in await s.execute(text(
            "SELECT doc_name, doc_type, content, metadata FROM rag_documents ORDER BY chunk_index"))]


async def state(world, lesson="video_lesson"):
    rows = (await world.call("teacher", "GET", f"/courses/{world.ids['course']}/ai-lessons")).json()
    return next(r for r in rows if r["contentId"] == world.ids[lesson])


async def read(world, lesson="video_lesson", who="teacher", again=False):
    return await world.call(who, "POST", f"/courses/content/{world.ids[lesson]}/read", json={"again": again})


async def test_a_video_becomes_a_transcript_in_the_background(world, groq):
    assert (await read(world)).status_code == 202
    assert (await state(world))["reading"]["state"] == "queued"
    assert (await world.call("student", "GET", f"/courses/content/{world.ids['video_lesson']}/transcript")).json() is None
    await drain()

    assert groq.heard == [5, 5, 2]  # 0-5, 4-9, 8-10
    lines = (await world.call("student", "GET", f"/courses/content/{world.ids['video_lesson']}/transcript")).json()["segments"]
    assert [(s["start"], s["end"]) for s in lines] == [(i, i + 1) for i in range(10)]  # no gap, nothing twice
    assert lines[5]["text"] == "word 1 of part 2."
    shown = await state(world)
    assert (shown["isRead"], shown["reading"], shown["durationSeconds"]) == (True, None, 10.0)

    (passage,) = await chunks(world)
    assert passage["doc_type"] == "video" and passage["content"].startswith("word 0 of part 1. word 1")
    assert passage["metadata"] == {"startSeconds": 0, "endSeconds": 10, "courseId": world.ids["course"],
                                   "lmsContentId": world.ids["video_lesson"]}
    assert not os.path.exists(settings.WORK_PATH) or os.listdir(settings.WORK_PATH) == []


async def test_groqs_limit_pauses_and_continues_where_it_was(world, groq, monkeypatch):
    await read(world)
    ask = groq.transcribe

    async def limited(path):
        if len(groq.heard) == 1:
            groq.trouble = groq_calls.Busy(1800)
        return await ask(path)
    monkeypatch.setattr(groq_calls, "transcribe", limited)
    await drain()
    shown = (await state(world))["reading"]
    assert (shown["state"], shown["progress"]) == ("waiting", 40) and "goes on by itself" in shown["message"]
    assert (await state(world))["isRead"] is False

    groq.trouble = None
    monkeypatch.setattr(groq_calls, "transcribe", ask)
    os.remove("uploads/v.mp4")  # not fetched again
    async with world.Session() as s:
        await s.execute(update(BackgroundJob).values(runAt=utcnow()))
        await s.commit()
    await drain()
    assert groq.heard == [5, 5, 2] and (await state(world))["isRead"] is True


@pytest.mark.parametrize("content, says", [
    (b"0123456789", "could not be read"),
    (b"#EXTM3U\n#EXT-X-TARGETDURATION:9\n#EXTINF:9,\nfile:///etc/passwd\n#EXT-X-ENDLIST\n", "could not be read"),
    (None, "could not be found"),
])
async def test_videos_that_cannot_be_transcribed(world, groq, content, says):
    if content is None:
        os.remove("uploads/v.mp4")
    else:
        Path("uploads/v.mp4").write_bytes(content)
    await read(world)
    await drain()
    shown = await state(world)
    assert shown["reading"]["state"] == "failed" and says in shown["reading"]["message"] and groq.heard == []
    await asyncio.sleep(0.3)
    async with world.Session() as s:
        (note,) = (await s.execute(select(Notification))).scalars()
        assert str(note.userId) == world.ids["teacher"] and says in note.message
    write_sound("uploads/v.mp4", 3)  # the teacher tries again
    await read(world)
    await drain()
    assert (await state(world))["isRead"] is True


async def test_silence_and_a_refused_key(world, groq, monkeypatch):
    async def silence(path):
        return {"language": "English", "segments": [
            {"start": 0.0, "end": 0.6, "text": " you", "no_speech_prob": 0.7, "avg_logprob": -0.71},  # what Groq says
            {"start": 0.6, "end": 9.0, "text": " .", "no_speech_prob": 0.07, "avg_logprob": -0.25}]}
    monkeypatch.setattr(groq_calls, "transcribe", silence)
    await read(world)
    await drain()
    assert (await state(world))["reading"]["message"] == "No speech was found in this video."

    groq.trouble = groq_calls.Refused("Groq does not accept the server's key.")
    monkeypatch.setattr(groq_calls, "transcribe", groq.transcribe)
    async with world.Session() as s:
        await s.execute(text("DELETE FROM video_transcripts"))
        await s.commit()
    await read(world)
    await drain()
    assert "does not accept" in (await state(world))["reading"]["message"]


async def test_adding_and_removing_lessons(world, groq):
    section = f"/courses/sections/{world.ids['section']}/content"
    r = await world.call("teacher", "POST", section, json={"title": "Lecture", "videoId": world.ids["video"]})
    lesson = r.json()["id"]
    note = (await world.call("teacher", "POST", section, json={"title": "Note", "textContent": "Mass is not weight. " * 20})).json()["id"]
    await drain()
    found = await chunks(world)
    assert {c["metadata"]["lmsContentId"] for c in found} == {lesson, note, world.ids["video_lesson"]}

    await world.call("teacher", "DELETE", f"/courses/content/{lesson}")
    assert {c["metadata"]["lmsContentId"] for c in await chunks(world)} == {note, world.ids["video_lesson"]}
    assert (await world.call("teacher", "DELETE", f"/videos/{world.ids['video']}")).status_code == 200
    assert {c["metadata"]["lmsContentId"] for c in await chunks(world)} == {note}
    await world.call("teacher", "DELETE", f"/courses/sections/{world.ids['section']}")
    assert await chunks(world) == []


async def test_removing_a_video_as_admin_and_a_lesson_deleted_while_waiting(world, groq):
    await read(world)
    await drain()
    await read(world, "text_lesson")
    await world.call("teacher", "DELETE", f"/courses/content/{world.ids['text_lesson']}")
    assert (await world.call("admin", "DELETE", f"/admin/content/videos/{world.ids['video']}")).status_code == 200
    await drain()
    assert await chunks(world) == []


async def test_uploading_a_document_does_not_wait_for_the_ai(world, groq):
    url = f"/courses/sections/{world.ids['section']}/document"
    r = await world.call("teacher", "POST", url, data={"title": "Notes"},
                         files={"file": ("notes.txt", b"Friction slows a moving ball down. " * 10, "text/plain")})
    assert r.status_code == 201, r.text
    assert await chunks(world) == []
    world.ids["new"] = r.json()["id"]
    assert (await state(world, "new"))["reading"]["state"] == "queued"
    await drain()
    found = await chunks(world)
    assert "Friction" in found[0]["content"] and found[0]["doc_name"] == "notes.txt" and "embedding" not in found[0]["metadata"]
    assert (await state(world, "new"))["isRead"] is True
    await read(world, "new")  # reading again replaces, it does not add
    await drain()
    assert len(await chunks(world)) == len(found)

    r = await world.call("teacher", "POST", url, data={"title": "Old"},
                         files={"file": ("old.doc", b"\xd0\xcf", "application/msword")})
    world.ids["old"] = r.json()["id"]
    await drain()
    assert "Save the file as .docx" in (await state(world, "old"))["reading"]["message"]


async def test_switched_off_or_without_a_key(world, groq, monkeypatch):
    section = f"/courses/sections/{world.ids['section']}/content"
    await world.setting("enableTranscripts", False)
    await world.call("teacher", "POST", section, json={"title": "Lecture", "videoId": world.ids["video"]})
    assert await drain() == 0 and (await read(world)).status_code == 403
    await world.setting("enableTranscripts", True)
    monkeypatch.setattr(settings, "GROQ_API_KEY", None)
    assert (await read(world)).status_code == 409
    assert (await world.call("teacher", "POST", section, json={"title": "L", "videoId": world.ids["video"]})).status_code == 201
    assert await drain() == 0


async def test_who_may_do_what(world, groq):
    for who in ("student", "rival", "outsider", None):
        assert (await read(world, who=who)).status_code in (401, 403)
        assert (await world.call(who, "GET", f"/courses/{world.ids['course']}/ai-lessons")).status_code in (401, 403)
    await read(world)
    await drain()
    url = f"/courses/content/{world.ids['video_lesson']}/transcript"
    assert [(await world.call(w, "GET", url)).status_code for w in ("student", "teacher", "admin", "rival", "outsider")] == [
        200, 200, 200, 403, 403]


async def test_a_private_video_of_another_teacher_cannot_be_used(world, groq):
    r = await world.call("rival", "POST", f"/courses/{world.ids['other']}/sections", json={"title": "S"})
    url = f"/courses/sections/{r.json()['id']}/content"
    body = {"title": "Taken", "videoId": world.ids["video"]}
    assert (await world.call("rival", "POST", url, json=body)).status_code == 403
    assert await drain() == 0
    await world.update(Video, "video", visibility="public")
    assert (await world.call("rival", "POST", url, json=body)).status_code == 201
    assert (await world.call("rival", "POST", url, json={**body, "videoId": "nonsense"})).status_code == 404


async def test_a_new_transcript_on_request(world, groq):
    await read(world)
    await drain()
    before = len(groq.heard)
    await read(world)  # nothing to do but index
    await drain()
    assert len(groq.heard) == before
    await read(world, again=True)
    await drain()
    assert len(groq.heard) == 2 * before and (await state(world))["isRead"] is True


async def test_left_over_files_are_removed(world):
    os.makedirs(os.path.join(settings.WORK_PATH, "crashed-job"))
    await transcripts.tidy()
    assert os.listdir(settings.WORK_PATH) == []
