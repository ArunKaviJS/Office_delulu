"""Shared pytest fixtures using mongomock, fake MSAL, and mocked Graph transport."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List

import httpx
import mongomock
import msal
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from app.config import Settings
from app.graph_mail import GraphMailService
from app.main import create_app
from app.models import DEFAULT_LETTER_INTERACTIONS
from app.outlook_oauth import OutlookOAuthService
from app.rate_limit import rate_limiter
from app.repositories import SecretSantaRepository
from app.security import CryptoBox, hash_password


class FakeMsalApp:
    """In-memory MSAL app double for deterministic OAuth flow testing."""

    def __init__(self, cache: msal.SerializableTokenCache) -> None:
        self.cache = cache
        self.accounts: List[Dict[str, Any]] = []
        self.fail_silent = False
        self.fail_exchange = False

    def initiate_auth_code_flow(self, scopes: List[str], redirect_uri: str) -> Dict[str, Any]:
        return {
            "state": "test-oauth-state-12345",
            "auth_uri": f"https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=test-oauth-state-12345&redirect_uri={redirect_uri}",
            "scope": scopes,
        }

    def acquire_token_by_auth_code_flow(
        self, auth_code_flow: Dict[str, Any], auth_response: Dict[str, str]
    ) -> Dict[str, Any]:
        if self.fail_exchange or auth_response.get("code") == "bad-code":
            return {"error": "invalid_grant", "error_description": "Authorization code rejected."}
        self.cache.add(
            {
                "client_id": "test-client",
                "response": {
                    "token_type": "Bearer",
                    "scope": "Mail.Send User.Read",
                    "expires_in": 3600,
                    "access_token": "fake-graph-access-token",
                    "refresh_token": "fake-refresh-token",
                    "id_token_claims": {
                        "sub": "user-sub-1",
                        "oid": "user-oid-1",
                        "tid": "consumers",
                        "preferred_username": "santa-organizer@outlook.com",
                        "name": "Santa Organizer",
                    },
                },
            }
        )
        return {
            "access_token": "fake-graph-access-token",
            "id_token_claims": {
                "preferred_username": "santa-organizer@outlook.com",
                "name": "Santa Organizer",
            },
        }

    def get_accounts(self) -> List[Dict[str, Any]]:
        # Read from SerializableTokenCache if populated
        accs = self.cache.find(msal.TokenCache.CredentialType.ACCOUNT)
        return accs or self.accounts

    def acquire_token_silent(self, scopes: List[str], account: Dict[str, Any]) -> Dict[str, Any] | None:
        if self.fail_silent:
            return {"error": "invalid_grant", "error_description": "Consent revoked."}
        return {"access_token": "fake-refreshed-access-token"}


@dataclass
class RecordedMailCall:
    url: str
    payload: Dict[str, Any]
    headers: Dict[str, str]


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        environment="test",
        mongodb_uri="mongodb://localhost:27017",
        mongodb_database="test_secret_santa",
        frontend_base_url="https://mystery.example.pages.dev",
        backend_base_url="https://api.example.onrender.com",
        admin_session_secret="test-session-secret-value-1234567890",
        token_hash_secret="test-hash-secret-value-1234567890",
        token_encryption_key=Fernet.generate_key().decode("ascii"),
        admin_username="admin",
        admin_password_hash=hash_password("ChristmasSecret99!"),
        microsoft_client_id="00000000-0000-0000-0000-000000000001",
        microsoft_client_secret="test-client-secret",
        microsoft_redirect_uri="https://api.example.onrender.com/api/auth/microsoft/callback",
        mail_send_delay_seconds=0.0,
        mail_max_retries=2,
    )


@pytest.fixture()
def test_repo() -> SecretSantaRepository:
    client = mongomock.MongoClient(tz_aware=True)
    repo = SecretSantaRepository(client["test_secret_santa"])
    repo.ensure_indexes()
    return repo


@pytest.fixture()
def mail_recorder() -> Dict[str, Any]:
    return {
        "calls": [],
        "responses": [],  # Optional queue of (status_code, json_body, headers)
    }


@pytest.fixture()
def app_client(test_settings: Settings, test_repo: SecretSantaRepository, mail_recorder: Dict[str, Any]):
    rate_limiter.reset()
    crypto = CryptoBox(
        token_hash_secret=test_settings.token_hash_secret,
        encryption_key=test_settings.token_encryption_key,
        session_secret=test_settings.admin_session_secret,
    )

    fake_msal_holder: Dict[str, FakeMsalApp] = {}

    def msal_factory(cache: msal.SerializableTokenCache) -> FakeMsalApp:
        inst = FakeMsalApp(cache)
        fake_msal_holder["latest"] = inst
        return inst

    def graph_transport_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1.0/me":
            return httpx.Response(
                200,
                json={"mail": "santa-organizer@outlook.com", "displayName": "Santa Organizer"},
            )
        if request.url.path == "/v1.0/me/sendMail":
            import json

            payload = json.loads(request.content.decode("utf-8"))
            mail_recorder["calls"].append(
                RecordedMailCall(
                    url=str(request.url),
                    payload=payload,
                    headers=dict(request.headers),
                )
            )
            if mail_recorder["responses"]:
                status_code, body, hdrs = mail_recorder["responses"].pop(0)
                return httpx.Response(status_code, json=body, headers=hdrs)
            return httpx.Response(
                202,
                headers={"request-id": f"graph-req-{len(mail_recorder['calls'])}"},
            )
        return httpx.Response(404)

    def http_client_factory() -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(graph_transport_handler))

    outlook = OutlookOAuthService(
        settings=test_settings,
        repo=test_repo,
        crypto=crypto,
        msal_app_factory=msal_factory,
        http_client_factory=http_client_factory,
    )
    mailer = GraphMailService(
        max_retries=test_settings.mail_max_retries,
        sleep_fn=lambda _s: None,
        http_client_factory=http_client_factory,
    )
    app = create_app(
        settings=test_settings,
        repo=test_repo,
        outlook=outlook,
        mailer=mailer,
    )
    app.state.fake_msal_holder = fake_msal_holder

    with TestClient(app) as client:
        yield client


def login_admin(client: TestClient) -> str:
    resp = client.post(
        "/api/admin/auth/login",
        json={"username": "admin", "password": "ChristmasSecret99!"},
    )
    assert resp.status_code == 200
    return resp.json()["csrf_token"]


def seed_8_participants(client: TestClient, campaign_id: str, csrf: str) -> List[Dict[str, Any]]:
    letters = ["S", "E", "N", "I", "O", "R", "Q", "A"]
    created = []
    for idx, letter in enumerate(letters, start=1):
        resp = client.post(
            f"/api/admin/campaigns/{campaign_id}/participants",
            headers={"X-CSRF-Token": csrf},
            json={
                "name": f"Colleague {idx}",
                "email": f"colleague{idx}@office.example",
                "letter": letter,
                "interaction_type": DEFAULT_LETTER_INTERACTIONS[letter],
            },
        )
        assert resp.status_code == 200
        created.append(resp.json()["participant"])
    return created
