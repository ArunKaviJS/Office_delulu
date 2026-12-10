"""HTML and plain-text email templates with safe rendering and secrecy checks."""

from __future__ import annotations

import html
from typing import Tuple

from app.models import EmailTemplateConfig
from app.security import find_secrecy_violations


def default_email_templates() -> EmailTemplateConfig:
    """Return safe, spoiler-free default email templates."""
    return EmailTemplateConfig(
        participant_subject="Your Secret Santa Mystery Clue Awaits, {{name}}",
        participant_body_html=(
            "<div style='font-family:Georgia,serif;background:#0b1324;color:#f8f4e8;"
            "padding:32px;border-radius:12px;max-width:560px;margin:0 auto;"
            "border:1px solid #d4af37;'>"
            "<p style='color:#d4af37;letter-spacing:2px;font-size:12px;text-transform:uppercase;margin:0 0 12px;'>"
            "Office Christmas Mystery</p>"
            "<h1 style='color:#f5e6b8;font-size:24px;margin:0 0 16px;'>"
            "Season's Greetings, {{name}}!</h1>"
            "<p style='line-height:1.6;color:#e4dfd3;'>"
            "You have been chosen to hold one piece of our office Christmas puzzle. "
            "Open your private link below whenever you are ready, complete your festive challenge, "
            "and keep your assigned letter safe until everyone gathers.</p>"
            "<p style='margin:28px 0;text-align:center;'>"
            "<a href='{{link}}' style='background:#b92b34;color:#ffffff;text-decoration:none;"
            "padding:14px 28px;border-radius:8px;font-weight:bold;border:1px solid #d4af37;"
            "display:inline-block;'>Open My Christmas Clue</a></p>"
            "<p style='font-size:13px;color:#b8b2a6;line-height:1.5;'>"
            "If the button does not work, copy this private link into your browser:<br/>"
            "<span style='color:#f3d98b;word-break:break-all;'>{{link}}</span></p>"
            "<p style='font-size:12px;color:#8c96ab;margin-top:24px;'>"
            "Please do not share your private link with anyone else.</p>"
            "</div>"
        ),
        participant_body_text=(
            "Season's Greetings, {{name}}!\n\n"
            "You hold one piece of our office Christmas mystery. Open your private link "
            "whenever you are ready, complete your festive challenge, and keep your "
            "assigned letter safe until the group gathers.\n\n"
            "Your private link:\n{{link}}\n\n"
            "Please keep this link private."
        ),
        final_subject="Confidential Holiday Dispatch — Open Only When Asked",
        final_body_html=(
            "<div style='font-family:Georgia,serif;background:#0b1324;color:#f8f4e8;"
            "padding:32px;border-radius:12px;max-width:560px;margin:0 auto;"
            "border:1px solid #d4af37;'>"
            "<p style='color:#d4af37;letter-spacing:2px;font-size:12px;text-transform:uppercase;margin:0 0 12px;'>"
            "Confidential Holiday Dispatch</p>"
            "<h1 style='color:#f5e6b8;font-size:24px;margin:0 0 16px;'>"
            "Hello {{name}},</h1>"
            "<p style='line-height:1.6;color:#e4dfd3;'>"
            "Please keep this email saved for now. <strong>Do not open the link below yet</strong> "
            "&mdash; wait until the team gathers in the office and asks you to check your email.</p>"
            "<p style='margin:28px 0;text-align:center;'>"
            "<a href='{{link}}' style='background:#143d2b;color:#f5e6b8;text-decoration:none;"
            "padding:14px 28px;border-radius:8px;font-weight:bold;border:1px solid #d4af37;"
            "display:inline-block;'>Open Final Dispatch</a></p>"
            "<p style='font-size:13px;color:#b8b2a6;line-height:1.5;'>"
            "Direct link:<br/>"
            "<span style='color:#f3d98b;word-break:break-all;'>{{link}}</span></p>"
            "</div>"
        ),
        final_body_text=(
            "Hello {{name}},\n\n"
            "Please keep this email saved for now. Do NOT open the link below yet — "
            "wait until the team gathers in the office and asks you to check your email.\n\n"
            "Final link:\n{{link}}\n"
        ),
    )


def _render_string(template: str, *, name: str, link: str, campaign_name: str, escape_html: bool) -> str:
    safe_name = html.escape(name) if escape_html else name
    safe_link = html.escape(link, quote=True) if escape_html else link
    safe_campaign = html.escape(campaign_name) if escape_html else campaign_name
    return (
        template.replace("{{name}}", safe_name)
        .replace("{{link}}", safe_link)
        .replace("{{campaign_name}}", safe_campaign)
    )


def render_participant_email(
    templates: EmailTemplateConfig,
    *,
    name: str,
    link: str,
    campaign_name: str,
) -> Tuple[str, str, str]:
    """Render (subject, html_body, text_body) for a participant email."""
    subject = _render_string(
        templates.participant_subject,
        name=name,
        link=link,
        campaign_name=campaign_name,
        escape_html=False,
    )
    body_html = _render_string(
        templates.participant_body_html,
        name=name,
        link=link,
        campaign_name=campaign_name,
        escape_html=True,
    )
    body_text = _render_string(
        templates.participant_body_text,
        name=name,
        link=link,
        campaign_name=campaign_name,
        escape_html=False,
    )
    violations = find_secrecy_violations([subject, body_html, body_text], forbid_secret_word=True)
    if violations:
        raise ValueError(
            f"Participant email violates secrecy rules ({', '.join(violations)})."
        )
    return subject, body_html, body_text


def render_final_email(
    templates: EmailTemplateConfig,
    *,
    name: str,
    link: str,
    campaign_name: str,
) -> Tuple[str, str, str]:
    """Render (subject, html_body, text_body) for the Senior QA final email."""
    subject = _render_string(
        templates.final_subject,
        name=name,
        link=link,
        campaign_name=campaign_name,
        escape_html=False,
    )
    body_html = _render_string(
        templates.final_body_html,
        name=name,
        link=link,
        campaign_name=campaign_name,
        escape_html=True,
    )
    body_text = _render_string(
        templates.final_body_text,
        name=name,
        link=link,
        campaign_name=campaign_name,
        escape_html=False,
    )
    # Check template text (before substituting recipient's display name) for secret-word spoilers,
    # and check full rendered output for any forbidden gift/location terms.
    template_violations = find_secrecy_violations(
        [templates.final_subject, templates.final_body_html, templates.final_body_text],
        forbid_secret_word=True,
    )
    rendered_violations = find_secrecy_violations(
        [subject, body_html, body_text],
        forbid_secret_word=False,
    )
    violations = list(dict.fromkeys([*template_violations, *rendered_violations]))
    if violations:
        raise ValueError(
            f"Final email violates secrecy rules ({', '.join(violations)})."
        )
    return subject, body_html, body_text
