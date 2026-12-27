# Iter68: incident required fields, worker required fields, industry site registers, record history before values / no-op
import os
import time

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def _login(email, pw="Demo@1234"):
    ses = requests.Session()
    r = ses.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}")
    ses.headers["Authorization"] = f"Bearer {r.json().get('token') or r.json().get('access_token')}"
    return ses


@pytest.fixture(scope="module")
def s():
    return _login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def created():
    return {"workers": [], "sites": []}


@pytest.fixture(scope="module", autouse=True)
def cleanup(s, created):
    yield
    for w in created["workers"]:
        s.delete(f"{BASE_URL}/api/workers/{w}")
    for sid in created["sites"]:
        s.delete(f"{BASE_URL}/api/sites/{sid}")


VALID_SUB = {"involved_type": "me", "description": "TEST_ slipped on wet floor in the yard", "category": "slip_trip_fall",
             "was_hurt": "no", "treatment_given": "no", "date": "2026-12-01", "time": "09:30", "state": "NSW",
             "witnessed": "no", "site": "TEST site", "location_type": "site"}


# --- Incident workflow required fields ---
class TestIncident:
    def test_empty_submission_400(self, s):
        r = s.post(f"{BASE_URL}/api/incident-workflow", json={"submission": {}})
        assert r.status_code == 400, r.text
        d = r.json()["detail"]
        for lbl in ("Who was involved", "What happened", "Category", "Date", "Time", "State or territory", "Did anyone see what happened"):
            assert lbl in d, d

    def test_short_description_400(self, s):
        r = s.post(f"{BASE_URL}/api/incident-workflow", json={"submission": {**VALID_SUB, "description": "short"}})
        assert r.status_code == 400 and "What happened" in r.json()["detail"]

    def test_property_skips_was_hurt(self, s):
        sub = {**VALID_SUB, "involved_type": "property"}
        sub.pop("was_hurt")
        sub.pop("date")
        r = s.post(f"{BASE_URL}/api/incident-workflow", json={"submission": sub})
        assert r.status_code == 400
        assert "Was anyone hurt" not in r.json()["detail"] and "Date" in r.json()["detail"]

    def test_conditional_fields_server_side(self, s):
        # Hurt=yes without body parts, witnessed=yes without witnesses: does the server enforce?
        sub = {**VALID_SUB, "was_hurt": "yes", "witnessed": "yes", "treatment_given": "yes", "description": "TEST_ conditional probe only"}
        r = s.post(f"{BASE_URL}/api/incident-workflow", json={"submission": sub, "title": "TEST_conditional_probe"})
        print("conditional probe status", r.status_code, r.text[:300])
        assert r.status_code == 400, "server accepts hurt=yes with no body parts / witnessed=yes with no witnesses"


# --- Workers required fields ---
class TestWorkers:
    def test_missing_email_phone_422(self, s):
        r = s.post(f"{BASE_URL}/api/workers", json={"name": "TEST_W", "role": "Labourer"})
        assert r.status_code == 422
        msg = str(r.json()["detail"])
        assert "Email" in msg and "Mobile number" in msg

    def test_invalid_email_422(self, s):
        r = s.post(f"{BASE_URL}/api/workers", json={"name": "TEST_W", "role": "Labourer", "email": "bad", "phone": "0400000000"})
        assert r.status_code == 422 and "valid email" in str(r.json()["detail"])

    def test_valid_create(self, s, created):
        r = s.post(f"{BASE_URL}/api/workers", json={"name": "TEST_Worker68", "role": "Labourer", "email": "test68@example.com", "phone": "0400000068"})
        assert r.status_code == 200, r.text
        wid = r.json()["worker_id"]
        created["workers"].append(wid)
        lst = s.get(f"{BASE_URL}/api/workers").json()
        assert any(w["worker_id"] == wid and w["email"] == "test68@example.com" for w in lst)

    def test_list_still_works(self, s):
        assert s.get(f"{BASE_URL}/api/workers").status_code == 200


# --- Industry site registers ---
LABELS = {"trades": ("trades.demo@safebase.com.au", "Sites", "Site"), "hospitality": ("hospitality.demo@safebase.com.au", "Venues", "Venue"),
          "transport": ("transport.demo@safebase.com.au", "Depots and Facilities", "Depot or Facility"),
          "healthcare": ("healthcare.demo@safebase.com.au", "Facilities", "Facility"), "retail": ("retail.demo@safebase.com.au", "Stores", "Store")}


class TestSites:
    @pytest.mark.parametrize("ind", list(LABELS))
    def test_profile_and_nav_label(self, ind):
        email, label, singular = LABELS[ind]
        ses = _login(email)
        p = ses.get(f"{BASE_URL}/api/sites/profile").json()
        assert p["industry"] == ind and p["label"] == label and p["singular"] == singular
        assert any(f["required"] for f in p["fields"]) and len(p["common_required"]) == 7

    def test_create_missing_400(self, s):
        r = s.post(f"{BASE_URL}/api/sites", json={"name": "TEST_site"})
        assert r.status_code == 400
        d = r.json()["detail"]
        assert "Type" in d and "Address" in d and "Contact email" in d

    def test_create_edit_history(self, s, created):
        p = s.get(f"{BASE_URL}/api/sites/profile").json()
        det = {f["key"]: ("Yes" if f["type"] == "select" else ("2026-12-01" if f["type"] == "date" else "TEST val")) for f in p["fields"]}
        body = {"name": "TEST_Site68", "site_type": "TEST custom type", "address": "1 Test St Sydney", "state": "nsw",
                "site_contact_name": "TEST C", "site_contact_phone": "0400000000", "site_contact_email": "c@example.com", "details": det}
        r = s.post(f"{BASE_URL}/api/sites", json=body)
        assert r.status_code == 200, r.text
        site = r.json()
        created["sites"].append(site["site_id"])
        assert site["state"] == "NSW" and site["site_type"] == "TEST custom type"
        key = p["fields"][0]["key"]
        r = s.patch(f"{BASE_URL}/api/sites/{site['site_id']}", json={"name": "TEST_Site68b"})
        assert r.status_code == 200
        r = s.patch(f"{BASE_URL}/api/sites/{site['site_id']}", json={"details": {key: ""}})
        assert r.status_code == 400  # required detail cleared
        time.sleep(1)
        rows = s.get(f"{BASE_URL}/api/history/any/{site['site_id']}").json()["rows"]
        ed = [x for x in rows if x["action"] == "edited"]
        assert ed and any(l["before"] == "TEST_Site68" for l in ed[0]["lines"]), rows

    def test_site_details_only_edit_logged(self, s, created):
        if not created["sites"]:
            pytest.skip("no site")
        sid = created["sites"][0]
        p = s.get(f"{BASE_URL}/api/sites/profile").json()
        key = [f for f in p["fields"] if f["type"] == "text"][0]["key"]
        before = len(s.get(f"{BASE_URL}/api/history/any/{sid}").json()["rows"])
        r = s.patch(f"{BASE_URL}/api/sites/{sid}", json={"details": {key: "TEST changed detail"}})
        assert r.status_code == 200
        time.sleep(1)
        after = len(s.get(f"{BASE_URL}/api/history/any/{sid}").json()["rows"])
        assert after == before + 1, "details-only edit not logged in record history"

    def test_site_full_body_detail_edit_logged(self, s, created):
        # Sites.jsx PATCHes the whole record; a single detail change must still be logged with the field value
        if not created["sites"]:
            pytest.skip("no site")
        sid = created["sites"][0]
        full = next(x for x in s.get(f"{BASE_URL}/api/sites?active_only=false").json() if x["site_id"] == sid)
        p = s.get(f"{BASE_URL}/api/sites/profile").json()
        key = [f for f in p["fields"] if f["type"] == "text"][-1]["key"]
        before = len(s.get(f"{BASE_URL}/api/history/any/{sid}").json()["rows"])
        full["details"] = {**full["details"], key: "TEST full body change"}
        assert s.patch(f"{BASE_URL}/api/sites/{sid}", json=full).status_code == 200
        time.sleep(1)
        after = len(s.get(f"{BASE_URL}/api/history/any/{sid}").json()["rows"])
        assert after == before + 1, "full-body PATCH changing one detail is not logged (details flattened to 'N items')"


# --- Record history ---
class TestHistory:
    def test_risk_before_and_noop(self, s):
        risks = s.get(f"{BASE_URL}/api/risks").json()
        risks = risks if isinstance(risks, list) else risks.get("risks") or risks.get("items") or []
        if not risks:
            pytest.skip("no risks")
        rk = risks[0]
        orig = rk.get("description") or ""
        rid = rk["risk_id"]
        try:
            r = s.patch(f"{BASE_URL}/api/risks/{rid}", json={"description": orig + " TEST68"})
            assert r.status_code == 200
            time.sleep(1)
            rows = s.get(f"{BASE_URL}/api/history/risk/{rid}").json()["rows"]
            line = next(l for l in rows[0]["lines"] if l["field"].lower() == "description")
            assert (line["before"] or "") == orig[:300] and line["after"].endswith("TEST68")
            n = len(rows)
            s.patch(f"{BASE_URL}/api/risks/{rid}", json={"description": orig + " TEST68"})
            time.sleep(1)
            assert len(s.get(f"{BASE_URL}/api/history/risk/{rid}").json()["rows"]) == n, "no-op edit was logged"
        finally:
            s.patch(f"{BASE_URL}/api/risks/{rid}", json={"description": orig})

    def test_gov_before_and_noop(self, s):
        r = s.post(f"{BASE_URL}/api/gov/reg/env-aspects", json={"aspect": "TEST68_dust", "impact": "Air", "site_name": "TEST site"})
        assert r.status_code == 200
        rid = r.json()["id"]
        s.patch(f"{BASE_URL}/api/gov/reg/env-aspects/{rid}", json={"impact": "Water"})
        time.sleep(1)
        rows = s.get(f"{BASE_URL}/api/history/any/{rid}").json()["rows"]
        ed = [x for x in rows if x["action"] == "edited"]
        line = next(l for l in ed[0]["lines"] if l["field"].lower() == "impact")
        assert line["before"] == "Air" and line["after"] == "Water"
        s.patch(f"{BASE_URL}/api/gov/reg/env-aspects/{rid}", json={"impact": "Water"})
        time.sleep(1)
        rows2 = s.get(f"{BASE_URL}/api/history/any/{rid}").json()["rows"]
        assert len(rows2) == len(rows), "no-op edit logged"
