import asyncio

from alembic import context

import app.models  # noqa: F401  (registers the tables)
import app.payments.models  # noqa: F401
from app.database import Base, engine

config = context.config


def include_object(obj, name, type_, reflected, compare_to):
    """Some search indexes exist only as SQL in the migrations, so autogenerate must not drop them."""
    return not (type_ == "index" and reflected and compare_to is None)


def run_migrations(connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata, include_object=include_object)
    with context.begin_transaction():
        context.run_migrations()


async def run_from_command_line() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(run_migrations)
    await engine.dispose()


if context.is_offline_mode():
    context.configure(dialect_name="postgresql", target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
elif "connection" in config.attributes:  # called by the app at startup
    run_migrations(config.attributes["connection"])
else:
    asyncio.run(run_from_command_line())
