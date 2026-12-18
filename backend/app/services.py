"""Core business logic for campaigns, participants, tokens, and email orchestration."""

from __future__ import annotations

import time
import uuid
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional

from fastapi import HTTPException, status

from app.config import Settings
from app.graph_mail import GraphMailService
from app.models import (
    ALLOWED_LETTERS,
    CampaignConfig,
    CampaignCreateRequest,
    CampaignUpdateRequest,
    INTERACTION_CATALOG,
    ParticipantUpsertRequest,
    PublicFinalResponse,
    PublicParticipantResponse,
    PublicUnlockResponse,
    SeniorQAConfig,
    TokenControlRequest,
)
from app.outlook_oauth import OutlookAuthError, OutlookOAuthService
from app.repositories import SecretSantaRepository, ensure_utc, utcnow
from app.security import CryptoBox, find_secrecy_violations
from app.broadcasts import (
    BROADCAST_KINDS,
    PROOF_OPTIONS,
    default_broadcast_text,
    render_broadcast,
)
from app.templates_email import (
    default_email_templates,
    render_final_email,
    render_gift_steps_email,
    render_participant_email,
)


class SecretSantaService:
    """Orchestrates campaigns, participant links, Senior QA final reveal, and Graph emails."""

    def __init__(
        self,
        *,
        settings: Settings,
        repo: SecretSantaRepository,
        crypto: CryptoBox,
        outlook: OutlookOAuthService,
        mailer: GraphMailService,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self.settings = settings
        self.repo = repo
        self.crypto = crypto
        self.outlook = outlook
        self.mailer = mailer
        self.sleep_fn = sleep_fn

    # --- Link URL helpers ---
    def _participant_url(self, raw_token: str) -> str:
        base = self.settings.frontend_base_url.strip().rstrip("/")
        return f"{base}/p/{raw_token}"

    def _final_url(self, raw_token: str) -> str:
        base = self.settings.frontend_base_url.strip().rstrip("/")
        return f"{base}/final/{raw_token}"

    def _decrypt_token(self, encrypted_token: Optional[str]) -> Optional[str]:
        if not encrypted_token:
            return None
        try:
            return self.crypto.decrypt_secret(encrypted_token)
        except ValueError:
            return None

    # --- Campaign CRUD ---
    def create_campaign(self, req: CampaignCreateRequest) -> Dict[str, Any]:
        violations = find_secrecy_violations([req.name], forbid_secret_word=True)
        if violations:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Campaign name contains forbidden terms: {', '.join(violations)}.",
            )

        now = utcnow()
        raw_final_token = self.crypto.generate_token()
        cfg = CampaignConfig(templates=default_email_templates())
        senior_qa = {
            "mode": "separate",
            "linked_participant_id": None,
            "name": "Senior QA",
            "email": None,
            "token_hash": self.crypto.hash_token(raw_final_token),
            "encrypted_token": self.crypto.encrypt_secret(raw_final_token),
            "token_status": "active",
            "expires_at": None,
            "revealed": False,
            "revealed_at": None,
            "email_status": "draft",
            "last_sent_at": None,
            "last_error": None,
        }
        doc = {
            "_id": str(uuid.uuid4()),
            "name": req.name.strip(),
            "status": "draft",
            "is_test_mode": bool(req.is_test_mode),
            "config": cfg.model_dump(),
            "senior_qa": senior_qa,
            "created_at": now,
            "updated_at": now,
        }
        self.repo.create_campaign(doc)
        return self.get_campaign_detail(doc["_id"])

    def list_campaigns(self) -> List[Dict[str, Any]]:
        rows = self.repo.list_campaigns()
        return [self._serialize_campaign_summary(r) for r in rows]

    def get_campaign_detail(self, campaign_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        participants = self.repo.list_participants(campaign_id)
        logs = self.repo.list_email_logs(campaign_id, limit=100)
        return {
            "campaign": self._serialize_campaign_summary(camp, include_config=True),
            "participants": [self._serialize_participant_admin(p) for p in participants],
            "email_logs": [self._serialize_email_log(l) for l in logs],
            "readiness": self._compute_readiness(camp, participants),
        }

    def update_campaign(self, campaign_id: str, req: CampaignUpdateRequest) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")

        updates: Dict[str, Any] = {}
        if req.name is not None:
            violations = find_secrecy_violations([req.name], forbid_secret_word=True)
            if violations:
                raise HTTPException(status_code=400, detail="Campaign name violates secrecy rules.")
            updates["name"] = req.name.strip()

        if req.status is not None:
            updates["status"] = req.status

        if req.config is not None:
            cfg = req.config
            if cfg.templates is None:
                cfg.templates = default_email_templates()
            # Enforce secrecy rules strictly on email templates (participant & final emails),
            # while allowing the organizer to customize the final restaurant letter text freely.
            text_checks = [
                cfg.templates.participant_subject,
                cfg.templates.participant_body_html,
                cfg.templates.participant_body_text,
                cfg.templates.final_subject,
                cfg.templates.final_body_html,
                cfg.templates.final_body_text,
            ]
            violations = find_secrecy_violations(text_checks, forbid_secret_word=True)
            if violations:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        "Email template violates secrecy rules (forbidden gift/location or "
                        f"secret word terms: {', '.join(violations)})."
                    ),
                )
            updates["config"] = cfg.model_dump()

        if req.senior_qa is not None:
            sqa = dict(camp.get("senior_qa") or {})
            if req.senior_qa.mode == "participant":
                if not req.senior_qa.linked_participant_id:
                    raise HTTPException(
                        status_code=400,
                        detail="Select a linked participant when Senior QA mode is 'participant'.",
                    )
                linked = self.repo.get_participant(req.senior_qa.linked_participant_id)
                if not linked or linked["campaign_id"] != campaign_id:
                    raise HTTPException(status_code=404, detail="Linked participant not found.")
                sqa["mode"] = "participant"
                sqa["linked_participant_id"] = linked["_id"]
                sqa["name"] = linked["name"]
                sqa["email"] = linked["email"]
            else:
                sqa["mode"] = "separate"
                sqa["linked_participant_id"] = None
                sqa["name"] = req.senior_qa.name.strip()
                sqa["email"] = str(req.senior_qa.email).lower() if req.senior_qa.email else None

            sqa["token_status"] = req.senior_qa.token_status
            sqa["expires_at"] = req.senior_qa.expires_at
            updates["senior_qa"] = sqa

        if updates:
            self.repo.update_campaign(campaign_id, updates)
        return self.get_campaign_detail(campaign_id)

    def reset_test_campaigns(self) -> Dict[str, Any]:
        """Delete ONLY campaigns flagged is_test_mode=True; never touches live campaigns."""
        all_campaigns = self.repo.list_campaigns()
        deleted_ids: List[str] = []
        for camp in all_campaigns:
            if camp.get("is_test_mode") is True:
                self.repo.delete_campaign(camp["_id"])
                deleted_ids.append(camp["_id"])
        return {"deleted_test_campaigns": len(deleted_ids), "campaign_ids": deleted_ids}

    # --- Participant CRUD ---
    def add_participant(self, campaign_id: str, req: ParticipantUpsertRequest) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")

        existing = self.repo.list_participants(campaign_id)
        max_participants = len(ALLOWED_LETTERS)
        if len(existing) >= max_participants:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"This campaign already has {max_participants} participants "
                    "(one for each letter of the mystery)."
                ),
            )

        normalized_email = str(req.email).strip().lower()
        for p in existing:
            if p["email"].lower() == normalized_email and not camp.get("is_test_mode"):
                raise HTTPException(
                    status_code=409,
                    detail=f"Email {normalized_email} is already assigned to {p['name']}.",
                )
            if p["letter"] == req.letter:
                raise HTTPException(
                    status_code=409,
                    detail=f"Letter {req.letter} is already assigned to {p['name']}.",
                )

        raw_token = self.crypto.generate_token()
        now = utcnow()
        doc = {
            "_id": str(uuid.uuid4()),
            "campaign_id": campaign_id,
            "name": req.name,
            "email": normalized_email,
            "letter": req.letter,
            "interaction_type": req.interaction_type,
            "token_hash": self.crypto.hash_token(raw_token),
            "encrypted_token": self.crypto.encrypt_secret(raw_token),
            "token_status": "active",
            "expires_at": req.expires_at,
            "completed": False,
            "completed_at": None,
            "email_status": "draft",
            "last_sent_at": None,
            "last_error": None,
            "created_at": now,
            "updated_at": now,
        }
        self.repo.create_participant(doc)
        return {
            "participant": self._serialize_participant_admin(doc),
            "warning": None,
        }

    def update_participant(
        self, campaign_id: str, participant_id: str, req: ParticipantUpsertRequest
    ) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        current = self.repo.get_participant(participant_id)
        if not current or current["campaign_id"] != campaign_id:
            raise HTTPException(status_code=404, detail="Participant not found.")

        normalized_email = str(req.email).strip().lower()
        others = [p for p in self.repo.list_participants(campaign_id) if p["_id"] != participant_id]
        for p in others:
            if p["email"].lower() == normalized_email and not camp.get("is_test_mode"):
                raise HTTPException(
                    status_code=409,
                    detail=f"Email {normalized_email} is already assigned to {p['name']}.",
                )
            if p["letter"] == req.letter:
                raise HTTPException(
                    status_code=409,
                    detail=f"Letter {req.letter} is already assigned to {p['name']}.",
                )

        warning = None
        if current.get("email_status") in ("sent", "resent") and (
            current.get("letter") != req.letter
            or current.get("email", "").lower() != normalized_email
        ):
            warning = (
                "Warning: An email was already sent to this participant. Changing their letter or "
                "email means they may still remember or hold their original link/letter."
            )

        updated = self.repo.update_participant(
            participant_id,
            {
                "name": req.name,
                "email": normalized_email,
                "letter": req.letter,
                "interaction_type": req.interaction_type,
                "expires_at": req.expires_at,
            },
        )
        # Keep linked Senior QA contact synced if applicable
        sqa = camp.get("senior_qa") or {}
        if sqa.get("mode") == "participant" and sqa.get("linked_participant_id") == participant_id:
            sqa["name"] = req.name
            sqa["email"] = normalized_email
            self.repo.update_campaign(campaign_id, {"senior_qa": sqa})

        return {
            "participant": self._serialize_participant_admin(updated),
            "warning": warning,
        }

    def swap_participant_letters(
        self, campaign_id: str, participant_a_id: str, participant_b_id: str
    ) -> Dict[str, Any]:
        """Safely swap letters (and optionally interactions) between two participants."""
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        pa = self.repo.get_participant(participant_a_id)
        pb = self.repo.get_participant(participant_b_id)
        if not pa or not pb or pa["campaign_id"] != campaign_id or pb["campaign_id"] != campaign_id:
            raise HTTPException(status_code=404, detail="Both participants must belong to this campaign.")
        if participant_a_id == participant_b_id:
            raise HTTPException(status_code=400, detail="Choose two different participants to swap.")

        warning = None
        if pa.get("email_status") in ("sent", "resent") or pb.get("email_status") in ("sent", "resent"):
            warning = (
                "Warning: At least one of these participants was already emailed and may already "
                "know their original letter."
            )

        self.repo.update_participant(participant_a_id, {"letter": pb["letter"]})
        self.repo.update_participant(participant_b_id, {"letter": pa["letter"]})
        return {"swapped": True, "warning": warning}

    def delete_participant(self, campaign_id: str, participant_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        current = self.repo.get_participant(participant_id)
        if not current or current["campaign_id"] != campaign_id:
            raise HTTPException(status_code=404, detail="Participant not found.")

        sqa = camp.get("senior_qa") or {}
        if sqa.get("mode") == "participant" and sqa.get("linked_participant_id") == participant_id:
            sqa["mode"] = "separate"
            sqa["linked_participant_id"] = None
            self.repo.update_campaign(campaign_id, {"senior_qa": sqa})

        self.repo.delete_participant(participant_id)
        return {"deleted": True}

    # --- Token lifecycle controls ---
    def update_participant_token(
        self, campaign_id: str, participant_id: str, req: TokenControlRequest, regenerate: bool = False
    ) -> Dict[str, Any]:
        p = self.repo.get_participant(participant_id)
        if not p or p["campaign_id"] != campaign_id:
            raise HTTPException(status_code=404, detail="Participant not found.")
        updates: Dict[str, Any] = {}
        if regenerate:
            raw_token = self.crypto.generate_token()
            updates["token_hash"] = self.crypto.hash_token(raw_token)
            updates["encrypted_token"] = self.crypto.encrypt_secret(raw_token)
            updates["token_status"] = "active"
        if req.token_status is not None:
            updates["token_status"] = req.token_status
        if req.clear_expiry:
            updates["expires_at"] = None
        elif req.expires_at is not None:
            updates["expires_at"] = req.expires_at
        updated = self.repo.update_participant(participant_id, updates)
        return {"participant": self._serialize_participant_admin(updated)}

    def renew_all_links(self, campaign_id: str) -> Dict[str, Any]:
        """Issue new letter links, a new unlock link and a new final link. Old links stop working."""
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        participants = self.repo.list_participants(campaign_id)
        for p in participants:
            raw = self.crypto.generate_token()
            self.repo.update_participant(
                p["_id"],
                {
                    "token_hash": self.crypto.hash_token(raw),
                    "encrypted_token": self.crypto.encrypt_secret(raw),
                    "token_status": "active",
                    "completed": False,
                    "completed_at": None,
                },
            )
        camp = self._ensure_unlock(camp, regenerate=True)
        sqa = dict(camp.get("senior_qa") or {})
        raw_final = self.crypto.generate_token()
        sqa["token_hash"] = self.crypto.hash_token(raw_final)
        sqa["encrypted_token"] = self.crypto.encrypt_secret(raw_final)
        sqa["token_status"] = "active"
        self.repo.update_campaign(camp["_id"], {"senior_qa": sqa})
        return {"renewed_letter_links": len(participants), "renewed_unlock_link": True, "renewed_final_link": True}

    def update_senior_qa_token(
        self, campaign_id: str, req: TokenControlRequest, regenerate: bool = False
    ) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        sqa = dict(camp.get("senior_qa") or {})
        if regenerate:
            raw_token = self.crypto.generate_token()
            sqa["token_hash"] = self.crypto.hash_token(raw_token)
            sqa["encrypted_token"] = self.crypto.encrypt_secret(raw_token)
            sqa["token_status"] = "active"
        if req.token_status is not None:
            sqa["token_status"] = req.token_status
        if req.clear_expiry:
            sqa["expires_at"] = None
        elif req.expires_at is not None:
            sqa["expires_at"] = req.expires_at
        updated_camp = self.repo.update_campaign(campaign_id, {"senior_qa": sqa})
        return {"senior_qa": self._serialize_senior_qa_admin(updated_camp)}

    # --- Email Previews ---
    def preview_emails(self, campaign_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        participants = self.repo.list_participants(campaign_id)
        cfg = CampaignConfig(**(camp.get("config") or {}))
        templates = cfg.templates or default_email_templates()

        participant_previews = []
        for p in participants:
            raw_token = self._decrypt_token(p.get("encrypted_token"))
            link = self._participant_url(raw_token) if raw_token else "[Regenerate Link]"
            subj, html_body, text_body = render_participant_email(
                templates,
                name=p["name"],
                link=link,
                campaign_name=camp["name"],
                unlock_link=self._current_unlock_link(camp),
            )
            participant_previews.append(
                {
                    "participant_id": p["_id"],
                    "name": p["name"],
                    "email": p["email"],
                    "letter": p["letter"],
                    "link": link,
                    "subject": subj,
                    "html_body": html_body,
                    "text_body": text_body,
                }
            )

        sqa_info = self._resolve_senior_qa_recipient(camp)
        raw_final = self._decrypt_token((camp.get("senior_qa") or {}).get("encrypted_token"))
        final_link = self._final_url(raw_final) if raw_final else "[Regenerate Final Link]"
        f_subj, f_html, f_text = render_final_email(
            templates,
            name=sqa_info["name"],
            link=final_link,
            campaign_name=camp["name"],
        )

        return {
            "participant_previews": participant_previews,
            "senior_qa_preview": {
                "name": sqa_info["name"],
                "email": sqa_info["email"],
                "link": final_link,
                "subject": f_subj,
                "html_body": f_html,
                "text_body": f_text,
            },
        }

    # --- Email Sending ---
    def send_test_email(
        self, campaign_id: str, recipient_email: str, recipient_name: str, kind: str
    ) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")

        cfg = CampaignConfig(**(camp.get("config") or {}))
        templates = cfg.templates or default_email_templates()
        sample_url = f"{self.settings.frontend_base_url.strip().rstrip('/')}/"

        if kind == "senior_qa":
            subj, html_body, text_body = render_final_email(
                templates,
                name=recipient_name,
                link=sample_url,
                campaign_name=camp["name"],
            )
        else:
            subj, html_body, text_body = render_participant_email(
                templates,
                name=recipient_name,
                link=sample_url,
                campaign_name=camp["name"],
                unlock_link=self._current_unlock_link(camp),
            )
        subj = f"[TEST] {subj}"

        access_token = self._acquire_token_or_http_error()
        result = self.mailer.send_mail(
            access_token=access_token,
            to_email=recipient_email,
            to_name=recipient_name,
            subject=subj,
            html_body=html_body,
            text_body=text_body,
        )
        if result.auth_expired:
            self.outlook._mark_needs_reauth(result.error_summary or "Token rejected by Graph.")

        log_doc = {
            "_id": str(uuid.uuid4()),
            "campaign_id": campaign_id,
            "recipient_type": "test",
            "recipient_ref": None,
            "recipient_email": recipient_email,
            "message_type": f"test_{kind}",
            "status": "sent" if result.success else "failed",
            "sent_at": utcnow() if result.success else None,
            "graph_message_id": result.graph_message_id,
            "error_summary": result.error_summary,
            "created_at": utcnow(),
        }
        self.repo.insert_email_log(log_doc)

        if not result.success:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=result.error_summary or "Failed to send test email.",
            )
        return {"sent": True, "graph_message_id": result.graph_message_id}

    def send_campaign_participants(
        self, campaign_id: str, *, confirm_send: bool, force_resend: bool = False
    ) -> Dict[str, Any]:
        if not confirm_send:
            raise HTTPException(
                status_code=400,
                detail=f"Confirmation required before sending all {len(ALLOWED_LETTERS)} participant emails.",
            )
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")

        participants = self.repo.list_participants(campaign_id)
        readiness = self._compute_readiness(camp, participants)
        if not readiness["participants_complete"]:
            raise HTTPException(
                status_code=400,
                detail=f"All {len(ALLOWED_LETTERS)} letters ({', '.join(ALLOWED_LETTERS)}) must be uniquely assigned before sending.",
            )

        access_token = self._acquire_token_or_http_error()
        camp = self._ensure_unlock(camp)
        if force_resend:
            # New round: the unlock page accepts the word/name again and can send the final link again.
            unlock = dict(camp.get("unlock") or {})
            unlock["final_sent_at"] = None
            unlock["last_error"] = None
            camp = self.repo.update_campaign(campaign_id, {"unlock": unlock})
        self.repo.update_campaign(campaign_id, {"status": "sending"})

        cfg = CampaignConfig(**(camp.get("config") or {}))
        templates = cfg.templates or default_email_templates()

        results = []
        any_failed = False

        for idx, p in enumerate(participants):
            already = p.get("email_status") in ("sent", "resent") or self.repo.has_sent_email(
                campaign_id, "participant", p["_id"]
            )
            if already and not force_resend:
                results.append(
                    {
                        "participant_id": p["_id"],
                        "name": p["name"],
                        "email": p["email"],
                        "status": "skipped_already_sent",
                        "error_summary": None,
                    }
                )
                continue

            if idx > 0 and self.settings.mail_send_delay_seconds > 0:
                self.sleep_fn(self.settings.mail_send_delay_seconds)

            send_res = self._deliver_participant_email(
                camp=camp,
                participant=p,
                templates=templates,
                access_token=access_token,
                is_resend=already,
            )
            if not send_res["success"]:
                any_failed = True
            results.append(send_res)

        final_status = "ready" if any_failed else "sent"
        self.repo.update_campaign(campaign_id, {"status": final_status})
        return {
            "campaign_status": final_status,
            "results": results,
        }

    def send_single_participant(self, campaign_id: str, participant_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        p = self.repo.get_participant(participant_id)
        if not p or p["campaign_id"] != campaign_id:
            raise HTTPException(status_code=404, detail="Participant not found.")

        access_token = self._acquire_token_or_http_error()
        cfg = CampaignConfig(**(camp.get("config") or {}))
        templates = cfg.templates or default_email_templates()
        is_resend = p.get("email_status") in ("sent", "resent") or self.repo.has_sent_email(
            campaign_id, "participant", participant_id
        )
        res = self._deliver_participant_email(
            camp=camp,
            participant=p,
            templates=templates,
            access_token=access_token,
            is_resend=is_resend,
        )
        if not res["success"]:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=res.get("error_summary") or "Failed to send participant email.",
            )
        return res

    def mark_manual_sent(
        self, campaign_id: str, *, participant_id: Optional[str] = None, is_senior_qa: bool = False
    ) -> Dict[str, Any]:
        """Record that the organizer sent an email manually from their own mail client."""
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        now = utcnow()

        if is_senior_qa:
            recipient = self._resolve_senior_qa_recipient(camp)
            sqa = dict(camp.get("senior_qa") or {})
            was_sent = sqa.get("email_status") in ("sent", "resent")
            status_label = "resent" if was_sent else "sent"
            sqa["email_status"] = status_label
            sqa["last_sent_at"] = now
            sqa["last_error"] = None
            self.repo.update_campaign(campaign_id, {"senior_qa": sqa})
            self.repo.insert_email_log(
                {
                    "_id": str(uuid.uuid4()),
                    "campaign_id": campaign_id,
                    "recipient_type": "senior_qa",
                    "recipient_ref": campaign_id,
                    "recipient_email": recipient.get("email") or "manual",
                    "message_type": "senior_qa_final_manual",
                    "status": status_label,
                    "sent_at": now,
                    "graph_message_id": "manual-outlook",
                    "error_summary": None,
                    "created_at": now,
                }
            )
            return {"status": status_label}

        if not participant_id:
            raise HTTPException(status_code=400, detail="participant_id is required.")
        p = self.repo.get_participant(participant_id)
        if not p or p["campaign_id"] != campaign_id:
            raise HTTPException(status_code=404, detail="Participant not found.")
        was_sent = p.get("email_status") in ("sent", "resent")
        status_label = "resent" if was_sent else "sent"
        self.repo.update_participant(
            participant_id,
            {"email_status": status_label, "last_sent_at": now, "last_error": None},
        )
        self.repo.insert_email_log(
            {
                "_id": str(uuid.uuid4()),
                "campaign_id": campaign_id,
                "recipient_type": "participant",
                "recipient_ref": participant_id,
                "recipient_email": p["email"],
                "message_type": "participant_clue_manual",
                "status": status_label,
                "sent_at": now,
                "graph_message_id": "manual-outlook",
                "error_summary": None,
                "created_at": now,
            }
        )
        return {"status": status_label}

    def send_senior_qa_email(self, campaign_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")

        sqa_recipient = self._resolve_senior_qa_recipient(camp)
        if not sqa_recipient["email"]:
            raise HTTPException(
                status_code=400,
                detail="Senior QA recipient email is not configured.",
            )

        sqa = dict(camp.get("senior_qa") or {})
        raw_final = self._decrypt_token(sqa.get("encrypted_token"))
        if not raw_final:
            # Missing or unreadable (e.g. encryption key changed): issue a fresh final link.
            raw_final = self.crypto.generate_token()
            sqa["token_hash"] = self.crypto.hash_token(raw_final)
            sqa["encrypted_token"] = self.crypto.encrypt_secret(raw_final)
            sqa["token_status"] = "active"
            camp = self.repo.update_campaign(camp["_id"], {"senior_qa": sqa})
        if not raw_final:
            raise HTTPException(
                status_code=400,
                detail="Senior QA link token is unavailable. Regenerate the final link first.",
            )

        cfg = CampaignConfig(**(camp.get("config") or {}))
        templates = cfg.templates or default_email_templates()
        subj, html_body, text_body = render_final_email(
            templates,
            name=sqa_recipient["name"],
            link=self._final_url(raw_final),
            campaign_name=camp["name"],
        )

        access_token = self._acquire_token_or_http_error()
        is_resend = sqa.get("email_status") in ("sent", "resent") or self.repo.has_sent_email(
            campaign_id, "senior_qa", campaign_id
        )
        result = self.mailer.send_mail(
            access_token=access_token,
            to_email=sqa_recipient["email"],
            to_name=sqa_recipient["name"],
            subject=subj,
            html_body=html_body,
            text_body=text_body,
        )
        if result.auth_expired:
            self.outlook._mark_needs_reauth(result.error_summary or "Token rejected by Graph.")

        status_label = ("resent" if is_resend else "sent") if result.success else "failed"
        now = utcnow()
        sqa["email_status"] = status_label
        if result.success:
            sqa["last_sent_at"] = now
            sqa["last_error"] = None
        else:
            sqa["last_error"] = result.error_summary
        self.repo.update_campaign(campaign_id, {"senior_qa": sqa})

        self.repo.insert_email_log(
            {
                "_id": str(uuid.uuid4()),
                "campaign_id": campaign_id,
                "recipient_type": "senior_qa",
                "recipient_ref": campaign_id,
                "recipient_email": sqa_recipient["email"],
                "message_type": "senior_qa_final",
                "status": status_label,
                "sent_at": now if result.success else None,
                "graph_message_id": result.graph_message_id,
                "error_summary": result.error_summary,
                "created_at": now,
            }
        )

        if not result.success:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=result.error_summary or "Failed to send Senior QA email.",
            )
        return {
            "success": True,
            "status": status_label,
            "email": sqa_recipient["email"],
            "graph_message_id": result.graph_message_id,
        }

    def _deliver_participant_email(
        self,
        *,
        camp: Dict[str, Any],
        participant: Dict[str, Any],
        templates: Any,
        access_token: str,
        is_resend: bool,
    ) -> Dict[str, Any]:
        raw_token = self._decrypt_token(participant.get("encrypted_token"))
        if not raw_token:
            err = "Participant link token cannot be decrypted; regenerate token."
            self.repo.update_participant(
                participant["_id"],
                {"email_status": "failed", "last_error": err},
            )
            return {
                "participant_id": participant["_id"],
                "name": participant["name"],
                "email": participant["email"],
                "success": False,
                "status": "failed",
                "error_summary": err,
            }

        subj, html_body, text_body = render_participant_email(
            templates,
            name=participant["name"],
            link=self._participant_url(raw_token),
            campaign_name=camp["name"],
            unlock_link=self._current_unlock_link(camp),
        )
        result = self.mailer.send_mail(
            access_token=access_token,
            to_email=participant["email"],
            to_name=participant["name"],
            subject=subj,
            html_body=html_body,
            text_body=text_body,
        )
        if result.auth_expired:
            self.outlook._mark_needs_reauth(result.error_summary or "Token rejected by Graph.")

        status_label = ("resent" if is_resend else "sent") if result.success else "failed"
        now = utcnow()
        self.repo.update_participant(
            participant["_id"],
            {
                "email_status": status_label,
                "last_sent_at": now if result.success else participant.get("last_sent_at"),
                "last_error": None if result.success else result.error_summary,
                # Every new letter mail starts a fresh round: the scratch must be done again.
                **({"completed": False, "completed_at": None} if result.success else {}),
            },
        )
        self.repo.insert_email_log(
            {
                "_id": str(uuid.uuid4()),
                "campaign_id": camp["_id"],
                "recipient_type": "participant",
                "recipient_ref": participant["_id"],
                "recipient_email": participant["email"],
                "message_type": "participant_clue",
                "status": status_label,
                "sent_at": now if result.success else None,
                "graph_message_id": result.graph_message_id,
                "error_summary": result.error_summary,
                "created_at": now,
            }
        )
        return {
            "participant_id": participant["_id"],
            "name": participant["name"],
            "email": participant["email"],
            "success": result.success,
            "status": status_label,
            "graph_message_id": result.graph_message_id,
            "error_summary": result.error_summary,
        }

    def _acquire_token_or_http_error(self) -> str:
        try:
            return self.outlook.get_access_token()
        except OutlookAuthError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

    # --- Public Participant & Senior QA Views ---
    def get_public_participant(self, raw_token: str) -> PublicParticipantResponse:
        participant = self._resolve_valid_participant(raw_token)
        meta = INTERACTION_CATALOG[participant["interaction_type"]]
        return PublicParticipantResponse(
            participant_name=participant["name"],
            letter=participant["letter"],
            interaction_type=participant["interaction_type"],
            interaction_label=meta["label"],
            interaction_description=meta["description"],
            completed=bool(participant.get("completed", False)),
            completed_at=ensure_utc(participant.get("completed_at")),
        )

    def complete_public_participant(self, raw_token: str) -> PublicParticipantResponse:
        participant = self._resolve_valid_participant(raw_token)
        if not participant.get("completed"):
            participant = self.repo.update_participant(
                participant["_id"],
                {"completed": True, "completed_at": utcnow()},
            )
        meta = INTERACTION_CATALOG[participant["interaction_type"]]
        return PublicParticipantResponse(
            participant_name=participant["name"],
            letter=participant["letter"],
            interaction_type=participant["interaction_type"],
            interaction_label=meta["label"],
            interaction_description=meta["description"],
            completed=bool(participant.get("completed", False)),
            completed_at=ensure_utc(participant.get("completed_at")),
        )

    def get_public_final(self, raw_token: str) -> PublicFinalResponse:
        camp = self._resolve_valid_final_campaign(raw_token)
        sqa = camp.get("senior_qa") or {}
        recipient = self._resolve_senior_qa_recipient(camp)
        cfg = CampaignConfig(**(camp.get("config") or {}))
        return PublicFinalResponse(
            recipient_name=recipient["name"],
            title=cfg.final_title,
            message=cfg.final_message,
            revealed=bool(sqa.get("revealed", False)),
            revealed_at=ensure_utc(sqa.get("revealed_at")),
            **self._gift_public(camp),
        )

    def reveal_public_final(self, raw_token: str) -> PublicFinalResponse:
        camp = self._resolve_valid_final_campaign(raw_token)
        sqa = dict(camp.get("senior_qa") or {})
        if not sqa.get("revealed"):
            sqa["revealed"] = True
            sqa["revealed_at"] = utcnow()
            camp = self.repo.update_campaign(camp["_id"], {"senior_qa": sqa})
            sqa = camp.get("senior_qa") or {}
        recipient = self._resolve_senior_qa_recipient(camp)
        cfg = CampaignConfig(**(camp.get("config") or {}))
        return PublicFinalResponse(
            recipient_name=recipient["name"],
            title=cfg.final_title,
            message=cfg.final_message,
            revealed=bool(sqa.get("revealed", False)),
            revealed_at=ensure_utc(sqa.get("revealed_at")),
            **self._gift_public(camp),
        )

    def _resolve_valid_participant(self, raw_token: str) -> Dict[str, Any]:
        if not raw_token or len(raw_token) < 16:
            raise HTTPException(status_code=404, detail="This mystery link is invalid.")
        token_hash = self.crypto.hash_token(raw_token)
        participant = self.repo.get_participant_by_token_hash(token_hash)
        if not participant:
            raise HTTPException(status_code=404, detail="This mystery link is invalid.")
        if participant.get("token_status") == "revoked":
            raise HTTPException(status_code=410, detail="This mystery link has been revoked.")
        expires_at = ensure_utc(participant.get("expires_at"))
        if participant.get("token_status") == "expired" or (
            expires_at is not None and expires_at < utcnow()
        ):
            raise HTTPException(status_code=410, detail="This mystery link has expired.")
        return participant

    # --- Gift card (code + PIN shown on the final screen, steps mailed on request) ---
    def _gift(self, camp: Dict[str, Any]) -> Dict[str, str]:
        g = camp.get("gift") or {}
        return {
            "code": self._decrypt_token(g.get("code_enc")) or "",
            "pin": self._decrypt_token(g.get("pin_enc")) or "",
            "link": g.get("district_link") or "",
        }

    def _gift_public(self, camp: Dict[str, Any]) -> Dict[str, Any]:
        g = self._gift(camp)
        # One-time view: once they confirm they saved it, the code and PIN are never shown again.
        if (camp.get("gift") or {}).get("saved_at"):
            return {"gift_code": None, "gift_pin": None, "has_steps": True, "gift_hidden": True}
        return {"gift_code": g["code"] or None, "gift_pin": g["pin"] or None, "has_steps": True, "gift_hidden": False}

    def send_final_gift_steps(self, raw_token: str) -> Dict[str, Any]:
        camp = self._resolve_valid_final_campaign(raw_token)
        recipient = self._resolve_senior_qa_recipient(camp)
        if not recipient.get("email"):
            raise HTTPException(status_code=400, detail="No email is set for this surprise yet.")
        g = self._gift(camp)
        now_label = utcnow().strftime("%d %b %Y, %H:%M:%S UTC")
        subj, html_body, text_body = render_gift_steps_email(
            name=recipient["name"] if recipient["name"] != "Senior QA" else "",
            district_link=g["link"],
            sent_label=now_label,
        )
        access_token = self._acquire_token_or_http_error()
        result = self.mailer.send_mail(
            access_token=access_token,
            to_email=recipient["email"],
            to_name=recipient["name"],
            subject=subj,
            html_body=html_body,
            text_body=text_body,
        )
        if result.auth_expired:
            self.outlook._mark_needs_reauth(result.error_summary or "Token rejected.")
        now = utcnow()
        self.repo.insert_email_log(
            {
                "_id": str(uuid.uuid4()),
                "campaign_id": camp["_id"],
                "recipient_type": "senior_qa",
                "recipient_ref": None,
                "recipient_email": recipient["email"],
                "message_type": "gift_steps",
                "status": "sent" if result.success else "failed",
                "sent_at": now if result.success else None,
                "graph_message_id": result.graph_message_id,
                "error_summary": result.error_summary,
                "created_at": now,
            }
        )
        if not result.success:
            raise HTTPException(status_code=502, detail="Could not send the mail right now. Please try again.")
        gift = dict(camp.get("gift") or {})
        if not gift.get("saved_at"):
            gift["saved_at"] = now
            self.repo.update_campaign(camp["_id"], {"gift": gift})
        return {"sent": True}

    def preview_final_mails(self, campaign_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        recipient = self._resolve_senior_qa_recipient(camp)
        name = recipient["name"] if recipient["name"] != "Senior QA" else "there"
        raw_final = self._decrypt_token((camp.get("senior_qa") or {}).get("encrypted_token"))
        cfg = CampaignConfig(**(camp.get("config") or {}))
        templates = cfg.templates or default_email_templates()
        f_subj, f_html, f_text = render_final_email(
            templates,
            name=name,
            link=self._final_url(raw_final) if raw_final else "https://example.invalid/final-link",
            campaign_name=camp["name"],
        )
        g = self._gift(camp)
        s_subj, s_html, s_text = render_gift_steps_email(
            name=name, district_link=g["link"], sent_label=utcnow().strftime("%d %b %Y, %H:%M:%S UTC")
        )
        return {
            "to_email": recipient.get("email") or "",
            "final": {"subject": f_subj, "html_body": f_html, "text_body": f_text},
            "steps": {"subject": s_subj, "html_body": s_html, "text_body": s_text},
        }

    def _resolve_valid_final_campaign(self, raw_token: str) -> Dict[str, Any]:
        if not raw_token or len(raw_token) < 16:
            raise HTTPException(status_code=404, detail="This final mystery link is invalid.")
        token_hash = self.crypto.hash_token(raw_token)
        camp = self.repo.get_campaign_by_final_token_hash(token_hash)
        if not camp:
            raise HTTPException(status_code=404, detail="This final mystery link is invalid.")
        sqa = camp.get("senior_qa") or {}
        if sqa.get("token_status") == "revoked":
            raise HTTPException(status_code=410, detail="This final mystery link has been revoked.")
        expires_at = ensure_utc(sqa.get("expires_at"))
        if sqa.get("token_status") == "expired" or (
            expires_at is not None and expires_at < utcnow()
        ):
            raise HTTPException(status_code=410, detail="This final mystery link has expired.")
        return camp

    # --- Unlock link (team types the word, then the name of the one) ---
    def _current_unlock_link(self, camp: Dict[str, Any]) -> str:
        camp = self._ensure_unlock(camp)
        raw = self._decrypt_token((camp.get("unlock") or {}).get("encrypted_token"))
        return self._unlock_url(raw) if raw else ""

    def _unlock_url(self, raw_token: str) -> str:
        base = self.settings.frontend_base_url.strip().rstrip("/")
        return f"{base}/unlock/{raw_token}"

    def _ensure_unlock(self, camp: Dict[str, Any], regenerate: bool = False) -> Dict[str, Any]:
        unlock = dict(camp.get("unlock") or {})
        unreadable = bool(unlock.get("encrypted_token")) and not self._decrypt_token(
            unlock.get("encrypted_token")
        )
        if regenerate or unreadable or not unlock.get("encrypted_token"):
            raw = self.crypto.generate_token()
            unlock["token_hash"] = self.crypto.hash_token(raw)
            unlock["encrypted_token"] = self.crypto.encrypt_secret(raw)
            unlock.setdefault("answer_name", None)
            unlock["final_sent_at"] = None
            unlock["last_error"] = None
            camp = self.repo.update_campaign(camp["_id"], {"unlock": unlock})
        return camp

    def _secret_word(self) -> str:
        return "".join(ALLOWED_LETTERS)

    @staticmethod
    def _norm(value: str) -> str:
        return "".join(ch for ch in (value or "").upper() if ch.isalnum())

    def _accepted_names(self, camp: Dict[str, Any]) -> List[str]:
        unlock = camp.get("unlock") or {}
        names: List[str] = []
        if unlock.get("answer_name"):
            names.append(unlock["answer_name"])
        full = self._resolve_senior_qa_recipient(camp)["name"] or ""
        if full and full.strip().lower() != "senior qa":
            names.append(full)
            names.append(full.split()[0])
        return [n for n in (self._norm(x) for x in names) if n]

    def get_unlock_admin(self, campaign_id: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        camp = self._ensure_unlock(camp)
        unlock = camp.get("unlock") or {}
        raw = self._decrypt_token(unlock.get("encrypted_token"))
        participants = self.repo.list_participants(campaign_id)
        target = self._resolve_senior_qa_recipient(camp)
        return {
            "target_name": target["name"] if target["name"] != "Senior QA" else "",
            "target_email": target["email"] or "",
            "link": self._unlock_url(raw) if raw else None,
            "answer_name": unlock.get("answer_name"),
            "accepts": len(self._accepted_names(camp)) > 0,
            "final_sent_at": ensure_utc(unlock.get("final_sent_at")),
            "last_error": unlock.get("last_error"),
            "proof_options": list(PROOF_OPTIONS),
            "broadcast_kinds": BROADCAST_KINDS,
            "recipient_count": len(participants),
            "templates": self._broadcast_templates(camp),
            "gift_code": self._gift(camp)["code"],
            "gift_pin": self._gift(camp)["pin"],
            "district_link": self._gift(camp)["link"],
            "gift_saved_at": ensure_utc((camp.get("gift") or {}).get("saved_at")),
        }

    def _broadcast_templates(self, camp: Dict[str, Any]) -> Dict[str, Any]:
        saved = camp.get("broadcast_templates") or {}
        out = {}
        for kind in BROADCAST_KINDS:
            d_subj, d_body = default_broadcast_text(kind)
            custom = saved.get(kind) or {}
            out[kind] = {
                "subject": custom.get("subject") or d_subj,
                "body": custom.get("body") or d_body,
                "is_custom": bool(custom),
            }
        return out

    def save_broadcast_template(
        self, campaign_id: str, kind: str, subject: Optional[str], body: Optional[str]
    ) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        saved = dict(camp.get("broadcast_templates") or {})
        if subject is None and body is None:
            saved.pop(kind, None)
        else:
            try:
                render_broadcast(
                    kind, name="Team", count=3, proof=PROOF_OPTIONS[0], link="https://example.test/x",
                    subject_override=subject, body_override=body,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            saved[kind] = {"subject": (subject or "").strip(), "body": (body or "").strip()}
        self.repo.update_campaign(campaign_id, {"broadcast_templates": saved})
        return self.get_unlock_admin(campaign_id)

    def update_unlock_settings(
        self,
        campaign_id: str,
        *,
        answer_name: Optional[str],
        regenerate: bool,
        target_name: Optional[str] = None,
        target_email: Optional[str] = None,
        gift_code: Optional[str] = None,
        gift_pin: Optional[str] = None,
        district_link: Optional[str] = None,
    ) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        camp = self._ensure_unlock(camp, regenerate=regenerate)
        if gift_code is not None or gift_pin is not None or district_link is not None:
            gift = dict(camp.get("gift") or {})
            if gift_code is not None or gift_pin is not None:
                gift["saved_at"] = None  # new code/PIN: they can be viewed once again
            if gift_code is not None:
                code = gift_code.strip()
                gift["code_enc"] = self.crypto.encrypt_secret(code) if code else None
            if gift_pin is not None:
                pin = gift_pin.strip()
                gift["pin_enc"] = self.crypto.encrypt_secret(pin) if pin else None
            if district_link is not None:
                link = district_link.strip()
                if link and not link.lower().startswith(("http://", "https://")):
                    raise HTTPException(status_code=400, detail="The District link must start with https://")
                gift["district_link"] = link or None
            camp = self.repo.update_campaign(campaign_id, {"gift": gift})
        if target_name is not None or target_email is not None:
            sqa = dict(camp.get("senior_qa") or {})
            sqa["mode"] = "separate"
            sqa["linked_participant_id"] = None
            if target_name is not None and target_name.strip():
                sqa["name"] = target_name.strip()
            if target_email is not None:
                sqa["email"] = str(target_email).strip().lower()
            camp = self.repo.update_campaign(campaign_id, {"senior_qa": sqa})
        if answer_name is not None:
            unlock = dict(camp.get("unlock") or {})
            unlock["answer_name"] = answer_name.strip() or None
            self.repo.update_campaign(campaign_id, {"unlock": unlock})
        return self.get_unlock_admin(campaign_id)

    def _render_broadcast_for(
        self, camp: Dict[str, Any], kind: str, proof: str, name: str, count: int
    ) -> tuple:
        link = ""
        if kind == "unlock":
            camp = self._ensure_unlock(camp)
            raw = self._decrypt_token((camp.get("unlock") or {}).get("encrypted_token"))
            link = self._unlock_url(raw) if raw else ""
        try:
            custom = (camp.get("broadcast_templates") or {}).get(kind) or {}
            return render_broadcast(
                kind,
                name=name,
                count=count,
                proof=proof or PROOF_OPTIONS[0],
                link=link,
                subject_override=custom.get("subject"),
                body_override=custom.get("body"),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    def preview_broadcast(self, campaign_id: str, kind: str, proof: str) -> Dict[str, Any]:
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        participants = self.repo.list_participants(campaign_id)
        sample = participants[0]["name"] if participants else "Colleague"
        subj, html_body, text_body = self._render_broadcast_for(
            camp, kind, proof, sample, len(participants)
        )
        return {
            "subject": subj,
            "html_body": html_body,
            "text_body": text_body,
            "recipients": [{"name": p["name"], "email": p["email"]} for p in participants],
        }

    def send_broadcast(
        self, campaign_id: str, kind: str, proof: str, *, confirm_send: bool
    ) -> Dict[str, Any]:
        if not confirm_send:
            raise HTTPException(status_code=400, detail="Confirmation required before sending.")
        camp = self.repo.get_campaign(campaign_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        participants = self.repo.list_participants(campaign_id)
        if not participants:
            raise HTTPException(status_code=400, detail="No participants to send to.")
        access_token = self._acquire_token_or_http_error()
        results = []
        for p in participants:
            subj, html_body, text_body = self._render_broadcast_for(
                camp, kind, proof, p["name"], len(participants)
            )
            result = self.mailer.send_mail(
                access_token=access_token,
                to_email=p["email"],
                to_name=p["name"],
                subject=subj,
                html_body=html_body,
                text_body=text_body,
            )
            if result.auth_expired:
                self.outlook._mark_needs_reauth(result.error_summary or "Token rejected by Graph.")
            now = utcnow()
            self.repo.insert_email_log(
                {
                    "_id": str(uuid.uuid4()),
                    "campaign_id": campaign_id,
                    "recipient_type": "participant",
                    "recipient_ref": p["_id"],
                    "recipient_email": p["email"],
                    "message_type": f"broadcast_{kind}",
                    "status": "sent" if result.success else "failed",
                    "sent_at": now if result.success else None,
                    "graph_message_id": result.graph_message_id,
                    "error_summary": result.error_summary,
                    "created_at": now,
                }
            )
            results.append(
                {
                    "name": p["name"],
                    "email": p["email"],
                    "success": result.success,
                    "error_summary": result.error_summary,
                }
            )
        return {
            "kind": kind,
            "sent": sum(1 for r in results if r["success"]),
            "failed": sum(1 for r in results if not r["success"]),
            "results": results,
        }

    def _resolve_unlock_campaign(self, raw_token: str) -> Dict[str, Any]:
        if not raw_token or len(raw_token) < 16:
            raise HTTPException(status_code=404, detail="This link is invalid.")
        camp = self.repo.campaigns.find_one({"unlock.token_hash": self.crypto.hash_token(raw_token)})
        if not camp:
            raise HTTPException(status_code=404, detail="This link is invalid.")
        return camp

    def _one_name(self, camp: Dict[str, Any]) -> str:
        name = self._resolve_senior_qa_recipient(camp)["name"] or ""
        if not name.strip() or name.strip().lower() == "senior qa":
            name = (camp.get("unlock") or {}).get("answer_name") or ""
        name = name.strip().split()[0] if name.strip() else "the one"
        return name[:1].upper() + name[1:]

    def get_public_unlock(self, raw_token: str) -> PublicUnlockResponse:
        camp = self._resolve_unlock_campaign(raw_token)
        if (camp.get("unlock") or {}).get("final_sent_at"):
            return PublicUnlockResponse(
                stage="done",
                message=f"The final link has already been sent to {self._one_name(camp)}. "
                f"Call {self._one_name(camp)} and tell him to check Inbox and Junk / Spam.",
            )
        return PublicUnlockResponse(stage="word")

    def submit_unlock_word(self, raw_token: str, word: str) -> PublicUnlockResponse:
        camp = self._resolve_unlock_campaign(raw_token)
        if (camp.get("unlock") or {}).get("final_sent_at"):
            return self.get_public_unlock(raw_token)
        if self._norm(word) != self._secret_word():
            return PublicUnlockResponse(
                stage="word", ok=False, message="That is not the word. Check your letters together."
            )
        return PublicUnlockResponse(stage="name")

    def submit_unlock_name(self, raw_token: str, word: str, name: str) -> PublicUnlockResponse:
        camp = self._resolve_unlock_campaign(raw_token)
        unlock = dict(camp.get("unlock") or {})
        if unlock.get("final_sent_at"):
            return self.get_public_unlock(raw_token)
        if self._norm(word) != self._secret_word():
            return PublicUnlockResponse(stage="word", ok=False, message="Type the word again.")
        accepted = self._accepted_names(camp)
        if not accepted:
            return PublicUnlockResponse(
                stage="name", ok=False, message="The organiser has not set up the final step yet."
            )
        if self._norm(name) not in accepted:
            return PublicUnlockResponse(
                stage="name", ok=False, message="That is not the one. Think again, together."
            )
        try:
            self.send_senior_qa_email(camp["_id"])
        except HTTPException as exc:
            unlock["last_error"] = str(exc.detail)
            self.repo.update_campaign(camp["_id"], {"unlock": unlock})
            return PublicUnlockResponse(
                stage="name",
                ok=False,
                message="Correct! But the mail could not be sent right now. Tell the organiser.",
            )
        unlock["final_sent_at"] = utcnow()
        unlock["last_error"] = None
        self.repo.update_campaign(camp["_id"], {"unlock": unlock})
        return PublicUnlockResponse(
            stage="done",
            message=f"Correct! The final link has been sent to {self._one_name(camp)}. "
            f"Call {self._one_name(camp)} and tell him to check Inbox and Junk / Spam.",
        )

    # --- Serialization Helpers ---
    def _resolve_senior_qa_recipient(self, camp: Dict[str, Any]) -> Dict[str, Optional[str]]:
        sqa = camp.get("senior_qa") or {}
        if sqa.get("mode") == "participant" and sqa.get("linked_participant_id"):
            linked = self.repo.get_participant(sqa["linked_participant_id"])
            if linked:
                return {"name": linked["name"], "email": linked["email"]}
        return {
            "name": sqa.get("name") or "Senior QA",
            "email": sqa.get("email"),
        }

    def _compute_readiness(
        self, camp: Dict[str, Any], participants: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        assigned_letters = [p["letter"] for p in participants]
        missing_letters = [l for l in ALLOWED_LETTERS if l not in assigned_letters]
        duplicate_letters = sorted(
            {l for l in assigned_letters if assigned_letters.count(l) > 1}
        )
        sqa_recipient = self._resolve_senior_qa_recipient(camp)
        participants_complete = (
            len(participants) == len(ALLOWED_LETTERS)
            and not missing_letters
            and not duplicate_letters
        )
        return {
            "participant_count": len(participants),
            "missing_letters": missing_letters,
            "duplicate_letters": duplicate_letters,
            "participants_complete": participants_complete,
            "senior_qa_configured": bool(sqa_recipient.get("email")),
            "letter_a_participant_id": next(
                (p["_id"] for p in participants if p["letter"] == "A"), None
            ),
        }

    def _serialize_campaign_summary(
        self, camp: Dict[str, Any], *, include_config: bool = False
    ) -> Dict[str, Any]:
        data: Dict[str, Any] = {
            "id": camp["_id"],
            "name": camp["name"],
            "status": camp["status"],
            "is_test_mode": bool(camp.get("is_test_mode", False)),
            "senior_qa": self._serialize_senior_qa_admin(camp),
            "created_at": ensure_utc(camp.get("created_at")),
            "updated_at": ensure_utc(camp.get("updated_at")),
        }
        if include_config:
            cfg = CampaignConfig(**(camp.get("config") or {}))
            if cfg.templates is None:
                cfg.templates = default_email_templates()
            data["config"] = cfg.model_dump()
        return data

    def _serialize_senior_qa_admin(self, camp: Dict[str, Any]) -> Dict[str, Any]:
        sqa = camp.get("senior_qa") or {}
        recipient = self._resolve_senior_qa_recipient(camp)
        raw_token = self._decrypt_token(sqa.get("encrypted_token"))
        return {
            "mode": sqa.get("mode", "separate"),
            "linked_participant_id": sqa.get("linked_participant_id"),
            "name": recipient["name"],
            "email": recipient["email"],
            "final_url": self._final_url(raw_token) if raw_token else None,
            "token_status": sqa.get("token_status", "active"),
            "expires_at": ensure_utc(sqa.get("expires_at")),
            "revealed": bool(sqa.get("revealed", False)),
            "revealed_at": ensure_utc(sqa.get("revealed_at")),
            "email_status": sqa.get("email_status", "draft"),
            "last_sent_at": ensure_utc(sqa.get("last_sent_at")),
            "last_error": sqa.get("last_error"),
        }

    def _serialize_participant_admin(self, p: Dict[str, Any]) -> Dict[str, Any]:
        raw_token = self._decrypt_token(p.get("encrypted_token"))
        return {
            "id": p["_id"],
            "campaign_id": p["campaign_id"],
            "name": p["name"],
            "email": p["email"],
            "letter": p["letter"],
            "interaction_type": p["interaction_type"],
            "link_url": self._participant_url(raw_token) if raw_token else None,
            "token_status": p.get("token_status", "active"),
            "expires_at": ensure_utc(p.get("expires_at")),
            "completed": bool(p.get("completed", False)),
            "completed_at": ensure_utc(p.get("completed_at")),
            "email_status": p.get("email_status", "draft"),
            "last_sent_at": ensure_utc(p.get("last_sent_at")),
            "last_error": p.get("last_error"),
            "created_at": ensure_utc(p.get("created_at")),
            "updated_at": ensure_utc(p.get("updated_at")),
        }

    @staticmethod
    def _serialize_email_log(log: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "id": log["_id"],
            "campaign_id": log["campaign_id"],
            "recipient_type": log["recipient_type"],
            "recipient_ref": log.get("recipient_ref"),
            "recipient_email": log["recipient_email"],
            "message_type": log["message_type"],
            "status": log["status"],
            "sent_at": ensure_utc(log.get("sent_at")),
            "graph_message_id": log.get("graph_message_id"),
            "error_summary": log.get("error_summary"),
            "created_at": ensure_utc(log.get("created_at")),
        }
