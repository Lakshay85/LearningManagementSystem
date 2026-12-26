"""Platform settings an admin can change, with their defaults."""
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import SystemSetting

DEFAULT_SYSTEM_SETTINGS = {
    "platformName": {"value": "Antigravity LMS", "description": "Platform brand name"},
    "allowRegistrations": {"value": True, "description": "Allow public self-registration"},
    "requireFacultyApproval": {"value": True, "description": "New faculty accounts wait for admin approval"},
    "enableQuizAI": {"value": True, "description": "Enable AI-powered quiz question generation"},
    "enableStudentRAG": {"value": True, "description": "Enable student AI chat with course materials"},
    "enableTranscripts": {"value": True, "description": "Send the sound of course videos to Groq to create transcripts"},
    "enableStudyAI": {"value": True, "description": "Create summaries, flashcards and practice questions with AI"},
    "platformCommissionPercent": {"value": 20, "description": "The platform's share of every new sale, in percent"},
    "payoutHoldDays": {"value": 7, "description": "Days until a sale can be paid out, to leave time for refunds"},
    "defaultDailyLLMLimit": {"value": 50, "description": "Default daily LLM calls quota for new users (0=unlimited)"},
    "defaultMonthlyLLMLimit": {"value": 500, "description": "Default monthly LLM calls quota for new users (0=unlimited)"}
}


# Settings that money depends on: the highest value allowed, and whether it has to be a whole number
NUMBERS = {"platformCommissionPercent": (100, False), "payoutHoldDays": (90, True)}


def check_setting(key: str, value: Any) -> None:
    if key not in NUMBERS:
        return
    highest, whole = NUMBERS[key]
    if isinstance(value, bool) or not isinstance(value, int if whole else (int, float)) or not 0 <= value <= highest:
        raise HTTPException(status_code=400, detail=f"Enter a {'whole ' if whole else ''}number from 0 to {highest}")


async def get_setting(db: AsyncSession, key: str) -> Any:
    saved = await db.get(SystemSetting, key)
    return saved.value if saved else DEFAULT_SYSTEM_SETTINGS[key]["value"]


async def require_setting(db: AsyncSession, key: str, message: str) -> None:
    if not await get_setting(db, key):
        raise HTTPException(status_code=403, detail=message)


async def default_llm_limits(db: AsyncSession) -> dict:
    """Quota columns for a newly created user."""
    def limit(value: Any) -> Optional[int]:
        return value if isinstance(value, int) and value > 0 else None

    return {
        "llmDailyLimit": limit(await get_setting(db, "defaultDailyLLMLimit")),
        "llmMonthlyLimit": limit(await get_setting(db, "defaultMonthlyLLMLimit")),
    }
