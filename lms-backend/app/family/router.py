from typing import Dict
from uuid import UUID

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import RoleChecker, require_student
from app.auth.rate_limit import limiter
from app.database import get_db
from app.family import service

router = APIRouter(prefix="/family", tags=["Family"])

require_parent = RoleChecker(["parent"])
HOUR = 60 * 60


class CodeIn(BaseModel):
    code: str = Field(min_length=4, max_length=40)


@router.get("/parents")
async def my_parents(db: AsyncSession = Depends(get_db), user: Dict = Depends(require_student)):
    """Who is linked to the signed-in student, and the code that is waiting to be used."""
    return await service.parents_of(db, UUID(user["userId"]))


@router.post("/invite", status_code=status.HTTP_201_CREATED)
async def create_invite(db: AsyncSession = Depends(get_db), user: Dict = Depends(require_student)):
    limiter.hit(f"family-invite:{user['userId']}", 20, HOUR)
    return await service.create_invite(db, UUID(user["userId"]))


@router.post("/children", status_code=status.HTTP_201_CREATED)
async def link_child(body: CodeIn, db: AsyncSession = Depends(get_db), user: Dict = Depends(require_parent)):
    limiter.hit(f"family-code:{user['userId']}", 10, HOUR)  # codes must not be guessable
    return await service.link(db, UUID(user["userId"]), body.code)


@router.get("/children")
async def my_children(db: AsyncSession = Depends(get_db), user: Dict = Depends(require_parent)):
    return await service.children(db, UUID(user["userId"]))


@router.get("/children/{studentId}")
async def child(studentId: str, db: AsyncSession = Depends(get_db), user: Dict = Depends(require_parent)):
    return await service.child(db, UUID(user["userId"]), studentId)


@router.delete("/links/{userId}", status_code=status.HTTP_204_NO_CONTENT)
async def unlink(userId: str, db: AsyncSession = Depends(get_db),
                 user: Dict = Depends(RoleChecker(["parent", "student"]))):
    await service.unlink(db, user, userId)
