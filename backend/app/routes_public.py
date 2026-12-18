"""Public routes for health checks, participant clues, and Senior QA final mystery."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from app.models import (
    PublicFinalResponse,
    PublicParticipantResponse,
    PublicUnlockResponse,
    UnlockNameRequest,
    UnlockWordRequest,
)
from app.rate_limit import limit_requests
from app.services import SecretSantaService

router = APIRouter(prefix="/api", tags=["public"])


def get_service(request: Request) -> SecretSantaService:
    return request.app.state.service


@router.get("/health")
def health_check(request: Request):
    """Health check verifying database connectivity without exposing secrets."""
    db_ok = True
    try:
        request.app.state.repo.db.command("ping")
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unavailable",
    }


@router.get(
    "/p/{token}",
    response_model=PublicParticipantResponse,
    dependencies=[Depends(limit_requests("public_participant", 60, 60))],
)
def get_participant_clue(token: str, service: SecretSantaService = Depends(get_service)):
    return service.get_public_participant(token)


@router.post(
    "/p/{token}/complete",
    response_model=PublicParticipantResponse,
    dependencies=[Depends(limit_requests("public_participant_complete", 30, 60))],
)
def complete_participant_clue(token: str, service: SecretSantaService = Depends(get_service)):
    return service.complete_public_participant(token)


@router.get(
    "/final/{token}",
    response_model=PublicFinalResponse,
    dependencies=[Depends(limit_requests("public_final", 60, 60))],
)
def get_final_experience(token: str, service: SecretSantaService = Depends(get_service)):
    return service.get_public_final(token)


@router.post(
    "/final/{token}/reveal",
    response_model=PublicFinalResponse,
    dependencies=[Depends(limit_requests("public_final_reveal", 30, 60))],
)
def reveal_final_experience(token: str, service: SecretSantaService = Depends(get_service)):
    return service.reveal_public_final(token)


@router.post(
    "/final/{token}/steps",
    dependencies=[Depends(limit_requests("public_final_steps", 5, 300))],
)
def send_final_steps(token: str, service: SecretSantaService = Depends(get_service)):
    return service.send_final_gift_steps(token)


@router.get(
    "/unlock/{token}",
    response_model=PublicUnlockResponse,
    dependencies=[Depends(limit_requests("public_unlock", 60, 60))],
)
def get_unlock(token: str, service: SecretSantaService = Depends(get_service)):
    return service.get_public_unlock(token)


@router.post(
    "/unlock/{token}/word",
    response_model=PublicUnlockResponse,
    dependencies=[Depends(limit_requests("public_unlock_word", 20, 60))],
)
def unlock_word(token: str, req: UnlockWordRequest, service: SecretSantaService = Depends(get_service)):
    return service.submit_unlock_word(token, req.word)


@router.post(
    "/unlock/{token}/name",
    response_model=PublicUnlockResponse,
    dependencies=[Depends(limit_requests("public_unlock_name", 15, 60))],
)
def unlock_name(token: str, req: UnlockNameRequest, service: SecretSantaService = Depends(get_service)):
    return service.submit_unlock_name(token, req.word, req.name)
