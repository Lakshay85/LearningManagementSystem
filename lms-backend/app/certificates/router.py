from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.certificates import service
from app.database import get_db

router = APIRouter(prefix="/certificates", tags=["Certificates"])


@router.get("/{code}")
async def verify_certificate(code: str, db: AsyncSession = Depends(get_db)):
    """Check a certificate. Needs no sign-in, so employers can use it."""
    return await service.verify(db, code)
