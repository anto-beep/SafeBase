# Iter65: dashboard template industry scoping, team invite required fields, contractor management lifecycle.
# Records are TEST_ prefixed; nothing is hard deleted.
import os

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = BASE_URL.rstrip("/") + "/api"
PW = "Demo@1234"


def login(email, pw=PW):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def O():
    return login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def W():
    return login("worker@safetradie.demo")


# Dashboard templates scoped to own industry
class TestTemplates:
    def test_templates_owner_trades(self, O):
        r = requests.get(f"{API}/dashboards/templates", headers=O)
        assert r.status_code == 200, r.text
        keys = sorted(t["key"] for t in r.json()["templates"])
        print("template keys", keys)
        assert keys == sorted(["trades", "safety_manager", "site_manager"])

    def test_create_hospitality_forbidden(self, O):
        r = requests.post(f"{API}/dashboards", headers=O, json={"template": "hospitality", "name": "TEST_hosp"})
        assert r.status_code == 403, r.text

    def test_create_transport_forbidden(self, O):
        r = requests.post(f"{API}/dashboards", headers=O, json={"template": "transport", "name": "TEST_tr"})
        assert r.status_code == 403, r.text


# Team invite requires name, phone, job title
class TestInvite:
    @pytest.mark.parametrize("missing", ["name", "phone", "job_title"])
    def test_invite_missing_field_422(self, O, missing):
        body = {"email": "TEST_inv65@example.com", "role": "worker", "name": "TEST Inv", "phone": "0400111222", "job_title": "Labourer"}
        body.pop(missing)
        r = requests.post(f"{API}/team/invite", headers=O, json=body)
        assert r.status_code == 422, (missing, r.status_code, r.text)


# Contractor management lifecycle
class TestContractors:
    state = {}

    def test_create_missing_required_400(self, O):
        r = requests.post(f"{API}/contractors", headers=O, json={"business_name": "TEST_Ctr65"})
        assert r.status_code == 400, r.text
        msg = r.json()["detail"]
        for lbl in ("Email address", "Mobile number", "Main contact person", "Location"):
            assert lbl in msg

    def test_create_ok(self, O):
        body = {"business_name": "TEST_Ctr65 Pty Ltd", "contact_email": "test_ctr65@example.com", "mobile": "0400999888",
                "main_contact": "TEST Mainc", "location": "Sydney", "org_types": ["05 Electrical", "TEST custom type"]}
        r = requests.post(f"{API}/contractors", headers=O, json=body)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["contractor_id"].startswith("ctr_") and d["stage"] == "details"
        assert d["org_types"] == ["05 Electrical", "TEST custom type"]
        TestContractors.state["cid"] = d["contractor_id"]
        lst = requests.get(f"{API}/contractors", headers=O).json()["contractors"]
        row = next(c for c in lst if c["contractor_id"] == d["contractor_id"])
        assert row["location"] == "Sydney" and row["mobile"] == "0400999888"

    def test_patch_clear_required_400(self, O):
        cid = TestContractors.state["cid"]
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"mobile": ""})
        print("clear mobile", r.status_code, r.text[:200])
        assert r.status_code == 400

    def test_send_verify_incomplete_prequal_400(self, O):
        cid = TestContractors.state["cid"]
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"prequal": {"whs_policy": "Yes"}, "stage": "verification"})
        assert r.status_code == 400, r.text

    def test_send_verify_without_prequal_body_bypass(self, O):
        # stage=verification without a prequal object should also be rejected (not yet answered)
        cid = TestContractors.state["cid"]
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"stage": "verification"})
        print("bypass", r.status_code, r.text[:200])
        stage = next(c for c in requests.get(f"{API}/contractors", headers=O).json()["contractors"] if c["contractor_id"] == cid)["stage"]
        if stage == "verification":
            # reset to keep later tests meaningful
            requests.patch(f"{API}/contractors/{cid}", headers=O, json={"stage": "prequal"})
        assert r.status_code == 400, "stage=verification accepted without prequal answers"

    def test_save_prequal_then_verify(self, O):
        cid = TestContractors.state["cid"]
        pq = {k: "Yes" for k in ["whs_policy", "insurance_current", "licences_current", "incident_history", "swms_provided"]}
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"prequal": pq, "stage": "prequal"})
        assert r.status_code == 200, r.text
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"prequal": pq, "stage": "verification"})
        assert r.status_code == 200 and r.json()["stage"] == "verification", r.text

    def test_verify_by_creator(self, O):
        cid = TestContractors.state["cid"]
        r = requests.post(f"{API}/contractors/{cid}/verify", headers=O, json={"decision": "approved"})
        print("creator verify", r.status_code, r.text[:200])
        assert r.status_code in (200, 403)

    def test_review_validation(self, O):
        cid = TestContractors.state["cid"]
        assert requests.post(f"{API}/contractors/{cid}/reviews", headers=O, json={"rating": 4, "comments": ""}).status_code == 400
        assert requests.post(f"{API}/contractors/{cid}/reviews", headers=O, json={"rating": 9, "comments": "x", "review_date": "2026-12-01"}).status_code == 400
        r = requests.post(f"{API}/contractors/{cid}/reviews", headers=O, json={"rating": 4, "comments": "TEST good", "review_date": "2026-12-01"})
        assert r.status_code == 200 and r.json()["rating"] == 4
        row = next(c for c in requests.get(f"{API}/contractors", headers=O).json()["contractors"] if c["contractor_id"] == cid)
        assert any(v["comments"] == "TEST good" for v in row.get("reviews", []))

    def test_worker_cannot_create(self, W):
        r = requests.post(f"{API}/contractors", headers=W, json={"business_name": "TEST_x", "contact_email": "a@example.com", "mobile": "0400", "main_contact": "x", "location": "y"})
        assert r.status_code == 403, r.text
