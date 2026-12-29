"""Iter112 - Care industry SIRS/NDIS incident workflow + reviewers + routing."""
import os
import time
import pytest
import requests

def _read_env(path, key):
    try:
        with open(path) as f:
            for line in f:
                if line.startswith(f"{key}="):
                    return line.split("=", 1)[1].strip().strip('"')
    except FileNotFoundError:
        return None
    return None


BASE = (os.environ.get("REACT_APP_BACKEND_URL") or _read_env("/app/frontend/.env", "REACT_APP_BACKEND_URL") or "").rstrip("/")
PW = "SafeBase!Test26"

ACCOUNTS = {
    "owner_agedcare":    "owner.agedcare@test.safebase.com.au",
    "admin_agedcare":    "admin.agedcare@test.safebase.com.au",
    "safety_agedcare":   "safety.agedcare@test.safebase.com.au",
    "supervisor_agedcare": "supervisor.agedcare@test.safebase.com.au",
    "worker_agedcare":   "worker.agedcare@test.safebase.com.au",
    "owner_ndis":        "owner.ndis@test.safebase.com.au",
    "owner_trades":      "owner.trades@test.safebase.com.au",
    "worker_trades":     "worker.trades@test.safebase.com.au",
}


def login(email, password=PW):
    r = requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login failed {email}: {r.status_code} {r.text}"
    return r.json()["token"]


def hdrs(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def tokens():
    return {k: login(v) for k, v in ACCOUNTS.items()}


@pytest.fixture(scope="module")
def created_incidents():
    return []


@pytest.fixture(scope="module", autouse=True)
def _cleanup(created_incidents, tokens):
    yield
    # Reset reviewer settings to empty after tests
    requests.put(f"{BASE}/api/incident-reviewers",
                 json={"reviewers": []}, headers=hdrs(tokens["owner_agedcare"]), timeout=15)


# ----- /api/assets industry types -----
class TestAssetsIndustryTypes:
    def test_assets_types_agedcare(self, tokens):
        r = requests.get(f"{BASE}/api/assets", headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert r.status_code == 200
        types = r.json().get("types") or []
        assert "Patient lifter or hoist" in types, f"care types missing: {types[:5]}"
        assert "Nurse call system" in types

    def test_assets_types_trades(self, tokens):
        r = requests.get(f"{BASE}/api/assets", headers=hdrs(tokens["owner_trades"]), timeout=15)
        assert r.status_code == 200
        types = r.json().get("types") or []
        assert "Vehicle" in types
        assert "Patient lifter or hoist" not in types


# ----- /api/incident-reviewers -----
class TestIncidentReviewers:
    def test_get_requires_tier2(self, tokens):
        r = requests.get(f"{BASE}/api/incident-reviewers", headers=hdrs(tokens["worker_agedcare"]), timeout=15)
        assert r.status_code == 403

    def test_get_owner_agedcare_ok(self, tokens):
        r = requests.get(f"{BASE}/api/incident-reviewers", headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert "reviewers" in body and "titles" in body and "people" in body
        assert body["can_edit"] is True
        assert "Registered Nurse" in body["titles"]

    def test_put_forbidden_for_worker_trades(self, tokens):
        r = requests.put(f"{BASE}/api/incident-reviewers",
                         json={"reviewers": []}, headers=hdrs(tokens["worker_trades"]), timeout=15)
        assert r.status_code == 403

    def test_put_rejects_cross_tenant_user(self, tokens):
        # Pick a user_id from the trades tenant
        r = requests.get(f"{BASE}/api/incident-reviewers", headers=hdrs(tokens["owner_trades"]), timeout=15)
        # owner_trades is a manager so it returns 200 with people
        people_t = r.json().get("people") or []
        assert people_t, "owner_trades should see at least itself"
        alien_uid = people_t[0]["user_id"]
        # Try putting that alien uid from owner_agedcare
        r2 = requests.put(f"{BASE}/api/incident-reviewers",
                          json={"reviewers": [{"user_id": alien_uid, "title": "Registered Nurse", "site_ids": []}]},
                          headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert r2.status_code == 400

    def test_put_sets_worker_as_rn_reviewer(self, tokens):
        g = requests.get(f"{BASE}/api/incident-reviewers", headers=hdrs(tokens["owner_agedcare"]), timeout=15).json()
        worker = next((p for p in g["people"] if p["group"] == "worker" and p["name"]), None)
        assert worker, "no worker present in agedcare tenant"
        r = requests.put(f"{BASE}/api/incident-reviewers",
                         json={"reviewers": [{"user_id": worker["user_id"], "title": "Registered Nurse", "site_ids": []}]},
                         headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert r.status_code == 200
        saved = r.json()["reviewers"]
        assert len(saved) == 1 and saved[0]["user_id"] == worker["user_id"]
        assert saved[0]["title"] == "Registered Nurse"


# ----- SIRS and NDIS flows through /api/incident-workflow -----
def _base_submission(scheme):
    now = time.strftime("%Y-%m-%d")
    sub = {
        "involved_type": "consumer",
        "description": f"TEST_ {scheme} incident scenario for automated testing purposes.",
        "category": "Behaviour",
        "was_hurt": "no",
        "treatment_given": "no",
        "date": now,
        "time": "09:00",
        "state": "NSW",
        "witnessed": "no",
        "location_type": "site",
        "site": "TEST_Site_A",
        "report_scheme": scheme,
        "became_aware_at": f"{now}T09:30:00",
    }
    if scheme == "sirs":
        sub.update({"sirs_category": "unreasonable_use_of_force", "sirs_priority": "1", "consumer_initials": "AB"})
    elif scheme == "ndis":
        sub.update({"ndis_category": "serious_injury", "participant_initials": "CD"})
    return sub


class TestSIRSWorkflow:
    def test_sirs_missing_fields_422_400(self, tokens, created_incidents):
        sub = _base_submission("sirs")
        sub.pop("sirs_category")
        sub.pop("became_aware_at")
        r = requests.post(f"{BASE}/api/incident-workflow", json={"title": "TEST_sirs_bad", "submission": sub},
                          headers=hdrs(tokens["owner_agedcare"]), timeout=20)
        assert r.status_code in (400, 422)
        txt = r.text
        assert "SIRS incident type" in txt or "became aware" in txt.lower()

    def test_sirs_create_links_record(self, tokens, created_incidents):
        sub = _base_submission("sirs")
        r = requests.post(f"{BASE}/api/incident-workflow", json={"title": "TEST_sirs_ok", "submission": sub},
                          headers=hdrs(tokens["owner_agedcare"]), timeout=25)
        assert r.status_code == 200, r.text
        doc = r.json()
        created_incidents.append(("agedcare_owner", doc["incident_id"]))
        assert doc.get("report_scheme") == "sirs"
        assert doc.get("scheme_record", {}).get("kind") == "sirs"
        assert doc["scheme_record"]["record_id"].startswith("SIRS-")
        assert "SIRS" in doc.get("classifications", {})
        clocks = doc["classifications"]["SIRS"]
        # Clocks keys should include some notify fields
        assert isinstance(clocks, dict) and clocks
        # Confirm linked record appears in SIRS list
        lst = requests.get(f"{BASE}/api/healthcare/sirs-incidents",
                           headers=hdrs(tokens["owner_agedcare"]), timeout=15).json()
        ids = [row["incident_id"] for row in lst.get("rows", [])]
        assert doc["scheme_record"]["record_id"] in ids


class TestNDISWorkflow:
    def test_ndis_create_links_record(self, tokens, created_incidents):
        sub = _base_submission("ndis")
        r = requests.post(f"{BASE}/api/incident-workflow", json={"title": "TEST_ndis_ok", "submission": sub},
                          headers=hdrs(tokens["owner_ndis"]), timeout=25)
        assert r.status_code == 200, r.text
        doc = r.json()
        created_incidents.append(("ndis_owner", doc["incident_id"]))
        assert doc.get("scheme_record", {}).get("kind") == "ndis"
        assert doc["scheme_record"]["record_id"].startswith("NDIS-")
        assert "NDIS" in doc.get("classifications", {})
        lst = requests.get(f"{BASE}/api/healthcare/ndis-reportable",
                           headers=hdrs(tokens["owner_ndis"]), timeout=15).json()
        ids = [row["incident_id"] for row in lst.get("rows", [])]
        assert doc["scheme_record"]["record_id"] in ids


# ----- Routing / notifications -----
class TestRoutingAndReviewer:
    def test_worker_reporter_routes_to_rn_reviewer(self, tokens, created_incidents):
        # Reset reviewers to include the supervisor as a designated reviewer
        # (The worker cannot be routed to themselves when they are the reporter,
        # so we need a reviewer who is different from the reporter.)
        g = requests.get(f"{BASE}/api/incident-reviewers", headers=hdrs(tokens["owner_agedcare"]), timeout=15).json()
        supervisor = next((p for p in g["people"] if p["group"] == "supervisor"), None)
        assert supervisor, "no supervisor present in agedcare tenant"
        r_put = requests.put(f"{BASE}/api/incident-reviewers",
                             json={"reviewers": [{"user_id": supervisor["user_id"],
                                                  "title": "Registered Nurse", "site_ids": []}]},
                             headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert r_put.status_code == 200
        # Worker in agedcare reports a SIRS incident - should route to supervisor
        sub = _base_submission("sirs")
        sub["sirs_category"] = "neglect_with_serious_harm"
        r = requests.post(f"{BASE}/api/incident-workflow",
                          json={"title": "TEST_sirs_byworker", "submission": sub},
                          headers=hdrs(tokens["worker_agedcare"]), timeout=25)
        assert r.status_code == 200, r.text
        doc = r.json()
        created_incidents.append(("agedcare_worker", doc["incident_id"]))
        assert "reviewer_ids" in doc and doc["reviewer_ids"], "No reviewers routed"
        assert supervisor["user_id"] in doc["reviewer_ids"]
        # Reporter is worker; investigator should auto-set to designated reviewer
        inv = doc.get("investigator")
        assert inv and inv.get("user_id") == supervisor["user_id"], f"investigator: {inv}"

        # The supervisor (designated reviewer) should see it in GET /api/incident-workflow
        lst = requests.get(f"{BASE}/api/incident-workflow",
                           headers=hdrs(tokens["supervisor_agedcare"]), timeout=15)
        assert lst.status_code == 200
        ids = [x["incident_id"] for x in lst.json()]
        assert doc["incident_id"] in ids, "routed reviewer cannot see incident"

        # And can fetch the single record
        single = requests.get(f"{BASE}/api/incident-workflow/{doc['incident_id']}",
                              headers=hdrs(tokens["supervisor_agedcare"]), timeout=15)
        assert single.status_code == 200

    def test_unrelated_worker_cannot_see(self, tokens, created_incidents):
        # The trades worker (other tenant) cannot see any agedcare incidents.
        lst = requests.get(f"{BASE}/api/incident-workflow",
                           headers=hdrs(tokens["worker_trades"]), timeout=15)
        ids = [x["incident_id"] for x in lst.json()]
        agedcare_ids = [iid for (who, iid) in created_incidents if who.startswith("agedcare")]
        for iid in agedcare_ids:
            assert iid not in ids

    def test_confidential_report_not_routed(self, tokens, created_incidents):
        sub = _base_submission("sirs")
        # Mark as sensitive and restrict
        sub["sensitive_type"] = "sexual_assault"
        # restricted_to one specific user, e.g., owner.agedcare himself
        owner_ac_id = None
        g = requests.get(f"{BASE}/api/incident-reviewers",
                         headers=hdrs(tokens["owner_agedcare"]), timeout=15).json()
        for p in g.get("people", []):
            if p["group"] == "owner":
                owner_ac_id = p["user_id"]
                break
        assert owner_ac_id, "owner.agedcare uid not found"
        r = requests.post(f"{BASE}/api/incident-workflow",
                          json={"title": "TEST_sirs_conf", "submission": sub, "restricted_to": [owner_ac_id]},
                          headers=hdrs(tokens["worker_agedcare"]), timeout=25)
        assert r.status_code == 200, r.text
        doc = r.json()
        created_incidents.append(("agedcare_conf", doc["incident_id"]))
        assert not doc.get("reviewer_ids"), "Confidential report should not be routed"


# ----- Regression: direct SIRS/NDIS + classify -----
class TestRegression:
    def test_direct_create_sirs(self, tokens):
        now = time.strftime("%Y-%m-%dT%H:%M:%S")
        body = {"category": "unreasonable_use_of_force", "summary": "TEST_direct sirs",
                "occurred_at": now, "state": "NSW", "consumer_initials": "ZZ"}
        r = requests.post(f"{BASE}/api/healthcare/sirs-incidents", json=body,
                          headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert r.status_code == 200, r.text
        assert r.json().get("incident_id", "").startswith("SIRS-")

    def test_direct_create_ndis(self, tokens):
        now = time.strftime("%Y-%m-%dT%H:%M:%S")
        body = {"category": "serious_injury", "summary": "TEST_direct ndis",
                "occurred_at": now, "state": "NSW", "participant_initials": "ZZ"}
        r = requests.post(f"{BASE}/api/healthcare/ndis-reportable", json=body,
                          headers=hdrs(tokens["owner_ndis"]), timeout=15)
        assert r.status_code == 200, r.text
        assert r.json().get("incident_id", "").startswith("NDIS-")

    def test_incidents_classify(self, tokens, created_incidents):
        # Build a bare WHS incident and classify it via /api/incidents/{id}/classify
        sub = {"involved_type": "worker", "description": "TEST_ classification regression",
               "category": "Slip", "was_hurt": "no", "treatment_given": "no",
               "date": time.strftime("%Y-%m-%d"), "time": "09:00", "state": "NSW",
               "witnessed": "no", "location_type": "site", "site": "TEST_Site_B",
               "report_scheme": "whs"}
        r = requests.post(f"{BASE}/api/incident-workflow", json={"title": "TEST_whs_reg", "submission": sub},
                          headers=hdrs(tokens["owner_agedcare"]), timeout=20)
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        created_incidents.append(("agedcare_whs", iid))
        c = requests.post(f"{BASE}/api/incidents/{iid}/classify",
                          json={"schemes": ["WHS"], "state": "NSW",
                                "became_aware_at": time.strftime("%Y-%m-%dT%H:%M:%S")},
                          headers=hdrs(tokens["owner_agedcare"]), timeout=15)
        assert c.status_code in (200, 201), c.text
        body = c.json()
        assert "classifications" in body and body["classifications"], body
