"""One rule for dates: the database stores UTC, and everything sent to the browser says so.

The columns have no time zone, so a local time written into one looks valid and is simply hours off.
Use utcnow() for anything stored, and to_iso() for anything returned as text.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_iso(value: Optional[datetime]) -> Optional[str]:
    if value is None:
        return None
    return value.isoformat() + "Z" if value.tzinfo is None else value.isoformat()


def local_offset() -> timedelta:
    """How far the server's own time zone is ahead of UTC."""
    return datetime.now().astimezone().utcoffset()


def _local_midnight(day: datetime) -> datetime:
    midnight = day.replace(hour=0, minute=0, second=0, microsecond=0)
    return midnight.astimezone(timezone.utc).replace(tzinfo=None)


def start_of_today() -> datetime:
    """The server's local midnight, in UTC like the stored dates it is compared with."""
    return _local_midnight(datetime.now())


def start_of_month() -> datetime:
    return _local_midnight(datetime.now().replace(day=1))


def as_timestamp(seconds: float) -> str:
    """A moment in a video, such as 12:30 or 1:02:05."""
    hours, rest = divmod(int(seconds), 3600)
    return f"{hours}:{rest // 60:02}:{rest % 60:02}" if hours else f"{rest // 60}:{rest % 60:02}"


def as_utc(value: Optional[datetime]) -> Optional[datetime]:
    """A time from a request as it is stored. Without a time zone it already is UTC."""
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value and value.tzinfo else value
