"""What was said before in a chat, so that the tutor understands "explain that more simply".

The course material is searched by meaning, and "that" has none. So a follow-up is first written out as a complete
question. The answer then gets the last messages as well, and a summary of what came before them.
"""
import re
from dataclasses import dataclass
from typing import List, Optional

from app.config import settings

# Together about 1,300 tokens. The passages of the course get less room by the same amount, because Groq's free
# plan allows 8,000 tokens per minute for question and answer
LAST_ANSWER_CHARS = 1800  # the student usually refers to this one, for example to its "second point"
MESSAGE_CHARS = 400
SUMMARY_CHARS = 800
MOST_CHARS = 5000
LONGEST_QUESTION = 600

SOURCE_MARKS = re.compile(r"\s?\[\d+(?:\s*,\s*\d+)*\]")


@dataclass
class Conversation:
    text: str
    last_question: str


def clip(text: str, length: int) -> str:
    text = text.strip()
    return text if len(text) <= length else text[:length].rsplit(" ", 1)[0] + " ..."


def transcript(messages: List, last_answer_chars: int = MESSAGE_CHARS) -> List[str]:
    """One line per message. The marks of sources are left out: their numbers mean nothing in the next answer."""
    lines = []
    answers = [m for m in messages if m.role == "assistant"]
    for m in messages:
        if m.role not in ("user", "assistant") or not m.content.strip():
            continue
        length = last_answer_chars if answers and m is answers[-1] else MESSAGE_CHARS
        lines.append(f"{'Student' if m.role == 'user' else 'Tutor'}: {clip(SOURCE_MARKS.sub('', m.content), length)}")
    return lines


async def before(memory, session_id: Optional[str]) -> Optional[Conversation]:
    """The conversation so far, or None at its start. Call it before the new message is stored."""
    if not session_id:
        return None
    try:
        return await _load(memory, session_id)
    except Exception as e:  # an answer without memory is better than none
        print(f"⚠️ Could not load the conversation: {type(e).__name__}: {e}")
        return None


async def _load(memory, session_id: str) -> Optional[Conversation]:
    recent = await memory.get_recent_messages(session_id, settings.CONVERSATION_HISTORY_SIZE)
    lines = transcript(recent, LAST_ANSWER_CHARS)
    if not lines:
        return None
    while len(lines) > 1 and sum(map(len, lines)) > MOST_CHARS - SUMMARY_CHARS:
        lines.pop(0)
    session = await memory.get_session(session_id)
    if session and session.summary and session.messageCount > len(recent):
        lines.insert(0, f"(Earlier: {clip(session.summary, SUMMARY_CHARS)})")
    questions = [m.content for m in recent if m.role == "user"]
    return Conversation(text="\n".join(lines), last_question=clip(questions[-1], MESSAGE_CHARS) if questions else "")


async def complete_question(llm, conversation: Conversation, message: str) -> Optional[str]:
    """The new message as a question that stands on its own. None if the AI could not write one."""
    if len(message) > LONGEST_QUESTION:
        return message  # says enough by itself
    prompt = f"""A student is chatting with a tutor. Write the student's new message as one question that can be
understood without the conversation, so that it can be looked up in the course material.

- Put in what words like "it", "that" or "the second one" refer to.
- If the student accepts something the tutor offered, write what the student is asking for by that.
- If the message is about something new, or already stands on its own, repeat it unchanged.
- If it only says hello, thanks or goodbye, repeat it unchanged.
- Do not answer it. Keep the student's language. Write only the question, in one line.

CONVERSATION:
{conversation.text}

NEW MESSAGE: {message}

QUESTION:"""
    try:
        written = (await llm.generate(prompt, {"temperature": 0, "maxTokens": 800})).content
    except Exception as e:
        print(f"⚠️ Could not complete the question: {e}")
        return None
    written = re.sub(r"<think>.*?</think>", "", written or "", flags=re.DOTALL)
    line = next((x.strip() for x in written.splitlines() if x.strip()), "")
    line = re.sub(r"^question:\s*", "", line, flags=re.IGNORECASE).strip().strip('"“”').strip()
    return line if 0 < len(line) <= LONGEST_QUESTION else None
