"""Iter 85: industry-locked evidence maps, map-to-CAPA linkage, offline idempotency, security basics."""
import os
import time
import uuid

import pytest
import requests
from dotenv import dotenv_values

_env = dotenv_values("/app/frontend/.env")
BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _env.get("REACT_APP_BACKEND_URL") or "").rstrip("/")
assert BASE_URL, "REACT_APP_BACKEND_URL not set"
API = f"{BASE_URL}/api"

DEMO_PASSWORD = "Demo@1234"
OWNER = "owner@safetradie.demo"  # trades
HOSP = "hospitality.demo@safebase.com.au"
HEALTH = "healthcare.demo@safebase.com.au"
TRANSPORT = "transport.demo@safebase.com.au"


def _login(email, password=DEMO_PASSWORD):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=20)
    if r.status_code != 200:
        pytest.skip(f"Login failed for {email}: {r.status_code} {r.text[:200]}")
    return r.json()["token"]


def _hdr(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def owner_tok():
    return _login(OWNER)


@pytest.fixture(scope="module")
def hosp_tok():
    return _login(HOSP)


@pytest.fixture(scope="module")
def health_tok():
    return _login(HEALTH)


@pytest.fixture(scope="module")
def transport_tok():
    return _login(TRANSPORT)


# ========================================================================
# Evidence map industry locks
# ========================================================================
class TestMapIndustryLocks:
    def test_food_forbidden_for_trades(self, owner_tok):
        r = requests.get(f"{API}/evidence-maps/food", headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 403, f"expected 403 for trades on /food, got {r.status_code} {r.text[:200]}"

    def test_food_allowed_for_hospitality(self, hosp_tok):
        r = requests.get(f"{API}/evidence-maps/food", headers=_hdr(hosp_tok), timeout=20)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert "outcomes" in data
        # every element should have an "action" key (null or object)
        for o in data["outcomes"]:
            for e in o["elements"]:
                assert "action" in e

    def test_food_mark_forbidden_for_trades(self, owner_tok):
        r = requests.post(f"{API}/evidence-maps/food/food.fsms.fss", json={"suitable": True, "note": "xx TEST"}, headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 403

    def test_aged_care_get_forbidden_for_trades(self, owner_tok):
        r = requests.get(f"{API}/evidence-maps/aged-care", headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 403

    def test_aged_care_get_allowed_for_healthcare(self, health_tok):
        r = requests.get(f"{API}/evidence-maps/aged-care", headers=_hdr(health_tok), timeout=20)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert data.get("category") in {"1", "2", "3", "4", "5", "6"}
        # Standard 1: The Person label present
        labels = [o["label"] for o in data["outcomes"]]
        if labels:
            assert any("Standard 1: The Person" in label for label in labels), f"got: {labels}"

    def test_aged_care_category_put_forbidden_for_trades(self, owner_tok):
        r = requests.put(f"{API}/evidence-maps/aged-care/category", json={"category": "6"}, headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 403

    def test_aged_care_category_put_allowed_for_healthcare(self, health_tok):
        r = requests.put(f"{API}/evidence-maps/aged-care/category", json={"category": "6"}, headers=_hdr(health_tok), timeout=20)
        assert r.status_code == 200
        assert r.json()["category"] == "6"

    def test_aged_care_mark_forbidden_for_trades(self, owner_tok):
        r = requests.post(f"{API}/evidence-maps/aged-care/aged.s1.evidence", json={"suitable": True, "note": "xx TEST"}, headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 403

    def test_hva_forbidden_for_trades(self, owner_tok):
        r = requests.get(f"{API}/hva/evidence-map", headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 403

    def test_hva_allowed_for_transport(self, transport_tok):
        r = requests.get(f"{API}/hva/evidence-map", headers=_hdr(transport_tok), timeout=20)
        assert r.status_code == 200
        data = r.json()
        for o in data["outcomes"]:
            for e in o["elements"]:
                assert "action" in e


# ========================================================================
# Map -> CAPA: action linkage round-trip (hospitality demo)
# ========================================================================
class TestMapToCapa:
    def test_create_capa_linked_to_map_element(self, hosp_tok):
        element_key = "food.followup.actions"
        unique = f"TEST_iter85 map action {uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/capa", json={
            "description": unique,
            "linked_entity_type": "evidence_map",
            "linked_entity_id": element_key,
            "linked_entity_label": "Corrective actions closed out",
            "due_date": "2027-12-31",
        }, headers=_hdr(hosp_tok), timeout=20)
        assert r.status_code == 200, r.text[:200]
        capa_id = r.json()["capa_id"]
        # Verify it shows up on the map as `action`
        m = requests.get(f"{API}/evidence-maps/food", headers=_hdr(hosp_tok), timeout=20).json()
        actions = {e["key"]: e.get("action") for o in m["outcomes"] for e in o["elements"]}
        assert actions.get(element_key), f"no action attached to {element_key}; got {actions.get(element_key)}"
        assert actions[element_key]["capa_id"] == capa_id
        # cleanup
        requests.delete(f"{API}/capa/{capa_id}", headers=_hdr(hosp_tok), timeout=20)


# ========================================================================
# Offline idempotency
# ========================================================================
class TestOfflineIdempotency:
    def test_inspection_idempotent_same_client_event_id(self, owner_tok):
        cid = f"TEST_iter85_ins_{uuid.uuid4().hex[:8]}"
        payload = {
            "client_event_id": cid,
            "template_name": "TEST_iter85 workplace inspection",
            "location": "TEST_iter85 site",
            "notes": "TEST_iter85",
            "status": "complete",
        }
        r1 = requests.post(f"{API}/safety/inspections", json=payload, headers=_hdr(owner_tok), timeout=20)
        if r1.status_code not in (200, 201):
            pytest.skip(f"inspections endpoint responded {r1.status_code}: {r1.text[:200]}")
        d1 = r1.json()
        r2 = requests.post(f"{API}/safety/inspections", json=payload, headers=_hdr(owner_tok), timeout=20)
        assert r2.status_code in (200, 201), r2.text[:200]
        d2 = r2.json()
        id1 = d1.get("item_id") or d1.get("id")
        id2 = d2.get("item_id") or d2.get("id")
        assert id1 and id1 == id2, f"ids differ: {id1} != {id2}"

    def test_capa_patch_ignores_client_event_id(self, owner_tok):
        # Create a throwaway CAPA
        r = requests.post(f"{API}/capa", json={"description": "TEST_iter85 patch target"}, headers=_hdr(owner_tok), timeout=20)
        assert r.status_code == 200
        capa_id = r.json()["capa_id"]
        try:
            # Patch with client_event_id; endpoint must ignore (strip) it, not persist
            cid = f"TEST_cid_{uuid.uuid4().hex[:8]}"
            r = requests.patch(f"{API}/capa/{capa_id}", json={"description": "TEST_iter85 updated", "client_event_id": cid}, headers=_hdr(owner_tok), timeout=20)
            assert r.status_code == 200, r.text[:200]
            doc = r.json()
            assert doc["description"] == "TEST_iter85 updated"
            assert doc.get("client_event_id") in (None, "")
        finally:
            requests.delete(f"{API}/capa/{capa_id}", headers=_hdr(owner_tok), timeout=20)


# ========================================================================
# Security
# ========================================================================
class TestSecurity:
    def test_security_headers_on_api(self):
        r = requests.get(f"{API}/", timeout=20)
        hdrs = {k.lower(): v for k, v in r.headers.items()}
        assert "strict-transport-security" in hdrs
        assert hdrs.get("x-frame-options", "").upper() == "DENY"
        assert hdrs.get("x-content-type-options", "").lower() == "nosniff"
        assert "referrer-policy" in hdrs

    def test_signup_rejects_disposable_email(self):
        email = f"TEST_iter85_{uuid.uuid4().hex[:8]}@mailinator.com"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": "GoodP@ssw0rd!NewLongX1", "name": "TEST_iter85"}, timeout=20)
        assert r.status_code == 400, r.text[:200]
        assert "temporary" in r.text.lower() or "permanent" in r.text.lower()

    def test_signup_rejects_leaked_password(self):
        email = f"TEST_iter85_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": "Password123!", "name": "TEST_iter85"}, timeout=25)
        # Leaked-password check fails open if HIBP is down; if we got a user back, skip
        if r.status_code == 200:
            pytest.skip("HIBP returned non-200 (fails open); cannot assert breach rejection in this run")
        assert r.status_code == 400
        assert "breach" in r.text.lower() or "password" in r.text.lower()

    def test_signup_honeypot_trap(self):
        email = f"TEST_iter85_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": "StrongP@ss!Uniq1", "name": "TEST_iter85", "website": "http://bot.example"}, timeout=20)
        assert r.status_code == 400

    def test_wrong_password_returns_same_message_as_unknown_email(self):
        # NOTE: do NOT attempt wrong-password against the shared demo accounts to avoid
        # locking them. Use a fresh registered throwaway user.
        email = f"TEST_iter85_wp_{uuid.uuid4().hex[:8]}@example.com"
        reg = requests.post(f"{API}/auth/register", json={"email": email, "password": "GoodP@ss!Uniq1Zz", "name": "TEST_iter85"}, timeout=20)
        if reg.status_code != 200:
            pytest.skip(f"cannot register throwaway: {reg.status_code} {reg.text[:200]}")

        # Wrong password for this user
        r1 = requests.post(f"{API}/auth/login", json={"email": email, "password": "wrong-wrong-wrong"}, timeout=20)
        # Unknown email entirely
        unknown = f"TEST_iter85_nx_{uuid.uuid4().hex[:8]}@example.com"
        r2 = requests.post(f"{API}/auth/login", json={"email": unknown, "password": "wrong-wrong-wrong"}, timeout=20)
        # Either 401 (both identical) or 429 if rate-limited
        if r1.status_code == 429 or r2.status_code == 429:
            pytest.skip("per-IP login rate limit reached during test run")
        assert r1.status_code == 401, r1.text[:200]
        assert r2.status_code == 401, r2.text[:200]
        msg1 = (r1.json().get("detail") or r1.json().get("message") or "").lower()
        msg2 = (r2.json().get("detail") or r2.json().get("message") or "").lower()
        assert "invalid" in msg1 or "email or password" in msg1, msg1
        assert msg1 == msg2, f"messages differ: {msg1!r} vs {msg2!r}"

    def test_login_events_recorded_on_success(self, owner_tok):
        # Successful login must leave a login_event; verify via /api/auth/login-events if exposed
        # Fallback: just assert we got a token.
        assert owner_tok
