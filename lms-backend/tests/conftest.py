import asyncio
import os
import sys
import tempfile
import types
import uuid
from types import SimpleNamespace
from urllib.parse import urlparse

import httpx
import pytest
import pytest_asyncio
from jose import jwt
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

# The app opens its own sessions in places (notifications, quotas), so the app-wide engine is
# pointed at the test database too. Without one it gets a closed port: tests must never be able
# to reach the developer's real database through lms-backend/.env.
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")
_url = urlparse(TEST_DATABASE_URL or "postgresql://none:none@127.0.0.1:1/none_test")
if not _url.path.endswith("_test"):
    raise RuntimeError("TEST_DATABASE_URL must name a database ending in _test: tests wipe it")
os.environ.update(
    DATABASE_HOST=_url.hostname, DATABASE_PORT=str(_url.port), DATABASE_USER=_url.username,
    DATABASE_PASSWORD=_url.password or "", DATABASE_NAME=_url.path.lstrip("/"),
    NODE_ENV="test", STORAGE_PROVIDER="local",
    JWT_ACCESS_SECRET="test-access-secret", JWT_REFRESH_SECRET="test-refresh-secret",
    SMTP_HOST="", FRONTEND_URL="http://site.test", NEW_LESSON_DELAY_SECONDS="0",  # tests never send real email
)

os.environ.setdefault("RAZORPAY_KEY_ID", "rzp_test_abc")
os.environ.setdefault("RAZORPAY_KEY_SECRET", "key_secret")
os.environ.setdefault("RAZORPAY_WEBHOOK_SECRET", "hook_secret")
os.environ.setdefault("GROQ_API_KEY", "test")  # the app builds an LLM client at import time


class FakeRagService:
    """Records calls. The real one loads embedding models at import time (needs > 2 GB RAM)."""

    def __init__(self):
        self.calls = []

    def reset(self):
        self.calls.clear()

    async def close(self):
        pass

    async def validate_session_ownership(self, session_id, user_id):
        return session_id

    def __getattr__(self, name):
        async def record(*args, **kwargs):
            self.calls.append((name, args, kwargs))
            return {}
        return record


class FakeStreamingService(FakeRagService):
    async def query_stream(self, query, filters=None, top_k=None):
        self.calls.append(("query_stream", (query,), {"filters": filters}))
        yield 'data: {"type": "done"}\n\n'


fake_rag, fake_streaming = FakeRagService(), FakeStreamingService()
_service = types.ModuleType("app.rag.service")
_streaming = types.ModuleType("app.rag.streaming_service")
_service.rag_service, _service.RagService = fake_rag, FakeRagService
_streaming.rag_streaming_service, _streaming.RagStreamingService = fake_streaming, FakeStreamingService


class _Dto:
    def __init__(self, **kw):
        self.__dict__.update(kw)


_service.IngestDocumentDto = _service.IngestFileDto = _Dto
sys.modules["app.rag.service"], sys.modules["app.rag.streaming_service"] = _service, _streaming

import app.models  # noqa: E402,F401  (registers users/courses so the payment FKs resolve)
from app.database import Base, engine as app_engine, get_db, worker_engine  # noqa: E402
from app.database_init import run_migrations  # noqa: E402
from app.auth.rate_limit import limiter  # noqa: E402
from app.auth.service import AuthService  # noqa: E402
from app.config import settings  # noqa: E402
from app.email.mailer import mailer  # noqa: E402
from app.models.models import (  # noqa: E402
    Admin, Course, CourseContent, CourseEnrollment, CourseSection, Document, Quiz, QuizQuestion,
    SystemSetting, User, Video,
)
from app.payments.models import PaymentOrder  # noqa: E402


@pytest_asyncio.fixture
async def db():
    """Fast SQLite session with only the payment table, for service-level unit tests."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(lambda c: Base.metadata.create_all(c, tables=[PaymentOrder.__table__]))
    Session = async_sessionmaker(engine, expire_on_commit=False)
    async with Session() as session:
        yield session
    await engine.dispose()


@pytest.fixture(scope="session")
def pg_uri():
    if TEST_DATABASE_URL:
        yield TEST_DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://", 1)
        return
    pgserver = pytest.importorskip("pgserver")
    server = pgserver.get_server(tempfile.mkdtemp())
    host = server.get_uri().split("host=")[1]  # postgresql://postgres:@/postgres?host=/tmp/xxx
    yield f"postgresql+asyncpg://postgres@/postgres?host={host}"
    server.cleanup()


@pytest.fixture(autouse=True)
def mailbox(monkeypatch):
    """Every email the app wants to send in this test, in order."""
    sent = []
    monkeypatch.setattr(mailer, "send_later", lambda *emails: sent.extend(emails))
    limiter.reset()
    return sent


_schema_ready = False


@pytest_asyncio.fixture
async def pg_session(pg_uri):
    """Session factory on an empty PostgreSQL database, with the app's get_db pointed at it."""
    global _schema_ready
    from app.main import app

    engine = create_async_engine(pg_uri)
    async with engine.begin() as conn:
        if not _schema_ready:
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
            await conn.run_sync(run_migrations)
            _schema_ready = True
        else:
            tables = ", ".join(f'"{name}"' for name in Base.metadata.tables)
            await conn.execute(text(f"TRUNCATE {tables} CASCADE"))
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async def override_get_db():
        async with Session() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    fake_rag.reset()
    fake_streaming.reset()
    yield Session
    app.dependency_overrides.clear()
    # let background notifications finish, or they would hold locks into the next test
    background = asyncio.all_tasks() - {asyncio.current_task()}
    if background:
        await asyncio.wait(background, timeout=5)
    await engine.dispose()
    await app_engine.dispose()
    await worker_engine.dispose()


PASSWORD = "correct-horse"


@pytest_asyncio.fixture
async def world(pg_session, tmp_path, monkeypatch):
    """Two teachers with a course each. `student` is enrolled in teacher's course, `outsider` in none."""
    from app.main import app

    hashed = AuthService.hash_password(PASSWORD)
    async with pg_session() as s:
        people = {}
        for name, role in [("teacher", "faculty"), ("rival", "faculty"), ("student", "student"),
                           ("outsider", "student"), ("parent", "parent"), ("admin", "admin")]:
            people[name] = User(email=f"{name}@x.com", password=hashed, role=role, firstName=name,
                                lastName="L", refreshToken=f"refresh-{name}")
        s.add_all(people.values())
        await s.flush()
        s.add(Admin(userId=people["admin"].id, adminLevel="super"))

        course = Course(title="Physics", slug="physics", status="published", visibility="public",
                        instructorId=people["teacher"].id)
        other = Course(title="History", slug="history", status="published", visibility="public",
                       instructorId=people["rival"].id)
        s.add_all([course, other])
        await s.flush()
        section = CourseSection(title="S1", order=1, courseId=course.id)
        doc = Document(title="Notes", originalFilename="n.pdf", storedFilename="n.pdf", storagePath="n.pdf",
                       mimeType="application/pdf", fileSize=3, uploaderId=people["teacher"].id)
        video = Video(title="Lecture", originalFilename="v.mp4", storedFilename="v.mp4", storagePath="v.mp4",
                      mimeType="video/mp4", fileSize=10, status="ready", visibility="private",
                      uploaderId=people["teacher"].id)
        quiz = Quiz(courseId=course.id, title="Q", status="published", passingScore=50, totalQuestions=2)
        s.add_all([section, doc, video, quiz])
        await s.flush()
        easy = QuizQuestion(quizId=quiz.id, questionText="1+1?", options=["2", "3"], correctAnswer="2",
                            order=0, points=1)
        hard = QuizQuestion(quizId=quiz.id, questionText="6*7?", options=["42", "41"], correctAnswer="42",
                            order=1, points=3)
        doc_lesson = CourseContent(title="Doc", contentType="document", order=1, documentId=doc.id,
                                   sectionId=section.id, courseId=course.id)
        video_lesson = CourseContent(title="Vid", contentType="video", order=2, videoId=video.id,
                                     sectionId=section.id, courseId=course.id)
        text_lesson = CourseContent(title="Text", contentType="text", order=3, textContent="SECRET LESSON",
                                    sectionId=section.id, courseId=course.id)
        s.add_all([
            easy, hard, doc_lesson, video_lesson,
            text_lesson,
            CourseEnrollment(courseId=course.id, studentId=people["student"].id, status="active"),
        ])
        await s.commit()
        ids = {k: str(v.id) for k, v in dict(people, course=course, other=other, doc=doc, video=video,
                                             quiz=quiz, easy=easy, hard=hard, section=section,
                                             doc_lesson=doc_lesson, video_lesson=video_lesson,
                                             text_lesson=text_lesson).items()}
        roles = {k: v.role for k, v in people.items()}

    monkeypatch.chdir(tmp_path)
    (tmp_path / "uploads").mkdir()
    monkeypatch.setattr(settings, "PRIVATE_FILES_PATH", str(tmp_path / "private"))
    monkeypatch.setattr(settings, "WORK_PATH", str(tmp_path / "work"))
    (tmp_path / "uploads" / "n.pdf").write_bytes(b"pdf")
    (tmp_path / "uploads" / "v.mp4").write_bytes(b"0123456789")
    transport = httpx.ASGITransport(app=app)

    def client(name=None):
        headers = {}
        if name:
            token = jwt.encode({"sub": ids[name], "email": f"{name}@x.com", "role": roles[name]},
                               settings.JWT_ACCESS_SECRET, algorithm="HS256")
            headers["Authorization"] = f"Bearer {token}"
        return httpx.AsyncClient(transport=transport, base_url="http://t", headers=headers)

    async def call(name, method, path, **kw):
        async with client(name) as c:
            return await c.request(method, path, **kw)

    async def update(model, key, **values):
        async with pg_session() as s:
            row = await s.get(model, uuid.UUID(ids[key]))
            for k, v in values.items():
                setattr(row, k, v)
            await s.commit()

    async def setting(key, value):
        async with pg_session() as s:
            await s.merge(SystemSetting(key=key, value=value))
            await s.commit()

    async def enrollment(name="student"):
        async with pg_session() as s:
            return (await s.execute(select(CourseEnrollment).where(
                CourseEnrollment.studentId == uuid.UUID(ids[name])))).scalar_one()

    return SimpleNamespace(ids=ids, call=call, update=update, setting=setting, enrollment=enrollment,
                           Session=pg_session)
