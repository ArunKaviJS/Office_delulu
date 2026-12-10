"""Microsoft Entra / Outlook delegated OAuth via MSAL with encrypted token cache."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Optional

import httpx
import msal

from app.config import Settings
from app.repositories import SecretSantaRepository, ensure_utc, utcnow
from app.security import CryptoBox

logger = logging.getLogger(__name__)


class OutlookAuthError(Exception):
    """Safe error raised when Outlook OAuth is unconfigured, invalid, or expired."""


class OutlookOAuthService:
    """Manages MSAL auth-code flow, encrypted server-side cache, and silent refresh."""

    CACHE_KIND = "msal_cache"
    CACHE_KEY = "outlook_default"
    PROFILE_KIND = "outlook_profile"
    PROFILE_KEY = "outlook_default"
    FLOW_KIND = "oauth_flow"

    def __init__(
        self,
        *,
        settings: Settings,
        repo: SecretSantaRepository,
        crypto: CryptoBox,
        msal_app_factory: Optional[Callable[[msal.SerializableTokenCache], Any]] = None,
        http_client_factory: Optional[Callable[[], httpx.Client]] = None,
    ) -> None:
        self.settings = settings
        self.repo = repo
        self.crypto = crypto
        self._msal_app_factory = msal_app_factory
        self._http_client_factory = http_client_factory or (lambda: httpx.Client(timeout=10.0))

    def is_configured(self) -> bool:
        cid = (self.settings.microsoft_client_id or "").strip()
        return bool(cid) and "replace-with" not in cid

    def _load_cache(self) -> msal.SerializableTokenCache:
        cache = msal.SerializableTokenCache()
        rec = self.repo.get_auth_record(self.CACHE_KIND, self.CACHE_KEY)
        if rec and rec.get("encrypted_cache"):
            try:
                raw_json = self.crypto.decrypt_secret(rec["encrypted_cache"])
                cache.deserialize(raw_json)
            except Exception as exc:
                logger.warning("Failed to deserialize stored MSAL cache: %s", type(exc).__name__)
        return cache

    def _save_cache_if_changed(self, cache: msal.SerializableTokenCache) -> None:
        if cache.has_state_changed:
            encrypted = self.crypto.encrypt_secret(cache.serialize())
            self.repo.upsert_auth_record(
                self.CACHE_KIND,
                self.CACHE_KEY,
                {"encrypted_cache": encrypted},
            )

    def _build_msal_app(self, cache: msal.SerializableTokenCache) -> Any:
        if self._msal_app_factory is not None:
            return self._msal_app_factory(cache)
        if not self.is_configured():
            raise OutlookAuthError(
                "MICROSOFT_CLIENT_ID is not configured. See docs/OUTLOOK_SETUP.md."
            )
        client_secret = (self.settings.microsoft_client_secret or "").strip()
        if client_secret and "replace-with" not in client_secret:
            return msal.ConfidentialClientApplication(
                client_id=self.settings.microsoft_client_id.strip(),
                client_credential=client_secret,
                authority=self.settings.microsoft_authority.strip(),
                token_cache=cache,
            )
        return msal.PublicClientApplication(
            client_id=self.settings.microsoft_client_id.strip(),
            authority=self.settings.microsoft_authority.strip(),
            token_cache=cache,
        )

    def start_auth_flow(self) -> str:
        """Initiate authorization code flow and return Microsoft login URL."""
        cache = self._load_cache()
        app = self._build_msal_app(cache)
        flow = app.initiate_auth_code_flow(
            scopes=self.settings.graph_scope_list,
            redirect_uri=self.settings.microsoft_redirect_uri.strip(),
        )
        if "auth_uri" not in flow or "state" not in flow:
            raise OutlookAuthError("Could not start Microsoft sign-in flow.")

        import json

        encrypted_flow = self.crypto.encrypt_secret(json.dumps(flow))
        self.repo.upsert_auth_record(
            self.FLOW_KIND,
            flow["state"],
            {
                "encrypted_flow": encrypted_flow,
                "expires_at": utcnow() + timedelta(minutes=10),
            },
        )
        return str(flow["auth_uri"])

    def complete_auth_flow(self, query_params: Dict[str, str]) -> Dict[str, Any]:
        """Validate OAuth state, exchange auth code for tokens, and store encrypted cache."""
        if query_params.get("error"):
            err_desc = query_params.get("error_description") or query_params.get("error")
            raise OutlookAuthError(f"Microsoft sign-in failed: {err_desc[:200]}")

        state = query_params.get("state", "").strip()
        if not state:
            raise OutlookAuthError("Missing OAuth state parameter.")

        flow_rec = self.repo.get_auth_record(self.FLOW_KIND, state)
        # Always consume one-time state immediately
        self.repo.delete_auth_record(self.FLOW_KIND, state)

        if not flow_rec or not flow_rec.get("encrypted_flow"):
            raise OutlookAuthError("Invalid or already-used OAuth state. Please try connecting again.")

        expires_at = ensure_utc(flow_rec.get("expires_at"))
        if expires_at is not None and expires_at < utcnow():
            raise OutlookAuthError("OAuth login session expired. Please click Connect Outlook again.")

        import json

        flow = json.loads(self.crypto.decrypt_secret(flow_rec["encrypted_flow"]))
        cache = self._load_cache()
        app = self._build_msal_app(cache)

        result = app.acquire_token_by_auth_code_flow(flow, query_params)
        if "access_token" not in result:
            safe_err = result.get("error_description") or result.get("error") or "Token exchange failed."
            raise OutlookAuthError(f"Outlook authorization failed: {str(safe_err)[:220]}")

        self._save_cache_if_changed(cache)
        profile = self._fetch_and_save_profile(result)
        return profile

    def _fetch_and_save_profile(self, token_result: Dict[str, Any]) -> Dict[str, Any]:
        claims = token_result.get("id_token_claims") or {}
        account_email = claims.get("preferred_username") or claims.get("email")
        display_name = claims.get("name")

        access_token = token_result.get("access_token")
        if access_token:
            try:
                with self._http_client_factory() as client:
                    resp = client.get(
                        "https://graph.microsoft.com/v1.0/me",
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        account_email = (
                            data.get("mail")
                            or data.get("userPrincipalName")
                            or account_email
                        )
                        display_name = data.get("displayName") or display_name
            except Exception as exc:
                logger.info("Could not query Graph /me profile (%s); using ID claims.", type(exc).__name__)

        profile = {
            "connected": True,
            "needs_reauth": False,
            "account_email": account_email,
            "display_name": display_name,
            "connected_at": utcnow(),
            "last_error": None,
        }
        self.repo.upsert_auth_record(self.PROFILE_KIND, self.PROFILE_KEY, profile)
        return profile

    def get_access_token(self) -> str:
        """Acquire a valid delegated Graph access token silently, refreshing if needed."""
        cache = self._load_cache()
        app = self._build_msal_app(cache)
        accounts = app.get_accounts()
        if not accounts:
            self._mark_needs_reauth("Outlook is not connected.")
            raise OutlookAuthError("Outlook is not connected. Please sign in from the Admin dashboard.")

        result = app.acquire_token_silent(self.settings.graph_scope_list, account=accounts[0])
        if not result or "access_token" not in result:
            err = (result or {}).get("error_description") or (result or {}).get("error") or "Re-authentication required."
            self._mark_needs_reauth(str(err)[:200])
            raise OutlookAuthError(
                "Outlook access expired or consent was revoked. Please click Connect Outlook to sign in again."
            )

        self._save_cache_if_changed(cache)
        return str(result["access_token"])

    def _mark_needs_reauth(self, message: str) -> None:
        existing = self.repo.get_auth_record(self.PROFILE_KIND, self.PROFILE_KEY) or {}
        self.repo.upsert_auth_record(
            self.PROFILE_KIND,
            self.PROFILE_KEY,
            {
                "connected": False,
                "needs_reauth": True,
                "account_email": existing.get("account_email"),
                "display_name": existing.get("display_name"),
                "last_error": message,
            },
        )

    def disconnect(self) -> None:
        """Remove stored MSAL token cache and profile cleanly."""
        self.repo.delete_auth_record(self.CACHE_KIND, self.CACHE_KEY)
        self.repo.delete_auth_record(self.PROFILE_KIND, self.PROFILE_KEY)

    def get_status(self) -> Dict[str, Any]:
        """Return non-sensitive connection status for the admin UI."""
        rec = self.repo.get_auth_record(self.PROFILE_KIND, self.PROFILE_KEY)
        cache = self._load_cache()
        has_accounts = False
        if self.is_configured():
            try:
                app = self._build_msal_app(cache)
                has_accounts = len(app.get_accounts()) > 0
            except Exception:
                has_accounts = False

        client_secret = (self.settings.microsoft_client_secret or "").strip()
        client_type = (
            "confidential"
            if client_secret and "replace-with" not in client_secret
            else "public"
        )
        connected = bool(rec and rec.get("connected") and has_accounts)
        return {
            "configured": self.is_configured(),
            "connected": connected,
            "needs_reauth": bool(rec and rec.get("needs_reauth")),
            "account_email": rec.get("account_email") if rec else None,
            "display_name": rec.get("display_name") if rec else None,
            "connected_at": rec.get("connected_at") if rec else None,
            "last_error": rec.get("last_error") if rec else None,
            "authority": self.settings.microsoft_authority,
            "redirect_uri": self.settings.microsoft_redirect_uri,
            "client_type": client_type,
        }

    def run_device_code_login(self, message_callback: Callable[[str], None]) -> Dict[str, Any]:
        """Local CLI helper using device-code flow for testing with personal/org accounts."""
        if not self.is_configured():
            raise OutlookAuthError("MICROSOFT_CLIENT_ID must be set in .env first.")
        cache = self._load_cache()
        pub_app = msal.PublicClientApplication(
            client_id=self.settings.microsoft_client_id.strip(),
            authority=self.settings.microsoft_authority.strip(),
            token_cache=cache,
        )
        flow = pub_app.initiate_device_flow(scopes=self.settings.graph_scope_list)
        if "user_code" not in flow:
            raise OutlookAuthError(
                f"Device flow unavailable: {flow.get('error_description') or flow.get('error')}. "
                "Enable 'Allow public client flows' in Entra ID Authentication or use web Connect Outlook."
            )
        message_callback(str(flow["message"]))
        result = pub_app.acquire_token_by_device_flow(flow)
        if "access_token" not in result:
            raise OutlookAuthError(
                str(result.get("error_description") or result.get("error") or "Device login failed.")
            )
        self._save_cache_if_changed(cache)
        return self._fetch_and_save_profile(result)
