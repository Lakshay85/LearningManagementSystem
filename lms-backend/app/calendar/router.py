from datetime import datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.rate_limit import limiter
from app.calendar import service
from app.clock import as_utc, utcnow
from app.database import get_db

router = APIRouter(prefix="/calendar", tags=["Calendar"])

LONGEST = timedelta(days=100)


class FeedIn(BaseModel):
    renew: bool = False


@router.get("")
async def events(start: datetime = Query(None), end: datetime = Query(None), db: AsyncSession = Depends(get_db),
                 user: dict = Depends(get_current_user)):
    """Classes and due dates of the signed-in user, or for a parent those of the children."""
    first = as_utc(start) if start else utcnow()
    last = as_utc(end) if end else first + timedelta(days=31)
    if not first < last <= first + LONGEST:
        raise HTTPException(status_code=400, detail="Choose a period of up to 100 days")
    return await service.events_for(db, UUID(user["userId"]), user["role"], first, last)


@router.post("/feed")
async def feed_address(body: FeedIn, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    token = await service.feed_token(db, UUID(user["userId"]), body.renew)
    return {"path": f"/calendar/feed/{token}.ics"}


@router.get("/feed/{token}.ics")
async def feed(token: str, db: AsyncSession = Depends(get_db)):
    """Opened by calendar apps, which cannot sign in. The address is the secret."""
    limiter.hit(f"feed:{token[:64]}", 60, 60 * 60)
    text = await service.feed(db, token)
    if text is None:
        raise HTTPException(status_code=404, detail="Calendar not found")
    return Response(text, media_type="text/calendar; charset=utf-8", headers={
        "Content-Disposition": 'attachment; filename="lms.ics"', "Cache-Control": "private, no-store"})
