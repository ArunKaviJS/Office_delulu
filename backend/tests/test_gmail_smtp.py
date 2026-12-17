"""Gmail SMTP sender builds a proper message and reports auth failures."""

import smtplib

from app.config import Settings
from app.gmail_smtp import GmailProvider, GmailSmtpService


class FakeSMTP:
    sent = []
    fail_auth = False

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def login(self, user, pw):
        if FakeSMTP.fail_auth:
            raise smtplib.SMTPAuthenticationError(535, b"bad")
        assert " " not in pw

    def send_message(self, msg):
        FakeSMTP.sent.append(msg)


def _svc():
    s = Settings(gmail_address="santa@gmail.com", gmail_app_password="abcd efgh ijkl mnop")
    p = GmailProvider(s)
    return p, GmailSmtpService(s, p, sleep_fn=lambda _x: None, smtp_factory=FakeSMTP)


def test_gmail_send_and_status():
    p, svc = _svc()
    assert p.get_status()["connected"] is True
    r = svc.send_mail(access_token="x", to_email="a@b.com", to_name="A", subject="Hi", html_body="<p>x</p>", text_body="x")
    assert r.success
    msg = FakeSMTP.sent[-1]
    assert msg["To"] == "A <a@b.com>" and "Ragasiya Santa" in msg["From"]


def test_gmail_auth_failure_is_reported():
    p, svc = _svc()
    FakeSMTP.fail_auth = True
    try:
        r = svc.send_mail(access_token="x", to_email="a@b.com", to_name="A", subject="Hi", html_body="", text_body="x")
    finally:
        FakeSMTP.fail_auth = False
    assert not r.success and r.auth_expired
    assert p.get_status()["needs_reauth"] is True
