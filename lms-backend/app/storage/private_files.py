"""Files that only some people may open, such as homework.

They stay in a folder on this server under a random name, never on the public CDN, and are only handed out by
routes that check who is asking. They are always sent as downloads: a web page someone uploaded must not run
in another person's browser with that person's session.
"""
import os
import uuid
from typing import List

import aiofiles
from fastapi import HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.clock import utcnow
from app.config import settings

ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".odt", ".ppt", ".pptx", ".xls", ".xlsx", ".csv", ".txt", ".md",
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".zip", ".py", ".java", ".c", ".cpp", ".js", ".ipynb",
}
MAX_FILE_BYTES = 20 * 1024 * 1024
CHUNK = 1024 * 1024


def _full_path(path: str) -> str:
    return os.path.join(settings.PRIVATE_FILES_PATH, path)


def clean_name(name: str) -> str:
    """The name to show and download as. It is never used as a path."""
    name = "".join(c for c in os.path.basename((name or "").replace("\\", "/")) if c.isprintable()).strip()
    stem, extension = os.path.splitext(name)
    return (stem[:200] or "file") + extension.lower()


def check_type(name: str) -> None:
    if os.path.splitext(name)[1].lower() not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"{name}: this type of file is not accepted. Try PDF, Word or a ZIP file.")


async def save(upload: UploadFile) -> tuple:
    """Store an upload and return its path and size. Reads in pieces, so a huge file is refused early."""
    name = clean_name(upload.filename)
    check_type(name)
    path = f"{utcnow():%Y-%m}/{uuid.uuid4().hex}"
    os.makedirs(os.path.dirname(_full_path(path)), exist_ok=True)
    size = 0
    try:
        async with aiofiles.open(_full_path(path), "wb") as file:
            while chunk := await upload.read(CHUNK):
                size += len(chunk)
                if size > MAX_FILE_BYTES:
                    raise HTTPException(status_code=413, detail=f"{name} is larger than {MAX_FILE_BYTES // CHUNK} MB.")
                await file.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail=f"{name} is empty.")
    except BaseException:
        delete([path])
        raise
    return name, path, size


def delete(paths: List[str]) -> None:
    for path in paths:
        try:
            os.remove(_full_path(path))
        except FileNotFoundError:
            pass
        except OSError as error:
            print(f"[Files] Could not delete {path}: {error}")


def download(path: str, name: str) -> FileResponse:
    if not os.path.isfile(_full_path(path)):
        raise HTTPException(status_code=404, detail="This file is no longer available")
    return FileResponse(_full_path(path), filename=name, media_type="application/octet-stream",
                        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"})
