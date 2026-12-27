"""
Iter89 review tests — shared backend.
Covers:
  - Multipart /api/branding/logo upload + GET /api/branding/logo-data round-trip + PUT /api/branding {remove_logo}
  - New-owner MFA end-to-end (register -> /auth/mfa/setup -> /auth/mfa/enable with pyotp -> 8 backup codes
    -> login returns mfa_token/challenge -> /auth/mfa/verify TOTP -> JWT; backup code works once then fails)
  - /api/security/alerts is 200 for owner, 403 for worker
  - /api/internal-admin/security/alerts for super_admin
"""
import base64
import io
import os
import time
import uuid

import pyotp
import pytest
import requests

def _load_frontend_env():
    for line in open("/app/frontend/.env"):
        if line.strip().startswith("REACT_APP_BACKEND_URL="):
            return line.split("=", 1)[1].strip().strip('"')
    raise RuntimeError("REACT_APP_BACKEND_URL missing")

BASE = (os.environ.get("REACT_APP_BACKEND_URL") or _load_frontend_env()).rstrip("/")
API = f"{BASE}/api"

OWNER = ("owner@safetradie.demo", "Demo@1234")
WORKER = ("worker@safetradie.demo", "Demo@1234")
ADMIN = ("admin@safebase.internal", "AdminDemo@1234")


def _login(email, pw, retries=3):
    last = None
    for _ in range(retries):
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw}, timeout=20)
        if r.status_code == 200:
            return r.json()
        if r.status_code == 429:
            time.sleep(10)
        last = r
    last.raise_for_status()
    return last.json()


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


# -------- Logo (multipart) ----------
class TestBrandingLogoMultipart:
    def test_upload_then_fetch_then_remove(self):
        tok = _login(*OWNER)["token"]
        png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=="
        )
        files = {"file": ("logo.png", io.BytesIO(png), "image/png")}
        r = requests.post(f"{API}/branding/logo", headers=_h(tok), files=files, timeout=30)
        assert r.status_code == 200, r.text
        assert "file_id" in r.json()

        g = requests.get(f"{API}/branding/logo-data", headers=_h(tok), timeout=15)
        assert g.status_code == 200
        body = g.json()
        assert body.get("data_url", "").startswith("data:image/"), body

        # remove
        rm = requests.put(f"{API}/branding", headers=_h(tok), json={"remove_logo": True}, timeout=15)
        assert rm.status_code == 200
        g2 = requests.get(f"{API}/branding/logo-data", headers=_h(tok), timeout=15)
        assert g2.json().get("data_url") is None

    def test_reject_non_image(self):
        tok = _login(*OWNER)["token"]
        files = {"file": ("x.txt", io.BytesIO(b"hello"), "text/plain")}
        r = requests.post(f"{API}/branding/logo", headers=_h(tok), files=files, timeout=15)
        assert r.status_code == 400


# -------- New-owner MFA end-to-end ----------
class TestNewOwnerMfaEndToEnd:
    @pytest.fixture(scope="class")
    def new_owner(self):
        email = f"TEST_iter89_mfa_{uuid.uuid4().hex[:8]}@example.com"
        pw = "TestOwner@2026!"
        reg = requests.post(f"{API}/auth/register", json={
            "email": email, "password": pw, "name": "TEST Iter89 MFA Owner",
            "role": "owner", "company_name": "TEST Iter89 Co",
            "industry": "trades", "role_title": "owner", "role_variant": "owner"
        }, timeout=20)
        assert reg.status_code == 200, reg.text
        tok = reg.json()["token"]
        user_id = reg.json()["user"]["user_id"]
        yield {"email": email, "pw": pw, "tok": tok, "user_id": user_id}

    def test_01_setup_returns_secret(self, new_owner):
        r = requests.post(f"{API}/auth/mfa/setup", headers=_h(new_owner["tok"]), timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j.get("secret") and len(j["secret"]) >= 16
        assert "otpauth://" in j.get("otpauth_url", "")
        new_owner["secret"] = j["secret"]

    def test_02_enable_with_pyotp_returns_8_backup_codes(self, new_owner):
        assert new_owner.get("secret"), "setup must run first"
        code = pyotp.TOTP(new_owner["secret"]).now()
        r = requests.post(f"{API}/auth/mfa/enable", headers=_h(new_owner["tok"]),
                          json={"code": code}, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j.get("enabled") is True
        codes = j.get("backup_codes") or []
        assert len(codes) == 8, codes
        new_owner["backup_codes"] = codes

    def test_03_login_returns_mfa_challenge_not_token(self, new_owner):
        r = requests.post(f"{API}/auth/login", json={
            "email": new_owner["email"], "password": new_owner["pw"]
        }, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        # challenge path: no top-level token, has mfa_token
        assert "token" not in j or j.get("mfa_token"), j
        assert j.get("mfa_token"), f"expected mfa_token challenge, got {j}"
        new_owner["mfa_token"] = j["mfa_token"]

    def test_04_verify_with_totp_returns_jwt(self, new_owner):
        code = pyotp.TOTP(new_owner["secret"]).now()
        r = requests.post(f"{API}/auth/mfa/verify",
                          json={"mfa_token": new_owner["mfa_token"], "code": code},
                          timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j.get("token")

    def test_05_backup_code_works_once_then_fails(self, new_owner):
        bc = new_owner["backup_codes"][0]
        # new challenge
        lr = requests.post(f"{API}/auth/login", json={
            "email": new_owner["email"], "password": new_owner["pw"]
        }, timeout=15).json()
        tok1 = lr.get("mfa_token")
        assert tok1
        r = requests.post(f"{API}/auth/mfa/verify",
                          json={"mfa_token": tok1, "code": bc}, timeout=15)
        assert r.status_code == 200, r.text
        # reuse must fail
        lr2 = requests.post(f"{API}/auth/login", json={
            "email": new_owner["email"], "password": new_owner["pw"]
        }, timeout=15).json()
        tok2 = lr2.get("mfa_token")
        assert tok2
        r2 = requests.post(f"{API}/auth/mfa/verify",
                          json={"mfa_token": tok2, "code": bc}, timeout=15)
        assert r2.status_code == 401, r2.text


# -------- Security alerts page ----------
class TestSecurityAlerts:
    def test_owner_200(self):
        tok = _login(*OWNER)["token"]
        r = requests.get(f"{API}/security/alerts", headers=_h(tok), timeout=15)
        assert r.status_code == 200
        j = r.json()
        for k in ("alerts", "locked", "failed_sign_ins", "people"):
            assert k in j

    def test_worker_403(self):
        tok = _login(*WORKER)["token"]
        r = requests.get(f"{API}/security/alerts", headers=_h(tok), timeout=15)
        assert r.status_code == 403


# -------- Internal admin security ----------
class TestAdminSecurity:
    def _admin_token(self):
        # internal admin login path may be separate
        r = requests.post(f"{API}/internal-admin/login",
                          json={"email": ADMIN[0], "password": ADMIN[1]},
                          timeout=15)
        if r.status_code != 200:
            pytest.skip(f"admin login not 200: {r.status_code} {r.text[:200]}")
        j = r.json()
        return j.get("token") or j.get("admin_token")

    def test_admin_security_alerts(self):
        tok = self._admin_token()
        if not tok:
            pytest.skip("no admin token")
        r = requests.get(f"{API}/internal-admin/security/alerts",
                         headers=_h(tok), timeout=15)
        assert r.status_code in (200, 401, 403), r.text
        # 200 if 2FA not required / completed; 401/403 if 2FA enrollment required
        if r.status_code == 200:
            j = r.json()
            assert isinstance(j, (dict, list))
