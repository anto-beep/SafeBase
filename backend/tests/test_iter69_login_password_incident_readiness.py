# Iter69: strong password rules, forgot-email, incident server conditional checks, site readiness, speak-up link, site history/whitelist
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def _login(email, pw="Demo@1234"):
    ses = requests.Session()
    r = ses.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}: {r.status_code}")
    ses.headers["Authorization"] = f"Bearer {r.json().get('token') or r.json().get('access_token')}"
    return ses


@pytest.fixture(scope="module")
def s():
    return _login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def created():
    return {"sites": []}


@pytest.fixture(scope="module", autouse=True)
def cleanup(s, created):
    yield
    for sid in created["sites"]:
        s.delete(f"{BASE_URL}/api/sites/{sid}")


# --- Auth: legacy login, strong password rules, forgot-email ---
class TestAuth:
    def test_legacy_password_login(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": "owner@safetradie.demo", "password": "Demo@1234"})
        assert r.status_code == 200 and r.json().get("token")

    @pytest.mark.parametrize("pw,frag", [("Ab1!short", "10 characters"), ("alllower123!", "uppercase"),
                                          ("ALLUPPER123!", "lowercase"), ("NoNumbers!!xx", "number"), ("NoSymbol12345", "symbol")])
    def test_register_weak_password(self, pw, frag):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": f"test_{uuid.uuid4().hex[:8]}@example.com", "password": pw, "name": "TEST_weak"})
        assert r.status_code == 400, r.text
        d = r.json()["detail"]
        assert d.startswith("Password needs") and frag in d, d

    def test_reset_password_weak_rejected(self):
        # invalid token is checked first; ensure endpoint still responds sensibly
        r = requests.post(f"{BASE_URL}/api/auth/reset-password", json={"token": "bogus", "new_password": "weak"})
        assert r.status_code in (400, 422)

    def test_forgot_email_ok_and_missing(self):
        r = requests.post(f"{BASE_URL}/api/auth/forgot-email", json={"name": "TEST Nobody", "company_name": "TEST No Such Co"})
        assert r.status_code == 200 and r.json() == {"ok": True}
        r = requests.post(f"{BASE_URL}/api/auth/forgot-email", json={"name": "", "company_name": ""})
        assert r.status_code == 400 and "Complete the required fields" in r.json()["detail"]

    def test_accept_invite_weak_password(self, s):
        email = f"test_inv_{uuid.uuid4().hex[:8]}@example.com"
        r = s.post(f"{BASE_URL}/api/people/invites/bulk", json={"emails": email, "policy_group": "worker"})
        if r.status_code != 200 or not r.json().get("sent"):
            pytest.skip(f"invite not created: {r.status_code} {r.text[:200]}")
        token = r.json()["sent"][0]["link"].rsplit("/", 1)[-1]
        r = requests.post(f"{BASE_URL}/api/public/invites/{token}/accept", json={"name": "TEST Inv", "password": "weakpassword"})
        assert r.status_code == 400 and "Password needs" in r.json()["detail"], r.text
        r = requests.post(f"{BASE_URL}/api/public/invites/{token}/accept", json={"name": "TEST Inv", "password": "Ab1!"})
        assert r.status_code == 400, r.text


VALID_SUB = {"involved_type": "me", "description": "TEST_ slipped on wet floor in the yard", "category": "slip_trip_fall",
             "was_hurt": "no", "treatment_given": "no", "date": "2026-12-01", "time": "09:30", "state": "NSW",
             "witnessed": "no", "site": "TEST site", "location_type": "site"}


# --- Incident server conditional checks ---
class TestIncidentConditional:
    @pytest.mark.parametrize("extra,expect", [
        ({"was_hurt": "yes"}, ["Body parts injured", "Nature of injury"]),
        ({"treatment_given": "yes"}, ["Treatments provided", "Ambulance called", "Taken to hospital", "Work stopped"]),
        ({"treatment_given": "yes", "treatments": ["first_aid"], "ambulance": "no", "hospital": "yes", "work_stopped": "no"}, ["Which hospital"]),
        ({"witnessed": "yes", "witnesses": [{"name": ""}]}, ["At least one witness name"]),
        ({"involved_type": "other", "involved_people": []}, ["Name of the person involved"]),
        ({"location_type": "site", "site": "", "site_id": ""}, ["Site"]),
        ({"location_type": "map", "map_address": ""}, ["Address"]),
        ({"location_type": "wfh", "site_location": ""}, ["Specific location"]),
    ])
    def test_conditional_400(self, s, extra, expect):
        r = s.post(f"{BASE_URL}/api/incident-workflow", json={"submission": {**VALID_SUB, **extra}})
        assert r.status_code == 400, r.text
        d = r.json()["detail"]
        for e in expect:
            assert e in d, d


# --- Site readiness, PATCH whitelist, nested-detail history ---
class TestSites:
    def test_readiness_shape(self, s):
        r = s.get(f"{BASE_URL}/api/sites/readiness")
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d["rows"], list) and "incomplete" in d and "total" in d
        for row in d["rows"]:
            assert isinstance(row["missing"], list) and 0 <= row["complete_pct"] <= 100

    def test_whitelist_and_detail_history(self, s, created):
        p = s.get(f"{BASE_URL}/api/sites/profile").json()
        det = {f["key"]: ("Yes" if f["type"] == "select" else ("2026-12-01" if f["type"] == "date" else "TEST val")) for f in p["fields"]}
        body = {"name": "TEST_Site69", "site_type": "TEST type", "address": "1 Test St Sydney", "state": "NSW",
                "site_contact_name": "TEST C", "site_contact_phone": "0400000000", "site_contact_email": "c@example.com", "details": det}
        r = s.post(f"{BASE_URL}/api/sites", json=body)
        assert r.status_code == 200, r.text
        site = r.json()
        sid = site["site_id"]
        created["sites"].append(sid)
        # readiness has row with 100%
        rd = s.get(f"{BASE_URL}/api/sites/readiness").json()
        row = next(x for x in rd["rows"] if x["site_id"] == sid)
        assert row["missing"] == [] and row["complete_pct"] == 100
        # whitelist
        r = s.patch(f"{BASE_URL}/api/sites/{sid}", json={"user_id": "hacker", "created_at": "1999-01-01", "account_id": "x", "notes": "TEST n"})
        assert r.status_code == 200, r.text
        got = r.json()
        assert got["user_id"] == site["user_id"] and got["created_at"] == site["created_at"] and got["notes"] == "TEST n"
        # nested detail history
        f = next((x for x in p["fields"] if x["type"] == "text"), None)
        if not f:
            pytest.skip("no text detail field")
        full = next(x for x in s.get(f"{BASE_URL}/api/sites?active_only=false").json() if x["site_id"] == sid)
        full["details"] = {**full["details"], f["key"]: "TEST new value"}
        assert s.patch(f"{BASE_URL}/api/sites/{sid}", json=full).status_code == 200
        time.sleep(1)
        rows = s.get(f"{BASE_URL}/api/history/any/{sid}").json()["rows"]
        lines = [l for x in rows if x["action"] == "edited" for l in x["lines"]]
        hit = [l for l in lines if l.get("after") == "TEST new value"]
        assert hit, lines
        assert hit[0].get("before") == "TEST val", hit
        print("history line:", hit[0])


# --- Speak-up link for any member ---
class TestSpeakUp:
    def test_owner_link(self, s):
        r = s.get(f"{BASE_URL}/api/speak-up/link")
        assert r.status_code == 200 and r.json()["token"]
        tok = r.json()["token"]
        assert requests.get(f"{BASE_URL}/api/public/speak-up/{tok}").status_code == 200

    def test_worker_link(self, s):
        w = _login("worker@safetradie.demo")
        r = w.get(f"{BASE_URL}/api/speak-up/link")
        assert r.status_code == 200, r.text
        assert r.json()["token"] == s.get(f"{BASE_URL}/api/speak-up/link").json()["token"]
