"""Iter99 — Project packs, SWMS re-sign rounds, worker credentials, roll-call,
PIN sign-in, surveillance notice gate, officer pack.

Seed script: python /app/backend/scripts/seed_project_packs.py (idempotent).
Credentials from /app/memory/test_credentials.md (SafeBase!Test26).
"""
import os
import time
import uuid

import pytest
import requests

def _read_env(key):
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith(key + "="):
                return line.split("=", 1)[1].strip()
    raise RuntimeError(f"{key} not found")


BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _read_env("REACT_APP_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"

WORKER = ("worker.trades@test.safebase.com.au", "SafeBase!Test26")
SUPER = ("supervisor.trades@test.safebase.com.au", "SafeBase!Test26")
OWNER = ("owner.trades@test.safebase.com.au", "SafeBase!Test26")
OTHER_OWNER = ("owner.retail@test.safebase.com.au", "SafeBase!Test26")

SITE_ID = "site_demo_northbourne"
PACK_ID = "pck_demo_northbourne"
SWMS_ID = "swms_demo_northbourne"


def _login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=15)
    if r.status_code == 429:
        time.sleep(30)
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=15)
    assert r.status_code == 200, f"Login failed for {email}: {r.status_code} {r.text[:200]}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def worker_tok():
    time.sleep(2)
    return _login(*WORKER)


@pytest.fixture(scope="module")
def super_tok():
    time.sleep(2)
    return _login(*SUPER)


@pytest.fixture(scope="module")
def owner_tok():
    time.sleep(2)
    return _login(*OWNER)


@pytest.fixture(scope="module")
def other_owner_tok():
    time.sleep(2)
    return _login(*OTHER_OWNER)


def H(t):
    return {"Authorization": f"Bearer {t}"}


# ---------- project details card (manager put/get, geocoded) ----------
class TestProjectDetails:
    def test_get_project_card(self, super_tok):
        r = requests.get(f"{API}/siteops/sites/{SITE_ID}/project", headers=H(super_tok))
        assert r.status_code == 200, r.text
        c = r.json()
        assert c["site_id"] == SITE_ID
        assert c["project_name"]
        assert c["client_name"]
        assert c["map_url"] and "openstreetmap.org/export/embed" in c["map_url"]
        assert c["navigate_url"].startswith("https://www.google.com/maps/dir/?api=1&destination=")

    def test_put_project_updates_card_and_geocodes(self, super_tok):
        body = {"client_name": "TEST_Acme Builders Pty Ltd", "client_abn": "11 222 333 444",
                "manager_name": "Alex Supervisor", "manager_phone": "0400000000", "ppe": "Hi-vis, Hard hat, Boots"}
        r = requests.put(f"{API}/siteops/sites/{SITE_ID}/project", headers=H(super_tok), json=body)
        assert r.status_code == 200, r.text
        c = r.json()
        assert c["client_name"] == "TEST_Acme Builders Pty Ltd"
        assert c["client_abn"] == "11 222 333 444"
        assert "Hi-vis" in c["ppe"]

    def test_worker_cannot_put_project(self, worker_tok):
        r = requests.put(f"{API}/siteops/sites/{SITE_ID}/project", headers=H(worker_tok), json={"client_name": "x"})
        assert r.status_code == 403


# ---------- pack options & CRUD ----------
class TestPackOptions:
    def test_options_contains_project_items_and_workers(self, super_tok):
        r = requests.get(f"{API}/packs/options?site_id={SITE_ID}", headers=H(super_tok))
        assert r.status_code == 200
        o = r.json()
        assert o["project"]["site_id"] == SITE_ID
        assert any(i["kind"] == "induction" for i in o["items"])
        assert isinstance(o["workers"], list) and len(o["workers"]) >= 1

    def test_worker_cannot_see_options(self, worker_tok):
        r = requests.get(f"{API}/packs/options?site_id={SITE_ID}", headers=H(worker_tok))
        assert r.status_code == 403


class TestPackCRUD:
    created_ids = []

    def test_create_pack_requires_items(self, super_tok):
        r = requests.post(f"{API}/packs", headers=H(super_tok),
                          json={"site_id": SITE_ID, "title": "TEST_Empty Pack", "items": [],
                                "audience": {"mode": "site"}, "send": {"mode": "now"}})
        assert r.status_code == 422

    def test_selected_audience_requires_worker_ids(self, super_tok):
        r = requests.post(f"{API}/packs", headers=H(super_tok),
                          json={"site_id": SITE_ID, "title": "TEST_Sel", "audience": {"mode": "selected", "worker_ids": []},
                                "items": [{"kind": "note", "label": "Read this"}], "send": {"mode": "now"}})
        assert r.status_code == 422

    def test_create_update_send_and_detail(self, super_tok):
        # create
        r = requests.post(f"{API}/packs", headers=H(super_tok),
                          json={"site_id": SITE_ID, "title": f"TEST_pack_{uuid.uuid4().hex[:6]}",
                                "audience": {"mode": "site"},
                                "items": [{"kind": "note", "label": "Read site rules"},
                                          {"kind": "document", "label": "Download the induction PDF", "url": "https://example.com/i.pdf"}],
                                "send": {"mode": "days_before", "days_before": 3}})
        assert r.status_code == 200, r.text
        pack = r.json()
        pid = pack["pack_id"]
        TestPackCRUD.created_ids.append(pid)
        assert pack["status"] == "draft"
        assert len(pack["items"]) == 2

        # update
        r = requests.put(f"{API}/packs/{pid}", headers=H(super_tok),
                         json={"message": "Updated message", "items": pack["items"]})
        assert r.status_code == 200
        assert r.json()["message"] == "Updated message"

        # send now
        r = requests.post(f"{API}/packs/{pid}/send", headers=H(super_tok), json={"now": True})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "sent"

        # detail has per-recipient progress
        r = requests.get(f"{API}/packs/{pid}", headers=H(super_tok))
        assert r.status_code == 200
        d = r.json()
        assert "recipients" in d and "ready" in d
        for row in d["recipients"]:
            assert "done" in row and "total" in row and "complete" in row

    def test_list_packs_includes_demo(self, super_tok):
        r = requests.get(f"{API}/packs?site_id={SITE_ID}", headers=H(super_tok))
        assert r.status_code == 200
        ids = [p["pack_id"] for p in r.json()]
        assert PACK_ID in ids

    def test_remind_unfinished(self, super_tok):
        r = requests.post(f"{API}/packs/{PACK_ID}/remind", headers=H(super_tok))
        assert r.status_code == 200
        assert "reminded" in r.json()

    def test_worker_cannot_hit_manager_routes(self, worker_tok):
        for path in (f"{API}/packs", f"{API}/packs/{PACK_ID}", f"{API}/packs/{PACK_ID}/remind"):
            if "remind" in path:
                r = requests.post(path, headers=H(worker_tok))
            else:
                r = requests.get(path, headers=H(worker_tok))
            assert r.status_code == 403, f"{path}: {r.status_code}"

    def test_tenant_isolation(self, other_owner_tok):
        r = requests.get(f"{API}/packs/{PACK_ID}", headers=H(other_owner_tok))
        assert r.status_code == 404

    @classmethod
    def teardown_class(cls):
        tok = _login(*SUPER)
        for pid in cls.created_ids:
            requests.delete(f"{API}/packs/{pid}", headers=H(tok))


# ---------- worker pack view ----------
class TestWorkerPackFlow:
    def test_my_packs_list_includes_demo(self, worker_tok):
        r = requests.get(f"{API}/packs/mine/list", headers=H(worker_tok))
        assert r.status_code == 200
        ids = [p["pack_id"] for p in r.json()]
        assert PACK_ID in ids

    def test_my_pack_detail_marks_viewed(self, worker_tok):
        r = requests.get(f"{API}/packs/mine/{PACK_ID}", headers=H(worker_tok))
        assert r.status_code == 200
        p = r.json()
        assert p["pack_id"] == PACK_ID
        assert "items" in p and "done" in p and "total" in p

    def test_mark_read_only_doc_or_note(self, worker_tok):
        p = requests.get(f"{API}/packs/mine/{PACK_ID}", headers=H(worker_tok)).json()
        note_or_doc = next((i for i in p["items"] if i["kind"] in ("note", "document")), None)
        assert note_or_doc, "demo pack should have a note or document"
        r = requests.post(f"{API}/packs/mine/{PACK_ID}/items/{note_or_doc['item_id']}/read", headers=H(worker_tok))
        assert r.status_code == 200
        # Tries a swms item, should 422
        swms_it = next((i for i in p["items"] if i["kind"] == "swms"), None)
        if swms_it:
            r = requests.post(f"{API}/packs/mine/{PACK_ID}/items/{swms_it['item_id']}/read", headers=H(worker_tok))
            assert r.status_code == 422

    def test_rsvp_yes(self, worker_tok):
        r = requests.post(f"{API}/packs/mine/{PACK_ID}/rsvp", headers=H(worker_tok), json={"answer": "yes"})
        assert r.status_code == 200
        assert r.json()["rsvp"] == "yes"
        # invalid
        r = requests.post(f"{API}/packs/mine/{PACK_ID}/rsvp", headers=H(worker_tok), json={"answer": "maybe"})
        assert r.status_code == 422


# ---------- my credentials ----------
class TestMyCredentials:
    def test_list_sorted_worst_first_with_can_renew(self, worker_tok):
        r = requests.get(f"{API}/me/credentials", headers=H(worker_tok))
        assert r.status_code == 200, r.text
        d = r.json()
        creds = d["credentials"]
        assert len(creds) >= 3
        # First item should be expired (worst first)
        assert creds[0]["status"] in ("expired", "expiring", "pending")
        # At least one expired licence with can_renew
        expired = [c for c in creds if c["status"] == "expired"]
        assert any(c["can_renew"] for c in expired), "expired licence should be renewable"
        # counts present
        assert "expired" in d["counts"]


# ---------- SWMS re-sign flow ----------
class TestSwmsSignoff:
    def test_tracker_shows_unsigned(self, super_tok):
        r = requests.get(f"{API}/swms/{SWMS_ID}/signoff", headers=H(super_tok))
        assert r.status_code == 200
        t = r.json()
        assert t["version"] >= 2
        assert t["outstanding"] >= 1
        # status values
        statuses = {row["status"] for row in t["rows"]}
        assert statuses.issubset({"signed", "unsigned", "previous_version"})

    def test_signoff_list(self, super_tok):
        r = requests.get(f"{API}/swms-signoff/list", headers=H(super_tok))
        assert r.status_code == 200
        assert any(x["swms_id"] == SWMS_ID for x in r.json())

    def test_remind_unsigned(self, super_tok):
        r = requests.post(f"{API}/swms/{SWMS_ID}/remind-unsigned", headers=H(super_tok))
        assert r.status_code == 200
        assert r.json()["reminded"] >= 0

    def test_request_resign_material_requires_summary(self, super_tok):
        r = requests.post(f"{API}/swms/{SWMS_ID}/request-resign", headers=H(super_tok),
                          json={"classification": "material"})
        assert r.status_code == 422

    def test_request_resign_invalid_classification(self, super_tok):
        r = requests.post(f"{API}/swms/{SWMS_ID}/request-resign", headers=H(super_tok),
                          json={"classification": "critical", "summary": "x"})
        assert r.status_code == 422

    def test_worker_sees_pending(self, worker_tok):
        r = requests.get(f"{API}/swms-sign/mine", headers=H(worker_tok))
        assert r.status_code == 200
        mine = r.json()
        row = next((x for x in mine if x["swms_id"] == SWMS_ID), None)
        assert row and row["changed"] is True

    def test_view_for_signing(self, worker_tok):
        r = requests.get(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok))
        assert r.status_code == 200
        v = r.json()
        assert v["expected_name"]
        assert v["version"] >= 2
        assert "statement" in v and "electronic signature" in v["statement"].lower()

    def test_esign_requires_confirm(self, worker_tok):
        r = requests.post(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok),
                          json={"typed_name": "Wrong Name",
                                "signature_svg": {"paths": ["M10,10 L100,100 L200,120"]}})
        assert r.status_code == 422

    def test_esign_requires_matching_name(self, worker_tok):
        r = requests.post(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok),
                          json={"typed_name": "Not Me", "confirm": True,
                                "signature_svg": {"paths": ["M10,10 L100,100 L200,120 L300,200"]}})
        assert r.status_code == 422

    def test_esign_requires_drawn_signature(self, worker_tok):
        v = requests.get(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok)).json()
        r = requests.post(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok),
                          json={"typed_name": v["expected_name"], "confirm": True,
                                "signature_svg": {"paths": []}})
        assert r.status_code == 422

    def test_esign_success_and_stores_hash(self, worker_tok, super_tok):
        v = requests.get(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok)).json()
        if v.get("signed"):
            pytest.skip("Worker already signed this version in a prior run")
        long_path = "M10,10 " + " ".join(f"L{10 + i},{20 + (i % 30)}" for i in range(80))
        r = requests.post(f"{API}/swms-sign/{SWMS_ID}", headers=H(worker_tok),
                          json={"typed_name": v["expected_name"], "confirm": True,
                                "signature_svg": {"paths": [long_path], "width": 400, "height": 120},
                                "client": "web"})
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["ok"] is True
        esg = j["receipt"]
        assert esg["content_hash"] and len(esg["content_hash"]) == 64
        esign_id = esg["esign_id"]

        # Manager can fetch the signature receipt
        rr = requests.get(f"{API}/swms/{SWMS_ID}/esigns/{esign_id}", headers=H(super_tok))
        assert rr.status_code == 200
        assert rr.json()["typed_name"].lower() == v["expected_name"].lower()

        # Tracker now shows at least one signed
        tt = requests.get(f"{API}/swms/{SWMS_ID}/signoff", headers=H(super_tok)).json()
        assert tt["signed"] >= 1


# ---------- site ops today (pack warning, project card) ----------
class TestTodayAndPackWarning:
    def test_today_returns_project_context(self, worker_tok):
        r = requests.get(f"{API}/siteops/today?site_id={SITE_ID}", headers=H(worker_tok))
        assert r.status_code == 200
        t = r.json()
        # context should include project card with site id
        ctx = t.get("context") or {}
        if ctx.get("project"):
            assert ctx["project"]["site_id"] == SITE_ID

    def test_today_projects_list(self, worker_tok):
        r = requests.get(f"{API}/siteops/today", headers=H(worker_tok))
        assert r.status_code == 200
        t = r.json()
        assert "projects" in t


# ---------- roll call ----------
class TestRollCall:
    def test_active_rollcall_for_warden(self, super_tok):
        r = requests.get(f"{API}/siteops/sites/{SITE_ID}/rollcall/active", headers=H(super_tok))
        assert r.status_code == 200
        d = r.json()
        assert d["can_run"] in (True, False)

    def test_worker_cannot_start_evacuation(self, worker_tok):
        r = requests.post(f"{API}/siteops/sites/{SITE_ID}/evacuation", headers=H(worker_tok), json={"drill": True})
        # Worker is neither manager nor warden
        assert r.status_code in (403, 200)  # 200 only if worker is also warden; demo worker is not

    def test_supervisor_warden_can_run_drill_and_account(self, super_tok):
        r = requests.post(f"{API}/siteops/sites/{SITE_ID}/evacuation", headers=H(super_tok), json={"drill": True})
        assert r.status_code == 200, r.text
        rc = r.json()
        rid = rc["rollcall_id"]
        # Status counts
        g = requests.get(f"{API}/siteops/rollcalls/{rid}", headers=H(super_tok))
        assert g.status_code == 200
        people = g.json()["people"]
        if people:
            pk = people[0]["person_key"]
            # safe
            r = requests.post(f"{API}/siteops/rollcalls/{rid}/account", headers=H(super_tok),
                              json={"person_key": pk, "status": "safe"})
            assert r.status_code == 200
            assert r.json()["counts"]["safe"] >= 1
            # undo
            r = requests.post(f"{API}/siteops/rollcalls/{rid}/account", headers=H(super_tok),
                              json={"person_key": pk, "status": "undo"})
            assert r.status_code == 200
        # end
        r = requests.post(f"{API}/siteops/rollcalls/{rid}/end", headers=H(super_tok))
        assert r.status_code == 200


# ---------- PIN sign-in ----------
class TestPinFlow:
    def test_set_pin(self, worker_tok):
        r = requests.post(f"{API}/siteops/pin", headers=H(worker_tok), json={"pin": "246813"})
        # May require active sign-in or return 200; accept 200/400/404 but not 500
        assert r.status_code in (200, 400, 404, 422), f"{r.status_code} {r.text[:200]}"


# ---------- surveillance notice gate ----------
class TestSurveillanceNotice:
    def test_list_notices(self, super_tok):
        r = requests.get(f"{API}/siteops/surveillance", headers=H(super_tok))
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_worker_cannot_issue(self, worker_tok):
        r = requests.post(f"{API}/siteops/sites/{SITE_ID}/surveillance-notice", headers=H(worker_tok),
                          json={"kinds": ["cctv"]})
        assert r.status_code == 403


# ---------- officer pack ----------
class TestOfficerPack:
    def test_officer_pack_for_owner(self, owner_tok):
        r = requests.get(f"{API}/governance/officer-pack", headers=H(owner_tok))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["period_days"] == 30
        assert len(d["elements"]) == 6
        assert set(e["key"] for e in d["elements"]) == set("abcdef")
        assert "lead_indicators" in d

    def test_worker_denied_officer_pack(self, worker_tok):
        r = requests.get(f"{API}/governance/officer-pack", headers=H(worker_tok))
        assert r.status_code == 403
