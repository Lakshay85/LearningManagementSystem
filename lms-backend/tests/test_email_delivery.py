"""Talking to a mail server, with a small one running inside the test."""
import email as email_parser
import socketserver
import threading
from email import policy

import pytest

from app.config import settings
from app.email import mailer as mailer_module
from app.email.mailer import Email, EmailNotSent, Mailer
from app.email.templates import notification


class FakeSmtp(socketserver.ThreadingTCPServer):
    """Accepts mail. Rejects *@refused.test, and hangs up after `drop_after` messages."""
    allow_reuse_address = daemon_threads = True

    def __init__(self, drop_after=None, accept_login=True):
        super().__init__(("127.0.0.1", 0), Session)
        self.messages, self.connections = [], 0
        self.drop_after, self.accept_login = drop_after, accept_login


class Session(socketserver.StreamRequestHandler):
    def say(self, line):
        self.wfile.write(line.encode() + b"\r\n")

    def handle(self):
        server = self.server
        server.connections += 1
        self.say("220 fake")
        while line := self.rfile.readline().decode().strip():
            command = line.upper()
            if command.startswith("EHLO"):
                self.say("250-fake")
                self.say("250 AUTH PLAIN")
            elif command.startswith("AUTH"):
                self.say("235 ok" if server.accept_login else "535 wrong password")
            elif command.startswith("RCPT") and "@refused.test" in line:
                self.say("550 no such user")
            elif command == "DATA":
                if server.drop_after is not None and len(server.messages) >= server.drop_after:
                    server.drop_after = None
                    return
                self.say("354 go on")
                lines = []
                while (data := self.rfile.readline()) != b".\r\n":
                    lines.append(data)
                server.messages.append(email_parser.message_from_bytes(b"".join(lines), policy=policy.default))
                self.say("250 stored")
            elif command == "QUIT":
                self.say("221 bye")
                return
            else:
                self.say("250 ok")


@pytest.fixture
def smtp(monkeypatch):
    servers = []

    def start(**options):
        server = FakeSmtp(**options)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        for name, value in dict(SMTP_HOST="127.0.0.1", SMTP_PORT=server.server_address[1], SMTP_SECURITY="none",
                                SMTP_USERNAME="me@site.test", SMTP_PASSWORD="secret", EMAIL_FROM="hello@site.test").items():
            monkeypatch.setattr(settings, name, value)
        monkeypatch.setattr(mailer_module, "RETRY_SECONDS", 0)
        return server
    yield start
    for server in servers:
        server.shutdown()
        server.server_close()


def mail(to="a@x.com", subject="Hi"):
    return Email(to=to, subject=subject, text="Plain text", html="<p>Rich text</p>")


async def deliver(*emails):
    mailer = Mailer()
    Mailer.send_later(mailer, *emails)
    await mailer.finish()


async def test_email_arrives_with_text_and_html(smtp):
    server = smtp()
    await deliver(mail(to="ravi@x.com", subject="नमस्ते, welcome"))
    message, = server.messages
    assert (message["To"], message["Subject"], message["From"]) == ("ravi@x.com", "नमस्ते, welcome", "LMS Enterprise <hello@site.test>")
    assert "Plain text" in message.get_body(("plain",)).get_content()
    assert "Rich text" in message.get_body(("html",)).get_content()


async def test_a_batch_uses_one_connection_and_survives_a_bad_address(smtp):
    server = smtp()
    await deliver(mail("a@x.com"), mail("b@refused.test"), mail("c@x.com"))
    assert [m["To"] for m in server.messages] == ["a@x.com", "c@x.com"] and server.connections == 1


async def test_a_lost_connection_does_not_send_twice(smtp):
    server = smtp(drop_after=1)
    await deliver(mail("a@x.com"), mail("b@x.com"), mail("c@x.com"))
    assert [m["To"] for m in server.messages] == ["a@x.com", "b@x.com", "c@x.com"] and server.connections == 2


async def test_problems_are_explained_and_do_not_escape(smtp, monkeypatch):
    smtp(accept_login=False)
    with pytest.raises(EmailNotSent, match="user name or password"):
        await Mailer().send_now([mail()])
    monkeypatch.setattr(settings, "SMTP_PORT", 1)
    with pytest.raises(EmailNotSent, match="Could not reach"):
        await Mailer().send_now([mail()])
    await deliver(mail())  # in the background it only logs


async def test_a_title_cannot_add_headers_or_html(smtp):
    server = smtp()
    user = type("U", (), {"email": "a@x.com", "firstName": "<b>Eve</b>"})
    await deliver(notification(user, "Physics\r\nBcc: victim@x.com", '<script>alert("x")</script>'))
    message, = server.messages
    assert message["Bcc"] is None and message["Subject"] == "Physics Bcc: victim@x.com"
    html = message.get_body(("html",)).get_content()
    assert "<script>" not in html and "&lt;script&gt;" in html and "&lt;b&gt;Eve" in html


async def test_without_smtp_emails_are_saved_but_never_in_production(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_OUTBOX", str(tmp_path / "outbox"))
    await deliver(mail(subject="Reset: your/password?"))
    saved, = (tmp_path / "outbox").iterdir()
    assert "Reset-your-password" in saved.name and b"Plain text" in saved.read_bytes()
    monkeypatch.setattr(settings, "NODE_ENV", "production")
    with pytest.raises(EmailNotSent, match="not set up"):
        await Mailer().send_now([mail()])
    assert len(list((tmp_path / "outbox").iterdir())) == 1
