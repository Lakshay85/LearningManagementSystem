"""Questions under a lesson, with replies from the teacher and other students of the course."""
import uuid
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.clock import to_iso, utcnow
from app.courses.access import can_manage, parse_id, require_course_member
from app.models.enums import NotificationType
from app.models.models import Course, CourseContent, LessonPost, User
from app.notifications.service import notification_service

PAGE_SIZE = 20


def _post(post: LessonPost, course: Course, viewer: dict) -> Dict[str, Any]:
    author, manager = post.author, can_manage(course, viewer)
    is_teacher = post.authorId == course.instructorId
    own = str(post.authorId) == viewer["userId"]
    full_name = f"{author.firstName} {author.lastName}".strip()
    # Students see each other's first name only; the teacher needs to know who is asking
    name = full_name if is_teacher or manager or own else f"{author.firstName} {author.lastName[:1]}.".replace(" .", "")
    return {
        "id": str(post.id),
        "body": post.body,
        "author": None if post.deletedAt else name,
        "isTeacher": is_teacher,
        "isOwn": own and not post.deletedAt,
        "canDelete": (own or manager) and not post.deletedAt,
        "createdAt": to_iso(post.createdAt),
        "editedAt": to_iso(post.editedAt),
    }


async def _with_replies(db: AsyncSession, questions: List[LessonPost], courses: Dict[UUID, Course], viewer: dict) -> List[Dict[str, Any]]:
    replies: Dict[UUID, List[LessonPost]] = {}
    if questions:
        rows = await db.execute(select(LessonPost).where(LessonPost.parentId.in_([q.id for q in questions]))
                                .options(selectinload(LessonPost.author)).order_by(LessonPost.createdAt))
        for reply in rows.scalars():
            replies.setdefault(reply.parentId, []).append(reply)
    return [{**_post(q, courses[q.courseId], viewer),
             "replies": [_post(r, courses[q.courseId], viewer) for r in replies.get(q.id, [])]} for q in questions]


async def _lesson(db: AsyncSession, content_id: str, viewer: dict) -> tuple:
    content = await db.get(CourseContent, parse_id(content_id, "Lesson"))
    if not content:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return content, await require_course_member(db, content.courseId, viewer)


async def for_lesson(db: AsyncSession, content_id: str, viewer: dict, page: int) -> Dict[str, Any]:
    content, course = await _lesson(db, content_id, viewer)
    on_lesson = (LessonPost.contentId == content.id, LessonPost.parentId.is_(None))
    total = await db.scalar(select(func.count(LessonPost.id)).where(*on_lesson))
    questions = (await db.execute(
        select(LessonPost).where(*on_lesson).options(selectinload(LessonPost.author))
        .order_by(LessonPost.createdAt.desc()).offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE))).scalars().all()
    return {"total": total, "hasMore": page * PAGE_SIZE < total,
            "questions": await _with_replies(db, questions, {course.id: course}, viewer)}


async def write(db: AsyncSession, content_id: str, viewer: dict, body: str, parent_id: Optional[str]) -> Dict[str, Any]:
    """Ask a question, or answer one. Returns the whole question with its replies."""
    content, course = await _lesson(db, content_id, viewer)
    question = None
    if parent_id:
        question = (await db.execute(select(LessonPost).where(LessonPost.id == parse_id(parent_id, "Question"))
                                     .options(selectinload(LessonPost.author)))).scalar_one_or_none()
        if not question or question.contentId != content.id or question.parentId or question.deletedAt:
            raise HTTPException(status_code=404, detail="Question not found")
    author = await db.get(User, parse_id(viewer["userId"], "User"))
    post = LessonPost(id=uuid.uuid4(), courseId=course.id, contentId=content.id, authorId=author.id,
                      parentId=question.id if question else None, body=body, createdAt=utcnow(), author=author)
    db.add(post)
    await db.commit()

    short = body if len(body) <= 140 else body[:139].rstrip() + "…"
    if not question:
        others, title = {course.instructorId}, f"New question about {content.title}"
    elif author.id == question.authorId:
        others, title = {course.instructorId}, f"New reply about {content.title}"
    else:
        others, title = {question.authorId}, f"New answer to your question about {content.title}"
    notification_service.tell_later(list(others - {author.id}), NotificationType.DISCUSSION, title,
                                    f"{author.firstName}: {short}", course.id)
    return (await _with_replies(db, [question or post], {course.id: course}, viewer))[0]


async def _find(db: AsyncSession, post_id: str) -> LessonPost:
    post = (await db.execute(select(LessonPost).where(LessonPost.id == parse_id(post_id, "Post"))
                             .options(selectinload(LessonPost.author)))).scalar_one_or_none()
    if not post or post.deletedAt:
        raise HTTPException(status_code=404, detail="This post does not exist any more")
    return post


async def edit(db: AsyncSession, post_id: str, viewer: dict, body: str) -> Dict[str, Any]:
    post = await _find(db, post_id)
    course = await require_course_member(db, post.courseId, viewer)
    if str(post.authorId) != viewer["userId"]:
        raise HTTPException(status_code=403, detail="You can only change your own posts")
    if body != post.body:
        post.body, post.editedAt = body, utcnow()
        await db.commit()
    return _post(post, course, viewer)


async def remove(db: AsyncSession, post_id: str, viewer: dict) -> None:
    """The teacher removes a post with its replies. An author's own question keeps the answers of others."""
    post = await _find(db, post_id)
    course = await require_course_member(db, post.courseId, viewer)
    if can_manage(course, viewer):
        await db.delete(post)
    elif str(post.authorId) != viewer["userId"]:
        raise HTTPException(status_code=403, detail="You can only delete your own posts")
    elif await db.scalar(select(func.count(LessonPost.id)).where(
            LessonPost.parentId == post.id, LessonPost.authorId != post.authorId)):
        post.body, post.deletedAt = None, utcnow()
    else:
        await db.delete(post)
    await db.commit()


async def for_teacher(db: AsyncSession, viewer: dict, *, unanswered: bool, course_id: Optional[str], page: int) -> Dict[str, Any]:
    """Questions in all courses of a teacher. Unanswered means that the teacher has not replied yet."""
    teacher_id = parse_id(viewer["userId"], "User")
    reply = aliased(LessonPost)
    answered = select(reply.id).where(reply.parentId == LessonPost.id, reply.authorId == teacher_id).exists()
    asked = [Course.instructorId == teacher_id, LessonPost.parentId.is_(None), LessonPost.deletedAt.is_(None),
             LessonPost.authorId != teacher_id]
    if course_id:
        asked.append(LessonPost.courseId == parse_id(course_id))
    joined = select(LessonPost).join(Course, Course.id == LessonPost.courseId)

    waiting = await db.scalar(select(func.count()).select_from(joined.where(*asked, ~answered).subquery()))
    if unanswered:
        asked.append(~answered)
    total = await db.scalar(select(func.count()).select_from(joined.where(*asked).subquery()))
    questions = (await db.execute(
        joined.where(*asked).options(selectinload(LessonPost.author)).order_by(LessonPost.createdAt.desc())
        .offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE))).scalars().all()
    courses = {c.id: c for c in (await db.execute(
        select(Course).where(Course.id.in_({q.courseId for q in questions})))).scalars()}
    lessons = dict((await db.execute(
        select(CourseContent.id, CourseContent.title).where(CourseContent.id.in_({q.contentId for q in questions})))).all())
    shown = await _with_replies(db, questions, courses, viewer)
    return {
        "total": total, "unanswered": waiting, "hasMore": page * PAGE_SIZE < total,
        "questions": [{**data, "contentId": str(q.contentId), "lessonTitle": lessons[q.contentId],
                       "courseTitle": courses[q.courseId].title} for q, data in zip(questions, shown)],
    }
