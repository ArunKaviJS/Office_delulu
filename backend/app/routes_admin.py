"""Protected Admin routes and Microsoft OAuth callback."""

from __future__ import annotations

from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app.auth_admin import AdminAuthManager
from app.models import (
    ALLOWED_LETTERS,
    DEFAULT_LETTER_INTERACTIONS,
    INTERACTION_CATALOG,
    AdminLoginRequest,
    BroadcastRequest,
    BroadcastTemplateRequest,
    UnlockSettingsRequest,
    CampaignCreateRequest,
    CampaignUpdateRequest,
    ParticipantUpsertRequest,
    SendCampaignRequest,
    TestSendRequest,
    TokenControlRequest,
)
from app.outlook_oauth import OutlookAuthError, OutlookOAuthService
from app.rate_limit import limit_requests
from app.services import SecretSantaService

router = APIRouter(tags=["admin"])


def get_auth(request: Request) -> AdminAuthManager:
    return request.app.state.admin_auth


def get_service(request: Request) -> SecretSantaService:
    return request.app.state.service


def get_outlook(request: Request) -> OutlookOAuthService:
    return request.app.state.outlook


def require_admin_read(request: Request, auth: AdminAuthManager = Depends(get_auth)):
    return auth.require_admin(request, check_csrf=False)


def require_admin_write(request: Request, auth: AdminAuthManager = Depends(get_auth)):
    return auth.require_admin(request, check_csrf=True)


class SwapLettersRequest(BaseModel):
    participant_a_id: str
    participant_b_id: str


# --- Admin Auth ---
@router.post(
    "/api/admin/auth/login",
    dependencies=[Depends(limit_requests("admin_login", 10, 300))],
)
def admin_login(
    req: AdminLoginRequest,
    response: Response,
    auth: AdminAuthManager = Depends(get_auth),
):
    return auth.login(req.username, req.password, response)


@router.post("/api/admin/auth/logout")
def admin_logout(
    request: Request,
    response: Response,
    auth: AdminAuthManager = Depends(get_auth),
):
    auth.logout(request, response)
    return {"logged_out": True}


@router.get("/api/admin/auth/me")
def admin_me(request: Request, auth: AdminAuthManager = Depends(get_auth)):
    csrf_token = auth.issue_fresh_csrf(request)
    session = auth.require_admin(request, check_csrf=False)
    return {
        "authenticated": True,
        "username": session["username"],
        "csrf_token": csrf_token,
    }


@router.get("/api/admin/metadata")
def admin_metadata(_admin=Depends(require_admin_read)):
    return {
        "letters": list(ALLOWED_LETTERS),
        "interactions": INTERACTION_CATALOG,
        "default_letter_interactions": DEFAULT_LETTER_INTERACTIONS,
    }


# --- Microsoft Outlook OAuth ---
@router.get("/api/admin/outlook/status")
def outlook_status(
    _admin=Depends(require_admin_read),
    outlook: OutlookOAuthService = Depends(get_outlook),
):
    return outlook.get_status()


@router.post("/api/admin/outlook/connect")
def outlook_connect(
    _admin=Depends(require_admin_write),
    outlook: OutlookOAuthService = Depends(get_outlook),
):
    try:
        auth_url = outlook.start_auth_flow()
        return {"auth_url": auth_url}
    except OutlookAuthError as exc:
        from fastapi import HTTPException

        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/admin/outlook/disconnect")
def outlook_disconnect(
    _admin=Depends(require_admin_write),
    outlook: OutlookOAuthService = Depends(get_outlook),
):
    outlook.disconnect()
    return {"disconnected": True}


@router.get("/api/auth/microsoft/callback")
def microsoft_oauth_callback(
    request: Request,
    outlook: OutlookOAuthService = Depends(get_outlook),
):
    """Backend OAuth redirect URI; validates state and redirects back to /admin."""
    frontend_admin = f"{request.app.state.settings.frontend_base_url.strip().rstrip('/')}/admin"
    params = dict(request.query_params)
    try:
        outlook.complete_auth_flow(params)
        return RedirectResponse(url=f"{frontend_admin}?outlook=connected", status_code=302)
    except OutlookAuthError as exc:
        reason = quote_plus(str(exc)[:180])
        return RedirectResponse(
            url=f"{frontend_admin}?outlook=error&reason={reason}", status_code=302
        )


# --- Campaigns ---
@router.get("/api/admin/campaigns")
def list_campaigns(
    _admin=Depends(require_admin_read),
    service: SecretSantaService = Depends(get_service),
):
    return {"campaigns": service.list_campaigns()}


@router.post("/api/admin/campaigns")
def create_campaign(
    req: CampaignCreateRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.create_campaign(req)


@router.get("/api/admin/campaigns/{campaign_id}")
def get_campaign(
    campaign_id: str,
    _admin=Depends(require_admin_read),
    service: SecretSantaService = Depends(get_service),
):
    return service.get_campaign_detail(campaign_id)


@router.patch("/api/admin/campaigns/{campaign_id}")
def update_campaign(
    campaign_id: str,
    req: CampaignUpdateRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.update_campaign(campaign_id, req)


@router.post("/api/admin/test-data/reset")
def reset_test_campaigns(
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.reset_test_campaigns()


# --- Participants ---
@router.post("/api/admin/campaigns/{campaign_id}/participants")
def add_participant(
    campaign_id: str,
    req: ParticipantUpsertRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.add_participant(campaign_id, req)


@router.put("/api/admin/campaigns/{campaign_id}/participants/{participant_id}")
def update_participant(
    campaign_id: str,
    participant_id: str,
    req: ParticipantUpsertRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.update_participant(campaign_id, participant_id, req)


@router.post("/api/admin/campaigns/{campaign_id}/participants/swap")
def swap_participant_letters(
    campaign_id: str,
    req: SwapLettersRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.swap_participant_letters(
        campaign_id, req.participant_a_id, req.participant_b_id
    )


@router.delete("/api/admin/campaigns/{campaign_id}/participants/{participant_id}")
def delete_participant(
    campaign_id: str,
    participant_id: str,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.delete_participant(campaign_id, participant_id)


# --- Token Controls ---
@router.patch("/api/admin/campaigns/{campaign_id}/participants/{participant_id}/token")
def update_participant_token(
    campaign_id: str,
    participant_id: str,
    req: TokenControlRequest,
    regenerate: bool = False,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.update_participant_token(
        campaign_id, participant_id, req, regenerate=regenerate
    )


@router.post("/api/admin/campaigns/{campaign_id}/links/renew")
def renew_all_links(
    campaign_id: str,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.renew_all_links(campaign_id)


@router.patch("/api/admin/campaigns/{campaign_id}/senior-qa/token")
def update_senior_qa_token(
    campaign_id: str,
    req: TokenControlRequest,
    regenerate: bool = False,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.update_senior_qa_token(campaign_id, req, regenerate=regenerate)


# --- Email Previews & Sending ---
@router.get("/api/admin/campaigns/{campaign_id}/previews")
def preview_campaign_emails(
    campaign_id: str,
    _admin=Depends(require_admin_read),
    service: SecretSantaService = Depends(get_service),
):
    return service.preview_emails(campaign_id)


@router.post(
    "/api/admin/campaigns/{campaign_id}/test-send",
    dependencies=[Depends(limit_requests("admin_test_send", 15, 300))],
)
def send_test_email(
    campaign_id: str,
    req: TestSendRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.send_test_email(
        campaign_id,
        recipient_email=str(req.recipient_email),
        recipient_name=req.recipient_name,
        kind=req.kind,
    )


@router.post(
    "/api/admin/campaigns/{campaign_id}/send",
    dependencies=[Depends(limit_requests("admin_campaign_send", 5, 300))],
)
def send_campaign_participants(
    campaign_id: str,
    req: SendCampaignRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.send_campaign_participants(
        campaign_id, confirm_send=req.confirm_send, force_resend=req.force_resend
    )


@router.post(
    "/api/admin/campaigns/{campaign_id}/participants/{participant_id}/send",
    dependencies=[Depends(limit_requests("admin_single_send", 20, 300))],
)
def send_single_participant(
    campaign_id: str,
    participant_id: str,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.send_single_participant(campaign_id, participant_id)


@router.post("/api/admin/campaigns/{campaign_id}/participants/{participant_id}/mark-sent")
def mark_participant_manual_sent(
    campaign_id: str,
    participant_id: str,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.mark_manual_sent(campaign_id, participant_id=participant_id)


@router.post("/api/admin/campaigns/{campaign_id}/senior-qa/mark-sent")
def mark_senior_qa_manual_sent(
    campaign_id: str,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.mark_manual_sent(campaign_id, is_senior_qa=True)


@router.post(
    "/api/admin/campaigns/{campaign_id}/senior-qa/send",
    dependencies=[Depends(limit_requests("admin_final_send", 10, 300))],
)
def send_senior_qa_email(
    campaign_id: str,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.send_senior_qa_email(campaign_id)


@router.get("/api/admin/campaigns/{campaign_id}/unlock")
def get_unlock_settings(
    campaign_id: str,
    _admin=Depends(require_admin_read),
    service: SecretSantaService = Depends(get_service),
):
    return service.get_unlock_admin(campaign_id)


@router.get("/api/admin/campaigns/{campaign_id}/final-mails/preview")
def preview_final_mails(
    campaign_id: str,
    _admin=Depends(require_admin_read),
    service: SecretSantaService = Depends(get_service),
):
    return service.preview_final_mails(campaign_id)


@router.patch("/api/admin/campaigns/{campaign_id}/unlock")
def update_unlock_settings(
    campaign_id: str,
    req: UnlockSettingsRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.update_unlock_settings(
        campaign_id,
        answer_name=req.answer_name,
        regenerate=req.regenerate,
        target_name=req.target_name,
        target_email=str(req.target_email) if req.target_email else None,
        gift_code=req.gift_code,
        gift_pin=req.gift_pin,
        district_link=req.district_link,
    )


@router.post("/api/admin/campaigns/{campaign_id}/broadcast/preview")
def preview_broadcast(
    campaign_id: str,
    req: BroadcastRequest,
    _admin=Depends(require_admin_read),
    service: SecretSantaService = Depends(get_service),
):
    return service.preview_broadcast(campaign_id, req.kind, req.proof)


@router.post(
    "/api/admin/campaigns/{campaign_id}/broadcast/send",
    dependencies=[Depends(limit_requests("admin_broadcast_send", 10, 300))],
)
def send_broadcast(
    campaign_id: str,
    req: BroadcastRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.send_broadcast(campaign_id, req.kind, req.proof, confirm_send=req.confirm_send)


@router.put("/api/admin/campaigns/{campaign_id}/broadcast/template")
def save_broadcast_template(
    campaign_id: str,
    req: BroadcastTemplateRequest,
    _admin=Depends(require_admin_write),
    service: SecretSantaService = Depends(get_service),
):
    return service.save_broadcast_template(campaign_id, req.kind, req.subject, req.body)
