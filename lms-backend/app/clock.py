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
