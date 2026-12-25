"""Getting an uploaded file back, from the CDN or from the local folder."""
import os
import shutil
import asyncio

import httpx

from app.config import settings


class FileGone(Exception):
    pass


async def save_copy(record, target: str) -> None:
    """Copy the file of a Video or Document to `target`, without holding it in memory."""
    if record.cdnUrl:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            async with client.stream("GET", record.cdnUrl) as response:
                if response.status_code in (404, 410):
                    raise FileGone()
                response.raise_for_status()
                with open(target, "wb") as f:
                    async for block in response.aiter_bytes(1024 * 1024):
                        f.write(block)
        return
    source = os.path.join(settings.STORAGE_LOCAL_PATH, record.storagePath or "")
    if not os.path.isfile(source):
        raise FileGone()
    await asyncio.to_thread(shutil.copyfile, source, target)
