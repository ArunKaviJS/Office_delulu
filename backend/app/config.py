"""Application settings loaded from environment variables."""

from __future__ import annotations

import logging
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]


def _resolve_env_file() -> list[str]:
    """Return existing .env candidate paths in priority order (root first, then backend)."""
    candidates = [ROOT_DIR / ".env", BACKEND_DIR / ".env"]
    return [str(p) for p in candidates if p.exists()]


class Settings(BaseSettings):
    """Typed runtime settings; never exposes secrets in repr or logs."""

    model_config = SettingsConfigDict(
        env_file=_resolve_env_file(),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: str = Field(default="development")
    log_level: str = Field(default="INFO")

    # MongoDB (accepts MONGODB_URI or MONGO_URI)
    mongodb_uri: str = Field(
        default="",
        validation_alias=AliasChoices("MONGODB_URI", "MONGO_URI"),
    )
    mongodb_database: str = Field(default="office_secret_santa")

    # URLs & CORS
    frontend_base_url: str = Field(default="http://localhost:5173")
    backend_base_url: str = Field(default="http://localhost:8000")
    cors_origins: str = Field(default="http://localhost:5173")

    # Security & Crypto
    admin_session_secret: str = Field(default="")
    token_hash_secret: str = Field(default="")
    token_encryption_key: str = Field(default="")

    # Admin Credentials
    admin_username: str = Field(default="admin")
    admin_password_hash: str = Field(default="")
    admin_session_ttl_hours: int = Field(default=12, ge=1, le=168)

    # Cookies
    cookie_secure: bool = Field(default=False)
    cookie_samesite: str = Field(default="lax")

    # Microsoft Graph / Outlook OAuth
    microsoft_client_id: str = Field(default="")
    microsoft_client_secret: str = Field(default="")
    microsoft_authority: str = Field(default="https://login.microsoftonline.com/common")
    microsoft_redirect_uri: str = Field(
        default="http://localhost:8000/api/auth/microsoft/callback"
    )
    microsoft_graph_scopes: str = Field(default="Mail.Send User.Read")

    # Gmail SMTP (App Password). When both are set, Gmail is used instead of Outlook.
    gmail_address: str = Field(default="")
    gmail_app_password: str = Field(default="")
    mail_sender_name: str = Field(default="Ragasiya Santa")

    # Rate limits & Mail spacing
    mail_send_delay_seconds: float = Field(default=0.35, ge=0.0, le=5.0)
    mail_max_retries: int = Field(default=2, ge=0, le=5)

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        frontend = self.frontend_base_url.strip().rstrip("/")
        if frontend and frontend not in origins:
            origins.append(frontend)
        return origins

    @property
    def graph_scope_list(self) -> List[str]:
        reserved = {"openid", "profile", "offline_access"}
        return [
            s.strip()
            for s in self.microsoft_graph_scopes.split()
            if s.strip() and s.strip().lower() not in reserved
        ]

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in {"production", "prod"}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()


def configure_logging(level: str = "INFO") -> None:
    """Configure structured root logging without third-party secret noise."""
    numeric = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        level=numeric,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
    # Prevent httpx / msal / pymongo from logging sensitive headers or URLs at DEBUG
    for noisy in ("httpx", "httpcore", "msal", "pymongo"):
        logging.getLogger(noisy).setLevel(max(numeric, logging.WARNING))
