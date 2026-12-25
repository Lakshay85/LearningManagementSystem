from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base
from app.config import settings

DATABASE_URL = (
    f"postgresql+asyncpg://{settings.DATABASE_USER}:{settings.DATABASE_PASSWORD}"
    f"@{settings.DATABASE_HOST}:{settings.DATABASE_PORT}/{settings.DATABASE_NAME}"
)

engine = create_async_engine(
    DATABASE_URL,
    echo=True if settings.NODE_ENV == "development" else False,
    future=True,
    pool_pre_ping=True,
    connect_args={"server_settings": {"timezone": "UTC"}},  # now() in SQL must mean UTC too
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False
)

# The background worker asks for work all day; with the engine above, every question would fill the log
worker_engine = create_async_engine(DATABASE_URL, pool_size=3, pool_pre_ping=True,
                                    connect_args={"server_settings": {"timezone": "UTC"}})
WorkerSession = async_sessionmaker(bind=worker_engine, expire_on_commit=False)

Base = declarative_base()

async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
