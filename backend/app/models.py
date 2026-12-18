"""Pydantic models and domain constants for the Secret Santa mystery."""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

ALLOWED_LETTERS: tuple[str, ...] = ("S", "E", "N", "I", "O", "R", "Q", "A")

InteractionType = Literal[
    "fullscreen_scratch",
    "scratch_card",
    "envelope",
    "hidden_scene",
    "constellation",
    "wheel",
    "decrypt_doc",
    "gift_box",
    "golden_door",
    "retro_terminal",
    "pixel_snake",
    "ice_breaker",
    "jingle_memory",
]

INTERACTION_CATALOG: Dict[str, Dict[str, str]] = {
    "fullscreen_scratch": {
        "label": "Scratch the Whole Screen",
        "description": "Your letter is hidden somewhere on this screen. Scratch everywhere to find it.",
    },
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
    # --- Retro arcade collection -------------------------------------------
    "retro_terminal": {
        "label": "Hack the North Pole Mainframe (Retro Terminal)",
        "description": "Explore a 1985 green-screen terminal and decrypt the file holding your clue.",
    },
    "pixel_snake": {
        "label": "Reindeer Sleigh Run (8-bit Arcade)",
        "description": "Steer the sleigh team to collect ornaments and light up a hidden pixel letter.",
    },
    "ice_breaker": {
        "label": "Ice Wall Breaker (8-bit Arcade)",
        "description": "Bounce a snowball to shatter the ice wall freezing your golden clue.",
    },
    "jingle_memory": {
        "label": "Jingle Bell Memory (8-bit Arcade)",
        "description": "Watch the bells, repeat their melodies, and the carillon will ring out your clue.",
    },
}

DEFAULT_LETTER_INTERACTIONS: Dict[str, InteractionType] = {
    letter: "fullscreen_scratch" for letter in ("S", "E", "N", "I", "O", "R", "Q", "A")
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
            "Congratulations! You've found the Christmas mystery.\n\n"
            "Something is hidden on this same screen."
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
    force_resend: bool = False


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
    instruction: str = (
        "Now combine all the letters with your colleagues and find the one. "
        "If anyone is missing, call them."
    )


class PublicFinalResponse(BaseModel):
    recipient_name: str
    title: str
    message: str
    revealed: bool
    revealed_at: Optional[datetime] = None
    gift_code: Optional[str] = None
    gift_pin: Optional[str] = None
    has_steps: bool = False
    gift_hidden: bool = False


BroadcastKind = Literal["alert_1", "alert_2", "alert_3", "unlock"]


class BroadcastRequest(BaseModel):
    kind: BroadcastKind
    proof: str = Field(default="", max_length=300)
    confirm_send: bool = False


class UnlockSettingsRequest(BaseModel):
    answer_name: Optional[str] = Field(default=None, max_length=100)
    target_name: Optional[str] = Field(default=None, max_length=100)
    target_email: Optional[EmailStr] = None
    regenerate: bool = False
    gift_code: Optional[str] = Field(default=None, max_length=40)
    gift_pin: Optional[str] = Field(default=None, max_length=20)
    district_link: Optional[str] = Field(default=None, max_length=500)


class UnlockWordRequest(BaseModel):
    word: str = Field(min_length=1, max_length=40)


class UnlockNameRequest(BaseModel):
    word: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=100)


class PublicUnlockResponse(BaseModel):
    stage: Literal["word", "name", "done"]
    ok: bool = True
    message: str = ""


class BroadcastTemplateRequest(BaseModel):
    kind: BroadcastKind
    subject: Optional[str] = Field(default=None, max_length=160)
    body: Optional[str] = Field(default=None, max_length=6000)
