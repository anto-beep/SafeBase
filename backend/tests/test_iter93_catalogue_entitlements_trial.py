"""Iter93 — catalogue/quotes, entitlements, trial lifecycle, 42 role accounts, Word doc.
Covers: GET /api/catalogue, POST /api/quotes (eligible/hard-limit/unknown-tier/invalid-id),
register with invalid quote_id, role-account logins + isolation, worker POST /api/workers 403,
owner POST /api/workers OK, GET /api/entitlements, GET /api/capabilities (entitlement),
trial expired owner (TRIAL_EXPIRED on POST /api/workers, OK GET, OK /api/exports,
GET /api/trial/handover, PUT /api/trial/fallback-route), Word doc 200 docx, demo regression.
"""
import io
import os
import zipfile

import pytest
import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
ROLE_PW = "SafeBase!Test26"
TRIAL_EMAIL = "trialtest_6052@example.com.au"
TRIAL_PW = "Kx9#mPq2vLr8!"


def login(email, password):
    r = requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": password}, timeout=20)
    return r


def auth_headers(email, password):
    r = login(email, password)
    assert r.status_code == 200, f"login failed {email}: {r.status_code} {r.text[:200]}"
    j = r.json()
    tok = j.get("access_token") or j.get("token") or j.get("jwt")
    assert tok, f"no token in login response: {j}"
    return {"Authorization": f"Bearer {tok}"}


# --- Catalogue ------------------------------------------------------------
class TestCatalogue:
    def test_catalogue_public(self):
        r = requests.get(f"{BASE}/api/catalogue", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["currency"] == "AUD"
        assert d["plans"] == ["essential", "professional", "enterprise"]
        for seg in ("trades", "retail", "hospitality", "transport", "aged_care", "ndis", "allied"):
            assert seg in d["segments"], seg
        assert "Network" not in str(d.get("plans"))


# --- Quotes ---------------------------------------------------------------
class TestQuotes:
    def test_eligible(self):
        r = requests.post(f"{BASE}/api/quotes", json={"segment": "trades", "tier": "professional", "interval": "monthly", "qty": 20, "sites": 2}, timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["eligible"] is True
        assert "quote_id" in d
        assert d["monthly_cents"] > 0

    def test_hard_limit(self):
        r = requests.post(f"{BASE}/api/quotes", json={"segment": "trades", "tier": "essential", "interval": "monthly", "qty": 5, "sites": 2}, timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["eligible"] is False
        assert d["reason_code"] == "HARD_LIMIT"

    def test_unknown_tier(self):
        r = requests.post(f"{BASE}/api/quotes", json={"segment": "trades", "tier": "network", "interval": "monthly", "qty": 5, "sites": 1}, timeout=15)
        assert r.status_code in (400, 422)
        body = r.json()
        assert "UNKNOWN_TIER" in str(body)

    def test_register_invalid_quote_id(self):
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": f"TEST_iter93_bad_{os.urandom(3).hex()}@example.com",
            "password": "Str0ng!Pass123",
            "name": "TEST iter93",
            "business_name": "TEST co",
            "industry": "trades",
            "quote_id": "bogus.signature",
        }, timeout=20)
        assert r.status_code in (400, 422), r.text[:300]
        assert "QUOTE_INVALID" in r.text


# --- 42 role accounts -----------------------------------------------------
SPOT = [
    ("worker.retail@test.safebase.com.au", "worker"),
    ("billing.ndis@test.safebase.com.au", "billing"),
    ("admin.hospitality@test.safebase.com.au", "admin"),
    ("safety.agedcare@test.safebase.com.au", "safety"),
    ("owner.trades@test.safebase.com.au", "owner"),
]


class TestRoleAccounts:
    @pytest.mark.parametrize("email,role", SPOT)
    def test_login(self, email, role):
        r = login(email, ROLE_PW)
        assert r.status_code == 200, f"{email} -> {r.status_code} {r.text[:200]}"

    def test_worker_cannot_create_workers(self):
        h = auth_headers("worker.retail@test.safebase.com.au", ROLE_PW)
        r = requests.post(f"{BASE}/api/workers", json={"name": "TEST_iter93 blocked", "email": "TEST_iter93_blk@example.com", "role": "worker", "phone": "0400000001"}, headers=h, timeout=20)
        assert r.status_code == 403, f"worker got {r.status_code} on POST /api/workers: {r.text[:200]}"

    def test_owner_can_create_worker(self):
        h = auth_headers("owner.trades@test.safebase.com.au", ROLE_PW)
        payload = {"name": "TEST_iter93 w", "email": f"TEST_iter93_{os.urandom(3).hex()}@example.com", "role": "worker", "phone": "0400000002"}
        r = requests.post(f"{BASE}/api/workers", json=payload, headers=h, timeout=20)
        assert r.status_code in (200, 201), f"owner POST /api/workers {r.status_code}: {r.text[:300]}"
        wid = (r.json() or {}).get("worker_id") or (r.json() or {}).get("id")
        # Cleanup
        if wid:
            requests.delete(f"{BASE}/api/workers/{wid}", headers=h, timeout=15)

    def test_tenant_isolation(self):
        """Owner of trades should not see retail-owner-only data; we just assert worker listings differ by tenant."""
        h_trades = auth_headers("owner.trades@test.safebase.com.au", ROLE_PW)
        h_retail = auth_headers("owner.retail@test.safebase.com.au", ROLE_PW)
        a = requests.get(f"{BASE}/api/workers", headers=h_trades, timeout=20)
        b = requests.get(f"{BASE}/api/workers", headers=h_retail, timeout=20)
        assert a.status_code == 200 and b.status_code == 200
        ids_a = {w.get("worker_id") or w.get("id") for w in (a.json().get("workers") if isinstance(a.json(), dict) else a.json())}
        ids_b = {w.get("worker_id") or w.get("id") for w in (b.json().get("workers") if isinstance(b.json(), dict) else b.json())}
        assert ids_a.isdisjoint(ids_b) or (not ids_a and not ids_b), "Tenant isolation leak between trades & retail owners"


# --- Word doc -------------------------------------------------------------
class TestWordDoc:
    def test_docx_download(self):
        r = requests.get(f"{BASE}/downloads/safebase-test-accounts-dfc1937f93e7.docx", timeout=25)
        assert r.status_code == 200
        ct = r.headers.get("content-type", "")
        assert "wordprocessingml" in ct, ct
        # Valid docx is a zip
        z = zipfile.ZipFile(io.BytesIO(r.content))
        assert "word/document.xml" in z.namelist()


# --- Entitlements & capabilities -----------------------------------------
class TestEntitlements:
    def test_entitlements_owner(self):
        h = auth_headers("owner.trades@test.safebase.com.au", ROLE_PW)
        r = requests.get(f"{BASE}/api/entitlements", headers=h, timeout=20)
        assert r.status_code == 200
        d = r.json()
        for k in ("account_state", "write_allowed", "trial", "dimensions"):
            assert k in d, f"missing {k} in entitlements"

    def test_capabilities_contains_entitlement(self):
        h = auth_headers("owner.trades@test.safebase.com.au", ROLE_PW)
        r = requests.get(f"{BASE}/api/capabilities", headers=h, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "entitlement" in d, f"GET /api/capabilities has no entitlement key: {list(d.keys())[:20]}"
        ent = d["entitlement"]
        for k in ("account_state", "write_allowed", "trial", "dimensions"):
            assert k in ent


# --- Trial expiry ---------------------------------------------------------
class TestTrialExpired:
    def test_login(self):
        r = login(TRIAL_EMAIL, TRIAL_PW)
        assert r.status_code == 200, r.text[:300]

    def test_read_only_state(self):
        h = auth_headers(TRIAL_EMAIL, TRIAL_PW)
        r = requests.get(f"{BASE}/api/entitlements", headers=h, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["account_state"] == "read_only", d["account_state"]
        assert d["write_allowed"] is False

    def test_write_blocked_with_trial_expired(self):
        h = auth_headers(TRIAL_EMAIL, TRIAL_PW)
        r = requests.post(f"{BASE}/api/workers", json={"name": "TEST_iter93 ro", "role": "worker", "email": "TEST_iter93_ro@example.com", "phone": "0400000003"}, headers=h, timeout=20)
        assert r.status_code == 403, f"{r.status_code}: {r.text[:200]}"
        assert "TRIAL_EXPIRED" in r.text or "trial" in r.text.lower()

    def test_reads_ok(self):
        h = auth_headers(TRIAL_EMAIL, TRIAL_PW)
        r = requests.get(f"{BASE}/api/workers", headers=h, timeout=20)
        assert r.status_code == 200

    def test_export_zip(self):
        h = auth_headers(TRIAL_EMAIL, TRIAL_PW)
        r = requests.post(f"{BASE}/api/exports", headers=h, timeout=60)
        assert r.status_code == 200
        assert "zip" in r.headers.get("content-type", "").lower()
        z = zipfile.ZipFile(io.BytesIO(r.content))
        assert "manifest.json" in z.namelist()

    def test_trial_handover(self):
        h = auth_headers(TRIAL_EMAIL, TRIAL_PW)
        r = requests.get(f"{BASE}/api/trial/handover", headers=h, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "items" in d and "state" in d

    def test_fallback_route_put(self):
        h = auth_headers(TRIAL_EMAIL, TRIAL_PW)
        r = requests.put(f"{BASE}/api/trial/fallback-route", json={"label": "TEST_iter93 route", "contact": "TEST_iter93 contact"}, headers=h, timeout=20)
        assert r.status_code == 200, r.text[:300]


# --- Regression: existing demo logins ------------------------------------
class TestDemoRegression:
    @pytest.mark.parametrize("email,pw", [
        ("owner@safetradie.demo", "Demo@1234"),
        ("worker@safetradie.demo", "Demo@1234"),
        ("safebaseadmin@test.com", "SafeBaseAdmin#2026"),
    ])
    def test_login(self, email, pw):
        r = login(email, pw)
        assert r.status_code == 200, f"{email} regressed: {r.status_code} {r.text[:200]}"
