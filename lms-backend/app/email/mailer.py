"""Sends email over SMTP, which Gmail, Brevo, Resend and most other services support.

Without SMTP settings nothing leaves this computer: during development each email is saved to the outbox
folder as an .eml file that any mail program opens, so links can be tried without an email account.
"""
import asyncio
import os
import re
import smtplib
import ssl
import uuid
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from typing import List, Optional

from app.clock import utcnow
from app.config import settings

ATTEMPTS = 3
RETRY_SECONDS = 20
TIMEOUT_SECONDS = 20


@dataclass
class Email:
    to: str
    subject: str
    text: str
    html: str


class EmailNotSent(Exception):
    """With a message an administrator can act on."""


def is_configured() -> bool:
    return bool(settings.SMTP_HOST)


def _sender_address() -> str:
    return settings.EMAIL_FROM or settings.SMTP_USERNAME or "no-reply@localhost"


def _build(email: Email) -> EmailMessage:
    message = EmailMessage()
    message["From"] = formataddr((settings.EMAIL_FROM_NAME, _sender_address()))
    message["To"] = email.to
    # Course titles end up in subjects, and a line break there could add a header of its own
    message["Subject"] = " ".join(email.subject.split())
    message["Message-ID"] = make_msgid(domain=_sender_address().rpartition("@")[2] or "localhost")
    message.set_content(email.text)
    message.add_alternative(email.html, subtype="html")
    return message


def _connect() -> smtplib.SMTP:
    context = ssl.create_default_context()
    if settings.SMTP_SECURITY == "ssl":
        server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=TIMEOUT_SECONDS, context=context)
    else:
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=TIMEOUT_SECONDS)
        if settings.SMTP_SECURITY == "starttls":
            server.starttls(context=context)
    if settings.SMTP_USERNAME:
        server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
    return server


def _send_over_smtp(emails: List[Email]) -> List[Email]:
    """Send over one connection. Returns the emails still to send if the connection was lost on the way,
    so that a retry does not send the first ones twice. A refused recipient is final."""
    try:
        server = _connect()
    except smtplib.SMTPAuthenticationError as error:
        raise EmailNotSent("The mail server rejected the user name or password.") from error
    except (smtplib.SMTPException, OSError) as error:
        raise EmailNotSent(f"Could not reach the mail server {settings.SMTP_HOST}:{settings.SMTP_PORT} ({error}).") from error
    try:
        for index, email in enumerate(emails):
            try:
                server.send_message(_build(email))
            except smtplib.SMTPServerDisconnected:
                return emails[index:]
            except (smtplib.SMTPException, UnicodeError) as error:  # before OSError, which SMTPException is too
                print(f"[Email] Refused by the mail server: {type(error).__name__}")
            except OSError:
                return emails[index:]
        return []
    finally:
        try:
            server.quit()
        except (smtplib.SMTPException, OSError):
            pass


def _save_to_outbox(emails: List[Email]) -> None:
    os.makedirs(settings.EMAIL_OUTBOX, exist_ok=True)
    for email in emails:
        subject = re.sub(r"[^\w]+", "-", email.subject).strip("-")[:50]
        path = os.path.join(settings.EMAIL_OUTBOX, f"{utcnow():%Y%m%d-%H%M%S}-{subject}-{uuid.uuid4().hex[:4]}.eml")
        with open(path, "wb") as file:
            file.write(_build(email).as_bytes())
        print(f"[Email] SMTP is not set up, so this email was saved to {path}")


class Mailer:
    def __init__(self):
        self._tasks = set()
        self._one_at_a_time = asyncio.Lock()  # mail services limit how many connections a sender may open

    async def send_now(self, emails: List[Email]) -> List[Email]:
        """Send and report problems; returns what is still to send. Normally use send_later()."""
        if is_configured():
            async with self._one_at_a_time:
                return await asyncio.to_thread(_send_over_smtp, emails)
        if settings.NODE_ENV == "production":
            raise EmailNotSent("Email is not set up on this server.")
        await asyncio.to_thread(_save_to_outbox, emails)
        return []

    def send_later(self, *emails: Email) -> None:
        """Send in the background: signing up must not wait for a mail server or fail because of one."""
        if not emails:
            return
        task = asyncio.create_task(self._deliver(list(emails)))
        self._tasks.add(task)  # asyncio itself does not keep running tasks alive
        task.add_done_callback(self._tasks.discard)

    async def _deliver(self, emails: List[Email]) -> None:
        for attempt in range(1, ATTEMPTS + 1):
            try:
                emails = await self.send_now(emails)
                if not emails:
                    return
                problem = "the connection was lost"
            except EmailNotSent as error:
                problem = str(error)
            except Exception as error:
                print(f"[Email] Not sent: {type(error).__name__}: {error}")
                return
            print(f"[Email] Attempt {attempt} of {ATTEMPTS}, {len(emails)} not sent: {problem}")
            if attempt < ATTEMPTS:
                await asyncio.sleep(RETRY_SECONDS * attempt)

    async def finish(self, timeout: Optional[float] = 10) -> None:
        """Give running deliveries a moment when the server shuts down."""
        if self._tasks:
            await asyncio.wait(self._tasks, timeout=timeout)


mailer = Mailer()
