"""Mobile iter-84 backend tests.

Covers:
- POST /api/worker/checkin: client_event_id idempotency + captured_at handling
- POST /api/incidents: client_event_id idempotency (regression)
- POST /api/auth/google-session: code shape check (session_token in response)
"""
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://whs-evidence-hub--60ojzmiv.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

OWNER_EMAIL = "owner@safetradie.demo"
WORKER_EMAIL = "worker@safetradie.demo"
PASSWORD = "Demo@1234"


def _login(email: str) -> str:
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD}, timeout=30)
    assert r.status_code == 200, f"Login failed for {email}: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def worker_token():
    return _login(WORKER_EMAIL)


@pytest.fixture(scope="module")
def owner_token():
    return _login(OWNER_EMAIL)


# ---------- Auth basic ----------

class TestAuthLogin:
    def test_login_wrong_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": OWNER_EMAIL, "password": "WrongPass#1"}, timeout=20)
        assert r.status_code == 401

    def test_login_owner_ok(self, owner_token):
        assert isinstance(owner_token, str) and len(owner_token) > 10

    def test_login_worker_ok(self, worker_token):
        assert isinstance(worker_token, str) and len(worker_token) > 10


# ---------- Worker check-in ----------

class TestWorkerCheckin:
    def test_checkin_captured_at_recent_kept(self, worker_token):
        captured = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        cid = f"evt_{uuid.uuid4().hex}"
        r = requests.post(
            f"{API}/worker/checkin",
            headers={"Authorization": f"Bearer {worker_token}"},
            json={"site": "TEST_iter84_captured_recent", "client_event_id": cid, "captured_at": captured},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["site"] == "TEST_iter84_captured_recent"
        # timestamp should equal captured (approx)
        ts = datetime.fromisoformat(data["timestamp"].replace("Z", "+00:00"))
        cap = datetime.fromisoformat(captured)
        assert abs((ts - cap).total_seconds()) < 2, f"ts {ts} vs captured {cap}"

    def test_checkin_captured_in_future_falls_back_to_now(self, worker_token):
        future = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
        r = requests.post(
            f"{API}/worker/checkin",
            headers={"Authorization": f"Bearer {worker_token}"},
            json={"site": "TEST_iter84_future", "client_event_id": f"evt_{uuid.uuid4().hex}", "captured_at": future},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        ts = datetime.fromisoformat(r.json()["timestamp"].replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        assert ts <= now + timedelta(seconds=2), "future captured_at must be replaced with server time"

    def test_checkin_captured_older_than_7d_falls_back(self, worker_token):
        old = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        r = requests.post(
            f"{API}/worker/checkin",
            headers={"Authorization": f"Bearer {worker_token}"},
            json={"site": "TEST_iter84_old", "client_event_id": f"evt_{uuid.uuid4().hex}", "captured_at": old},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        ts = datetime.fromisoformat(r.json()["timestamp"].replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        assert (now - ts).total_seconds() < 60, "captured_at > 7 days old must be replaced with server time"

    def test_checkin_idempotency_same_client_event_id(self, worker_token):
        cid = f"evt_{uuid.uuid4().hex}"
        payload = {"site": "TEST_iter84_idem", "client_event_id": cid}
        r1 = requests.post(f"{API}/worker/checkin", headers={"Authorization": f"Bearer {worker_token}"}, json=payload, timeout=30)
        assert r1.status_code == 200, r1.text
        r2 = requests.post(f"{API}/worker/checkin", headers={"Authorization": f"Bearer {worker_token}"}, json=payload, timeout=30)
        assert r2.status_code == 200, r2.text
        assert r1.json()["checkin_id"] == r2.json()["checkin_id"], "same client_event_id must return same checkin_id"

        # Only one row in GET
        lst = requests.get(f"{API}/worker/checkins", headers={"Authorization": f"Bearer {worker_token}"}, timeout=30).json()
        matches = [x for x in lst if x.get("site") == "TEST_iter84_idem"]
        assert len(matches) == 1, f"expected 1 row, got {len(matches)}"

    def test_checkin_shows_in_history(self, worker_token):
        cid = f"evt_{uuid.uuid4().hex}"
        site = f"TEST_iter84_hist_{cid[:6]}"
        r = requests.post(f"{API}/worker/checkin", headers={"Authorization": f"Bearer {worker_token}"},
                          json={"site": site, "client_event_id": cid}, timeout=30)
        assert r.status_code == 200
        lst = requests.get(f"{API}/worker/checkins", headers={"Authorization": f"Bearer {worker_token}"}, timeout=30).json()
        assert any(x.get("site") == site for x in lst)


# ---------- Incident idempotency ----------

class TestIncidentIdempotency:
    def test_create_incident_with_client_event_id(self, owner_token):
        cid = f"evt_{uuid.uuid4().hex}"
        payload = {
            "title": "TEST_iter84 incident",
            "description": "Trip hazard near site entry",
            "severity": "minor",
            "incident_type": "near_miss",
            "occurred_at": datetime.now(timezone.utc).isoformat(),
            "client_event_id": cid,
        }
        r1 = requests.post(f"{API}/incidents", headers={"Authorization": f"Bearer {owner_token}"}, json=payload, timeout=30)
        assert r1.status_code in (200, 201), r1.text
        r2 = requests.post(f"{API}/incidents", headers={"Authorization": f"Bearer {owner_token}"}, json=payload, timeout=30)
        assert r2.status_code in (200, 201), r2.text
        # incident_id should match
        id1 = r1.json().get("incident_id") or r1.json().get("id")
        id2 = r2.json().get("incident_id") or r2.json().get("id")
        assert id1 and id1 == id2, f"idempotency broken: {id1} vs {id2}"

    def test_get_incidents_includes_created(self, owner_token):
        r = requests.get(f"{API}/incidents", headers={"Authorization": f"Bearer {owner_token}"}, timeout=30)
        assert r.status_code == 200
        titles = [i.get("title", "") for i in r.json()]
        assert any("TEST_iter84 incident" in t for t in titles)


# ---------- Google session response shape (code check only) ----------

class TestGoogleSessionShape:
    def test_response_model_includes_session_token(self):
        """Grep code: /app/backend/routes/auth.py must return `session_token` in the google-session response."""
        with open("/app/backend/routes/auth.py", "r", encoding="utf-8") as f:
            src = f.read()
        # find the function
        assert '"/auth/google-session"' in src
        # extract body until next route decorator
        idx = src.find('async def google_session')
        nxt = src.find('@api_router', idx + 1)
        body = src[idx: nxt if nxt != -1 else len(src)]
        assert '"session_token": session_token' in body, "session_token not returned in google-session response"

    def test_invalid_session_rejected(self):
        r = requests.post(f"{API}/auth/google-session", json={"session_id": f"bogus_{uuid.uuid4().hex}"}, timeout=30)
        assert r.status_code in (401, 400), r.text
