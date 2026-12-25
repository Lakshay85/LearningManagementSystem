from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.assignments import service
from app.assignments.schemas import AssignmentChanges, Grade, NewAssignment, ReturnForChanges
from app.auth.dependencies import RoleChecker, get_current_user
from app.auth.rate_limit import limiter
from app.database import get_db

router = APIRouter(prefix="/assignments", tags=["Assignments"])
require_teacher = RoleChecker(["faculty", "teacher", "admin"])


@router.get("/course/{courseId}")
async def list_assignments(courseId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    """A teacher sees drafts and how much there is to grade; a student sees published ones and their own standing."""
    return await service.for_course(db, courseId, user)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_assignment(body: NewAssignment, db: AsyncSession = Depends(get_db), user: dict = Depends(require_teacher)):
    return await service.create(db, user, body)


@router.get("/files/{fileId}")
async def download_file(fileId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    return await service.open_file(db, fileId, user)


@router.delete("/files/{fileId}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_file(fileId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(require_teacher)):
    await service.detach(db, fileId, user)


@router.put("/submissions/{submissionId}/grade")
async def grade_submission(submissionId: str, body: Grade, db: AsyncSession = Depends(get_db),
                           user: dict = Depends(require_teacher)):
    return await service.review(db, submissionId, user, points=body.points, feedback=body.feedback)


@router.put("/submissions/{submissionId}/return")
async def return_submission(submissionId: str, body: ReturnForChanges, db: AsyncSession = Depends(get_db),
                            user: dict = Depends(require_teacher)):
    """Ask for changes. The student can hand in again, also after the due date."""
    return await service.review(db, submissionId, user, points=None, feedback=body.feedback)


@router.get("/{assignmentId}")
async def get_assignment(assignmentId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    """For students: the assignment with their own submission."""
    return await service.detail(db, assignmentId, user)


@router.patch("/{assignmentId}")
async def change_assignment(assignmentId: str, body: AssignmentChanges, db: AsyncSession = Depends(get_db),
                            user: dict = Depends(require_teacher)):
    return await service.change(db, assignmentId, user, body)


@router.delete("/{assignmentId}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_assignment(assignmentId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(require_teacher)):
    await service.remove(db, assignmentId, user)


@router.post("/{assignmentId}/publish")
async def publish_assignment(assignmentId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(require_teacher)):
    return await service.publish(db, assignmentId, user)


@router.post("/{assignmentId}/files", status_code=status.HTTP_201_CREATED)
async def attach_files(assignmentId: str, files: List[UploadFile] = File(...), db: AsyncSession = Depends(get_db),
                       user: dict = Depends(require_teacher)):
    return await service.attach(db, assignmentId, user, files)


@router.get("/{assignmentId}/submissions")
async def list_submissions(assignmentId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(require_teacher)):
    return await service.submissions(db, assignmentId, user)


@router.put("/{assignmentId}/submission")
async def hand_in(
    assignmentId: str,
    text: Optional[str] = Form(None),
    keep: List[str] = Form([]),
    files: List[UploadFile] = File([]),
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(get_current_user)
):
    limiter.hit(f"hand-in:{user['userId']}", 30, 3600)
    if text and len(text) > 50000:
        raise HTTPException(status_code=400, detail="The answer is too long. Please hand it in as a file.")
    return await service.submit(db, assignmentId, user, text, keep, files)
