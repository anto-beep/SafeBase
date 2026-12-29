"""Iter111 regression tests: Starter induction rules, invite acceptance auto-assign, injury case worker_name fallback."""
import os
import secrets
import time

import pytest
import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
PW = "SafeBase!Test26"


def _login(email, password=PW):
    r = requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, f"login {email}: {r.status_code} {r.text[:200]}"
    return r.json()["token"]


def _h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def owner_token():
    return _login("owner.trades@test.safebase.com.au")


@pytest.fixture(scope="module")
def super_token():
    return _login("supervisor.trades@test.safebase.com.au")


@pytest.fixture(scope="module")
def safety_token():
    return _login("safety.trades@test.safebase.com.au")


@pytest.fixture(scope="module")
def worker_token():
    return _login("worker.trades@test.safebase.com.au")


# ---------- Starter Rules: permissions + validation ----------
class TestStarterRulesPermissions:
    def test_get_starter_rules_owner(self, owner_token):
        r = requests.get(f"{BASE}/api/inductions/starter-rules", headers=_h(owner_token), timeout=20)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "programs" in data and isinstance(data["programs"], list)
        assert "roles" in data and isinstance(data["roles"], list)
        role_keys = {r["key"] for r in data["roles"]}
        assert {"administrator", "safety_manager", "site_manager", "supervisor", "worker", "billing_manager"} <= role_keys
        if data["programs"]:
            p0 = data["programs"][0]
            for k in ("program_id", "title", "due_days", "ready", "starter"):
                assert k in p0, f"missing {k}"
            assert set(p0["starter"].keys()) >= {"enabled", "groups", "site_ids"}

    def test_get_starter_rules_supervisor_allowed(self, super_token):
        r = requests.get(f"{BASE}/api/inductions/starter-rules", headers=_h(super_token), timeout=20)
        assert r.status_code == 200, r.text

    def test_get_starter_rules_safety_allowed(self, safety_token):
        r = requests.get(f"{BASE}/api/inductions/starter-rules", headers=_h(safety_token), timeout=20)
        assert r.status_code == 200, r.text

    def test_get_starter_rules_worker_forbidden(self, worker_token):
        r = requests.get(f"{BASE}/api/inductions/starter-rules", headers=_h(worker_token), timeout=20)
        assert r.status_code == 403, r.text

    def test_put_starter_rules_worker_forbidden(self, worker_token, owner_token):
        # Get a real program id from owner first
        g = requests.get(f"{BASE}/api/inductions/starter-rules", headers=_h(owner_token), timeout=20).json()
        if not g["programs"]:
            pytest.skip("No programs")
        pid = g["programs"][0]["program_id"]
        r = requests.put(f"{BASE}/api/inductions/starter-rules/{pid}",
                         json={"enabled": True, "groups": ["worker"], "site_ids": []}, headers=_h(worker_token), timeout=20)
        assert r.status_code == 403


# ---------- Starter Rules: PUT validation ----------
class TestStarterRulePut:
    @pytest.fixture(scope="class")
    def empty_program(self, owner_token):
        # Create an empty program (no sections or quiz) to trigger 422 on enable
        payload = {"title": f"TEST_empty_{secrets.token_hex(3)}", "sections": [], "quiz": []}
        r = requests.post(f"{BASE}/api/tradeinduct/programs", json=payload, headers=_h(owner_token), timeout=20)
        assert r.status_code in (200, 201), r.text
        pid = r.json()["program_id"]
        yield pid
        requests.delete(f"{BASE}/api/tradeinduct/programs/{pid}", headers=_h(owner_token), timeout=20)

    @pytest.fixture(scope="class")
    def ready_program(self, owner_token):
        payload = {"title": f"TEST_ready_{secrets.token_hex(3)}",
                   "sections": [{"title": "Welcome", "body": "Read and tick"}],
                   "quiz": [{"q": "Are you ready?", "options": ["Yes", "No"], "answer": 0}]}
        r = requests.post(f"{BASE}/api/tradeinduct/programs", json=payload, headers=_h(owner_token), timeout=20)
        assert r.status_code in (200, 201), r.text
        pid = r.json()["program_id"]
        yield pid
        # disable + delete
        requests.put(f"{BASE}/api/inductions/starter-rules/{pid}",
                     json={"enabled": False, "groups": [], "site_ids": []}, headers=_h(owner_token), timeout=20)
        requests.delete(f"{BASE}/api/tradeinduct/programs/{pid}", headers=_h(owner_token), timeout=20)

    def test_enable_empty_program_422(self, owner_token, empty_program):
        r = requests.put(f"{BASE}/api/inductions/starter-rules/{empty_program}",
                         json={"enabled": True, "groups": ["worker"], "site_ids": []}, headers=_h(owner_token), timeout=20)
        assert r.status_code == 422, r.text

    def test_disable_empty_program_ok(self, owner_token, empty_program):
        r = requests.put(f"{BASE}/api/inductions/starter-rules/{empty_program}",
                         json={"enabled": False, "groups": [], "site_ids": []}, headers=_h(owner_token), timeout=20)
        assert r.status_code == 200, r.text
        assert r.json()["starter"]["enabled"] is False

    def test_enable_ready_program_persists(self, owner_token, ready_program):
        r = requests.put(f"{BASE}/api/inductions/starter-rules/{ready_program}",
                         json={"enabled": True, "groups": ["worker"], "site_ids": []}, headers=_h(owner_token), timeout=20)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["starter"]["enabled"] is True
        assert body["starter"]["groups"] == ["worker"]

        # GET to verify persisted
        g = requests.get(f"{BASE}/api/inductions/starter-rules", headers=_h(owner_token), timeout=20).json()
        match = next((p for p in g["programs"] if p["program_id"] == ready_program), None)
        assert match is not None
        assert match["starter"]["enabled"] is True
        assert "worker" in match["starter"]["groups"]


# ---------- End-to-end: invite -> accept -> my inductions ----------
class TestStarterAutoAssign:
    @pytest.fixture(scope="class")
    def worker_only_program(self, owner_token):
        payload = {"title": f"TEST_worker_only_{secrets.token_hex(3)}",
                   "sections": [{"title": "Start", "body": "Read this"}],
                   "quiz": [{"q": "Ok?", "options": ["Yes", "No"], "answer": 0}]}
        r = requests.post(f"{BASE}/api/tradeinduct/programs", json=payload, headers=_h(owner_token), timeout=20)
        pid = r.json()["program_id"]
        # enable for workers only
        requests.put(f"{BASE}/api/inductions/starter-rules/{pid}",
                     json={"enabled": True, "groups": ["worker"], "site_ids": []}, headers=_h(owner_token), timeout=20)
        yield pid
        requests.put(f"{BASE}/api/inductions/starter-rules/{pid}",
                     json={"enabled": False, "groups": [], "site_ids": []}, headers=_h(owner_token), timeout=20)
        requests.delete(f"{BASE}/api/tradeinduct/programs/{pid}", headers=_h(owner_token), timeout=20)

    @pytest.fixture(scope="class")
    def admin_only_program(self, owner_token):
        payload = {"title": f"TEST_admin_only_{secrets.token_hex(3)}",
                   "sections": [{"title": "Boss", "body": "Admin stuff"}],
                   "quiz": [{"q": "Admin?", "options": ["Yes", "No"], "answer": 0}]}
        r = requests.post(f"{BASE}/api/tradeinduct/programs", json=payload, headers=_h(owner_token), timeout=20)
        pid = r.json()["program_id"]
        requests.put(f"{BASE}/api/inductions/starter-rules/{pid}",
                     json={"enabled": True, "groups": ["administrator"], "site_ids": []}, headers=_h(owner_token), timeout=20)
        yield pid
        requests.put(f"{BASE}/api/inductions/starter-rules/{pid}",
                     json={"enabled": False, "groups": [], "site_ids": []}, headers=_h(owner_token), timeout=20)
        requests.delete(f"{BASE}/api/tradeinduct/programs/{pid}", headers=_h(owner_token), timeout=20)

    def test_end_to_end_worker_invite_accept(self, owner_token, worker_only_program, admin_only_program):
        # Create invite for worker group
        email = f"test_starter_{secrets.token_hex(4)}@example.com"
        r = requests.post(f"{BASE}/api/people/invites/bulk",
                          json={"emails": email, "policy_group": "worker"},
                          headers=_h(owner_token), timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert len(data["sent"]) == 1, data
        link = data["sent"][0]["link"]
        # token is last URL segment
        token = link.rsplit("/", 1)[-1]
        assert token

        # Accept invite
        new_pw = "TestStarter!26A"
        new_name = f"TEST Starter {secrets.token_hex(2)}"
        acc = requests.post(f"{BASE}/api/public/invites/{token}/accept",
                            json={"name": new_name, "password": new_pw}, timeout=30)
        assert acc.status_code == 200, acc.text

        # Login as new user
        tok = _login(email, new_pw)

        # Wait briefly to allow any in-memory writes
        time.sleep(1)

        # GET /api/inductions/mine
        mine = requests.get(f"{BASE}/api/inductions/mine", headers=_h(tok), timeout=20)
        assert mine.status_code == 200, mine.text
        body = mine.json()
        # Response is either list or object; normalize
        rows = body if isinstance(body, list) else body.get("assignments") or body.get("items") or []
        pids = {r.get("program_id") for r in rows}
        assert worker_only_program in pids, f"worker starter program not assigned: {rows}"
        assert admin_only_program not in pids, "admin-only program should NOT be assigned to worker"

        # Verify assignment metadata
        wr = next(r for r in rows if r["program_id"] == worker_only_program)
        assert wr.get("assigned_by") == "New starter rule" or wr.get("auto_starter") is True


# ---------- Injury case: manual worker_name ----------
class TestInjuryCaseWorkerName:
    def test_create_with_worker_name_only(self, owner_token):
        name = f"TEST Injured {secrets.token_hex(3)}"
        body = {"worker_name": name, "injury_date": "2026-01-15", "mechanism": "Slip, trip or fall",
                "body_location": "Knee", "jurisdiction": "NSW"}
        r = requests.post(f"{BASE}/api/injury-cases", json=body, headers=_h(owner_token), timeout=20)
        assert r.status_code in (200, 201), r.text
        case = r.json()
        assert case.get("worker_name") == name
        cid = case["case_id"]

        # Verify list contains it
        lst = requests.get(f"{BASE}/api/injury-cases", headers=_h(owner_token), timeout=20)
        assert lst.status_code == 200
        rows = lst.json() if isinstance(lst.json(), list) else lst.json().get("cases") or []
        assert any(c.get("case_id") == cid for c in rows)

        # Clean up: archive if endpoint exists (otherwise leave as TEST_)
        # Try soft delete via status endpoint
        requests.post(f"{BASE}/api/injury-cases/{cid}/status", json={"status": "archived"},
                      headers=_h(owner_token), timeout=20)

    def test_create_missing_required_400(self, owner_token):
        r = requests.post(f"{BASE}/api/injury-cases", json={"worker_name": "", "mechanism": ""},
                          headers=_h(owner_token), timeout=20)
        assert r.status_code == 400, r.text
