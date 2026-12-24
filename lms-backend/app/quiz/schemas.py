from typing import List, Optional
from pydantic import BaseModel, Field

class CreateQuizSchema(BaseModel):
    courseId: str
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    timeLimitMinutes: Optional[int] = Field(None, ge=1, le=600)
    passingScore: Optional[int] = Field(None, ge=0, le=100)
    maxAttempts: Optional[int] = Field(1, ge=1, le=20)  # None = unlimited
    shuffleQuestions: bool = False

class UpdateQuizSchema(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    timeLimitMinutes: Optional[int] = Field(None, ge=1, le=600)
    passingScore: Optional[int] = Field(None, ge=0, le=100)
    maxAttempts: Optional[int] = Field(None, ge=1, le=20)  # None = unlimited
    shuffleQuestions: Optional[bool] = None
    status: Optional[str] = Field(None, pattern="^(draft|published|archived)$")

class GenerateQuizSchema(BaseModel):
    courseId: str
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    numberOfQuestions: int = Field(10, ge=1, le=30)
    difficulty: str = Field("medium", pattern="^(easy|medium|hard)$")
    documentIds: Optional[List[str]] = None
    topic: Optional[str] = None
    timeLimitMinutes: Optional[int] = Field(None, ge=1, le=600)
    passingScore: Optional[int] = Field(None, ge=0, le=100)
    maxAttempts: Optional[int] = Field(1, ge=1, le=20)  # None = unlimited
    shuffleQuestions: bool = False

class CreateQuestionSchema(BaseModel):
    questionText: str = Field(..., min_length=1)
    options: List[str] = Field(..., min_items=2, max_items=6)
    correctAnswer: str = Field(..., min_length=1)
    explanation: Optional[str] = None
    order: Optional[int] = 0
    points: Optional[int] = 1

class UpdateQuestionSchema(BaseModel):
    questionText: Optional[str] = None
    options: Optional[List[str]] = None
    correctAnswer: Optional[str] = None
    explanation: Optional[str] = None
    order: Optional[int] = None
    points: Optional[int] = None

class SubmitQuizAnswer(BaseModel):
    questionId: str
    selectedAnswer: str

class SubmitQuizSchema(BaseModel):
    answers: List[SubmitQuizAnswer]
