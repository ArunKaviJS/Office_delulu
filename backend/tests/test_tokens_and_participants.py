"""Tests for participant tokens, game flow independence, secrecy, and Senior QA final link."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from tests.conftest import login_admin, seed_8_participants


def _extract_token(url: str) -> str:
    return url.rstrip("/").split("/")[-1]


def test_participant_tokens_independence_refresh_and_secrecy(app_client, test_repo):
    csrf = login_admin(app_client)
    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Office Mystery 2026", "is_test_mode": False},
    ).json()
    cid = camp["campaign"]["id"]

    participants = seed_8_participants(app_client, cid, csrf)

    # Confirm raw tokens are NOT stored in MongoDB participants collection
    for db_doc in test_repo.participants.find({"campaign_id": cid}):
        assert "token" not in db_doc
        assert "raw_token" not in db_doc
        assert len(db_doc["token_hash"]) == 64

    # Open in completely out-of-order sequence: A first, Q second, S last
    order = [participants[7], participants[6], participants[0]]
    for p in order:
        tok = _extract_token(p["link_url"])
        res1 = app_client.get(f"/api/p/{tok}")
        assert res1.status_code == 200
        body1 = res1.json()
        assert body1["letter"] == p["letter"]
        assert body1["completed"] is False
        assert "SENIORQA" not in str(body1).upper()
        assert "@" not in str(body1)

        # Complete interaction
        res2 = app_client.post(f"/api/p/{tok}/complete")
        assert res2.status_code == 200
        assert res2.json()["completed"] is True
        assert res2.json()["letter"] == p["letter"]

        # Refresh / reopen link preserves same letter & completed state
        res3 = app_client.get(f"/api/p/{tok}")
        assert res3.status_code == 200
        assert res3.json()["letter"] == p["letter"]
        assert res3.json()["completed"] is True


def test_token_expiry_and_revocation(app_client):
    csrf = login_admin(app_client)
    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Expiry Test", "is_test_mode": False},
    ).json()
    cid = camp["campaign"]["id"]
    p = app_client.post(
        f"/api/admin/campaigns/{cid}/participants",
        headers={"X-CSRF-Token": csrf},
        json={
            "name": "Alice",
            "email": "alice@office.example",
            "letter": "S",
            "interaction_type": "scratch_card",
        },
    ).json()["participant"]
    tok = _extract_token(p["link_url"])

    # Revoke
    rev = app_client.patch(
        f"/api/admin/campaigns/{cid}/participants/{p['id']}/token",
        headers={"X-CSRF-Token": csrf},
        json={"token_status": "revoked"},
    )
    assert rev.status_code == 200
    assert app_client.get(f"/api/p/{tok}").status_code == 410

    # Restore and set past expiry
    past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    app_client.patch(
        f"/api/admin/campaigns/{cid}/participants/{p['id']}/token",
        headers={"X-CSRF-Token": csrf},
        json={"token_status": "active", "expires_at": past},
    )
    assert app_client.get(f"/api/p/{tok}").status_code == 410

    # Regenerate invalidates old token and activates new token
    regen = app_client.patch(
        f"/api/admin/campaigns/{cid}/participants/{p['id']}/token?regenerate=true",
        headers={"X-CSRF-Token": csrf},
        json={"clear_expiry": True},
    )
    assert regen.status_code == 200
    new_tok = _extract_token(regen.json()["participant"]["link_url"])
    assert new_tok != tok
    assert app_client.get(f"/api/p/{tok}").status_code == 404
    assert app_client.get(f"/api/p/{new_tok}").status_code == 200


def test_letter_a_and_senior_qa_final_link_and_secrecy(app_client):
    csrf = login_admin(app_client)
    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Final Link Test", "is_test_mode": False},
    ).json()
    cid = camp["campaign"]["id"]
    participants = seed_8_participants(app_client, cid, csrf)

    detail = app_client.get(f"/api/admin/campaigns/{cid}").json()
    letter_a = next(p for p in participants if p["letter"] == "A")
    assert detail["readiness"]["letter_a_participant_id"] == letter_a["id"]

    # Senior QA final link is separate from all 8 participant links
    final_url = detail["campaign"]["senior_qa"]["final_url"]
    participant_urls = {p["link_url"] for p in participants}
    assert final_url not in participant_urls

    final_tok = _extract_token(final_url)
    # Participant token must NOT unlock /api/final
    p_tok = _extract_token(letter_a["link_url"])
    assert app_client.get(f"/api/final/{p_tok}").status_code == 404
    assert app_client.get(f"/api/p/{final_tok}").status_code == 404

    # Open final page and verify zero gift/food/location details
    res = app_client.get(f"/api/final/{final_tok}")
    assert res.status_code == 200
    payload_text = str(res.json()).lower()
    for forbidden in ("biryani", "chicken", "beef", "food", "voucher", "599", "₹", "seniorqa"):
        assert forbidden not in payload_text

    rev = app_client.post(f"/api/final/{final_tok}/reveal")
    assert rev.status_code == 200
    assert rev.json()["revealed"] is True

    # Organizer can freely edit the final restaurant letter text in /admin
    custom_update = app_client.patch(
        f"/api/admin/campaigns/{cid}",
        headers={"X-CSRF-Token": csrf},
        json={
            "config": {
                "final_title": "Chef's Secret Note",
                "final_message": "Meet at the reception lounge for your festive surprise!",
                "offline_location_placeholder": "TBD",
            }
        },
    )
    assert custom_update.status_code == 200
    assert (
        app_client.get(f"/api/final/{final_tok}").json()["message"]
        == "Meet at the reception lounge for your festive surprise!"
    )

    # Secrecy guard still rejects spoilers in participant email templates
    bad_template = app_client.patch(
        f"/api/admin/campaigns/{cid}",
        headers={"X-CSRF-Token": csrf},
        json={
            "config": {
                "final_title": "Chef's Secret Note",
                "final_message": "Meet at the reception lounge!",
                "offline_location_placeholder": "TBD",
                "templates": {
                    "participant_subject": "Word is SENIORQA {{name}}",
                    "participant_body_html": "<p>Hi {{name}} {{link}}</p>",
                    "participant_body_text": "Hi {{name}} {{link}}",
                    "final_subject": "Confidential",
                    "final_body_html": "<p>Hi {{name}} {{link}}</p>",
                    "final_body_text": "Hi {{name}} {{link}}",
                },
            }
        },
    )
    assert bad_template.status_code == 400


def test_senior_qa_can_be_one_of_eight_or_separate(app_client):
    csrf = login_admin(app_client)
    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "QA Mode Test", "is_test_mode": False},
    ).json()
    cid = camp["campaign"]["id"]
    participants = seed_8_participants(app_client, cid, csrf)

    # Link Senior QA to Colleague 3
    res = app_client.patch(
        f"/api/admin/campaigns/{cid}",
        headers={"X-CSRF-Token": csrf},
        json={
            "senior_qa": {
                "mode": "participant",
                "linked_participant_id": participants[2]["id"],
            }
        },
    )
    assert res.status_code == 200
    sqa = res.json()["campaign"]["senior_qa"]
    assert sqa["email"] == "colleague3@office.example"
    assert sqa["name"] == "Colleague 3"
