"""Project document generation (iteration 101): role gating, options endpoint, create+list flow."""
import os
from pathlib import Path

import pytest
import requests


def _read_env():
    env_path = Path("/app/frontend/.env")
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip()
    return os.environ.get("REACT_APP_BACKEND_URL")


BASE_URL = _read_env().rstrip("/")
API = f"{BASE_URL}/api"

ROLE_PASSWORD = "SafeBase!Test26"
SITE_ID = "site_demo_northbourne"


def _login(email, password=ROLE_PASSWORD):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login failed for {email}: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def owner_token():
    return _login("owner.trades@test.safebase.com.au")


@pytest.fixture(scope="module")
def supervisor_token():
    return _login("supervisor.trades@test.safebase.com.au")


@pytest.fixture(scope="module")
def worker_token():
    return _login("worker.trades@test.safebase.com.au")


def _h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


class TestDocumentOptions:
    def test_options_returns_list(self, owner_token):
        r = requests.get(f"{API}/projects/document-options", headers=_h(owner_token), timeout=30)
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        assert len(data) > 0
        assert all({"doc_type", "label"} <= set(x.keys()) for x in data)

    def test_options_accessible_to_supervisor(self, supervisor_token):
        r = requests.get(f"{API}/projects/document-options", headers=_h(supervisor_token), timeout=30)
        assert r.status_code == 200


class TestProjectDocsList:
    def test_list_owner(self, owner_token):
        r = requests.get(f"{API}/projects/{SITE_ID}/documents", headers=_h(owner_token), timeout=30)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_list_worker_denied(self, worker_token):
        r = requests.get(f"{API}/projects/{SITE_ID}/documents", headers=_h(worker_token), timeout=30)
        assert r.status_code == 403


class TestGenerate:
    def test_worker_denied(self, worker_token):
        r = requests.post(f"{API}/projects/{SITE_ID}/documents",
                          headers=_h(worker_token), json={"doc_types": ["swms"]}, timeout=30)
        assert r.status_code == 403

    def test_supervisor_without_manage_records_denied(self, supervisor_token):
        # Supervisor role default has no manage_records capability -> 403
        r = requests.post(f"{API}/projects/{SITE_ID}/documents",
                          headers=_h(supervisor_token), json={"doc_types": ["swms"]}, timeout=30)
        assert r.status_code == 403, f"expected 403 got {r.status_code} {r.text}"

    def test_empty_doc_types_rejected(self, owner_token):
        r = requests.post(f"{API}/projects/{SITE_ID}/documents",
                          headers=_h(owner_token), json={"doc_types": []}, timeout=30)
        assert r.status_code in (400, 422)

    def test_unknown_doc_types_rejected(self, owner_token):
        r = requests.post(f"{API}/projects/{SITE_ID}/documents",
                          headers=_h(owner_token), json={"doc_types": ["definitely_not_a_real_type"]}, timeout=30)
        assert r.status_code in (400, 422)

    def test_owner_generates_single_doc(self, owner_token):
        # Pick a lightweight doc_type from the industry options
        opts = requests.get(f"{API}/projects/document-options", headers=_h(owner_token), timeout=30).json()
        assert opts, "no doc options for trades industry"
        # Prefer something small like 'toolbox_talk' if present, else first option
        preferred = next((o["doc_type"] for o in opts if o["doc_type"] in ("toolbox_talk", "safe_work_method_statement", "swms")), opts[0]["doc_type"])

        r = requests.post(f"{API}/projects/{SITE_ID}/documents",
                          headers=_h(owner_token), json={"doc_types": [preferred]}, timeout=120)
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        data = r.json()
        assert data.get("queued") == 1
        assert len(data.get("documents") or []) == 1
        doc = data["documents"][0]
        assert doc["doc_type"] == preferred
        assert "job_id" in doc and "label" in doc

        # Verify via GET that the generated doc is listed
        lr = requests.get(f"{API}/projects/{SITE_ID}/documents", headers=_h(owner_token), timeout=30)
        assert lr.status_code == 200
        listed_ids = {d["job_id"] for d in lr.json()}
        assert doc["job_id"] in listed_ids


class TestCrewOverviewRegression:
    def test_supervisor_crew_overview(self, supervisor_token):
        r = requests.get(f"{API}/crew/overview", headers=_h(supervisor_token), timeout=30)
        assert r.status_code == 200
        data = r.json()
        for key in ("crew", "ready_today", "with_login", "crew_size"):
            assert key in data
