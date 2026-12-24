from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.reviews import service

router = APIRouter(prefix="/courses/{courseId}/reviews", tags=["Reviews"])


class ReviewSchema(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(None, max_length=2000)


@router.get("")
async def list_reviews(
    courseId: str,
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    return await service.list_reviews(db, courseId, current_user, page, limit)


@router.put("/mine")
async def save_my_review(
    courseId: str,
    body: ReviewSchema,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    """Add a review, or change the one already written."""
    await service.save_review(db, courseId, current_user["userId"], body.rating, body.comment)
    return await service.list_reviews(db, courseId, current_user, 1, 10)


@router.delete("/mine")
async def delete_my_review(
    courseId: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    await service.delete_review(db, courseId, current_user["userId"])
    return await service.list_reviews(db, courseId, current_user, 1, 10)
