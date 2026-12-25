"""Shared by the tests of the background worker."""
import wave

from app.jobs.handlers import worker

VECTOR = [1.0] + [0.0] * 1023


async def drain() -> int:
    """Do all the work that is due, like the worker would."""
    count = 0
    while await worker.run_next():
        count += 1
    return count


def write_sound(path, seconds):
    """A real audio file. ffmpeg recognises it by its content, whatever it is called."""
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(8000)
        f.writeframes(b"\x00\x10\x00\xf0" * (4000 * seconds))
