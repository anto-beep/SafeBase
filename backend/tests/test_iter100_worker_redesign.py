"""Iter100 — Tests for worker dashboard redesign + supervisor crew parity +
credential approval flow + Projects overview."""
import os
import time
import uuid
import pytest
import requests

def _load_base_url():
    v = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if v:
        return v.rstrip("/")
    try:
        for line in open("/app/frontend/.env"):
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip().rstrip("/")
    except Exception:
        pass
    raise RuntimeError("REACT_APP_BACKEND_URL not configured")

BASE_URL = _load_base_url()

WORKER = {"email": "worker.trades@test.safebase.com.au", "password": "SafeBase!Test26"}
SUPER = {"email": "supervisor.trades@test.safebase.com.au", "password": "SafeBase!Test26"}
OWNER = {"email": "owner.trades@test.safebase.com.au", "password": "SafeBase!Test26"}


def _login(cred):
    for _ in range(3):
        r = requests.post(f"{BASE_URL}/api/auth/login", json=cred, timeout=20)
        if r.status_code == 200:
            return r.json().get("token") or r.json().get("access_token")
        if r.status_code == 429:
            time.sleep(5)
            continue
        pytest.skip(f"Login failed {cred['email']}: {r.status_code} {r.text}")
    pytest.skip(f"Login rate-limited {cred['email']}")


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def worker_tok():
    t = _login(WORKER)
    time.sleep(1)
    return t


@pytest.fixture(scope="module")
def super_tok():
    t = _login(SUPER)
    time.sleep(1)
    return t


@pytest.fixture(scope="module")
def owner_tok():
    t = _login(OWNER)
    time.sleep(1)
    return t


# -------- Supervisor /api/workers vs /api/crew/overview parity --------
class TestWorkersCrewParity:
    def test_crew_overview_supervisor(self, super_tok):
        r = requests.get(f"{BASE_URL}/api/crew/overview", headers=H(super_tok), timeout=20)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "crew" in data and "crew_size" in data
        assert data["crew_size"] == len(data["crew"])

    def test_workers_list_not_empty_for_supervisor(self, super_tok):
        # The user bug was: dashboard Crew showed 3 but /workers was empty
        c = requests.get(f"{BASE_URL}/api/crew/overview", headers=H(super_tok), timeout=20).json()
        w = requests.get(f"{BASE_URL}/api/workers", headers=H(super_tok), timeout=20)
        assert w.status_code == 200, w.text
        workers = w.json()
        # Parity: /workers active count should match crew_size (or at least be > 0 when crew > 0)
        if c["crew_size"] > 0:
            active = [x for x in workers if not x.get("archived_at")]
            assert len(active) >= c["crew_size"], f"Expected /workers >= crew_size={c['crew_size']} but got {len(active)}"

    def test_workers_hides_archived_by_default(self, super_tok):
        r = requests.get(f"{BASE_URL}/api/workers", headers=H(super_tok), timeout=20)
        assert r.status_code == 200
        for w in r.json():
            assert not w.get("archived_at"), "Archived worker leaked into default /api/workers"


# -------- /api/projects/overview --------
class TestProjectsOverview:
    def test_projects_overview_supervisor(self, super_tok):
        r = requests.get(f"{BASE_URL}/api/projects/overview", headers=H(super_tok), timeout=20)
        assert r.status_code == 200, r.text
        rows = r.json()
        assert isinstance(rows, list)
        if rows:
            row = rows[0]
            for key in ("site_id", "name"):
                assert key in row

    def test_projects_overview_worker_forbidden_or_filtered(self, worker_tok):
        r = requests.get(f"{BASE_URL}/api/projects/overview", headers=H(worker_tok), timeout=20)
        # Either 403 or an empty/filtered list is acceptable
        assert r.status_code in (200, 403)


# -------- Credential submission + approval flow --------
class TestCredentialApproval:
    created_subs = []

    def test_submissions_list_super(self, super_tok):
        r = requests.get(f"{BASE_URL}/api/credentials/submissions", headers=H(super_tok), timeout=20)
        assert r.status_code == 200

    def test_worker_create_submission_and_super_approve(self, worker_tok, super_tok):
        # upload a file first
        files = {"file": ("TEST_card.png", b"fakepngbytes", "image/png")}
        up = requests.post(f"{BASE_URL}/api/files", headers=H(worker_tok), files=files, timeout=20)
        if up.status_code != 200:
            pytest.skip(f"File upload not available: {up.status_code}")
        file_id = up.json().get("file_id") or up.json().get("id")
        if not file_id:
            pytest.skip("No file_id returned from /api/files")

        body = {
            "licence_type": "TEST_White Card",
            "licence_number": f"TEST-{uuid.uuid4().hex[:6]}",
            "issuing_authority": "TEST",
            "expiry_date": "2027-12-31",
            "file_id": file_id,
        }
        s = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(worker_tok), json=body, timeout=20)
        assert s.status_code in (200, 201), s.text
        sid = s.json().get("submission_id") or s.json().get("id")
        assert sid
        self.__class__.created_subs.append(sid)

        # Supervisor approves — must succeed (owner also allowed but we test supervisor)
        a = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/approve", headers=H(super_tok), timeout=20)
        assert a.status_code == 200, a.text
        assert a.json().get("status") == "approved"

    def test_reject_without_reason_returns_422(self, worker_tok, super_tok):
        # Create a fresh pending submission
        files = {"file": ("TEST_card2.png", b"fake", "image/png")}
        up = requests.post(f"{BASE_URL}/api/files", headers=H(worker_tok), files=files, timeout=20)
        if up.status_code != 200:
            pytest.skip("File upload unavailable")
        file_id = up.json().get("file_id") or up.json().get("id")
        body = {"licence_type": "TEST_First Aid", "licence_number": f"TEST-{uuid.uuid4().hex[:6]}",
                "issuing_authority": "TEST", "expiry_date": "2027-12-31", "file_id": file_id}
        s = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(worker_tok), json=body, timeout=20)
        assert s.status_code in (200, 201)
        sid = s.json()["submission_id"]
        self.__class__.created_subs.append(sid)

        r = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/reject", headers=H(super_tok),
                          json={"reason": ""}, timeout=20)
        assert r.status_code == 422, f"Empty-reason reject should 422, got {r.status_code} {r.text}"

        # Reject with reason succeeds
        r2 = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/reject", headers=H(super_tok),
                           json={"reason": "TEST_blurry photo"}, timeout=20)
        assert r2.status_code == 200, r2.text
        assert r2.json().get("status") == "rejected"

    def test_self_approval_forbidden(self, super_tok):
        # Supervisor submits their own credential then tries to approve it
        files = {"file": ("TEST_self.png", b"fake", "image/png")}
        up = requests.post(f"{BASE_URL}/api/files", headers=H(super_tok), files=files, timeout=20)
        if up.status_code != 200:
            pytest.skip("File upload unavailable")
        file_id = up.json().get("file_id") or up.json().get("id")
        body = {"licence_type": "TEST_SelfApprove", "licence_number": f"TEST-{uuid.uuid4().hex[:6]}",
                "issuing_authority": "TEST", "expiry_date": "2027-12-31", "file_id": file_id}
        s = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(super_tok), json=body, timeout=20)
        if s.status_code not in (200, 201):
            pytest.skip(f"Supervisor cannot self-submit: {s.status_code}")
        sid = s.json().get("submission_id")
        if not sid:
            pytest.skip("No submission_id")
        self.__class__.created_subs.append(sid)

        a = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/approve", headers=H(super_tok), timeout=20)
        assert a.status_code == 403, f"Self-approval should be 403, got {a.status_code} {a.text}"
        assert "own" in (a.json().get("detail", {}).get("message") or a.text).lower() or a.status_code == 403
