from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, require_faculty, require_student
from app.database import get_db
from app.progress import service

router = APIRouter(tags=["Progress"])


class LessonReport(BaseModel):
    positionSeconds: Optional[int] = Field(None, ge=0)
    durationSeconds: Optional[int] = Field(None, gt=0)
    learnedSeconds: int = Field(0, ge=0)
    completed: bool = False


@router.put("/courses/content/{contentId}/progress")
async def report_lesson(
    contentId: str,
    body: LessonReport,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    """Report that a lesson was opened, watched or finished. Returns the course's new progress."""
    return await service.report_lesson(
        db, contentId, current_user["userId"], position=body.positionSeconds, duration=body.durationSeconds,
        learned=body.learnedSeconds, completed=body.completed)


@router.get("/courses/{courseId}/progress")
async def get_course_progress(
    courseId: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    return await service.get_course_progress(db, courseId, current_user["userId"])


@router.get("/students/dashboard")
async def get_student_dashboard(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(require_student)
):
    return await service.student_dashboard(db, current_user["userId"])


@router.get("/faculty/engagement")
async def get_faculty_engagement(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(require_faculty)
):
    return await service.faculty_engagement(db, current_user["userId"])
