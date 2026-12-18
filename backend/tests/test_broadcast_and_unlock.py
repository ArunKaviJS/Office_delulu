"""Group alert mails and the team unlock flow (word -> name -> auto final mail)."""

from app.models import ALLOWED_LETTERS
from tests.conftest import login_admin, seed_8_participants

N = len(ALLOWED_LETTERS)
WORD = "".join(ALLOWED_LETTERS)
WRONG = WORD[1:] + WORD[0]
SPACED = " ".join(WORD.lower())


def _setup(app_client):
    csrf = login_admin(app_client)
    app_client.post("/api/admin/outlook/connect", headers={"X-CSRF-Token": csrf})
    app_client.get(
        "/api/auth/microsoft/callback?state=test-oauth-state-12345&code=good-code",
        follow_redirects=False,
    )
    camp = app_client.post(
        "/api/admin/campaigns",
        headers={"X-CSRF-Token": csrf},
        json={"name": "Holiday Fun", "is_test_mode": True},
    ).json()
    cid = camp["campaign"]["id"]
    seed_8_participants(app_client, cid, csrf)
    app_client.patch(
        f"/api/admin/campaigns/{cid}",
        headers={"X-CSRF-Token": csrf},
        json={"senior_qa": {"mode": "separate", "name": "Sathish Kumar", "email": "sqa@office.example"}},
    )
    return csrf, cid


def test_broadcast_alerts_go_to_everyone_without_spoilers(app_client, mail_recorder):
    csrf, cid = _setup(app_client)
    for kind in ("alert_1", "alert_2", "alert_3", "unlock"):
        prev = app_client.post(
            f"/api/admin/campaigns/{cid}/broadcast/preview",
            json={"kind": kind, "proof": "There is a Christmas tree on our office wall."},
        ).json()
        assert "SENIORQA" not in prev["html_body"].upper().replace(" ", "")
        assert len(prev["recipients"]) == N
    assert "wall" in app_client.post(
        f"/api/admin/campaigns/{cid}/broadcast/preview",
        json={"kind": "alert_1", "proof": "There is a Christmas tree on our office wall."},
    ).json()["text_body"]

    before = len(mail_recorder["calls"])
    res = app_client.post(
        f"/api/admin/campaigns/{cid}/broadcast/send",
        headers={"X-CSRF-Token": csrf},
        json={"kind": "alert_1", "proof": "", "confirm_send": True},
    ).json()
    assert res["sent"] == N
    assert len(mail_recorder["calls"]) - before == N


def test_unlock_word_then_name_sends_final_link_once(app_client, mail_recorder):
    csrf, cid = _setup(app_client)
    info = app_client.get(f"/api/admin/campaigns/{cid}/unlock").json()
    token = info["link"].rsplit("/", 1)[1]

    assert app_client.get(f"/api/unlock/{token}").json()["stage"] == "word"
    bad = app_client.post(f"/api/unlock/{token}/word", json={"word": WRONG}).json()
    assert bad["ok"] is False and bad["stage"] == "word"
    good = app_client.post(f"/api/unlock/{token}/word", json={"word": SPACED}).json()
    assert good["stage"] == "name"

    wrong = app_client.post(f"/api/unlock/{token}/name", json={"word": WORD, "name": "Ravi"}).json()
    assert wrong["ok"] is False

    before = len(mail_recorder["calls"])
    done = app_client.post(f"/api/unlock/{token}/name", json={"word": WORD, "name": "sathish"}).json()
    assert done["stage"] == "done"
    assert len(mail_recorder["calls"]) - before == 1
    assert mail_recorder["calls"][-1].payload["message"]["toRecipients"][0]["emailAddress"]["address"] == "sqa@office.example"

    again = app_client.post(f"/api/unlock/{token}/name", json={"word": WORD, "name": "sathish"}).json()
    assert again["stage"] == "done"
    assert len(mail_recorder["calls"]) - before == 1


def test_same_email_allowed_only_in_test_campaigns(app_client):
    csrf = login_admin(app_client)
    for test_mode, expected in ((True, 200), (False, 409)):
        cid = app_client.post(
            "/api/admin/campaigns",
            headers={"X-CSRF-Token": csrf},
            json={"name": f"Dup {test_mode}", "is_test_mode": test_mode},
        ).json()["campaign"]["id"]
        for i, letter in enumerate(("S", "Q")):
            r = app_client.post(
                f"/api/admin/campaigns/{cid}/participants",
                headers={"X-CSRF-Token": csrf},
                json={"name": f"P{i}", "email": "me@office.example", "letter": letter, "interaction_type": "fullscreen_scratch"},
            )
        assert r.status_code == expected


def test_broadcast_template_edit_and_reset(app_client):
    csrf, cid = _setup(app_client)
    url = f"/api/admin/campaigns/{cid}/broadcast/template"
    r = app_client.put(url, headers={"X-CSRF-Token": csrf}, json={"kind": "alert_3", "subject": "Ready?", "body": "Hi team,\n\n**Go** now, all {{count}}."})
    assert r.json()["templates"]["alert_3"]["is_custom"] is True
    prev = app_client.post(f"/api/admin/campaigns/{cid}/broadcast/preview", json={"kind": "alert_3"}).json()
    assert prev["subject"] == "Ready?" and f"<b>Go</b> now, all {N}." in prev["html_body"]
    bad = app_client.put(url, headers={"X-CSRF-Token": csrf}, json={"kind": "alert_1", "body": "the word is SENIORQA"})
    assert bad.status_code == 400
    nolink = app_client.put(url, headers={"X-CSRF-Token": csrf}, json={"kind": "unlock", "body": "no link here"})
    assert nolink.status_code == 400
    reset = app_client.put(url, headers={"X-CSRF-Token": csrf}, json={"kind": "alert_3"}).json()
    assert reset["templates"]["alert_3"]["is_custom"] is False


def test_final_checker_name_and_email_drive_the_send(app_client, mail_recorder):
    csrf, cid = _setup(app_client)
    info = app_client.patch(
        f"/api/admin/campaigns/{cid}/unlock",
        headers={"X-CSRF-Token": csrf},
        json={"target_name": "Jsa", "target_email": "jsa@office.example"},
    ).json()
    assert info["target_name"] == "Jsa" and info["target_email"] == "jsa@office.example"
    token = info["link"].rsplit("/", 1)[1]
    done = app_client.post(f"/api/unlock/{token}/name", json={"word": WORD, "name": "JSA"}).json()
    assert done["stage"] == "done"
    assert mail_recorder["calls"][-1].payload["message"]["toRecipients"][0]["emailAddress"]["address"] == "jsa@office.example"


def test_letter_links_resend_on_request(app_client, mail_recorder):
    csrf, cid = _setup(app_client)
    url = f"/api/admin/campaigns/{cid}/send"
    first = app_client.post(url, headers={"X-CSRF-Token": csrf}, json={"confirm_send": True}).json()
    assert all(r["status"] == "sent" for r in first["results"])
    again = app_client.post(url, headers={"X-CSRF-Token": csrf}, json={"confirm_send": True}).json()
    assert all(r["status"] == "skipped_already_sent" for r in again["results"])
    before = len(mail_recorder["calls"])
    forced = app_client.post(url, headers={"X-CSRF-Token": csrf}, json={"confirm_send": True, "force_resend": True}).json()
    assert all(r["status"] == "resent" for r in forced["results"])
    assert len(mail_recorder["calls"]) - before == N


def test_letter_mail_has_unlock_link_and_resend_resets_scratch(app_client, mail_recorder):
    import re
    csrf, cid = _setup(app_client)
    url = f"/api/admin/campaigns/{cid}/send"
    app_client.post(url, headers={"X-CSRF-Token": csrf}, json={"confirm_send": True})
    body = mail_recorder["calls"][-1].payload["message"]["body"]["content"]
    assert "/unlock/" in body and "/p/" in body
    tokens = []
    for c in mail_recorder["calls"]:
        m = re.search(r"/p/([A-Za-z0-9_\-]+)", c.payload["message"]["body"]["content"])
        if m:
            tokens.append(m.group(1))
    tok = tokens[0]
    assert app_client.post(f"/api/p/{tok}/complete").json()["completed"] is True
    app_client.post(url, headers={"X-CSRF-Token": csrf}, json={"confirm_send": True, "force_resend": True})
    assert app_client.get(f"/api/p/{tok}").json()["completed"] is False


def test_gift_code_pin_on_final_page_and_steps_mail(app_client, mail_recorder):
    import re
    csrf, cid = _setup(app_client)
    hdr = {"X-CSRF-Token": csrf}
    res = app_client.patch(
        f"/api/admin/campaigns/{cid}/unlock", headers=hdr,
        json={"gift_code": "1234567812345678", "gift_pin": "654321", "district_link": "https://www.district.in/x"},
    ).json()
    assert res["gift_code"] == "1234567812345678" and res["gift_pin"] == "654321"
    bad = app_client.patch(f"/api/admin/campaigns/{cid}/unlock", headers=hdr, json={"district_link": "javascript:alert(1)"})
    assert bad.status_code == 400

    info = app_client.get(f"/api/admin/campaigns/{cid}/unlock").json()
    token = info["link"].rsplit("/", 1)[1]
    app_client.post(f"/api/unlock/{token}/word", json={"word": WORD})
    app_client.post(f"/api/unlock/{token}/name", json={"word": WORD, "name": "sathish"})
    final_html = mail_recorder["calls"][-1].payload["message"]["body"]["content"]
    ftok = re.search(r"/final/([A-Za-z0-9_\-]+)", final_html).group(1)

    page = app_client.get(f"/api/final/{ftok}").json()
    assert page["gift_code"] == "1234567812345678" and page["gift_pin"] == "654321"

    before = len(mail_recorder["calls"])
    assert app_client.post(f"/api/final/{ftok}/steps").json()["sent"] is True
    assert len(mail_recorder["calls"]) - before == 1
    msg = mail_recorder["calls"][-1].payload["message"]
    assert msg["toRecipients"][0]["emailAddress"]["address"] == "sqa@office.example"
    body = msg["body"]["content"]
    assert "Claim Gift Card" in body and "https://www.district.in/x" in body and "Pay Bill" in body
    assert "1234567812345678" not in body
    # code and PIN stay saved and visible until the admin changes them
    again = app_client.get(f"/api/final/{ftok}").json()
    assert again["gift_code"] == "1234567812345678" and again["gift_hidden"] is False
    app_client.post(f"/api/admin/campaigns/{cid}/links/renew", headers={"X-CSRF-Token": csrf})
    admin = app_client.get(f"/api/admin/campaigns/{cid}/unlock").json()
    assert admin["gift_code"] == "1234567812345678" and admin["gift_pin"] == "654321"
    assert admin["district_link"] == "https://www.district.in/x"
    # a second click is a brand-new mail with a different subject
    app_client.post(f"/api/final/{ftok}/steps")
    assert mail_recorder["calls"][-1].payload["message"]["subject"].startswith("Your surprise")
    prev = app_client.get(f"/api/admin/campaigns/{cid}/final-mails/preview").json()
    assert "Claim Gift Card" in prev["steps"]["html_body"] and "/final/" in prev["final"]["html_body"]


def test_renew_all_links_kills_old_links(app_client, mail_recorder):
    csrf, cid = _setup(app_client)
    app_client.post(
        f"/api/admin/campaigns/{cid}/send",
        headers={"X-CSRF-Token": csrf},
        json={"confirm_send": True, "force_resend": False},
    )
    import re

    html = str(mail_recorder["calls"][-1].payload)
    old_letter = re.search(r"/p/([A-Za-z0-9_-]{20,})", html).group(1)
    old_unlock = app_client.get(f"/api/admin/campaigns/{cid}/unlock").json()["link"].rsplit("/", 1)[1]
    assert app_client.get(f"/api/p/{old_letter}").status_code == 200
    assert app_client.get(f"/api/unlock/{old_unlock}").status_code == 200

    res = app_client.post(f"/api/admin/campaigns/{cid}/links/renew", headers={"X-CSRF-Token": csrf})
    assert res.status_code == 200
    assert res.json()["renewed_letter_links"] == N

    assert app_client.get(f"/api/p/{old_letter}").status_code != 200
    assert app_client.get(f"/api/unlock/{old_unlock}").status_code != 200
    new_unlock = app_client.get(f"/api/admin/campaigns/{cid}/unlock").json()["link"].rsplit("/", 1)[1]
    assert new_unlock != old_unlock
    assert app_client.get(f"/api/unlock/{new_unlock}").status_code == 200
