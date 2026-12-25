"""What the emails say. Every value that comes from a user is escaped."""
from html import escape
from typing import List, Optional
from urllib.parse import quote

from app.config import settings
from app.email.mailer import Email


def link(path: str) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}{path}"


def _compose(to: str, subject: str, name: str, paragraphs: List[str], button: Optional[tuple] = None,
             footer: str = "") -> Email:
    greeting = f"Hello {name},"
    text = [greeting, *paragraphs]
    parts = [f"<p>{escape(greeting)}</p>", *(f"<p>{escape(p)}</p>" for p in paragraphs)]
    if button:
        label, url = button
        text.append(f"{label}: {url}")
        parts.append(
            f'<p style="margin:28px 0"><a href="{escape(url)}" style="background:#4f46e5;color:#ffffff;padding:12px 24px;'
            f'border-radius:10px;text-decoration:none;font-weight:600">{escape(label)}</a></p>'
            f'<p style="font-size:13px;color:#64748b">If the button does not work, open this address:<br>{escape(url)}</p>')
    if footer:
        text.append(footer)
        parts.append(f'<p style="font-size:13px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px">{escape(footer)}</p>')
    html = ('<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;max-width:560px;margin:0 auto;padding:24px">'
            f'<p style="font-weight:700">{escape(settings.EMAIL_FROM_NAME)}</p>{"".join(parts)}</div>')
    return Email(to=to, subject=subject, text="\n\n".join(text) + "\n", html=html)


# The token follows a #, so browsers never send it to a server, a log or another site

def verify_email(user, token: str) -> Email:
    return _compose(
        user.email, "Confirm your email address", user.firstName,
        ["Please confirm that this is your email address. The link works for 3 days."],
        ("Confirm email", link(f"/verify-email#token={quote(token)}")),
        "If you did not create an account, you can ignore this email.")


def reset_password(user, token: str) -> Email:
    return _compose(
        user.email, "Reset your password", user.firstName,
        ["Someone asked to reset the password of your account. If it was you, choose a new one here. "
         "The link works once, for 1 hour."],
        ("Choose a new password", link(f"/reset-password#token={quote(token)}")),
        "If it was not you, ignore this email. Your password stays the same.")


def password_changed(user) -> Email:
    return _compose(
        user.email, "Your password was changed", user.firstName,
        ["The password of your account was just changed, and every other device was signed out.",
         "If it was not you, reset your password right away and tell an administrator."],
        ("Reset password", link("/forgot-password")))


def account_approved(user) -> Email:
    return _compose(user.email, "Your account is approved", user.firstName,
                    ["An administrator approved your faculty account. You can sign in now."], ("Sign in", link("/login")))


def notification(user, title: str, message: str) -> Email:
    return _compose(user.email, title, user.firstName, [message], ("Open", link("/login")),
                    "You can choose which emails you get under Settings, Notifications.")


def test_email(user) -> Email:
    return _compose(user.email, "Test email", user.firstName, ["Email is set up correctly. This is a test you asked for."])
