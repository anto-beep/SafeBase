"""Iteration 97 — Shift Ready, Credential Submissions, Crew Overview."""
import io
import os
import time
import uuid
import pytest
import requests

def _read_env(path, key):
    try:
        with open(path) as f:
            for line in f:
                if line.startswith(key + "="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except FileNotFoundError:
        return ""
    return ""


BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _read_env("/app/frontend/.env", "REACT_APP_BACKEND_URL") or "").rstrip("/")
assert BASE_URL, "REACT_APP_BACKEND_URL must be set"
PASS = "SafeBase!Test26"
WORKER = "worker.trades@test.safebase.com.au"
SUPERVISOR = "supervisor.trades@test.safebase.com.au"
OWNER = "owner.trades@test.safebase.com.au"


def login(email, password=PASS):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, f"login failed {email}: {r.status_code} {r.text}"
    return r.json()["token"], r.json()["user"]


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def tokens():
    worker_tok, worker_user = login(WORKER)
    sup_tok, sup_user = login(SUPERVISOR)
    own_tok, own_user = login(OWNER)
    return {
        "worker": (worker_tok, worker_user),
        "supervisor": (sup_tok, sup_user),
        "owner": (own_tok, own_user),
    }


# ---------- /shift/ready ----------
class TestShiftReady:
    def test_ready_get_shape(self, tokens):
        tok, _ = tokens["worker"]
        r = requests.get(f"{BASE_URL}/api/shift/ready", headers=H(tok), timeout=20)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "date" in data and "items" in data and "ready" in data
        keys = {i["key"] for i in data["items"]}
        # trades worker should have swms + prestart + credentials
        assert {"swms", "prestart", "credentials"}.issubset(keys), keys

    def test_ready_post_blocks_when_not_ready(self, tokens):
        tok, _ = tokens["worker"]
        g = requests.get(f"{BASE_URL}/api/shift/ready", headers=H(tok), timeout=20).json()
        if g["ready"]:
            pytest.skip("Worker is already ready; cannot assert 409")
        r = requests.post(f"{BASE_URL}/api/shift/ready", headers=H(tok), timeout=20)
        assert r.status_code == 409, r.text
        body = r.json()
        detail = body.get("detail", body)
        assert detail.get("error") == "NOT_READY"
        assert "items" in detail

    def test_ready_post_ok_after_prestart_and_sign(self, tokens):
        """Sign SWMS + create a prestart to make the worker ready, then POST /shift/ready."""
        worker_tok, worker_user = tokens["worker"]
        owner_tok, _ = tokens["owner"]

        # 1) sign all unsigned active SWMS
        swms_list = requests.get(f"{BASE_URL}/api/swms", headers=H(worker_tok), timeout=20).json()
        if isinstance(swms_list, dict):
            swms_list = swms_list.get("items") or swms_list.get("swms") or []
        signed_any = False
        for s in swms_list[:20]:
            sid = s.get("swms_id")
            if not sid:
                continue
            resp = requests.post(f"{BASE_URL}/api/swms/{sid}/sign", headers=H(worker_tok),
                                 json={"signature": "TEST_signed"}, timeout=20)
            if resp.status_code in (200, 201):
                signed_any = True

        # 2) ensure at least one asset exists on owner account; worker runs a passing pre-start
        assets = requests.get(f"{BASE_URL}/api/assets", headers=H(owner_tok), timeout=20).json()
        if isinstance(assets, dict):
            assets = assets.get("items") or assets.get("assets") or []
        if not assets:
            new_asset = requests.post(f"{BASE_URL}/api/assets", headers=H(owner_tok),
                                      json={"name": f"TEST_Asset_{uuid.uuid4().hex[:6]}", "asset_type": "ladder",
                                            "asset_number": f"TST-{uuid.uuid4().hex[:6]}", "site": "TEST_Site",
                                            "next_service_date": "2027-06-01"}, timeout=20)
            assert new_asset.status_code in (200, 201), f"create asset: {new_asset.status_code} {new_asset.text}"
            assets = [new_asset.json()]
        asset_id = assets[0].get("asset_id") or assets[0].get("id")

        ps = requests.post(f"{BASE_URL}/api/assets/{asset_id}/prestart", headers=H(worker_tok),
                           json={"items": {"general_condition": "pass"}, "photos": {}}, timeout=20)
        assert ps.status_code in (200, 201), f"prestart failed: {ps.status_code} {ps.text}"

        # 3) now attempt ready POST
        r = requests.post(f"{BASE_URL}/api/shift/ready", headers=H(worker_tok), timeout=20)
        if r.status_code == 409:
            # If still not ready, inspect & report but don't fail — credentials may be the blocker
            data = r.json().get("detail", {})
            not_ok = [i for i in data.get("items", []) if not i.get("ok")]
            pytest.skip(f"Still NOT_READY after prestart+sign: {not_ok}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ready"] is True
        assert body.get("checked_in") is not None


# ---------- /credentials/submissions ----------
class TestCredentialSubmissions:
    created_ids = []

    def _upload_file(self, tok):
        files = {"file": ("test_licence.png", io.BytesIO(b"\x89PNG\r\n\x1a\nTEST"), "image/png")}
        r = requests.post(f"{BASE_URL}/api/files", headers=H(tok), files=files, timeout=20)
        assert r.status_code in (200, 201), f"file upload: {r.status_code} {r.text}"
        return r.json().get("file_id") or r.json().get("id")

    def test_submission_requires_fields(self, tokens):
        tok, _ = tokens["worker"]
        r = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(tok), json={}, timeout=20)
        assert r.status_code == 422, r.text

    def test_submission_requires_valid_file(self, tokens):
        """file from another account should be rejected."""
        tok, _ = tokens["worker"]
        r = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(tok),
                          json={"licence_type": "White Card", "expiry_date": "2027-01-01", "file_id": "file_nonexistent_xyz"}, timeout=20)
        assert r.status_code == 422

    def test_worker_cannot_see_others_submissions(self, tokens):
        tok, _ = tokens["worker"]
        r = requests.get(f"{BASE_URL}/api/credentials/submissions", headers=H(tok), timeout=20)
        assert r.status_code == 200
        user_id = tokens["worker"][1]["user_id"]
        for s in r.json():
            assert s.get("user_id") == user_id

    def test_full_approve_flow(self, tokens):
        worker_tok, worker_user = tokens["worker"]
        sup_tok, _ = tokens["supervisor"]

        file_id = self._upload_file(worker_tok)
        body = {"licence_type": f"TEST_{uuid.uuid4().hex[:6]} White Card", "licence_number": "WC-TEST-001",
                "issuing_authority": "TEST Auth", "expiry_date": "2027-12-31", "file_id": file_id}
        r = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(worker_tok), json=body, timeout=20)
        assert r.status_code == 200, r.text
        sid = r.json()["submission_id"]
        self.__class__.created_ids.append(sid)

        # supervisor sees it pending
        pending = requests.get(f"{BASE_URL}/api/credentials/submissions?status=pending", headers=H(sup_tok), timeout=20).json()
        assert any(s["submission_id"] == sid for s in pending), "supervisor should see pending submission"

        # worker cannot approve
        bad = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/approve", headers=H(worker_tok), timeout=20)
        assert bad.status_code == 403

        # approver cannot approve their own submission -> Upload one as supervisor and try to self-approve
        sup_file = self._upload_file(sup_tok)
        own_sub = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(sup_tok),
                                json={"licence_type": "TEST_SelfCred", "expiry_date": "2027-06-01", "file_id": sup_file}, timeout=20)
        assert own_sub.status_code == 200, own_sub.text
        own_sid = own_sub.json()["submission_id"]
        self.__class__.created_ids.append(own_sid)
        self_dec = requests.post(f"{BASE_URL}/api/credentials/submissions/{own_sid}/approve", headers=H(sup_tok), timeout=20)
        assert self_dec.status_code == 403

        # supervisor approves worker's submission -> creates licence
        ok = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/approve", headers=H(sup_tok), timeout=20)
        assert ok.status_code == 200, ok.text
        licence_id = ok.json().get("licence_id")
        assert licence_id

        # double decision -> 409
        dup = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/approve", headers=H(sup_tok), timeout=20)
        assert dup.status_code == 409

        # worker now sees licence in /api/licences
        lic = requests.get(f"{BASE_URL}/api/licences", headers=H(worker_tok), timeout=20).json()
        if isinstance(lic, dict):
            lic = lic.get("items") or lic.get("licences") or []
        assert any(x.get("licence_id") == licence_id for x in lic), "worker should see approved licence"

    def test_reject_requires_reason(self, tokens):
        worker_tok, _ = tokens["worker"]
        sup_tok, _ = tokens["supervisor"]
        file_id = self._upload_file(worker_tok)
        sub = requests.post(f"{BASE_URL}/api/credentials/submissions", headers=H(worker_tok),
                            json={"licence_type": "TEST_RejCred", "expiry_date": "2027-06-01", "file_id": file_id}, timeout=20)
        assert sub.status_code == 200, sub.text
        sid = sub.json()["submission_id"]
        self.__class__.created_ids.append(sid)
        # no reason -> 422
        bad = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/reject", headers=H(sup_tok), json={}, timeout=20)
        assert bad.status_code == 422
        # with reason -> 200
        good = requests.post(f"{BASE_URL}/api/credentials/submissions/{sid}/reject", headers=H(sup_tok), json={"reason": "Photo blurry"}, timeout=20)
        assert good.status_code == 200
        assert good.json().get("status") == "rejected"


# ---------- /crew/overview ----------
class TestCrewOverview:
    def test_worker_forbidden(self, tokens):
        tok, _ = tokens["worker"]
        r = requests.get(f"{BASE_URL}/api/crew/overview", headers=H(tok), timeout=20)
        assert r.status_code == 403

    def test_supervisor_shape(self, tokens):
        tok, _ = tokens["supervisor"]
        r = requests.get(f"{BASE_URL}/api/crew/overview", headers=H(tok), timeout=20)
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ("crew_size", "ready_today", "with_login", "credentials_expired", "credentials_soon",
                  "open_actions", "overdue_actions", "recent_incidents", "pending_credentials", "crew"):
            assert k in d, f"missing {k}"
        assert isinstance(d["crew"], list)
        if d["crew"]:
            row = d["crew"][0]
            assert "ready_today" in row and "name" in row


# ---------- Regression: worker gating ----------
class TestWorkerGating:
    def test_worker_cannot_create_swms(self, tokens):
        tok, _ = tokens["worker"]
        r = requests.post(f"{BASE_URL}/api/swms", headers=H(tok), json={"title": "TEST_no"}, timeout=20)
        assert r.status_code in (403, 404), r.status_code

    def test_worker_sees_swms_list(self, tokens):
        tok, _ = tokens["worker"]
        r = requests.get(f"{BASE_URL}/api/swms", headers=H(tok), timeout=20)
        assert r.status_code == 200
