from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import text

from app.database import Base, engine
from app.database_init import init_database


def include_object(obj, name, type_, reflected, compare_to):
    return not (type_ == "index" and reflected and compare_to is None)


async def test_migrations_build_exactly_what_the_models_describe(pg_session):
    async with engine.connect() as conn:
        def differences(sync_conn):
            context = MigrationContext.configure(sync_conn, opts={"include_object": include_object})
            return compare_metadata(context, Base.metadata)
        assert await conn.run_sync(differences) == []


async def test_startup_is_repeatable_and_keeps_data(pg_session):
    async with pg_session() as s:
        await s.execute(text("INSERT INTO system_settings (key, value) VALUES ('platformName', '\"Mine\"')"))
        await s.commit()
    await init_database()
    await init_database()
    async with pg_session() as s:
        assert (await s.execute(text("SELECT value FROM system_settings"))).scalar() == "Mine"
        assert (await s.execute(text("SELECT count(*) FROM alembic_version"))).scalar() == 1
