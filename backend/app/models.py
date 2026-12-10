"""Pydantic models and domain constants for the Secret Santa mystery."""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

ALLOWED_LETTERS: tuple[str, ...] = ("S", "E", "N", "I", "O", "R", "Q", "A")

InteractionType = Literal[
    "scratch_card",
    "envelope",
    "hidden_scene",
    "constellation",
    "wheel",
    "decrypt_doc",
    "gift_box",
    "golden_door",
]

INTERACTION_CATALOG: Dict[str, Dict[str, str]] = {
    "scratch_card": {
        "label": "Scratch-to-Reveal Christmas Card",
        "description": "Scratch away the golden frost to uncover your festive clue.",
    },
    "envelope": {
        "label": "Open a Christmas Envelope",
        "description": "Break the crimson wax seal and unfold the North Pole dispatch.",
    },
    "hidden_scene": {
        "label": "Find a Hidden Letter in a Festive Scene",
        "description": "Search the cozy midnight parlor for the glowing hidden emblem.",
    },
    "constellation": {
        "label": "Connect Glowing Christmas Stars",
        "description": "Link the winter stars in order to illuminate your assigned letter.",
    },
    "wheel": {
        "label": "Spin a Christmas Wheel",
        "description": "Give the ornate solstice wheel a spin to reveal your letter.",
    },
    "decrypt_doc": {
        "label": "Decrypt a Classified Christmas Dossier",
        "description": "Run the North Pole cipher scan to decode the redacted file.",
    },
    "gift_box": {
        "label": "Open a Magical Gift Box",
        "description": "Untie the ribbon and open the glowing parcel to see what waits inside.",
    },
    "golden_door": {
        "label": "Unlock a Golden Christmas Door",
        "description": "Turn the golden key to unlatch the midnight vault door.",
    },
}

DEFAULT_LETTER_INTERACTIONS: Dict[str, InteractionType] = {
    "S": "scratch_card",
    "E": "envelope",
    "N": "hidden_scene",
    "I": "constellation",
    "O": "wheel",
    "R": "decrypt_doc",
    "Q": "gift_box",
    "A": "golden_door",
}

CampaignStatus = Literal["draft", "ready", "sending", "sent", "archived"]
TokenStatus = Literal["active", "revoked", "expired"]
EmailSendStatus = Literal["draft", "queued", "sent", "failed", "resent"]


class EmailTemplateConfig(BaseModel):
    participant_subject: str = Field(min_length=3, max_length=160)
    participant_body_html: str = Field(min_length=10, max_length=8000)
    participant_body_text: str = Field(min_length=10, max_length=4000)
    final_subject: str = Field(min_length=3, max_length=160)
    final_body_html: str = Field(min_length=10, max_length=8000)
    final_body_text: str = Field(min_length=10, max_length=4000)


class CampaignConfig(BaseModel):
    final_title: str = Field(
        default="The Final Christmas Mystery", min_length=3, max_length=140
    )
    final_message: str = Field(
        default=(
            "Congratulations! You've solved the Christmas mystery. "
            "But your surprise isn't on this screen. Something special is hidden "
            "somewhere inside this office. Find it together. Your final mission starts now!"
        ),
        min_length=10,
        max_length=1000,
    )
    # Offline-only reminder note for organizers; NEVER sent to participants or final page.
    offline_location_placeholder: str = Field(
        default="Undecided offline (managed outside the web app)",
        max_length=200,
    )
    templates: Optional[EmailTemplateConfig] = None


class SeniorQAConfig(BaseModel):
    mode: Literal["separate", "participant"] = "separate"
    linked_participant_id: Optional[str] = None
    name: str = Field(default="Senior QA", min_length=1, max_length=100)
    email: Optional[EmailStr] = None
    token_status: TokenStatus = "active"
    expires_at: Optional[datetime] = None


class CampaignCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    is_test_mode: bool = False


class CampaignUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    status: Optional[CampaignStatus] = None
    config: Optional[CampaignConfig] = None
    senior_qa: Optional[SeniorQAConfig] = None


class ParticipantUpsertRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    letter: str = Field(min_length=1, max_length=1)
    interaction_type: InteractionType
    expires_at: Optional[datetime] = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be empty.")
        return cleaned

    @field_validator("letter")
    @classmethod
    def validate_letter(cls, v: str) -> str:
        upper = v.strip().upper()
        if upper not in ALLOWED_LETTERS:
            raise ValueError(f"Letter must be one of {', '.join(ALLOWED_LETTERS)}.")
        return upper


class TokenControlRequest(BaseModel):
    token_status: Optional[TokenStatus] = None
    expires_at: Optional[datetime] = None
    clear_expiry: bool = False


class AdminLoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class SendCampaignRequest(BaseModel):
    confirm_send: bool = False


class TestSendRequest(BaseModel):
    recipient_email: EmailStr
    recipient_name: str = Field(default="Test Colleague", min_length=1, max_length=100)
    kind: Literal["participant", "senior_qa"] = "participant"


class PublicParticipantResponse(BaseModel):
    participant_name: str
    letter: str
    interaction_type: InteractionType
    interaction_label: str
    interaction_description: str
    completed: bool
    completed_at: Optional[datetime] = None
    instruction: str = "Keep this letter safe. Bring it when the group gathers."


class PublicFinalResponse(BaseModel):
    recipient_name: str
    title: str
    message: str
    revealed: bool
    revealed_at: Optional[datetime] = None
