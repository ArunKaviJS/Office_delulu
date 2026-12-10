"""Microsoft Graph sendMail service with transient retry handling and safe logging."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Callable, Optional

import httpx

logger = logging.getLogger(__name__)

GRAPH_SEND_MAIL_URL = "https://graph.microsoft.com/v1.0/me/sendMail"
TRANSIENT_STATUS_CODES = {429, 500, 502, 503, 504}


@dataclass(frozen=True)
class MailSendResult:
    success: bool
    graph_message_id: Optional[str] = None
    error_summary: Optional[str] = None
    status_code: Optional[int] = None
    auth_expired: bool = False


class GraphMailService:
    """Sends email via Microsoft Graph /v1.0/me/sendMail using delegated bearer tokens."""

    def __init__(
        self,
        *,
        max_retries: int = 2,
        sleep_fn: Callable[[float], None] = time.sleep,
        http_client_factory: Optional[Callable[[], httpx.Client]] = None,
    ) -> None:
        self.max_retries = max_retries
        self.sleep_fn = sleep_fn
        self._http_client_factory = http_client_factory or (lambda: httpx.Client(timeout=15.0))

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
        """Send a single message via Graph sendMail, retrying only transient errors."""
        content_type = "HTML" if html_body.strip() else "Text"
        content = html_body if content_type == "HTML" else text_body

        payload = {
            "message": {
                "subject": subject,
                "body": {
                    "contentType": content_type,
                    "content": content,
                },
                "toRecipients": [
                    {
                        "emailAddress": {
                            "address": to_email,
                            "name": to_name,
                        }
                    }
                ],
            },
            "saveToSentItems": True,
        }

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }

        last_result: Optional[MailSendResult] = None

        for attempt in range(self.max_retries + 1):
            try:
                with self._http_client_factory() as client:
                    response = client.post(GRAPH_SEND_MAIL_URL, json=payload, headers=headers)
            except (httpx.TimeoutException, httpx.ConnectError) as exc:
                last_result = MailSendResult(
                    success=False,
                    error_summary=f"Network error contacting Microsoft Graph ({type(exc).__name__}).",
                )
                if attempt < self.max_retries:
                    self.sleep_fn(0.5 * (2**attempt))
                    continue
                return last_result
            except Exception as exc:
                return MailSendResult(
                    success=False,
                    error_summary=f"Unexpected mail transport error ({type(exc).__name__}).",
                )

            if response.status_code in (200, 202):
                graph_id = (
                    response.headers.get("request-id")
                    or response.headers.get("x-ms-request-id")
                    or response.headers.get("client-request-id")
                )
                return MailSendResult(
                    success=True,
                    graph_message_id=graph_id,
                    status_code=response.status_code,
                )

            safe_error = self._extract_safe_error(response)

            if response.status_code in (401, 403):
                return MailSendResult(
                    success=False,
                    status_code=response.status_code,
                    error_summary=safe_error,
                    auth_expired=(response.status_code == 401),
                )

            last_result = MailSendResult(
                success=False,
                status_code=response.status_code,
                error_summary=safe_error,
            )

            if response.status_code in TRANSIENT_STATUS_CODES and attempt < self.max_retries:
                retry_after_raw = response.headers.get("Retry-After")
                delay = 0.5 * (2**attempt)
                if retry_after_raw and retry_after_raw.isdigit():
                    delay = min(float(retry_after_raw), 5.0)
                self.sleep_fn(delay)
                continue

            return last_result

        return last_result or MailSendResult(success=False, error_summary="Mail send failed.")

    @staticmethod
    def _extract_safe_error(response: httpx.Response) -> str:
        try:
            body = response.json()
            err = body.get("error") or {}
            code = err.get("code") or f"HTTP_{response.status_code}"
            msg = err.get("message") or "Microsoft Graph rejected the send request."
            return f"{code}: {str(msg)[:180]}"
        except Exception:
            return f"Microsoft Graph returned HTTP {response.status_code}."
