"""Admin session cookie, password authentication, and CSRF protection."""

from __future__ import annotations

import hmac
from datetime import timedelta
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Request, Response, status

from app.config import Settings
from app.repositories import SecretSantaRepository, ensure_utc, utcnow
from app.security import CryptoBox, verify_password

SESSION_COOKIE_NAME = "ss_admin_session"


class AdminAuthManager:
    """Server-side MongoDB-backed admin sessions with signed cookies and CSRF tokens."""

    SESSION_KIND = "admin_session"

    def __init__(
        self,
        *,
        settings: Settings,
        repo: SecretSantaRepository,
        crypto: CryptoBox,
    ) -> None:
        self.settings = settings
        self.repo = repo
        self.crypto = crypto

    def is_configured(self) -> bool:
        ph = (self.settings.admin_password_hash or "").strip()
        return bool(ph) and "replace-with" not in ph

    def login(self, username: str, password: str, response: Response) -> Dict[str, str]:
        if not self.is_configured():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Admin password is not configured. Set ADMIN_PASSWORD_HASH using "
                    "'python -m app.cli hash-password'."
                ),
            )
        expected_user = self.settings.admin_username.strip()
        user_ok = hmac.compare_digest(username.strip(), expected_user)
        pass_ok = verify_password(password, self.settings.admin_password_hash)
        if not (user_ok and pass_ok):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid admin username or password.",
            )

        session_id = self.crypto.generate_token(32)
        csrf_token = self.crypto.generate_token(24)
        expires_at = utcnow() + timedelta(hours=self.settings.admin_session_ttl_hours)

        self.repo.upsert_auth_record(
            self.SESSION_KIND,
            self.crypto.hash_token(session_id),
            {
                "username": expected_user,
                "csrf_hash": self.crypto.hash_token(csrf_token),
                "expires_at": expires_at,
            },
        )

        signed_cookie = self.crypto.sign_value(session_id)
        samesite = self.settings.cookie_samesite.strip().lower()
        if samesite not in {"lax", "strict", "none"}:
            samesite = "lax"
        secure = self.settings.cookie_secure or (samesite == "none")

        response.set_cookie(
            key=SESSION_COOKIE_NAME,
            value=signed_cookie,
            httponly=True,
            secure=secure,
            samesite=samesite,
            max_age=self.settings.admin_session_ttl_hours * 3600,
            path="/",
        )
        return {"username": expected_user, "csrf_token": csrf_token}

    def logout(self, request: Request, response: Response) -> None:
        raw_cookie = request.cookies.get(SESSION_COOKIE_NAME)
        if raw_cookie:
            session_id = self.crypto.verify_signed_value(raw_cookie)
            if session_id:
                self.repo.delete_auth_record(
                    self.SESSION_KIND, self.crypto.hash_token(session_id)
                )
        response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")

    def require_admin(self, request: Request, *, check_csrf: bool = False) -> Dict[str, Any]:
        raw_cookie = request.cookies.get(SESSION_COOKIE_NAME)
        if not raw_cookie:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Admin authentication required.",
            )
        session_id = self.crypto.verify_signed_value(raw_cookie)
        if not session_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid admin session.",
            )
        session_hash = self.crypto.hash_token(session_id)
        rec = self.repo.get_auth_record(self.SESSION_KIND, session_hash)
        if not rec:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Admin session expired or signed out.",
            )
        expires_at = ensure_utc(rec.get("expires_at"))
        if expires_at is not None and expires_at < utcnow():
            self.repo.delete_auth_record(self.SESSION_KIND, session_hash)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Admin session expired.",
            )

        if check_csrf and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            provided_csrf = request.headers.get("x-csrf-token", "")
            if not provided_csrf:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Missing CSRF token.",
                )
            provided_hash = self.crypto.hash_token(provided_csrf)
            if not hmac.compare_digest(provided_hash, str(rec.get("csrf_hash", ""))):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Invalid CSRF token.",
                )

        return {"username": rec.get("username", "admin"), "session_hash": session_hash}

    def issue_fresh_csrf(self, request: Request) -> Optional[str]:
        """Rotate or retrieve CSRF token for an already-authenticated session."""
        session = self.require_admin(request, check_csrf=False)
        csrf_token = self.crypto.generate_token(24)
        self.repo.upsert_auth_record(
            self.SESSION_KIND,
            session["session_hash"],
            {
                "username": session["username"],
                "csrf_hash": self.crypto.hash_token(csrf_token),
            },
        )
        return csrf_token
