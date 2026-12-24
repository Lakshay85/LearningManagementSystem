import asyncio
import os
import sys
import tempfile
import types
from urllib.parse import urlparse

import pytest
import pytest_asyncio
from sqlalchemy import text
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
from app.database import Base, engine as app_engine, get_db  # noqa: E402
from app.database_init import create_schema  # noqa: E402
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
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            await create_schema(conn)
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
