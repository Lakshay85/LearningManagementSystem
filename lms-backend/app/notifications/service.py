import asyncio
from typing import Optional, List, Dict, Any, Tuple
from uuid import UUID, uuid4

from sqlalchemy import select, update, and_, desc, func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException, status

from app.clock import to_iso, utcnow
from app.database import AsyncSessionLocal
from app.email import templates
from app.email.mailer import Email, mailer
from app.models.models import Notification, NotificationPreference, User
from app.models.enums import NotificationType, NotificationReferenceType
from app.notifications.schemas import CreateNotificationSchema, NotificationQuerySchema

# The others are confirmations of what the user just did, and only worth a line in the app
EMAILED_TYPES = {
    NotificationType.ENROLLMENT_SUCCESS, NotificationType.NEW_ENROLLMENT, NotificationType.CONTENT_ADDED,
    NotificationType.COURSE_PUBLISHED, NotificationType.SYSTEM_ANNOUNCEMENT, NotificationType.REMINDER,
    NotificationType.ASSIGNMENT, NotificationType.DISCUSSION, NotificationType.LIVE_CLASS, NotificationType.FAMILY,
}


PREFERENCES = ["emailNotifications", "pushNotifications", "inAppNotifications", "courseUpdates", "enrollmentAlerts",
               "newContentAlerts", "systemAnnouncements", "reminderNotifications", "assignmentAlerts", "discussionAlerts"]


class NotificationService:
    def __init__(self):
        # Map of userId -> list of active asyncio.Queue objects for real-time SSE streaming
        self.sse_queues: Dict[str, List[asyncio.Queue]] = {}
        self._lock = asyncio.Lock()
        self._tasks = set()

    async def register_queue(self, user_id: str) -> asyncio.Queue:
        async with self._lock:
            queue = asyncio.Queue()
            if user_id not in self.sse_queues:
                self.sse_queues[user_id] = []
            self.sse_queues[user_id].append(queue)
            print(f"Registered SSE queue for user: {user_id}")
            return queue

    async def unregister_queue(self, user_id: str, queue: asyncio.Queue):
        async with self._lock:
            if user_id in self.sse_queues:
                if queue in self.sse_queues[user_id]:
                    self.sse_queues[user_id].remove(queue)
                if not self.sse_queues[user_id]:
                    del self.sse_queues[user_id]
            print(f"Unregistered SSE queue for user: {user_id}")

    async def emit_to_user(self, user_id: str, event_data: Dict[str, Any]):
        queues = self.sse_queues.get(user_id, [])
        for q in queues:
            await q.put(event_data)

    async def create(self, db: AsyncSession, dto: CreateNotificationSchema,
                     outgoing: Optional[List[Email]] = None) -> Optional[Notification]:
        """Tell one user something, in the app and by email, as far as their preferences allow.
        With `outgoing`, the email is added to that list for the caller to send."""
        pref = await self.get_preferences(db, dto.userId)
        if not self.wants(pref, dto.type):
            return None
        if pref.emailNotifications and dto.type in EMAILED_TYPES:
            user = await db.get(User, UUID(dto.userId))
            if user and user.isActive and user.isEmailVerified:  # never mail an address nobody confirmed
                email = templates.notification(user, dto.title, dto.message)
                if outgoing is None:
                    mailer.send_later(email)
                else:
                    outgoing.append(email)
        if not pref.inAppNotifications:
            return None

        notification = Notification(
            userId=UUID(dto.userId),
            type=dto.type,
            title=dto.title,
            message=dto.message,
            referenceType=dto.referenceType,
            referenceId=dto.referenceId,
            metadata_json=dto.metadata,
            isRead=False
        )
        db.add(notification)
        await db.commit()
        await db.refresh(notification)

        print(f"Created notification for user {dto.userId}: {dto.title}")

        # Emit SSE event
        unread_count = await self.get_unread_count(db, dto.userId)
        
        # Serialize notification manually for SSE
        notification_data = {
            "id": str(notification.id),
            "userId": str(notification.userId),
            "type": notification.type,
            "title": notification.title,
            "message": notification.message,
            "isRead": notification.isRead,
            "readAt": to_iso(notification.readAt),
            "referenceType": notification.referenceType,
            "referenceId": notification.referenceId,
            "metadata": notification.metadata_json,
            "createdAt": to_iso(notification.createdAt)
        }

        await self.emit_to_user(dto.userId, {
            "type": "new_notification",
            "notification": notification_data,
            "unreadCount": unread_count
        })

        return notification

    def tell_later(self, user_ids: List[Any], type: NotificationType, title: str, message: str, course_id: Any = None) -> None:
        """Notify people in the background, so that the request does not wait for every one of them."""
        if user_ids:
            task = asyncio.create_task(self._tell([str(i) for i in user_ids], type, title, message, course_id and str(course_id)))
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)

    async def _tell(self, user_ids: List[str], type: NotificationType, title: str, message: str, course_id: Optional[str]) -> None:
        try:
            async with AsyncSessionLocal() as db:
                about = {"referenceType": NotificationReferenceType.COURSE, "referenceId": course_id,
                         "metadata": {"courseId": course_id}} if course_id else {}
                await self.create_for_multiple_users(db, user_ids, CreateNotificationSchema(
                    userId="", type=type, title=title, message=message, **about))
        except Exception as e:
            print(f"Failed to notify {len(user_ids)} users: {e.__class__.__name__}: {e}")

    async def create_for_multiple_users(
        self,
        db: AsyncSession,
        user_ids: List[str],
        dto: Any # Omit userId from schema
    ) -> List[Notification]:
        notifications, emails = [], []
        for user_id in user_ids:
            # We construct schema for each user
            user_schema = CreateNotificationSchema(
                userId=user_id,
                type=dto.type,
                title=dto.title,
                message=dto.message,
                referenceType=dto.referenceType,
                referenceId=dto.referenceId,
                metadata=dto.metadata
            )
            n = await self.create(db, user_schema, outgoing=emails)
            if n:
                notifications.append(n)
        mailer.send_later(*emails)  # together, over one connection
        return notifications

    async def find_all(self, db: AsyncSession, user_id: str, query: NotificationQuerySchema) -> Dict[str, Any]:
        page = query.page
        limit = query.limit
        skip = (page - 1) * limit

        filters = [
            Notification.userId == UUID(user_id)
        ]

        if query.type:
            filters.append(Notification.type == query.type)

        if query.unreadOnly:
            filters.append(Notification.isRead == False)

        # Count total
        count_stmt = select(func.count()).select_from(Notification).where(and_(*filters))
        count_res = await db.execute(count_stmt)
        total = count_res.scalar() or 0

        stmt = (
            select(Notification)
            .where(and_(*filters))
            .order_by(desc(Notification.createdAt))
            .offset(skip)
            .limit(limit)
        )
        result = await db.execute(stmt)
        notifications = result.scalars().all()

        unread_count = await self.get_unread_count(db, user_id)

        return {
            "data": list(notifications),
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": (total + limit - 1) // limit if limit > 0 else 1,
            "unreadCount": unread_count
        }

    async def find_one(self, db: AsyncSession, id: str, user_id: str) -> Notification:
        try:
            notif_uuid = UUID(id)
        except ValueError:
            raise HTTPException(status_code=404, detail="Notification not found")

        stmt = select(Notification).where(
            and_(
                Notification.id == notif_uuid,
                Notification.userId == UUID(user_id)
            )
        )
        result = await db.execute(stmt)
        notification = result.scalar_one_or_none()

        if not notification:
            raise HTTPException(status_code=404, detail="Notification not found")

        return notification

    async def get_unread_count(self, db: AsyncSession, user_id: str) -> int:
        stmt = select(func.count()).select_from(Notification).where(
            and_(
                Notification.userId == UUID(user_id),
                Notification.isRead == False
            )
        )
        res = await db.execute(stmt)
        return res.scalar() or 0

    async def mark_as_read(self, db: AsyncSession, id: str, user_id: str) -> Notification:
        notification = await self.find_one(db, id, user_id)

        if not notification.isRead:
            notification.isRead = True
            notification.readAt = utcnow()
            await db.commit()

            # Emit SSE event
            unread_count = await self.get_unread_count(db, user_id)
            notification_data = {
                "id": str(notification.id),
                "userId": str(notification.userId),
                "isRead": notification.isRead,
                "readAt": to_iso(notification.readAt)
            }
            await self.emit_to_user(user_id, {
                "type": "notification_read",
                "notification": notification_data,
                "unreadCount": unread_count
            })

        return notification

    async def mark_all_as_read(self, db: AsyncSession, user_id: str) -> Dict[str, int]:
        user_uuid = UUID(user_id)
        stmt = (
            update(Notification)
            .where(
                and_(
                    Notification.userId == user_uuid,
                    Notification.isRead == False
                )
            )
            .values(isRead=True, readAt=utcnow())
        )
        result = await db.execute(stmt)
        await db.commit()

        # Emit SSE event
        await self.emit_to_user(user_id, {
            "type": "all_read",
            "unreadCount": 0
        })

        return {"updated": result.rowcount}

    async def delete(self, db: AsyncSession, id: str, user_id: str):
        notification = await self.find_one(db, id, user_id)
        await db.delete(notification)
        await db.commit()
        print(f"Deleted notification {id} for user {user_id}")

    async def delete_all(self, db: AsyncSession, user_id: str) -> Dict[str, int]:
        stmt = select(Notification).where(Notification.userId == UUID(user_id))
        result = await db.execute(stmt)
        notifications = result.scalars().all()
        
        count = len(notifications)
        for n in notifications:
            await db.delete(n)
        await db.commit()

        return {"deleted": count}

    async def get_preferences(self, db: AsyncSession, user_id: str) -> NotificationPreference:
        mine = select(NotificationPreference).where(NotificationPreference.userId == UUID(user_id))
        pref = (await db.execute(mine)).scalar_one_or_none()
        if not pref:
            # Two messages at the same time may both get here; the second one takes the row of the first
            await db.execute(insert(NotificationPreference).values(id=uuid4(), userId=UUID(user_id), **{
                key: True for key in PREFERENCES}).on_conflict_do_nothing(index_elements=["userId"]))
            await db.commit()
            pref = (await db.execute(mine)).scalar_one()

        return pref

    async def update_preferences(
        self,
        db: AsyncSession,
        user_id: str,
        updates: Dict[str, Any]
    ) -> NotificationPreference:
        pref = await self.get_preferences(db, user_id)

        for key in PREFERENCES:
            if isinstance(updates.get(key), bool):
                setattr(pref, key, updates[key])

        await db.commit()
        await db.refresh(pref)
        return pref

    @staticmethod
    def wants(pref: NotificationPreference, type: NotificationType) -> bool:
        if type in (NotificationType.COURSE_PUBLISHED, NotificationType.COURSE_UPDATED):
            return pref.courseUpdates
        if type in (NotificationType.ENROLLMENT_SUCCESS, NotificationType.NEW_ENROLLMENT):
            return pref.enrollmentAlerts
        if type in (NotificationType.CONTENT_ADDED, NotificationType.VIDEO_UPLOADED,
                    NotificationType.VIDEO_PROCESSED, NotificationType.DOCUMENT_UPLOADED):
            return pref.newContentAlerts
        if type == NotificationType.ASSIGNMENT:
            return pref.assignmentAlerts
        if type == NotificationType.DISCUSSION:
            return pref.discussionAlerts
        if type == NotificationType.SYSTEM_ANNOUNCEMENT:
            return pref.systemAnnouncements
        if type in (NotificationType.REMINDER, NotificationType.LIVE_CLASS):
            return pref.reminderNotifications
        return True  # who can see your progress is always worth a message

# Global notification service instance
notification_service = NotificationService()
