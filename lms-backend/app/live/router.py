from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.live import service

router = APIRouter(tags=["Live classes"])


class CancelIn(BaseModel):
    following: bool = False


@router.get("/courses/{courseId}/live-classes")
async def list_classes(courseId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    return await service.for_course(db, courseId, user)


@router.post("/courses/{courseId}/live-classes", status_code=status.HTTP_201_CREATED)
async def create_classes(courseId: str, body: service.NewClasses, db: AsyncSession = Depends(get_db),
                         user: dict = Depends(get_current_user)):
    return await service.create(db, courseId, user, body)


@router.patch("/live-classes/{classId}")
async def change_class(classId: str, body: service.ClassChanges, db: AsyncSession = Depends(get_db),
                       user: dict = Depends(get_current_user)):
    return await service.change(db, classId, user, body)


@router.post("/live-classes/{classId}/cancel")
async def cancel_class(classId: str, body: CancelIn, db: AsyncSession = Depends(get_db),
                       user: dict = Depends(get_current_user)):
    return {"cancelled": await service.cancel(db, classId, user, body.following)}


@router.post("/live-classes/{classId}/join", status_code=status.HTTP_204_NO_CONTENT)
async def join_class(classId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    await service.join(db, classId, user)


@router.get("/live-classes/{classId}/attendance")
async def class_attendance(classId: str, db: AsyncSession = Depends(get_db), user: dict = Depends(get_current_user)):
    return await service.attendance(db, classId, user)
