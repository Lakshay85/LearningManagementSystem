"""Email verification, password reset, sign-in limits and notification preferences."""
import asyncio
import re
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select

from app.clock import utcnow
from app.models.models import CourseContent, Notification, User

PASSWORD, NEW = "correct-horse", "battery-staple"


def token_in(email):
    return re.search(r"#token=([\w-]+)", email.text).group(1)


async def login(world, name="student", password=PASSWORD):
    return await world.call(None, "POST", "/auth/login", json={"email": f"{name}@x.com", "password": password})


async def me(world, response):
    """Use the session from a sign-in response."""
    return await world.call(None, "GET", "/auth/me", headers={"Authorization": f"Bearer {response.cookies['accessToken']}"})


async def reset_token(world, mailbox, email="student@x.com"):
    r = await world.call(None, "POST", "/auth/forgot-password", json={"email": email})
    assert r.status_code == 202
    return token_in(mailbox[-1])


# ---------- confirming an address ----------

async def test_new_accounts_confirm_their_address(world, mailbox):
    body = dict(email="Neha@x.com", password=PASSWORD, firstName="Neha", lastName="S")
    session = await world.call(None, "POST", "/auth/student/signup", json=body)
    assert (await me(world, session)).json()["isEmailVerified"] is False
    email, = mailbox
    assert email.to == "neha@x.com" and "http://site.test/verify-email#token=" in email.text
    token = token_in(email)
    async with world.Session() as s:
        user = (await s.execute(select(User).where(User.email == "neha@x.com"))).scalar_one()
        assert token not in user.emailVerificationToken  # only a hash is stored

    for _ in range(2):  # opening the link again is fine
        assert (await world.call(None, "POST", "/auth/verify-email", json={"token": token})).status_code == 200
    assert (await me(world, session)).json()["isEmailVerified"] is True
    assert (await world.call(None, "POST", "/auth/verify-email", json={"token": "x" * 43})).status_code == 400


async def test_verification_links_expire_and_can_be_sent_again(world, mailbox):
    assert (await world.call("student", "POST", "/auth/resend-verification")).status_code == 202
    first = token_in(mailbox[0])
    await world.update(User, "student", emailVerificationExpires=utcnow() - timedelta(minutes=1))
    assert (await world.call(None, "POST", "/auth/verify-email", json={"token": first})).status_code == 400
    await world.call("student", "POST", "/auth/resend-verification")
    assert (await world.call(None, "POST", "/auth/verify-email", json={"token": token_in(mailbox[1])})).status_code == 200
    await world.call("student", "POST", "/auth/resend-verification")
    assert len(mailbox) == 2  # nothing to confirm any more
    assert (await world.call("student", "POST", "/auth/resend-verification")).status_code == 429


async def test_a_link_token_is_not_a_session(world, mailbox):
    token = await reset_token(world, mailbox)
    r = await world.call(None, "GET", "/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


# ---------- resetting a password ----------

async def test_reset_changes_the_password_and_signs_everyone_out(world, mailbox):
    old_session = await login(world)
    token = await reset_token(world, mailbox, "STUDENT@x.com")
    await asyncio.sleep(1.1)  # sign-in times are whole seconds
    r = await world.call(None, "POST", "/auth/reset-password", json={"token": token, "newPassword": NEW})
    assert r.status_code == 200, r.text
    assert (await me(world, old_session)).status_code == 401
    refresh = {"refreshToken": old_session.cookies["refreshToken"]}
    assert (await world.call(None, "POST", "/auth/refresh", json=refresh)).status_code == 401
    assert (await login(world)).status_code == 401
    session = await login(world, password=NEW)
    assert (await me(world, session)).json()["isEmailVerified"] is True  # the link proved the address
    assert mailbox[-1].subject == "Your password was changed"
    again = await world.call(None, "POST", "/auth/reset-password", json={"token": token, "newPassword": PASSWORD})
    assert again.status_code == 400  # works once


async def test_reset_reveals_nothing_about_accounts(world, mailbox):
    known = await world.call(None, "POST", "/auth/forgot-password", json={"email": "student@x.com"})
    unknown = await world.call(None, "POST", "/auth/forgot-password", json={"email": "nobody@x.com"})
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json()) and len(mailbox) == 1
    await world.update(User, "outsider", isActive=False)
    await world.call(None, "POST", "/auth/forgot-password", json={"email": "outsider@x.com"})
    assert len(mailbox) == 1


async def test_reset_links_expire_and_only_the_newest_works(world, mailbox):
    first, second = await reset_token(world, mailbox), await reset_token(world, mailbox)

    async def use(token, password=NEW):
        return (await world.call(None, "POST", "/auth/reset-password", json={"token": token, "newPassword": password})).status_code
    assert await use(first) == 400
    assert await use(second, "short") == 422
    await world.update(User, "student", passwordResetExpires=utcnow() - timedelta(seconds=1))
    assert await use(second) == 400
    assert (await login(world)).status_code == 200


async def test_changing_the_password_keeps_only_this_device(world, mailbox):
    phone, laptop = await login(world), await login(world)
    await asyncio.sleep(1.1)
    r = await world.call(None, "PUT", "/auth/update-password", json={"currentPassword": PASSWORD, "newPassword": NEW},
                         headers={"Authorization": f"Bearer {laptop.cookies['accessToken']}"})
    assert r.status_code == 200 and "accessToken" not in r.json()
    assert (await me(world, r)).status_code == 200
    assert (await me(world, phone)).status_code == 401
    assert mailbox[-1].subject == "Your password was changed"


async def test_admin_reset_signs_the_user_out(world):
    session = await login(world)
    await asyncio.sleep(1.1)
    r = await world.call("admin", "POST", f"/admin/users/{world.ids['student']}/reset-password", json={"newPassword": NEW})
    assert r.status_code == 200
    assert (await me(world, session)).status_code == 401 and (await login(world, password=NEW)).status_code == 200


# ---------- limits ----------

async def test_guessing_a_password_is_slowed_down(world):
    for _ in range(5):
        assert (await login(world, password="wrong-guess")).status_code == 401
    blocked = await login(world)  # now even the right password has to wait
    assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) > 800
    assert "15 minutes" in blocked.json()["detail"]
    assert (await login(world, "teacher")).status_code == 200  # other accounts are not affected


async def test_a_correct_sign_in_clears_the_count(world):
    for _ in range(3):
        for _ in range(4):
            assert (await login(world, password="wrong-guess")).status_code == 401
        assert (await login(world)).status_code == 200


async def test_nobody_can_be_flooded_with_reset_emails(world, mailbox):
    codes = [(await world.call(None, "POST", "/auth/forgot-password", json={"email": e})).status_code
             for e in ("student@x.com", "Student@x.com", "student@X.com", "student@x.com")]
    assert codes == [202, 202, 202, 429] and len(mailbox) == 3


# ---------- notifications ----------

async def test_teacher_hears_about_the_approval(world, mailbox):
    body = dict(email="new@x.com", password=PASSWORD, firstName="N", lastName="T")
    await world.call(None, "POST", "/auth/faculty/signup", json=body)
    user = (await world.call("admin", "GET", "/admin/users?status=pending")).json()["items"][0]
    for active in (True, False, True):
        await world.call("admin", "PATCH", f"/admin/users/{user['id']}/status", json={"isActive": active})
    assert [e.subject for e in mailbox] == ["Confirm your email address", "Your account is approved"]


async def notifications(world, name, expected):
    """Notifications are created in the background; wait for this many."""
    for _ in range(60):
        async with world.Session() as s:
            rows = (await s.execute(select(Notification).where(Notification.userId == uuid.UUID(world.ids[name])))).scalars().all()
        if len(rows) >= expected:
            break
        await asyncio.sleep(0.05)
    assert len(rows) == expected, [r.title for r in rows]
    return rows


async def test_emails_follow_the_preferences(world, mailbox):
    async def enroll(name):
        await world.call(name, "POST", f"/courses/{world.ids['other']}/enroll")
    await world.update(User, "student", isEmailVerified=True)
    await enroll("student")
    await notifications(world, "student", 1)
    await notifications(world, "rival", 1)
    assert [(e.to, e.subject) for e in mailbox] == [("student@x.com", "Enrollment Successful")]  # rival is not verified

    await world.update(User, "rival", isEmailVerified=True)
    r = await world.call("outsider", "PATCH", "/notifications/preferences", json={"enrollmentAlerts": False})
    assert r.json()["enrollmentAlerts"] is False
    await world.call("rival", "PATCH", "/notifications/preferences", json={"inAppNotifications": False, "userId": "x"})
    mailbox.clear()
    await enroll("outsider")
    for _ in range(60):
        if mailbox:
            break
        await asyncio.sleep(0.05)
    assert [(e.to, e.subject) for e in mailbox] == [("rival@x.com", "New Student Enrolled")]
    await notifications(world, "outsider", 0)
    await notifications(world, "rival", 1)  # only the one from before


async def test_lessons_added_together_make_one_message(world, mailbox, monkeypatch):
    from app.config import settings
    from app.notifications.consumer import new_lessons
    monkeypatch.setattr(settings, "NEW_LESSON_DELAY_SECONDS", 60)
    await world.update(User, "student", isEmailVerified=True)
    for title in ("Energy", "Momentum", "Waves"):
        r = await world.call("teacher", "POST", f"/courses/sections/{world.ids['section']}/content",
                             json={"title": title, "textContent": "..."})
        assert r.status_code == 201, r.text
    await asyncio.sleep(0.2)
    await notifications(world, "student", 0)
    await new_lessons.flush()  # what the server does when it stops
    note, = await notifications(world, "student", 1)
    assert note.title == "3 new lessons in Physics" and note.message.endswith("Energy, Momentum, Waves.")
    assert [e.subject for e in mailbox] == ["3 new lessons in Physics"]


async def test_drafts_are_not_announced(world):
    from app.models.models import Course
    await world.update(Course, "course", status="draft")
    await world.call("teacher", "POST", f"/courses/sections/{world.ids['section']}/content", json={"title": "Secret"})
    await asyncio.sleep(0.3)
    await notifications(world, "student", 0)
    async with world.Session() as s:
        assert "Secret" in (await s.execute(select(CourseContent.title))).scalars().all()


async def test_admin_can_try_the_email_settings(world, monkeypatch, tmp_path):
    from app.config import settings
    monkeypatch.setattr(settings, "EMAIL_OUTBOX", str(tmp_path / "box"))
    assert (await world.call("admin", "GET", "/admin/email")).json() == {"configured": False, "host": None, "from": None}
    r = await world.call("admin", "POST", "/admin/email/test")
    assert r.status_code == 200 and "not set up yet" in r.json()["message"] and len(list((tmp_path / "box").iterdir())) == 1
    for name, value in dict(SMTP_HOST="127.0.0.1", SMTP_PORT=1).items():
        monkeypatch.setattr(settings, name, value)
    r = await world.call("admin", "POST", "/admin/email/test")
    assert r.status_code == 502 and "Could not reach the mail server" in r.json()["detail"]
    assert (await world.call("teacher", "POST", "/admin/email/test")).status_code == 403


@pytest.mark.parametrize("path", ["student/signup", "faculty/signup"])
async def test_new_passwords_need_eight_characters(world, path):
    body = dict(email="n@x.com", password="1234567", firstName="N", lastName="T")
    assert (await world.call(None, "POST", f"/auth/{path}", json=body)).status_code == 422


async def test_people_are_asked_to_confirm_only_when_email_works(world, mailbox, monkeypatch):
    from app.config import settings
    body = dict(email="ravi@x.com", password=PASSWORD, firstName="Ravi", lastName="K")
    session = await world.call(None, "POST", "/auth/student/signup", json=body)

    async def asked():
        return (await me(world, session)).json()["shouldConfirmEmail"]

    assert await asked() is False  # no mail account: the link could never arrive
    monkeypatch.setattr(settings, "SMTP_HOST", "mail.example.com")
    assert await asked() is True
    assert (await world.call(None, "POST", "/auth/verify-email", json={"token": token_in(mailbox[0])})).status_code == 200
    assert await asked() is False
