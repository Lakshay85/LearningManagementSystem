import sys
import uvicorn
from contextlib import asynccontextmanager
from datetime import datetime
from fastapi import FastAPI
from fastapi.encoders import ENCODERS_BY_TYPE
from fastapi.middleware.cors import CORSMiddleware

# Ensure UTF-8 stdout/stderr on Windows
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

from app.clock import to_iso
from app.config import settings
from app.database_init import init_database
from app.auth.router import router as auth_router
from app.users.router import users_router, faculty_router
from app.courses.router import router as courses_router
from app.videos.router import router as videos_router
from app.documents.router import router as documents_router
from app.notifications.router import router as notifications_router
from app.health.router import router as health_router
from app.email.mailer import mailer
from app.messaging.service import messaging_service
from app.notifications.consumer import new_lessons
from app.rag import rag_router, ingest_router, rag_service
from app.quiz.router import router as quiz_router
from app.admin.router import router as admin_router
from app.payments.router import router as payments_router
from app.progress.router import router as progress_router
from app.certificates.router import router as certificates_router
from app.reviews.router import router as reviews_router
from app.assignments.router import router as assignments_router
from app.discussions.router import router as discussions_router
from app.admin.moderation import router as moderation_router
from app.jobs.handlers import start_worker, worker
from app.study.router import router as study_router
from app.calendar.router import router as calendar_router
from app.family.router import router as family_router
from app.live.router import router as live_router
from app.payments.finance_router import router as finance_router
from app.models.models import User

def public_user(user: User) -> dict:
    return {
        "id": str(user.id),
        "firstName": user.firstName,
        "lastName": user.lastName,
        "profilePicture": user.profilePicture,
        "bio": user.bio,
    }

# Courses and videos are returned as database objects with their instructor attached. Without this,
# FastAPI serialises every column of that user, password hash and session token included.
ENCODERS_BY_TYPE[User] = public_user

# Without a time zone the browser reads these UTC values as local time
ENCODERS_BY_TYPE[datetime] = to_iso

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup tasks
    print("🚀 Starting Unified LMS & RAG Python Backend...")
    
    # Initialize Database schemas, tables, and pgvector extensions
    await init_database()

    # Initialize in-process event messaging
    await messaging_service.connect()
    if settings.RUN_WORKER:
        await start_worker()

    yield
    
    # Shutdown tasks
    print("🛑 Shutting down LMS Backend...")
    await worker.stop()
    await new_lessons.flush()
    await mailer.finish()
    await rag_service.close()
    await messaging_service.disconnect()

app = FastAPI(
    title="LMS & RAG Unified Backend API",
    description="Unified Learning Management System & RAG Backend API in Python/FastAPI",
    version="2.0.0",
    lifespan=lifespan
)

# Configure CORS
origins = [origin.strip() for origin in settings.ALLOWED_ORIGINS.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Range", "Accept-Ranges", "Content-Length"]
)

# Register routers
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(faculty_router)
app.include_router(courses_router)
app.include_router(videos_router)
app.include_router(documents_router)
app.include_router(notifications_router)
app.include_router(health_router)
app.include_router(rag_router)
app.include_router(ingest_router)
app.include_router(quiz_router)
app.include_router(admin_router)
app.include_router(payments_router)
app.include_router(progress_router)
app.include_router(certificates_router)
app.include_router(reviews_router)
app.include_router(assignments_router)
app.include_router(discussions_router)
app.include_router(moderation_router)
app.include_router(study_router)
app.include_router(family_router)
app.include_router(live_router)
app.include_router(calendar_router)
app.include_router(finance_router)

@app.get("/")
def read_root():
    return {
        "message": "Unified LMS & RAG Backend API is running",
        "tech": "FastAPI/Python/pgvector",
        "version": "2.0.0"
    }

if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=settings.PORT,
        reload=True if settings.NODE_ENV == "development" else False
    )

