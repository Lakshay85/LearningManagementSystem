import logging
from typing import List, Optional, Dict, Any
from uuid import UUID

from sqlalchemy import select, update, delete, and_, desc, asc, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from fastapi import HTTPException, status

from app.clock import utcnow
from app.models.models import Quiz, QuizQuestion, Course
from app.models.enums import QuizStatus
from app.quiz.schemas import (
    CreateQuizSchema, UpdateQuizSchema, GenerateQuizSchema,
    CreateQuestionSchema, UpdateQuestionSchema
)
from app.quiz.ai_generator import quiz_ai_generator
from app.llm.providers import UsageTracker, TokenUsage

logger = logging.getLogger(__name__)

class QuizService:
    async def get_quiz(self, db: AsyncSession, quiz_id: str) -> Quiz:
        """Fetch quiz by ID with questions eager loaded."""
        try:
            q_uuid = UUID(quiz_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid quiz ID format")

        stmt = (
            select(Quiz)
            .where(Quiz.id == q_uuid)
            .options(selectinload(Quiz.questions), selectinload(Quiz.course))
            .execution_options(populate_existing=True)
        )
        res = await db.execute(stmt)
        quiz = res.scalar_one_or_none()
        if not quiz:
            raise HTTPException(status_code=404, detail="Quiz not found")
        return quiz

    async def get_question(self, db: AsyncSession, question_id: str) -> QuizQuestion:
        try:
            q_uuid = UUID(question_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid question ID format")

        question = await db.get(QuizQuestion, q_uuid)
        if not question:
            raise HTTPException(status_code=404, detail="Question not found")
        return question

    async def create_quiz(self, db: AsyncSession, instructor_id: str, dto: CreateQuizSchema) -> Quiz:
        """Create a new blank quiz in draft status."""
        try:
            course_uuid = UUID(dto.courseId)
            user_uuid = UUID(instructor_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid UUID format")

        # Verify course exists
        course = await db.get(Course, course_uuid)
        if not course:
            raise HTTPException(status_code=404, detail="Course not found")

        quiz = Quiz(
            courseId=course_uuid,
            title=dto.title,
            description=dto.description,
            status=QuizStatus.DRAFT.value,
            timeLimitMinutes=dto.timeLimitMinutes,
            passingScore=dto.passingScore,
            maxAttempts=dto.maxAttempts,
            shuffleQuestions=dto.shuffleQuestions,
            createdBy=user_uuid,
            totalQuestions=0
        )
        db.add(quiz)
        await db.commit()
        await db.refresh(quiz)
        return await self.get_quiz(db, str(quiz.id))

    async def generate_quiz_with_ai(
        self,
        db: AsyncSession,
        instructor_id: str,
        dto: GenerateQuizSchema
    ) -> Quiz:
        """Generate quiz and questions using AI from course materials."""
        try:
            course_uuid = UUID(dto.courseId)
            user_uuid = UUID(instructor_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid UUID format")

        course = await db.get(Course, course_uuid)
        if not course:
            raise HTTPException(status_code=404, detail="Course not found")

        # Check user's LLM quota
        await UsageTracker.check_quota(instructor_id, db)

        # Call AI generator
        questions_data = await quiz_ai_generator.generate_questions(
            course_title=course.title,
            num_questions=dto.numberOfQuestions,
            difficulty=dto.difficulty,
            topic=dto.topic,
            document_ids=dto.documentIds,
            course_id=str(course_uuid)
        )

        # Log LLM usage
        try:
            prompt_tok = dto.numberOfQuestions * 150
            comp_tok = len(questions_data) * 200
            await UsageTracker.log_usage(
                user_id=instructor_id,
                feature="quiz_generation",
                model="qwen/qwen3.8-27b",
                usage=TokenUsage(prompt_tok, comp_tok, prompt_tok + comp_tok),
                db=db
            )
        except Exception as log_err:
            logger.warning(f"Failed to record quiz LLM usage: {log_err}")

        quiz = Quiz(
            courseId=course_uuid,
            title=dto.title,
            description=dto.description,
            status=QuizStatus.DRAFT.value,
            timeLimitMinutes=dto.timeLimitMinutes,
            passingScore=dto.passingScore,
            maxAttempts=dto.maxAttempts,
            shuffleQuestions=dto.shuffleQuestions,
            createdBy=user_uuid,
            totalQuestions=len(questions_data)
        )
        db.add(quiz)
        await db.flush()

        # Add questions
        for idx, q in enumerate(questions_data):
            question = QuizQuestion(
                quizId=quiz.id,
                questionText=q["questionText"],
                options=q["options"],
                correctAnswer=q["correctAnswer"],
                explanation=q.get("explanation"),
                order=idx,
                points=q.get("points", 1)
            )
            db.add(question)

        await db.commit()
        return await self.get_quiz(db, str(quiz.id))

    async def get_course_quizzes(
        self,
        db: AsyncSession,
        course_id: str,
        status_filter: Optional[str] = None
    ) -> List[Quiz]:
        """Fetch all quizzes for a specific course."""
        try:
            course_uuid = UUID(course_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid course ID format")

        conditions = [Quiz.courseId == course_uuid]
        if status_filter:
            conditions.append(Quiz.status == status_filter)

        stmt = (
            select(Quiz)
            .where(and_(*conditions))
            .options(selectinload(Quiz.questions))
            .order_by(desc(Quiz.createdAt))
        )
        res = await db.execute(stmt)
        return res.scalars().all()

    async def update_quiz(
        self,
        db: AsyncSession,
        quiz_id: str,
        dto: UpdateQuizSchema
    ) -> Quiz:
        """Update quiz metadata."""
        quiz = await self.get_quiz(db, quiz_id)
        changes = dto.model_dump(exclude_unset=True)
        for name, value in changes.items():
            # an empty value clears a limit, but these must always have one
            if value is not None or name not in ("title", "status", "shuffleQuestions"):
                setattr(quiz, name, value)

        await db.commit()
        return await self.get_quiz(db, quiz_id)

    async def publish_quiz(self, db: AsyncSession, quiz_id: str) -> Quiz:
        """Publish quiz so enrolled students can view and take it."""
        quiz = await self.get_quiz(db, quiz_id)
        if not quiz.questions or len(quiz.questions) == 0:
            raise HTTPException(
                status_code=400,
                detail="Cannot publish an empty quiz. Add at least one question."
            )

        quiz.status = QuizStatus.PUBLISHED.value
        quiz.publishedAt = utcnow()
        quiz.totalQuestions = len(quiz.questions)

        await db.commit()
        return await self.get_quiz(db, quiz_id)

    async def archive_quiz(self, db: AsyncSession, quiz_id: str) -> Quiz:
        """Archive a quiz."""
        quiz = await self.get_quiz(db, quiz_id)
        quiz.status = QuizStatus.ARCHIVED.value
        await db.commit()
        return await self.get_quiz(db, quiz_id)

    async def delete_quiz(self, db: AsyncSession, quiz_id: str) -> bool:
        """Delete a quiz."""
        quiz = await self.get_quiz(db, quiz_id)
        await db.delete(quiz)
        await db.commit()
        return True

    async def add_question(
        self,
        db: AsyncSession,
        quiz_id: str,
        dto: CreateQuestionSchema
    ) -> QuizQuestion:
        """Add a question to a quiz."""
        quiz = await self.get_quiz(db, quiz_id)
        
        # Validate correctAnswer is in options
        if dto.correctAnswer not in dto.options:
            raise HTTPException(
                status_code=400,
                detail="correctAnswer must be one of the provided options"
            )

        order = dto.order if dto.order is not None else len(quiz.questions)
        question = QuizQuestion(
            quizId=quiz.id,
            questionText=dto.questionText,
            options=dto.options,
            correctAnswer=dto.correctAnswer,
            explanation=dto.explanation,
            order=order,
            points=dto.points or 1
        )
        db.add(question)
        quiz.totalQuestions = (quiz.totalQuestions or 0) + 1
        await db.commit()
        await db.refresh(question)
        return question

    async def update_question(
        self,
        db: AsyncSession,
        question_id: str,
        dto: UpdateQuestionSchema
    ) -> QuizQuestion:
        """Edit an existing quiz question."""
        question = await self.get_question(db, question_id)

        if dto.options is not None:
            question.options = dto.options
        if dto.questionText is not None:
            question.questionText = dto.questionText
        if dto.correctAnswer is not None:
            if question.options and dto.correctAnswer not in question.options:
                raise HTTPException(
                    status_code=400,
                    detail="correctAnswer must be one of the provided options"
                )
            question.correctAnswer = dto.correctAnswer
        if dto.explanation is not None:
            question.explanation = dto.explanation
        if dto.order is not None:
            question.order = dto.order
        if dto.points is not None:
            question.points = dto.points

        await db.commit()
        await db.refresh(question)
        return question

    async def delete_question(self, db: AsyncSession, question_id: str) -> bool:
        """Delete a question from a quiz and reindex remaining questions."""
        question = await self.get_question(db, question_id)

        quiz_id = question.quizId
        await db.delete(question)

        # Update quiz totalQuestions count
        quiz = await db.get(Quiz, quiz_id)
        if quiz:
            quiz.totalQuestions = max(0, (quiz.totalQuestions or 1) - 1)

        await db.commit()
        return True

quiz_service = QuizService()
