"""Gmail SMTP sender (App Password) that plugs in where Outlook/Graph was used."""

from __future__ import annotations

import logging
import smtplib
import ssl
import time
import uuid
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from typing import Any, Callable, Dict, Optional

from app.config import Settings
from app.graph_mail import MailSendResult

logger = logging.getLogger(__name__)

GMAIL_HOST = "smtp.gmail.com"
GMAIL_PORT = 465


class GmailAuthError(Exception):
    pass


class GmailProvider:
    """Stands in for OutlookOAuthService: no OAuth, just checks the App Password is set."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._last_error: Optional[str] = None

    def is_configured(self) -> bool:
        return bool(self.settings.gmail_address.strip() and self.settings.gmail_app_password.strip())

    def get_access_token(self) -> str:
        if not self.is_configured():
            from app.outlook_oauth import OutlookAuthError

            raise OutlookAuthError("Gmail is not set up. Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD to .env.")
        return "gmail-smtp"

    def _mark_needs_reauth(self, reason: str) -> None:
        self._last_error = reason

    def start_auth_flow(self) -> str:
        from app.outlook_oauth import OutlookAuthError

        raise OutlookAuthError("Gmail needs no sign-in. Set the App Password in .env instead.")

    def disconnect(self) -> None:
        return None

    def get_status(self) -> Dict[str, Any]:
        return {
            "provider": "gmail",
            "configured": self.is_configured(),
            "connected": self.is_configured(),
            "needs_reauth": bool(self._last_error),
            "account_email": self.settings.gmail_address or None,
            "display_name": self.settings.mail_sender_name,
            "connected_at": None,
            "last_error": self._last_error,
            "authority": "",
            "redirect_uri": "",
            "client_type": "confidential",
        }


class GmailSmtpService:
    """Same send_mail() shape as GraphMailService, delivered via smtp.gmail.com."""

    def __init__(
        self,
        settings: Settings,
        provider: GmailProvider,
        *,
        max_retries: int = 2,
        sleep_fn: Callable[[float], None] = time.sleep,
        smtp_factory: Optional[Callable[[], Any]] = None,
    ) -> None:
        self.settings = settings
        self.provider = provider
        self.max_retries = max_retries
        self.sleep_fn = sleep_fn
        self._smtp_factory = smtp_factory or (
            lambda: smtplib.SMTP_SSL(GMAIL_HOST, GMAIL_PORT, context=ssl.create_default_context(), timeout=20)
        )

    def send_mail(
        self,
        *,
        access_token: str,
        to_email: str,
        to_name: str,
        subject: str,
        html_body: str,
        text_body: str = "",
    ) -> MailSendResult:
        sender = self.settings.gmail_address.strip()
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = formataddr((self.settings.mail_sender_name, sender))
        msg["To"] = formataddr((to_name, to_email))
        msg["Message-ID"] = make_msgid(domain=sender.split("@")[-1] or None)
        msg.set_content(text_body or "Please view this message in an HTML-capable mail app.")
        if html_body.strip():
            msg.add_alternative(html_body, subtype="html")

        last_error = "Unknown error"
        for attempt in range(self.max_retries + 1):
            try:
                with self._smtp_factory() as smtp:
                    smtp.login(sender, self.settings.gmail_app_password.replace(" ", ""))
                    smtp.send_message(msg)
                self.provider._last_error = None
                return MailSendResult(success=True, graph_message_id=msg["Message-ID"] or str(uuid.uuid4()))
            except smtplib.SMTPAuthenticationError:
                err = "Gmail rejected the login. Check GMAIL_ADDRESS and the App Password."
                self.provider._mark_needs_reauth(err)
                return MailSendResult(success=False, error_summary=err, auth_expired=True)
            except smtplib.SMTPRecipientsRefused:
                return MailSendResult(success=False, error_summary=f"Gmail refused recipient {to_email}.")
            except (smtplib.SMTPException, OSError) as exc:
                last_error = f"Gmail SMTP error: {type(exc).__name__}"
                logger.warning("Gmail send attempt %s failed: %s", attempt + 1, type(exc).__name__)
                if attempt < self.max_retries:
                    self.sleep_fn(1.5 * (attempt + 1))
        return MailSendResult(success=False, error_summary=last_error)
