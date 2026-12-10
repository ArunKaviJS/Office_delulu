"""Cryptographic utilities, password verification, CSRF, session signing, and secrecy checks."""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import re
import secrets
from typing import Iterable

from cryptography.fernet import Fernet, InvalidToken

logger = logging.getLogger(__name__)

# Forbidden terms that must NEVER appear in participant/final pages, emails, or metadata.
FORBIDDEN_GIFT_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("biryani", re.compile(r"\bbiryani\b", re.IGNORECASE)),
    ("chicken", re.compile(r"\bchicken\b", re.IGNORECASE)),
    ("beef", re.compile(r"\bbeef\b", re.IGNORECASE)),
    ("food", re.compile(r"\bfood\b", re.IGNORECASE)),
    ("voucher", re.compile(r"\bvoucher\b", re.IGNORECASE)),
    ("amount_599", re.compile(r"₹\s*599|\b599\b")),
    ("currency_inr", re.compile(r"₹")),
    ("money", re.compile(r"\bmoney\b", re.IGNORECASE)),
)

SECRET_WORD_PATTERN = re.compile(r"s\s*e\s*n\s*i\s*o\s*r\s*q\s*a", re.IGNORECASE)


def hash_password(password: str) -> str:
    """Hash a password with scrypt and a random 16-byte salt."""
    if not password or len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return (
        "scrypt$"
        + base64.urlsafe_b64encode(salt).decode("ascii")
        + "$"
        + base64.urlsafe_b64encode(derived).decode("ascii")
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt hash in constant time."""
    if not password or not stored_hash:
        return False
    parts = stored_hash.strip().split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    try:
        salt = base64.urlsafe_b64decode(parts[1].encode("ascii"))
        expected = base64.urlsafe_b64decode(parts[2].encode("ascii"))
    except Exception:
        return False
    derived = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=len(expected)
    )
    return hmac.compare_digest(derived, expected)


class CryptoBox:
    """Handles token hashing, Fernet encryption, and HMAC session/CSRF signing."""

    def __init__(
        self,
        *,
        token_hash_secret: str,
        encryption_key: str,
        session_secret: str,
        is_production: bool = False,
    ) -> None:
        if is_production:
            if not token_hash_secret or "replace-with" in token_hash_secret:
                raise RuntimeError("TOKEN_HASH_SECRET must be set in production.")
            if not encryption_key or "replace-with" in encryption_key:
                raise RuntimeError("TOKEN_ENCRYPTION_KEY must be set in production.")
            if not session_secret or "replace-with" in session_secret:
                raise RuntimeError("ADMIN_SESSION_SECRET must be set in production.")

        self._hash_key = (token_hash_secret or "dev-only-insecure-hash-key").encode("utf-8")
        self._session_key = (session_secret or "dev-only-insecure-session-key").encode("utf-8")

        if not token_hash_secret or not encryption_key or not session_secret:
            logger.warning(
                "One or more security secrets are unset; using development-only fallback keys."
            )

        self._fernet = self._build_fernet(encryption_key or "dev-only-insecure-encryption-key")

    @staticmethod
    def _build_fernet(raw_key: str) -> Fernet:
        key_bytes = raw_key.strip().encode("utf-8")
        try:
            return Fernet(key_bytes)
        except Exception:
            derived = base64.urlsafe_b64encode(hashlib.sha256(key_bytes).digest())
            return Fernet(derived)

    @staticmethod
    def generate_token(nbytes: int = 32) -> str:
        """Generate a cryptographically random URL-safe token."""
        return secrets.token_urlsafe(nbytes)

    def hash_token(self, raw_token: str) -> str:
        """Compute HMAC-SHA256 hex digest for a raw token."""
        return hmac.new(self._hash_key, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()

    def encrypt_secret(self, plaintext: str) -> str:
        """Encrypt sensitive text (e.g., MSAL cache or link token) for DB storage."""
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")

    def decrypt_secret(self, ciphertext: str) -> str:
        """Decrypt server-side encrypted text; raises ValueError if tampered/invalid."""
        try:
            return self._fernet.decrypt(ciphertext.encode("ascii")).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError("Unable to decrypt stored secret; check TOKEN_ENCRYPTION_KEY.") from exc

    def sign_value(self, value: str) -> str:
        sig = hmac.new(self._session_key, value.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{value}.{sig}"

    def verify_signed_value(self, signed: str) -> str | None:
        if not signed or "." not in signed:
            return None
        value, sig = signed.rsplit(".", 1)
        expected = hmac.new(self._session_key, value.encode("utf-8"), hashlib.sha256).hexdigest()
        if hmac.compare_digest(sig, expected):
            return value
        return None


def find_secrecy_violations(
    texts: Iterable[str],
    *,
    forbid_secret_word: bool = True,
) -> list[str]:
    """Return human-readable violation codes if forbidden gift/spoiler terms appear."""
    violations: list[str] = []
    for text in texts:
        if not text:
            continue
        for name, pattern in FORBIDDEN_GIFT_PATTERNS:
            if pattern.search(text) and name not in violations:
                violations.append(name)
        if forbid_secret_word and SECRET_WORD_PATTERN.search(text):
            if "secret_word_spoiler" not in violations:
                violations.append("secret_word_spoiler")
    return violations
