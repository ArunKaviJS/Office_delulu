"""Tests for admin security, Microsoft OAuth state handling, Graph sendMail retries, and previews."""

from __future__ import annotations

from datetime import timedelta

from app.repositories import utcnow
from tests.conftest import login_admin, seed_8_participants


def test_admin_auth_and_csrf_protection(app_client):
    # Unauthenticated access blocked
    assert app_client.get("/api/admin/campaigns").status_code == 401

    # Wrong password rejected
    bad = app_client.post(
        "/api/admin/auth/login",
        json={"username": "admin", "password": "wrong-password"},
    )
    assert bad.status_code == 401

    # Valid login sets cookie and returns CSRF token
    csrf = login_admin(app_client)

    # Mutating without CSRF rejected
    no_csrf = app_client.post(
        "/api/admin/campaigns",
        json={"name": "No CSRF", "is_test_mode": False},
    )
    assert no_csrf.status_code == 403

    # Mutating with valid CSRF succeeds
    ok = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "With CSRF", "is_test_mode": False},
    )
    assert ok.status_code == 200


def test_oauth_callback_state_validation_and_token_encryption(app_client, test_repo):
    csrf = login_admin(app_client)

    # Start OAuth flow
    conn = app_client.post("/api/admin/outlook/connect", headers={"X-CSRF-Token": csrf})
    assert conn.status_code == 200
    assert "state=test-oauth-state-12345" in conn.json()["auth_url"]

    # Invalid state redirects with error
    bad_cb = app_client.get(
        "/api/auth/microsoft/callback?state=tampered&code=ok",
        follow_redirects=False,
    )
    assert bad_cb.status_code == 302
    assert "outlook=error" in bad_cb.headers["location"]

    # Valid state succeeds and stores encrypted MSAL cache (not plaintext token)
    ok_cb = app_client.get(
        "/api/auth/microsoft/callback?state=test-oauth-state-12345&code=good-code",
        follow_redirects=False,
    )
    assert ok_cb.status_code == 302
    assert "outlook=connected" in ok_cb.headers["location"]

    cache_rec = test_repo.get_auth_record("msal_cache", "outlook_default")
    assert cache_rec is not None
    assert "fake-graph-access-token" not in cache_rec["encrypted_cache"]

    # Replaying same one-time state fails
    replay = app_client.get(
        "/api/auth/microsoft/callback?state=test-oauth-state-12345&code=good-code",
        follow_redirects=False,
    )
    assert replay.status_code == 302
    assert "outlook=error" in replay.headers["location"]

    # Expired flow state fails
    app_client.post("/api/admin/outlook/connect", headers={"X-CSRF-Token": csrf})
    test_repo.upsert_auth_record(
        "oauth_flow",
        "test-oauth-state-12345",
        {"expires_at": utcnow() - timedelta(minutes=1)},
    )
    expired_cb = app_client.get(
        "/api/auth/microsoft/callback?state=test-oauth-state-12345&code=good-code",
        follow_redirects=False,
    )
    assert expired_cb.status_code == 302
    assert "outlook=error" in expired_cb.headers["location"]


def test_graph_sendmail_retry_partial_failure_duplicate_guard_and_previews(
    app_client, mail_recorder
):
    csrf = login_admin(app_client)

    # Connect Outlook
    app_client.post("/api/admin/outlook/connect", headers={"X-CSRF-Token": csrf})
    app_client.get(
        "/api/auth/microsoft/callback?state=test-oauth-state-12345&code=good-code",
        follow_redirects=False,
    )

    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Live Holiday Mystery", "is_test_mode": False},
    ).json()
    cid = camp["campaign"]["id"]
    participants = seed_8_participants(app_client, cid, csrf)

    # Set Senior QA separate email
    app_client.patch(
        f"/api/admin/campaigns/{cid}",
        headers={"X-CSRF-Token": csrf},
        json={
            "senior_qa": {
                "mode": "separate",
                "name": "Senior QA Lead",
                "email": "sqa@office.example",
            }
        },
    )

    # Verify previews use each participant's exact individual link & never leak SENIORQA
    previews = app_client.get(f"/api/admin/campaigns/{cid}/previews").json()
    assert len(previews["participant_previews"]) == 8
    for p, prev in zip(participants, previews["participant_previews"]):
        assert p["link_url"] == prev["link"]
        assert p["link_url"] in prev["html_body"]
        assert p["link_url"] in prev["text_body"]
        assert "SENIORQA" not in prev["html_body"].upper()
        assert "SENIORQA" not in prev["text_body"].upper()

    # Confirmation required before campaign send
    no_confirm = app_client.post(
        f"/api/admin/campaigns/{cid}/send",
        headers={"X-CSRF-Token": csrf},
        json={"confirm_send": False},
    )
    assert no_confirm.status_code == 400

    # Queue responses:
    # Participant 1: transient 429 then 202 success!
    # Participant 2: permanent 400 failure!
    # Remaining 6 participants: 202 success!
    mail_recorder["responses"] = [
        (429, {"error": {"code": "TooManyRequests", "message": "Slow down"}}, {"Retry-After": "1"}),
        (202, {}, {"request-id": "req-p1"}),
        (400, {"error": {"code": "ErrorInvalidRecipients", "message": "Bad recipient"}}, {}),
    ]

    send_res = app_client.post(
        f"/api/admin/campaigns/{cid}/send",
        headers={"X-CSRF-Token": csrf},
        json={"confirm_send": True},
    )
    assert send_res.status_code == 200
    body = send_res.json()
    assert body["campaign_status"] == "ready"  # because 1 participant failed
    statuses = [r["status"] for r in body["results"]]
    assert statuses.count("sent") == 7
    assert statuses.count("failed") == 1

    # Re-running bulk send attempts ONLY the failed participant (duplicate-send protection!)
    calls_before = len(mail_recorder["calls"])
    send_res_2 = app_client.post(
        f"/api/admin/campaigns/{cid}/send",
        headers={"X-CSRF-Token": csrf},
        json={"confirm_send": True},
    )
    assert send_res_2.status_code == 200
    assert send_res_2.json()["campaign_status"] == "sent"
    assert len(mail_recorder["calls"]) == calls_before + 1
    assert [r["status"] for r in send_res_2.json()["results"]].count("skipped_already_sent") == 7

    # Send Senior QA final email separately
    sqa_res = app_client.post(
        f"/api/admin/campaigns/{cid}/senior-qa/send",
        headers={"X-CSRF-Token": csrf},
    )
    assert sqa_res.status_code == 200
    assert sqa_res.json()["email"] == "sqa@office.example"


def test_test_mode_isolation_and_reset(app_client, mail_recorder):
    csrf = login_admin(app_client)
    app_client.post("/api/admin/outlook/connect", headers={"X-CSRF-Token": csrf})
    app_client.get(
        "/api/auth/microsoft/callback?state=test-oauth-state-12345&code=good-code",
        follow_redirects=False,
    )

    live_camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Production Campaign", "is_test_mode": False},
    ).json()
    live_id = live_camp["campaign"]["id"]
    seed_8_participants(app_client, live_id, csrf)

    test_camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Sandbox Test Campaign", "is_test_mode": True},
    ).json()
    test_id = test_camp["campaign"]["id"]

    # Test-send sends ONLY to the admin-specified address, never to production participants
    ts_res = app_client.post(
        f"/api/admin/campaigns/{live_id}/test-send",
        headers={"X-CSRF-Token": csrf},
        json={
            "recipient_email": "admin-preview@outlook.com",
            "recipient_name": "Admin Preview",
            "kind": "participant",
        },
    )
    assert ts_res.status_code == 200
    assert len(mail_recorder["calls"]) == 1
    sent_to = mail_recorder["calls"][0].payload["message"]["toRecipients"][0]["emailAddress"]["address"]
    assert sent_to == "admin-preview@outlook.com"

    # Reset test data deletes ONLY test_id and preserves live_id
    reset_res = app_client.post("/api/admin/test-data/reset", headers={"X-CSRF-Token": csrf})
    assert reset_res.status_code == 200
    assert reset_res.json()["deleted_test_campaigns"] == 1

    remaining = app_client.get("/api/admin/campaigns").json()["campaigns"]
    assert len(remaining) == 1
    assert remaining[0]["id"] == live_id
    assert app_client.get(f"/api/admin/campaigns/{test_id}").status_code == 404


def test_manual_mark_sent_works_without_outlook_oauth(app_client):
    csrf = login_admin(app_client)
    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Manual Outlook Send", "is_test_mode": False},
    ).json()
    cid = camp["campaign"]["id"]
    participants = seed_8_participants(app_client, cid, csrf)

    m1 = app_client.post(
        f"/api/admin/campaigns/{cid}/participants/{participants[0]['id']}/mark-sent",
        headers={"X-CSRF-Token": csrf},
    )
    assert m1.status_code == 200
    assert m1.json()["status"] == "sent"

    msqa = app_client.post(
        f"/api/admin/campaigns/{cid}/senior-qa/mark-sent",
        headers={"X-CSRF-Token": csrf},
    )
    assert msqa.status_code == 200
    assert msqa.json()["status"] == "sent"

