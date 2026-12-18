"""Group "broadcast" mails (alerts + unlock link) sent to every participant at once."""

from __future__ import annotations

import html
import re
from typing import Dict, Optional, Tuple

from app.security import find_secrecy_violations

# Proof lines shown in the first alert so people know the mail is really from the office.
PROOF_OPTIONS: Tuple[str, ...] = (
    "There is a Christmas tree on our office wall.",
    "Our office has a Christmas tree glowing near the wall this week.",
    "Look at the wall Christmas tree in our office - that is your proof.",
)

BROADCAST_KINDS: Dict[str, str] = {
    "alert_1": "Alert 1 - Something is coming",
    "alert_2": "Alert 2 - Get together, find the one",
    "alert_3": "Alert 3 - Are you ready?",
    "unlock": "Unlock link - type the word and the name",
}

_WRAP = (
    "<div style='font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.6;"
    "color:#1f2937;max-width:560px;'>{body}"
    "<p style='color:#6b7280;font-size:13px;margin-top:24px;'>- Ragasiya Santa</p></div>"
)


def _p(text: str) -> str:
    return f"<p>{text}</p>"


def _templates(kind: str) -> Tuple[str, str]:
    """Return (subject, html_body_inner). Placeholders: {{name}} {{count}} {{proof}} {{link}}."""
    if kind == "alert_1":
        return (
            "ALERT: Something is coming...",
            _p("Hi team,")
            + _p("<b>&#9888; ALERT. Something is coming.</b>")
            + _p(
                "You have been chosen. Exactly <b>{{count}} people</b> in our office received "
                "this mail. Nobody else knows."
            )
            + _p(
                "Don't worry - this is <b>not spam and not a scam</b>. It comes from inside our "
                "own office. Proof: <b>{{proof}}</b>"
            )
            + _p(
                "Your first task: quietly find out who else got this mail. Look around, ask "
                "around, count yourselves until you are {{count}}."
            )
            + _p(
                "This mail may have landed in <b>Junk / Spam</b>. Whoever reads it first: "
                "tell the others to check their spam folder too."
            )
            + _p("More instructions will follow. Stay alert.")
        )
    if kind == "alert_2":
        return (
            "You found each other. Now stay together.",
            _p("Hi team,")
            + _p("I guess all <b>{{count}} of you</b> have found each other. Good.")
            + _p(
                "Together you are going to find <b>THE ONE</b>. The one may be among you... "
                "or may be outside your group."
            )
            + _p(
                "From now on, every mail will reach all {{count}} of you. You need to be "
                "<b>together</b> to finish the task. Don't worry - it is a simple, fun task."
            )
            + _p(
                "Please cooperate, and help the others cooperate. Whoever sees this mail first: "
                "please gather and organise the others (and remind them to check spam)."
            )
        )
    if kind == "alert_3":
        return (
            "Just a reminder: are you ready?",
            _p("Hi team,")
            + _p("<b>Are you ready, team?</b> All {{count}} of you, stay close.")
            + _p(
                "The next mail brings each of you a personal link. Keep your phone or laptop "
                "nearby and check Inbox <b>and</b> Junk / Spam."
            )
        )
    if kind == "unlock":
        return (
            "The last door: type what you found",
            _p("Hi team,")
            + _p("You have all found your letters. Here is the last door.")
            + _p(
                "<b>Decide together who opens this link.</b> Only one of you needs to - "
                "do it together, on one screen."
            )
            + _p(
                "1. Type the word you made by combining all your letters.<br/>"
                "2. A second box opens. Type the <b>name of the one</b> that word points to.<br/>"
                "3. The final link is sent to that person's mail <b>immediately</b>.<br/>"
                "4. Call them and tell them to check Inbox and Junk / Spam."
            )
            + _p(
                "<a href='{{link}}' style='color:#b91c1c;font-weight:bold;'>Open the last door</a>"
                "<br/><span style='font-size:13px;color:#6b7280;word-break:break-all;'>{{link}}</span>"
            )
        )
    raise ValueError("Unknown broadcast kind.")


def default_broadcast_text(kind: str) -> Tuple[str, str]:
    """Default (subject, editable plain-text body). **text** = bold, blank line = new paragraph."""
    subject, inner = _templates(kind)
    text = re.sub(r"</?b>", "**", inner)
    text = text.replace("<br/>", "\n").replace("</p>", "\n\n")
    text = re.sub(r"<a [^>]*>([^<]*)</a>", r"\1:", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return subject, text


def _text_to_html(text: str) -> str:
    out = []
    for para in re.split(r"\n\s*\n", text.strip()):
        safe = html.escape(para, quote=True)
        safe = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", safe)
        safe = safe.replace("{{link}}", "<a href='{{link}}' style='color:#b91c1c;font-weight:bold;word-break:break-all;'>{{link}}</a>")
        out.append("<p>" + safe.replace("\n", "<br/>") + "</p>")
    return "".join(out)


def render_broadcast(
    kind: str,
    *,
    name: str,
    count: int,
    proof: str,
    link: str,
    subject_override: Optional[str] = None,
    body_override: Optional[str] = None,
) -> Tuple[str, str, str]:
    """Render (subject, html, text) for a broadcast; raises ValueError on spoilers."""
    subject, body = default_broadcast_text(kind)
    if subject_override and subject_override.strip():
        subject = subject_override.strip()
    if body_override and body_override.strip():
        body = body_override.strip()
    if kind == "unlock" and "{{link}}" not in body:
        raise ValueError("The unlock mail must contain {{link}}.")
    values = {
        "{{name}}": name,
        "{{count}}": str(count),
        "{{proof}}": proof,
        "{{link}}": link,
    }
    rendered_html = _WRAP.format(body=_text_to_html(body))
    text = body.replace("**", "") + "\n\n- Ragasiya Santa\n"
    for key, val in values.items():
        rendered_html = rendered_html.replace(key, html.escape(val, quote=True))
        subject = subject.replace(key, val)
        text = text.replace(key, val)

    violations = find_secrecy_violations([subject, rendered_html, text], forbid_secret_word=True)
    if violations:
        raise ValueError(f"Broadcast mail violates secrecy rules ({', '.join(violations)}).")
    return subject, rendered_html, text
