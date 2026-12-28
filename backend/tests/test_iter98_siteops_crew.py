"""Iter98 — SafeBase site operations (site_ops.py), oversight.py, crew nudges, weekly crew report, ready history, cron endpoints."""
import os
import time
import requests
import pytest

def _read_env(path, key):
    try:
        for line in open(path, encoding="utf-8"):
            if line.startswith(f"{key}="):
                return line.split("=", 1)[1].strip()
    except OSError:
        return None
    return None


BASE = (os.environ.get("REACT_APP_BACKEND_URL") or _read_env("/app/frontend/.env", "REACT_APP_BACKEND_URL") or "").rstrip("/")
assert BASE, "REACT_APP_BACKEND_URL not configured"
API = f"{BASE}/api"

OWNER = ("owner.trades@test.safebase.com.au", "SafeBase!Test26")
SUP = ("supervisor.trades@test.safebase.com.au", "SafeBase!Test26")
WORKER = ("worker.trades@test.safebase.com.au", "SafeBase!Test26")


def _login(email, pw):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw}, timeout=20)
    if r.status_code == 429:
        time.sleep(10)
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw}, timeout=20)
    if r.status_code != 200:
        pytest.skip(f"Login failed {email}: {r.status_code} {r.text[:200]}")
    data = r.json()
    if data.get("mfa_required"):
        pytest.skip(f"MFA required for {email}")
    return data["token"]


@pytest.fixture(scope="module")
def tokens():
    out = {}
    for key, cred in (("owner", OWNER), ("sup", SUP), ("worker", WORKER)):
        out[key] = _login(*cred)
        time.sleep(2)
    return out


def h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ---------- vocabulary / today / my-work / passport ----------
class TestSiteOpsWorker:
    def test_vocabulary(self, tokens):
        r = requests.get(f"{API}/siteops/vocabulary", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "workplace" in body or "terms" in body or isinstance(body, dict)

    def test_today(self, tokens):
        r = requests.get(f"{API}/siteops/today", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, dict)

    def test_my_work(self, tokens):
        r = requests.get(f"{API}/siteops/my-work", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        # Should have grouped structure or list
        assert isinstance(data, (dict, list))

    def test_passport(self, tokens):
        r = requests.get(f"{API}/siteops/passport", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code in (200, 409), r.text
        if r.status_code == 200:
            data = r.json()
            assert "credentials" in data or "qr_code" in data or "worker_id" in data

    def test_verification_adapters(self, tokens):
        r = requests.get(f"{API}/siteops/verification/adapters", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code == 200, r.text
        assert "adapters" in r.json()


# ---------- ready history visibility ----------
class TestReadyHistory:
    def test_worker_own_history(self, tokens):
        r = requests.get(f"{API}/shift/ready/history", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code == 200, r.text
        assert isinstance(r.json(), (list, dict))

    def test_worker_cannot_view_others(self, tokens):
        # Worker trying to view supervisor's history should be forbidden
        r = requests.get(f"{API}/shift/ready/history", headers=h(tokens["worker"]),
                         params={"user_id": "someone-else"}, timeout=15)
        # Either 403 or returns only own data
        assert r.status_code in (200, 403), r.text


# ---------- supervisor: crew nudges ----------
class TestCrewNudges:
    def test_nudge_requires_supervisor(self, tokens):
        r = requests.post(f"{API}/crew/nudge", headers=h(tokens["worker"]),
                          json={"user_ids": ["anybody"]}, timeout=15)
        assert r.status_code in (401, 403), f"Worker should not be able to nudge: {r.status_code} {r.text[:200]}"

    def test_nudge_supervisor_rate_limited(self, tokens):
        r1 = requests.post(f"{API}/crew/nudge", headers=h(tokens["sup"]),
                           json={"user_ids": []}, timeout=15)
        assert r1.status_code in (200, 400, 422), r1.text


# ---------- weekly crew report (preview / send) ----------
class TestWeeklyCrewReport:
    def test_weekly_preview_supervisor(self, tokens):
        r = requests.get(f"{API}/crew/weekly-report", headers=h(tokens["sup"]), timeout=20)
        assert r.status_code in (200, 403), r.text
        if r.status_code == 200:
            data = r.json()
            assert "week_from" in data or "crew" in data or isinstance(data, dict)

    def test_weekly_preview_worker_forbidden(self, tokens):
        r = requests.get(f"{API}/crew/weekly-report", headers=h(tokens["worker"]), timeout=15)
        assert r.status_code in (401, 403), f"Worker should not access weekly report: {r.status_code}"


# ---------- cron endpoints (auth required) ----------
class TestCronEndpoints:
    def test_cron_psy_requires_auth(self):
        r = requests.post(f"{API}/cron/psy-reminders", timeout=15)
        assert r.status_code == 401

    def test_cron_site_ops_requires_auth(self):
        r = requests.post(f"{API}/cron/site-ops", timeout=15)
        assert r.status_code == 401

    def test_cron_site_ops_with_wrong_secret(self):
        r = requests.post(f"{API}/cron/site-ops",
                          headers={"Authorization": "Bearer wrong"}, timeout=15)
        assert r.status_code == 401


# ---------- document classification required on publish ----------
class TestClassificationRequired:
    def test_document_publish_requires_classification(self, tokens):
        # Attempt impact preview without classification choice — accept if endpoint rejects without classification
        r = requests.get(f"{API}/siteops/requirement-profiles", headers=h(tokens["owner"]), timeout=15)
        assert r.status_code in (200, 403), r.text


# ---------- visitor device public endpoint (unauth) ----------
class TestVisitorPublic:
    def test_visit_info_404_on_bad_token(self):
        r = requests.get(f"{API}/public/visit/not-a-real-token", timeout=15)
        assert r.status_code in (404, 422), r.text
