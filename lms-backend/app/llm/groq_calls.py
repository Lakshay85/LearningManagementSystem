"""Calls to Groq for the study tools: speech to text, and answers in a fixed JSON shape."""
import json
import os
from typing import Any, Dict, List, Optional, Type, TypeVar

import groq
from pydantic import BaseModel, ValidationError

from app.config import settings
from app.database import AsyncSessionLocal
from app.llm.providers import TokenUsage, UsageTracker

Shape = TypeVar("Shape", bound=BaseModel)

FALLBACK_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]
DEFAULT_WAIT = 60


class Busy(Exception):
    """Groq's limit is reached for now."""

    def __init__(self, seconds: float):
        super().__init__(f"Groq asks to wait {seconds:.0f} seconds")
        self.seconds = seconds


class Refused(Exception):
    """Groq will not accept this however often it is sent. The message can be shown to the teacher."""


class NoAnswer(Exception):
    """The model did not answer in the shape it was asked for."""


_client: Optional[groq.AsyncGroq] = None


def client() -> groq.AsyncGroq:
    global _client
    if not settings.GROQ_API_KEY:
        raise Refused("The server has no Groq key. An administrator has to set GROQ_API_KEY.")
    if _client is None:
        # Waiting is left to the caller: the worker does something else meanwhile
        _client = groq.AsyncGroq(api_key=settings.GROQ_API_KEY, max_retries=0, timeout=120)
    return _client


def _wait_time(error: groq.APIStatusError) -> float:
    try:
        return min(max(float(error.response.headers["retry-after"]), 1), 3600)
    except (KeyError, ValueError):
        return DEFAULT_WAIT


def _refusal(error: groq.APIStatusError) -> Optional[Refused]:
    if error.status_code in (401, 403):
        return Refused("Groq does not accept the server's key. An administrator has to check GROQ_API_KEY.")
    return None


async def transcribe(path: str) -> Dict[str, Any]:
    """{language, segments: [{start, end, text, ...}]} with times in seconds."""
    with open(path, "rb") as f:
        sound = f.read()
    try:
        result = await client().audio.transcriptions.create(
            model=settings.TRANSCRIPTION_MODEL, file=(os.path.basename(path), sound),
            response_format="verbose_json", timestamp_granularities=["segment"], temperature=0)
    except groq.RateLimitError as e:
        raise Busy(_wait_time(e))
    except groq.APIStatusError as e:
        raise _refusal(e) or e
    data = result.model_dump()
    return {"language": data.get("language"), "segments": data.get("segments") or []}


async def ask(prompt: str, shape: Type[Shape], *, max_tokens: int, user_id: Any, feature: str,
              effort: str = "low") -> Shape:
    """Ask for JSON and check it. Tries the next model when one is busy or answers badly.
    `effort` is how long the model thinks first, which uses up part of max_tokens."""
    busy: List[float] = []
    for model in dict.fromkeys([settings.STUDY_MODEL, *FALLBACK_MODELS]):
        thinking = {"reasoning_effort": effort} if "gpt-oss" in model else {}
        try:
            answer = await client().chat.completions.create(
                model=model, messages=[{"role": "user", "content": prompt}], temperature=0.3,
                max_completion_tokens=max_tokens, response_format={"type": "json_object"}, **thinking)
        except groq.RateLimitError as e:
            busy.append(_wait_time(e))
            continue
        except (groq.BadRequestError, groq.NotFoundError) as e:  # no valid JSON, or a model that was retired
            print(f"[Groq] {model} did not answer: {str(e)[:200]}")
            continue
        except groq.APIStatusError as e:
            raise _refusal(e) or e
        if answer.usage:
            async with AsyncSessionLocal() as db:
                await UsageTracker.log_usage(str(user_id) if user_id else None, feature, model, TokenUsage(
                    answer.usage.prompt_tokens, answer.usage.completion_tokens, answer.usage.total_tokens), db)
        try:
            return shape.model_validate(json.loads(answer.choices[0].message.content or ""))
        except (ValueError, ValidationError) as e:
            print(f"[Groq] {model} answered in another shape: {str(e)[:200]}")
    if busy:
        raise Busy(min(busy))
    raise NoAnswer()
