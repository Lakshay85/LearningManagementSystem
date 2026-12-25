"""Which stored files belong to a course or a student, to delete them together with it.
Separate from service.py, because courses need this and assignments need courses."""
from typing import List, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import Assignment, AssignmentFile, AssignmentSubmission


async def stored_paths(db: AsyncSession, *, course_id: Optional[UUID] = None, student_id: Optional[UUID] = None) -> List[str]:
    query = select(AssignmentFile.path)
    if course_id:
        query = query.join(Assignment, Assignment.id == AssignmentFile.assignmentId).where(Assignment.courseId == course_id)
    if student_id:
        query = query.join(AssignmentSubmission, AssignmentSubmission.id == AssignmentFile.submissionId).where(
            AssignmentSubmission.studentId == student_id)
    return list((await db.execute(query)).scalars())
