import os

from alembic import command
from alembic.config import Config

from app.database import engine

ALEMBIC_INI = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "alembic.ini")
MIGRATION_LOCK = 7241730  # any fixed number: two servers starting together must not both migrate


def run_migrations(sync_conn) -> None:
    """Bring the database up to the newest version in migrations/versions."""
    sync_conn.exec_driver_sql(f"SELECT pg_advisory_xact_lock({MIGRATION_LOCK})")
    config = Config(ALEMBIC_INI)
    config.attributes["connection"] = sync_conn
    command.upgrade(config, "head")


async def init_database() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(run_migrations)
    print("[Database] Schema is up to date")
