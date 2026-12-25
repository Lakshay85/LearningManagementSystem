"""The sound of a video, prepared for speech recognition with ffmpeg."""
import asyncio
import os
import re
import shutil
import subprocess
from typing import List

from app.jobs.queue import JobFailed

# ffmpeg opens whatever the content looks like, not what the name says. Playlists are left out: one that is
# uploaded as .mp4 could make the server read its own files or call addresses in its own network.
CONTAINERS = "mov,matroska,webm,ogg,avi,mpeg,mpegts,flv,asf,wav,mp3,flac,aac"
TIMEOUT_SECONDS = 30 * 60


def ffmpeg_path() -> str:
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        found = shutil.which("ffmpeg")
        if not found:
            raise JobFailed("The server cannot read videos: ffmpeg is missing. Run: pip install imageio-ffmpeg")
        return found


async def _ffmpeg(*arguments: str) -> subprocess.CompletedProcess:
    """Runs in a thread, because asyncio cannot start programs with every event loop on Windows."""
    process = subprocess.Popen(
        [ffmpeg_path(), "-hide_banner", "-nostdin", "-y", *arguments],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        _, errors = await asyncio.to_thread(process.communicate, None, TIMEOUT_SECONDS)
    finally:
        if process.poll() is None:  # too slow, or the server is stopping
            process.kill()
    return subprocess.CompletedProcess(process.args, process.returncode, None, errors.decode("utf-8", "replace"))


def _source(path: str) -> List[str]:
    return ["-protocol_whitelist", "file", "-format_whitelist", CONTAINERS, "-i", path]


async def extract(video: str, target: str) -> None:
    """Write the first sound track as 16 kHz mono FLAC, which is what the speech model works with."""
    unfinished = target + ".part"
    result = await _ffmpeg(*_source(video), "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000",
                           "-c:a", "flac", "-f", "flac", unfinished)
    if result.returncode != 0:
        if "matches no streams" in result.stderr:
            raise JobFailed("This video has no sound.")
        print(f"[ffmpeg] {result.stderr[-600:]}")
        raise JobFailed("The sound of this video could not be read. The file may be damaged.")
    os.replace(unfinished, target)


async def cut(audio: str, start: int, seconds: int, target: str) -> None:
    result = await _ffmpeg("-ss", str(start), "-t", str(seconds), *_source(audio), "-c:a", "flac", "-f", "flac", target)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg could not cut the audio: {result.stderr[-300:]}")


async def duration(audio: str) -> float:
    """Length in seconds. Decoded completely, because the header of a long recording can be wrong."""
    result = await _ffmpeg(*_source(audio), "-f", "null", "-")
    times = re.findall(r"time=(\d+):(\d+):(\d+(?:\.\d+)?)", result.stderr)
    if result.returncode != 0 or not times:
        raise RuntimeError(f"ffmpeg could not measure the audio: {result.stderr[-300:]}")
    hours, minutes, seconds = times[-1]
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
