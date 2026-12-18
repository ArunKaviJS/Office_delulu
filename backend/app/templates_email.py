"""HTML and plain-text email templates with safe rendering and secrecy checks."""

from __future__ import annotations

import html
from typing import Tuple

from app.models import EmailTemplateConfig
from app.security import find_secrecy_violations


def default_email_templates() -> EmailTemplateConfig:
    """Return safe, spoiler-free default email templates."""
    return EmailTemplateConfig(
        participant_subject="{{name}}, your letter is waiting",
        participant_body_html=(
            "<div style='font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.6;"
            "color:#1f2937;max-width:560px;'>"
            "<p>Hi team,</p>"
            "<p><b>The countdown is over. Here is your personal link.</b></p>"
            "<p><b>Your tasks, step by step:</b></p>"
            "<ol style='padding-left:20px;'>"
            "<li><b>Task 1 - Find your letter.</b> Open <b>your own letter link</b> (link 1 below). "
            "The whole screen is covered - <b>scratch the whole screen</b>. Your letter is hidden somewhere on it, "
            "and it will shine and glitter when you find it.</li>"
            "<li><b>Task 2 - Make the word.</b> Get together with the whole team and <b>combine all your letters</b> "
            "into one word. Everyone is needed - if someone is missing, call them.</li>"
            "<li><b>Task 3 - Choose one person.</b> Decide together who will open the <b>unlock link</b> "
            "(link 2 below). Any one of you is enough - everyone got the same unlock link.</li>"
            "<li><b>Task 4 - Type the word.</b> On the unlock page, type the combined word.</li>"
            "<li><b>Task 5 - Type the name.</b> Then type the <b>name of the person who owns that word</b>. "
            "The final link is sent to them immediately - call them and tell them to check Inbox and Junk / Spam, and to <b>open the final link on a laptop, not on a phone</b>.</li>"
            "</ol>"
            "<p><b>Link 1 - your letter (only for you):</b><br/>"
            "<a href='{{link}}' style='color:#b91c1c;font-weight:bold;'>Open my letter</a><br/>"
            "<span style='font-size:13px;color:#6b7280;word-break:break-all;'>{{link}}</span></p>"
            "<p><b>Link 2 - unlock link (only ONE person opens it, after the word is ready):</b><br/>"
            "<a href='{{unlock_link}}' style='color:#15803d;font-weight:bold;'>Open the unlock page</a><br/>"
            "<span style='font-size:13px;color:#6b7280;word-break:break-all;'>{{unlock_link}}</span></p>"
            "<p style='color:#6b7280;font-size:13px;'>- Ragasiya Santa</p>"
            "</div>"
        ),
        participant_body_text=(
            "Hi team,\n\n"
            "The countdown is over. Here is your personal link.\n\n"
            "Your tasks, step by step:\n"
            "1. Find your letter: open YOUR letter link (link 1) and scratch the whole screen. "
            "Your letter is hidden somewhere and will shine when you find it.\n"
            "2. Make the word: get together and combine all your letters into one word. "
            "If someone is missing, call them.\n"
            "3. Choose one person: decide who opens the unlock link (link 2). Any one of you is enough.\n"
            "4. Type the word: on the unlock page, type the combined word.\n"
            "5. Type the name: then type the name of the person who owns that word. The final link is sent "
            "to them immediately - call them and tell them to check Inbox and Junk / Spam, and to open the final link on a laptop, not on a phone.\n\n"
            "Link 1 - your letter (only for you):\n{{link}}\n\n"
            "Link 2 - unlock link (only ONE person opens it):\n{{unlock_link}}\n\n- Ragasiya Santa"
        ),
        final_subject="Confidential Holiday Dispatch — The team chose you",
        final_body_html=(
            "<div style='font-family:Georgia,serif;background:#0b1324;color:#f8f4e8;"
            "padding:32px;border-radius:12px;max-width:560px;margin:0 auto;"
            "border:1px solid #d4af37;'>"
            "<p style='color:#d4af37;letter-spacing:2px;font-size:12px;text-transform:uppercase;margin:0 0 12px;'>"
            "Confidential Holiday Dispatch</p>"
            "<h1 style='color:#f5e6b8;font-size:24px;margin:0 0 16px;'>"
            "Hello {{name}},</h1>"
            "<p style='line-height:1.6;color:#e4dfd3;'>"
            "The team has found the hidden word and chose <strong>you</strong>. "
            "This mail was sent the moment they typed your name.</p>"
            "<p style='line-height:1.6;color:#e4dfd3;'>"
            "Open the link below <strong>right now, together with the team</strong>.</p>"
            "<p style='line-height:1.6;color:#f8f4e8;background:#3a1218;border:1px solid #b91c1c;"
            "padding:12px 14px;border-radius:8px;'>"
            "&#128187; <strong>Open this link on a laptop, not on a phone.</strong> "
            "The final screen is made for a big screen.</p>"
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
            "The team has found the hidden word and chose you. "
            "This mail was sent the moment they typed your name.\n\n"
            "Open the link below right now, together with the team.\n\n"
            "IMPORTANT: open this link on a laptop, not on a phone. The final screen is made for a big screen.\n\n"
            "Final link:\n{{link}}\n"
        ),
    )


def _render_string(
    template: str, *, name: str, link: str, campaign_name: str, escape_html: bool, unlock_link: str = ""
) -> str:
    safe_name = html.escape(name) if escape_html else name
    safe_link = html.escape(link, quote=True) if escape_html else link
    safe_campaign = html.escape(campaign_name) if escape_html else campaign_name
    safe_unlock = (html.escape(unlock_link, quote=True) if escape_html else unlock_link) if unlock_link else ""
    return (
        template.replace("{{unlock_link}}", safe_unlock)
        .replace("{{name}}", safe_name)
        .replace("{{link}}", safe_link)
        .replace("{{campaign_name}}", safe_campaign)
    )


def render_participant_email(
    templates: EmailTemplateConfig,
    *,
    name: str,
    link: str,
    campaign_name: str,
    unlock_link: str = "",
) -> Tuple[str, str, str]:
    """Render (subject, html_body, text_body) for a participant email.

    The letter mail also carries the shared unlock link. Older saved templates without
    {{unlock_link}} get an unlock section appended automatically.
    """
    html_t = templates.participant_body_html
    text_t = templates.participant_body_text
    if unlock_link and "{{unlock_link}}" not in html_t:
        html_t += (
            "<p><b>Unlock link (only ONE person opens it, after you combine your letters):</b><br/>"
            "<a href='{{unlock_link}}'>Open the unlock page</a><br/>"
            "<span style='font-size:13px;color:#6b7280;word-break:break-all;'>{{unlock_link}}</span></p>"
        )
    if unlock_link and "{{unlock_link}}" not in text_t:
        text_t += "\n\nUnlock link (only ONE person opens it, after you combine your letters):\n{{unlock_link}}"
    kw = dict(name=name, link=link, campaign_name=campaign_name, unlock_link=unlock_link)
    subject = _render_string(templates.participant_subject, escape_html=False, **kw)
    body_html = _render_string(html_t, escape_html=True, **kw)
    body_text = _render_string(text_t, escape_html=False, **kw)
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


def render_gift_steps_email(*, name: str, district_link: str, sent_label: str = "") -> Tuple[str, str, str]:
    """How to use the gift card code + PIN in the District app (no code/PIN inside the mail)."""
    n = html.escape(name or "there")
    link_txt = district_link or "https://www.district.in/"
    link_h = html.escape(link_txt, quote=True)
    # A unique subject (with the send time) keeps this a brand-new mail, never threaded with older ones.
    subject = "Your surprise - how to use it (District app)" + (f" - {sent_label}" if sent_label else "")
    steps = [
        ("Step 0: Get the app", [
            "Install the <b>District</b> app and open this link: "
            f"<a href='{link_h}'>{link_h}</a>",
        ]),
        ("Step 1: Redeem the Gift Card into District Money", [
            "The person visiting the restaurant needs the gift card loaded onto their own District account before paying.",
            "Open the District app and tap the <b>Profile</b> icon in the top-right corner.",
            "Scroll down to <b>Payments</b> and select <b>Claim Gift Card</b>.",
            "Enter the <b>16-digit card code</b> and <b>6-digit PIN</b> (the ones you saved from the final screen) "
            "to add the funds to your District Money balance. "
            "(If you opened the District link from Step 0, the 16-digit code is already filled in - "
            "just enter the 6-digit PIN.)",
        ]),
        ("Step 2: Book the Table", [
            "<b>Booking under their account:</b> if you book the table on their District account, the active "
            "reservation and <b>Pay Bill</b> button will appear right on their screen at the restaurant.",
            "<b>Booking under your account:</b> if you book from your own phone, the other person does not need the "
            "reservation on their account just to pay - as long as the restaurant supports District bill payments, "
            "they can search for the restaurant on their own District app and tap <b>Pay Bill</b>.",
        ]),
        ("Step 3: Pay the Bill at the Restaurant", [
            "Let the restaurant staff know at arrival or before billing that you are paying through District.",
            "After the meal, open the restaurant page (or active booking) in the District app and tap <b>Pay Bill</b>.",
            "Enter the total bill amount.",
            "District Money is selected automatically at checkout. If the bill is higher than the wallet balance, "
            "the rest can be paid via UPI or card.",
        ]),
    ]
    note = ("<b>Note:</b> make sure the restaurant has the Pay Bill option enabled on District before visiting. "
            "Zomato Money / credits are separate and cannot be used inside the District app.")
    parts = [
        "<div style='font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1f2937;max-width:600px;'>",
        f"<p>Hi {n},</p>",
        "<p><b>Congratulations!</b> Here is how to use your surprise. Keep the 16-digit code and 6-digit PIN "
        "you saved from the final screen ready.</p>",
    ]
    text = [f"Hi {name or 'there'},", "", "Congratulations! Here is how to use your surprise. "
            "Keep the 16-digit code and 6-digit PIN you saved from the final screen ready.", ""]
    import re as _re
    for title, items in steps:
        parts.append(f"<h3 style='margin:18px 0 6px;color:#7e1922;'>{title}</h3><ol style='padding-left:20px;'>")
        text.append(title)
        for i, it in enumerate(items, 1):
            parts.append(f"<li>{it}</li>")
            plain = _re.sub(r"<[^>]+>", "", it).replace("&amp;", "&")
            text.append(f"{i}. {plain}")
        parts.append("</ol>")
        text.append("")
    parts.append(f"<p style='background:#fff7e6;border:1px solid #f3d98b;padding:10px;border-radius:8px;'>{note}</p>")
    parts.append("<p>Enjoy!<br/>- Ragasiya Santa</p></div>")
    text.append(_re.sub(r"<[^>]+>", "", note))
    text += ["", "Enjoy!", "- Ragasiya Santa"]
    return subject, "".join(parts), "\n".join(text)
