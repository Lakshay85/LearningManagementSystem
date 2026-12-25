from typing import Annotated, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, require_faculty
from app.auth.rate_limit import limiter
from app.database import get_db
from app.discussions import service

router = APIRouter(tags=["Discussions"])

Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class NewPost(BaseModel):
    body: Body
    parentId: Optional[str] = None


class PostChange(BaseModel):
    body: Body


@router.get("/courses/content/{contentId}/posts")
async def list_questions(contentId: str, page: int = Query(1, ge=1), db: AsyncSession = Depends(get_db),
                         user: dict = Depends(get_current_user)):
    return await service.for_lesson(db, contentId, user, page)


@router.post("/courses/content/{contentId}/posts", status_code=status.HTTP_201_CREATED)
async def write_post(contentId: str, post: NewPost, db: AsyncSession = Depends(get_db),
                     user: dict = Depends(get_current_user)):
    """Ask a question, or with a parentId reply to one."""
    limiter.hit(f"post:{user['userId']}", 40, 3600)
    return await service.write(db, contentId, user, post.body, post.parentId)


@router.patch("/posts/{postId}")
async def edit_post(postId: str, change: PostChange, db: AsyncSession = Depends(get_db),
                    user: dict = Depends(get_current_user)):
    return await service.edit(db, postId, user, change.body)


@router.delete("/posts/{postId}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(postId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    await service.remove(db, postId, user)


@router.get("/faculty/questions")
async def list_teacher_questions(unanswered: bool = True, courseId: Optional[str] = None, page: int = Query(1, ge=1),
                                 db: AsyncSession = Depends(get_db), user: dict = Depends(require_faculty)):
    return await service.for_teacher(db, user, unanswered=unanswered, course_id=courseId, page=page)
