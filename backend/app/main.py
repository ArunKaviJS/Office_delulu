"""FastAPI application entrypoint for Office Secret Santa Christmas Mystery."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth_admin import AdminAuthManager
from app.config import Settings, configure_logging, get_settings
from app.gmail_smtp import GmailProvider, GmailSmtpService
from app.graph_mail import GraphMailService
from app.outlook_oauth import OutlookOAuthService
from app.repositories import SecretSantaRepository, build_mongo_client
from app.routes_admin import router as admin_router
from app.routes_public import router as public_router
from app.security import CryptoBox
from app.services import SecretSantaService

logger = logging.getLogger(__name__)


def create_app(
    *,
    settings: Optional[Settings] = None,
    repo: Optional[SecretSantaRepository] = None,
    outlook: Optional[OutlookOAuthService] = None,
    mailer: Optional[GraphMailService] = None,
) -> FastAPI:
    """Create and wire the FastAPI application."""
    cfg = settings or get_settings()
    configure_logging(cfg.log_level)

    crypto = CryptoBox(
        token_hash_secret=cfg.token_hash_secret,
        encryption_key=cfg.token_encryption_key,
        session_secret=cfg.admin_session_secret,
        is_production=cfg.is_production,
    )

    mongo_client = None
    if repo is None:
        if not cfg.mongodb_uri:
            raise RuntimeError("MONGODB_URI (or MONGO_URI) must be configured.")
        mongo_client = build_mongo_client(cfg.mongodb_uri)
        repo = SecretSantaRepository(mongo_client[cfg.mongodb_database])

    use_gmail = outlook is None and mailer is None and bool(
        cfg.gmail_address.strip() and cfg.gmail_app_password.strip()
    )
    if use_gmail:
        gmail_provider = GmailProvider(cfg)
        outlook_svc = gmail_provider
        mailer_svc = GmailSmtpService(cfg, gmail_provider, max_retries=cfg.mail_max_retries)
    else:
        outlook_svc = outlook or OutlookOAuthService(settings=cfg, repo=repo, crypto=crypto)
        mailer_svc = mailer or GraphMailService(max_retries=cfg.mail_max_retries)
    admin_auth = AdminAuthManager(settings=cfg, repo=repo, crypto=crypto)
    service = SecretSantaService(
        settings=cfg,
        repo=repo,
        crypto=crypto,
        outlook=outlook_svc,
        mailer=mailer_svc,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            repo.ensure_indexes()
        except Exception as exc:
            logger.warning("Could not ensure MongoDB indexes on startup: %s", type(exc).__name__)
        yield
        if mongo_client is not None:
            mongo_client.close()

    app = FastAPI(
        title="Office Christmas Mystery API",
        version="1.0.0",
        docs_url="/api/docs" if not cfg.is_production else None,
        redoc_url=None,
        lifespan=lifespan,
    )

    app.state.settings = cfg
    app.state.repo = repo
    app.state.crypto = crypto
    app.state.outlook = outlook_svc
    app.state.mailer = mailer_svc
    app.state.admin_auth = admin_auth
    app.state.service = service

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )

    app.include_router(public_router)
    app.include_router(admin_router)
    return app


def get_default_app() -> FastAPI:
    return create_app()


if __name__ != "__main__":
    try:
        app = create_app()
    except Exception:
        # Allows importing app.main in unit tests that call create_app(...) with mocks.
        app = None  # type: ignore[assignment]
