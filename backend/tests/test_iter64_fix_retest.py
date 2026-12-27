# Iter64: retest of iteration_63 backend fixes (health-monitoring worker scoping, regulator mark-submitted SoD).
# Records are TEST_ prefixed; nothing is hard deleted.
import os
import uuid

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


# Health monitoring scoping
class TestHealthScope:
    def test_worker_sees_only_own(self, O, W):
        o = requests.get(f"{API}/health-monitoring", headers=O)
        w = requests.get(f"{API}/health-monitoring", headers=W)
        assert o.status_code == 200 and w.status_code == 200, (o.text, w.text)
        od, wd = o.json(), w.json()
        print("owner reqs/recs", len(od["requirements"]), len(od["records"]), "worker", len(wd["requirements"]), len(wd["records"]))
        assert len(od["requirements"]) > 0
        assert len(wd["requirements"]) == 0 and len(wd["records"]) == 0
        assert wd.get("in_health_group") is False

    def test_worker_cannot_add_record(self, W):
        r = requests.post(f"{API}/health-monitoring/records", headers=W, json={"requirement_id": "x", "provider": "p", "date_conducted": "2026-01-01", "outcome": "fit"})
        assert r.status_code == 403, r.text


# Regulator pipeline separation of duties
class TestRegulatorSoD:
    def _draft(self, H):
        r = requests.post(f"{API}/regulator-pipeline/draft", headers=H, json={
            "industry": "healthcare", "incident_type": "TEST_fall", "description": "TEST_ resident fractured hip, sent to hospital"})
        assert r.status_code == 200, r.text
        c = r.json()["case"]
        assert c["created_by_user_id"]
        return c["id"]

    def test_drafter_cannot_submit(self, O):
        cid = self._draft(O)
        r = requests.post(f"{API}/regulator-pipeline/mark-submitted/{cid}", headers=O, json={"pipeline": "SIRS", "reference_number": "TEST_REF"})
        assert r.status_code == 403, r.text
        assert "cannot also approve" in r.text
        pend = requests.get(f"{API}/regulator-pipeline/pending", headers=O).json()
        assert any(c["id"] == cid and c["status"] == "draft" for c in pend["cases"])

    def test_worker_cannot_submit(self, O, W):
        cid = self._draft(O)
        r = requests.post(f"{API}/regulator-pipeline/mark-submitted/{cid}", headers=W, json={"pipeline": "SIRS"})
        assert r.status_code == 403, r.text

    def test_other_manager_can_submit(self, O):
        email = f"test_sm_{uuid.uuid4().hex[:6]}@example.com"
        r = requests.post(f"{API}/people/invites/bulk", headers=O, json={"emails": email, "policy_group": "safety_manager"})
        assert r.status_code == 200, r.text
        tok = r.json()["sent"][0]["link"].rsplit("/", 1)[1]
        assert requests.post(f"{API}/public/invites/{tok}/accept", json={"name": "TEST_SM64", "password": PW}).status_code == 200
        M = login(email)
        cid = self._draft(O)
        r = requests.post(f"{API}/regulator-pipeline/mark-submitted/{cid}", headers=M, json={"pipeline": "SIRS", "reference_number": "TEST_REF"})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "submitted"
        pend = requests.get(f"{API}/regulator-pipeline/pending", headers=O).json()
        assert not any(c["id"] == cid for c in pend["cases"])

    def test_missing_case_404(self, O):
        r = requests.post(f"{API}/regulator-pipeline/mark-submitted/nope-{uuid.uuid4().hex}", headers=O, json={})
        assert r.status_code == 404
