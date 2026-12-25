"""What students and teachers wrote, for administrators to look through and remove."""
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.router import get_client_ip
from app.admin.service import admin_service
from app.auth.dependencies import PermissionChecker
from app.clock import to_iso
from app.courses.access import parse_id
from app.database import get_db
from app.models.enums import AuditAction, Permission
from app.models.models import Course, CourseReview, LessonPost, User
from app.reviews.service import refresh_course_rating

router = APIRouter(prefix="/admin/moderation", tags=["Admin"])
can_view = PermissionChecker(Permission.CONTENT_VIEW_ALL.value)
can_remove = PermissionChecker(Permission.CONTENT_MANAGE.value)


async def _list(db: AsyncSession, model, author, text, stamp, search: Optional[str], page: int, limit: int, extra) -> Dict[str, Any]:
    query = select(model, User, Course.title).join(User, User.id == author).join(Course, Course.id == model.courseId).where(
        text.is_not(None))
    if search:
        pattern = "%" + search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        query = query.where(or_(text.ilike(pattern), User.email.ilike(pattern), Course.title.ilike(pattern)))
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = (await db.execute(query.order_by(stamp.desc()).offset((page - 1) * limit).limit(limit))).all()
    return {"total": total, "page": page, "limit": limit, "items": [{
        "id": str(item.id), "text": getattr(item, text.key), "authorName": f"{user.firstName} {user.lastName}",
        "authorEmail": user.email, "courseTitle": title, "createdAt": to_iso(getattr(item, stamp.key)), **extra(item),
    } for item, user, title in rows]}


async def _remove(db: AsyncSession, model, item_id: str, action: AuditAction, request: Request, admin: dict) -> Any:
    item = await db.get(model, parse_id(item_id, "Entry"))
    if not item:
        raise HTTPException(status_code=404, detail="It was already removed")
    text = item.body if model is LessonPost else item.comment
    author_id, course_id = item.authorId if model is LessonPost else item.studentId, item.courseId
    await db.delete(item)
    await db.flush()
    if model is CourseReview:
        await refresh_course_rating(db, course_id)
    await db.commit()
    await admin_service.log_action(
        db=db, actor_id=admin["userId"], action=action.value, target_type="user", target_id=str(author_id),
        details={"courseId": str(course_id), "text": (text or "")[:500]}, ip_address=get_client_ip(request))


@router.get("/posts")
async def list_posts(search: Optional[str] = None, page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100),
                     db: AsyncSession = Depends(get_db), admin: dict = Depends(can_view)):
    return await _list(db, LessonPost, LessonPost.authorId, LessonPost.body, LessonPost.createdAt, search, page, limit,
                       lambda post: {"isReply": post.parentId is not None})


@router.delete("/posts/{postId}")
async def remove_post(postId: str, request: Request, db: AsyncSession = Depends(get_db), admin: dict = Depends(can_remove)):
    """Removes a question together with its replies."""
    await _remove(db, LessonPost, postId, AuditAction.POST_REMOVED, request, admin)
    return {"message": "Post removed"}


@router.get("/reviews")
async def list_reviews(search: Optional[str] = None, page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100),
                       db: AsyncSession = Depends(get_db), admin: dict = Depends(can_view)):
    return await _list(db, CourseReview, CourseReview.studentId, CourseReview.comment, CourseReview.updatedAt, search, page,
                       limit, lambda review: {"rating": review.rating})


@router.delete("/reviews/{reviewId}")
async def remove_review(reviewId: str, request: Request, db: AsyncSession = Depends(get_db), admin: dict = Depends(can_remove)):
    """Removes the comment and its stars."""
    await _remove(db, CourseReview, reviewId, AuditAction.REVIEW_REMOVED, request, admin)
    return {"message": "Review removed"}
