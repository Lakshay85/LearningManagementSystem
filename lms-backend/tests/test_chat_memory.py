"""The tutor remembers the conversation. This runs the real answering flow; only the AI and the search are faked."""
import asyncio
import importlib.util
import json
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.chat.service import chat_memory_service as memory
from app.rag import conversation, sources


def load_real_service():
    """The other tests replace this module by a stand-in, so it is loaded under another name."""
    path = Path(__file__).parent.parent / "app" / "rag" / "streaming_service.py"
    spec = importlib.util.spec_from_file_location("app.rag.real_streaming_service", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.RagStreamingService()


@pytest.fixture
def tutor(world, monkeypatch):
    service = load_real_service()

    class Tutor:
        rewritten = "How does static friction work?"
        answer = "It holds things in place [1]."
        intents, searched, prompts, asked = [], [], [], []

        def __init__(self):
            self.intents, self.searched, self.prompts, self.asked = [], [], [], []
            self.intent = "question"

        async def session(self, who="student"):
            return (await memory.create_session(world.ids[who], world.ids["course"])).id

        async def say(self, message, session):
            """Returns what the student sees."""
            text = ""
            async for line in service.query_stream(message, {"sessionId": session, "courseIds": [world.ids["course"]]}):
                event = json.loads(line[6:])
                assert event["type"] != "error", event
                text += event.get("text", "")
            await asyncio.sleep(0.05)
            return text
    t = Tutor()

    async def generate(prompt, options=None):
        t.asked.append(prompt)
        if isinstance(t.rewritten, Exception):
            raise t.rewritten
        return SimpleNamespace(content="SUMMARY OF FRICTION" if "conversation summarizer" in prompt else t.rewritten)

    async def generate_stream(prompt, options=None):
        t.prompts.append(prompt)
        yield SimpleNamespace(content=t.answer)

    async def classify(query):
        t.intents.append(query)
        return {"intent": t.intent}

    async def respond(intent, query):
        return f"{intent.value}: {query}"

    async def search(query, filters=None, top_k=None):
        t.searched.append(query)
        return SimpleNamespace(chunks=[SimpleNamespace(
            id=1, docId="d", docName="forces.pdf", content="Friction acts between two surfaces that touch. " * 3, boostedScore=.9,
            matchType="vector", metadata={})])
    monkeypatch.setattr(service.llm_manager, "generate", generate)
    monkeypatch.setattr(service.llm_manager, "generate_stream", generate_stream)
    monkeypatch.setattr(service.intent_detector, "classify_intent", classify)
    monkeypatch.setattr(service.response_generator, "generate_response", respond)
    monkeypatch.setattr(service.smart_retriever, "retrieve_with_fallback", search)
    return t


async def test_a_follow_up_is_understood(tutor):
    chat = await tutor.session()
    await tutor.say("What is friction?", chat)
    assert "CONVERSATION SO FAR" not in tutor.prompts[0] and len(tutor.asked) == 0  # nothing to remember yet

    await tutor.say("explain that more simply", chat)
    (rewrite,) = tutor.asked
    assert "Student: What is friction?\nTutor: It holds things in place." in rewrite and "NEW MESSAGE: explain that more simply" in rewrite
    assert tutor.intents[-1] == tutor.searched[-1] == "How does static friction work?"
    prompt = tutor.prompts[-1]
    assert "Tutor: It holds things in place.\n" in prompt  # without the old source number
    assert "STUDENT'S QUESTION: explain that more simply\n(In full: How does static friction work?)" in prompt
    assert prompt.count("explain that more simply") == 1  # the new message is not part of its own history


async def test_every_chat_remembers_only_itself(tutor):
    mine, other = await tutor.session(), await tutor.session("outsider")
    await tutor.say("What is a SECRET?", other)
    await tutor.say("What is friction?", mine)
    await tutor.say("and why?", mine)
    assert "SECRET" not in tutor.prompts[-1] + tutor.asked[-1]


async def test_thanks_is_not_searched(tutor):
    chat = await tutor.session()
    await tutor.say("What is friction?", chat)
    tutor.intent, tutor.rewritten = "gratitude", "thanks!"
    assert await tutor.say("thanks!", chat) == "gratitude: thanks!"
    assert len(tutor.searched) == 1


@pytest.mark.parametrize("trouble", [RuntimeError("429 rate limit"), "", "x" * 700])
async def test_when_the_question_cannot_be_completed(tutor, trouble):
    chat = await tutor.session()
    await tutor.say("What is friction?", chat)
    tutor.rewritten = trouble
    await tutor.say("and why?", chat)
    assert tutor.searched[-1] == "What is friction? and why?" and tutor.intents[-1] == "and why?"
    assert "Tutor: It holds things in place." in tutor.prompts[-1] and "In full" not in tutor.prompts[-1]


async def test_memory_problems_do_not_stop_the_answer(tutor, monkeypatch):
    chat = await tutor.session()
    await tutor.say("What is friction?", chat)

    async def broken(*args):
        raise ConnectionError("gone")
    monkeypatch.setattr(memory, "get_recent_messages", broken)
    assert await tutor.say("What is gravity?", chat) == tutor.answer
    assert "CONVERSATION SO FAR" not in tutor.prompts[-1]


async def test_long_chats_use_a_summary_and_stay_within_limits(tutor):
    chat = await tutor.session()
    tutor.answer = "A long answer. " * 400
    for i in range(6):
        await tutor.say(f"Question number {i}?", chat)
    await asyncio.sleep(0.3)
    summaries = [p for p in tutor.asked if "conversation summarizer" in p]
    assert len(summaries) == 1 and "Question number 4?" in summaries[0] and len(summaries[0]) < 6000  # after ten messages
    await tutor.say("and that?", chat)
    known = tutor.prompts[-1].split("CONVERSATION SO FAR:\n")[1].split("\n\nSTUDENT'S QUESTION")[0]
    assert known.startswith("(Earlier: SUMMARY OF FRICTION)") and len(known) <= conversation.MOST_CHARS + 50
    assert "Question number 5?" in known and "Question number 0?" not in known


async def test_reopening_a_long_chat_shows_the_newest_messages(world, tutor, monkeypatch):
    chat = await tutor.session()
    for i in range(60):
        await memory.add_message(chat, "user", f"m{i}")
    shown = [m.content for m in await memory.get_session_messages(chat)]
    assert shown == [f"m{i}" for i in range(60)]
    assert [m.content for m in await memory.get_session_messages(chat, 5)] == [f"m{i}" for i in range(55, 60)]


def test_what_is_kept_of_a_message():
    said = [SimpleNamespace(role=r, content=c) for r, c in [
        ("user", "First?"), ("assistant", "Old answer. " * 100), ("system", "hidden"), ("user", " "), ("assistant", "Point one [1, 2]. Point two [3].")]]
    lines = conversation.transcript(said, 1800)
    assert lines[0] == "Student: First?" and len(lines) == 3 and len(lines[1]) < 420 and lines[1].endswith("...")
    assert lines[2] == "Tutor: Point one. Point two."


async def test_the_material_makes_room_for_the_conversation(world, monkeypatch):
    found = [SimpleNamespace(id=i, docId=str(uuid.uuid4()), docName="d", content="x" * 1000, boostedScore=1 - i / 100, matchType="vector",
                             metadata={}) for i in range(20)]
    assert len((await sources.number(found))[1]) == 14 and len((await sources.number(found, reserved=5000))[1]) == 9
