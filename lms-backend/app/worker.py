"""The background worker as a process of its own: python -m app.worker

Useful when the web server should not share its processor and memory with the AI. Set RUN_WORKER=false for the web
server then. Several workers can run at the same time.
"""
import asyncio
import signal
import sys

if sys.platform == "win32":  # the console may not know every character that is printed
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

from app.database_init import init_database  # noqa: E402
from app.email.mailer import mailer  # noqa: E402
from app.jobs.handlers import start_worker, worker  # noqa: E402


async def main() -> None:
    stop = asyncio.Event()
    for name in ("SIGTERM", "SIGINT"):
        try:
            asyncio.get_running_loop().add_signal_handler(getattr(signal, name), stop.set)
        except NotImplementedError:
            pass  # Windows: Ctrl+C ends the program, and waiting jobs are taken up again at the next start
    await init_database()
    await start_worker()
    try:
        await stop.wait()
    finally:
        await worker.stop()
        await mailer.finish()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
