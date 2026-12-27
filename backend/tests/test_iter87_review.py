"""Iter 87 backend regression for latest review batch:
  - POST /api/files safety (EICAR, exe-as-pdf, oversize image, valid png)
  - Security alert created on malware reject
  - POST /api/assets/{id}/prestart rejects non-image data URL
  - Branding: upload logo + GET /api/branding/logo-data returns data_url, then remove_logo
  - GET /api/auth/mfa/status for owner (owner is mfa_exempt per seed)
  - GET /api/security/alerts allowed for owner, blocked for worker
"""
import base64
import io
import os
import re
import time
import uuid
from pathlib import Path

import pytest
import requests

# Load REACT_APP_BACKEND_URL from /app/frontend/.env
ENV = Path("/app/frontend/.env").read_text()
BASE_URL = re.search(r"REACT_APP_BACKEND_URL=(\S+)", ENV).group(1).rstrip("/")
API = f"{BASE_URL}/api"

OWNER = {"email": "owner@safetradie.demo", "password": "Demo@1234"}
WORKER = {"email": "worker@safetradie.demo", "password": "Demo@1234"}


def _login(creds):
    r = requests.post(f"{API}/auth/login", json=creds, timeout=30)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text[:300]}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def owner_token():
    return _login(OWNER)


@pytest.fixture(scope="module")
def worker_token():
    try:
        return _login(WORKER)
    except AssertionError:
        pytest.skip("worker login unavailable")


@pytest.fixture(scope="module")
def owner_headers(owner_token):
    return {"Authorization": f"Bearer {owner_token}"}


# Tiny valid PNG (1x1 transparent)
PNG_1X1 = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)


# ---------- Upload safety ----------
class TestUploadSafety:
    def test_eicar_rejected_and_alert_created(self, owner_headers):
        eicar = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
        files = {"file": ("test_eicar.txt", io.BytesIO(eicar), "text/plain")}
        r = requests.post(f"{API}/files", headers=owner_headers,
                          files=files, data={"record_type": "misc", "record_id": "x", "purpose": "attachment"}, timeout=30)
        assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text[:200]}"
        body = r.json()
        msg = str(body).lower()
        assert "virus" in msg or "failed our virus check" in msg or "eicar" in msg, f"message not virus-y: {body}"

        # Allow eventual write — then check security alerts
        time.sleep(0.5)
        a = requests.get(f"{API}/security/alerts", headers=owner_headers, timeout=15)
        assert a.status_code == 200, a.text[:200]
        alerts = a.json().get("alerts", [])
        assert any(("virus" in (al.get("kind", "") + al.get("detail", "")).lower()
                    or "eicar" in (al.get("detail") or "").lower()) for al in alerts), \
            f"no virus alert in {[(al.get('kind'), al.get('detail')) for al in alerts[:10]]}"

    def test_exe_renamed_as_pdf_rejected(self, owner_headers):
        # MZ header disguised as .pdf
        data = b"MZ\x90\x00" + b"\x00" * 128 + b"This program cannot be run in DOS mode."
        files = {"file": ("not_really.pdf", io.BytesIO(data), "application/pdf")}
        r = requests.post(f"{API}/files", headers=owner_headers,
                          files=files, data={"record_type": "misc", "record_id": "x", "purpose": "attachment"}, timeout=30)
        assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text[:200]}"

    def test_valid_png_accepted(self, owner_headers):
        files = {"file": (f"TEST_iter87_{uuid.uuid4().hex[:6]}.png", io.BytesIO(PNG_1X1), "image/png")}
        r = requests.post(f"{API}/files", headers=owner_headers,
                          files=files, data={"record_type": "misc", "record_id": "iter87", "purpose": "attachment"}, timeout=30)
        assert r.status_code == 200, f"png rejected: {r.status_code} {r.text[:200]}"
        f = r.json()
        assert f.get("file_id"), f"no file_id in {f}"
        # cleanup
        requests.delete(f"{API}/files/{f['file_id']}", headers=owner_headers, timeout=10)

    def test_oversize_image_rejected(self, owner_headers):
        # Build a 9 MB fake PNG (valid signature + padding) — must exceed 8MB image cap
        big = b"\x89PNG\r\n\x1a\n" + b"\x00" * (9 * 1024 * 1024)
        files = {"file": ("huge.png", io.BytesIO(big), "image/png")}
        r = requests.post(f"{API}/files", headers=owner_headers,
                          files=files, data={"record_type": "misc", "record_id": "iter87", "purpose": "attachment"}, timeout=30)
        assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text[:200]}"
        assert "mb" in r.text.lower() or "8 mb" in r.text.lower() or "image" in r.text.lower()


# ---------- Asset pre-start photo validation ----------
class TestAssetPrestartPhoto:
    def test_prestart_rejects_fake_photo(self, owner_headers):
        # Create a TEST asset
        aid = None
        try:
            # Get a site first
            sites = requests.get(f"{API}/sites", headers=owner_headers, timeout=10).json()
            site_name = (sites[0].get("name") if sites else "Site")
            payload = {"name": f"TEST_iter87_asset_{uuid.uuid4().hex[:6]}",
                       "asset_type": "tool",
                       "asset_number": f"TEST-{uuid.uuid4().hex[:6]}",
                       "site": site_name,
                       "next_service_date": "2030-12-31",
                       "prestart_items": ["Guards in place"]}
            c = requests.post(f"{API}/assets", headers=owner_headers, json=payload, timeout=20)
            assert c.status_code in (200, 201), f"create asset failed: {c.status_code} {c.text[:200]}"
            aid = c.json().get("asset_id") or c.json().get("id")
            assert aid, f"no asset id in {c.json()}"
            # Fake "image" data URL (base64 of plain text, not real image bytes)
            fake = "data:image/png;base64," + base64.b64encode(b"not-a-real-image").decode()
            body = {"items": {"Guards in place": "fail"},
                    "photos": {"Guards in place": fake},
                    "notes": "iter87 fake photo test"}
            r = requests.post(f"{API}/assets/{aid}/prestart", headers=owner_headers, json=body, timeout=30)
            assert r.status_code == 400, f"expected 400 for fake photo, got {r.status_code}: {r.text[:300]}"
        finally:
            if aid:
                requests.delete(f"{API}/assets/{aid}", headers=owner_headers, timeout=10)


# ---------- Branding logo ----------
class TestBrandingLogo:
    def test_upload_logo_and_fetch_data_url_then_remove(self, owner_headers):
        files = {"file": ("TEST_iter87_logo.png", io.BytesIO(PNG_1X1), "image/png")}
        up = requests.post(f"{API}/branding/logo", headers=owner_headers, files=files, timeout=30)
        assert up.status_code == 200, f"logo upload failed: {up.status_code} {up.text[:200]}"
        fid = up.json().get("file_id")
        assert fid

        g = requests.get(f"{API}/branding/logo-data", headers=owner_headers, timeout=15)
        assert g.status_code == 200, g.text[:200]
        d = g.json()
        assert d.get("data_url", "").startswith("data:image/"), f"bad data_url: {str(d)[:200]}"
        assert d.get("file_id") == fid

        # Cleanup — remove logo as the review notes requested
        rm = requests.put(f"{API}/branding", headers=owner_headers, json={"remove_logo": True}, timeout=15)
        assert rm.status_code == 200
        g2 = requests.get(f"{API}/branding/logo-data", headers=owner_headers, timeout=15)
        assert g2.status_code == 200
        assert g2.json().get("data_url") is None


# ---------- MFA status and Security alerts access ----------
class TestMfaAndSecurityAccess:
    def test_owner_mfa_status(self, owner_headers):
        r = requests.get(f"{API}/auth/mfa/status", headers=owner_headers, timeout=15)
        assert r.status_code == 200, r.text[:200]
        j = r.json()
        assert "enabled" in j and "required" in j

    def test_owner_security_alerts_ok(self, owner_headers):
        r = requests.get(f"{API}/security/alerts", headers=owner_headers, timeout=15)
        assert r.status_code == 200, r.text[:200]
        j = r.json()
        assert "alerts" in j and "locked" in j and "people" in j

    def test_worker_security_alerts_forbidden(self, worker_token):
        r = requests.get(f"{API}/security/alerts",
                         headers={"Authorization": f"Bearer {worker_token}"}, timeout=15)
        assert r.status_code == 403, f"expected 403 got {r.status_code}: {r.text[:200]}"
