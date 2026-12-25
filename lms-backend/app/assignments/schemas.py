from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class NewAssignment(BaseModel):
    courseId: str
    title: str = Field(..., min_length=1, max_length=200)
    instructions: Optional[str] = Field(None, max_length=20000)
    dueAt: Optional[datetime] = None
    allowLate: bool = True
    maxPoints: int = Field(100, ge=1, le=1000)


class AssignmentChanges(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    instructions: Optional[str] = Field(None, max_length=20000)
    dueAt: Optional[datetime] = None
    allowLate: Optional[bool] = None
    maxPoints: Optional[int] = Field(None, ge=1, le=1000)


class Grade(BaseModel):
    points: float = Field(..., ge=0)
    feedback: Optional[str] = Field(None, max_length=10000)


class ReturnForChanges(BaseModel):
    feedback: str = Field(..., min_length=1, max_length=10000)
