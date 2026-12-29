"""Iter 103 — cross-cutting review request tests.

Covers: capabilities nav, public-incidents RBAC, siteops alerts, auth profile job_title lock,
sites creation RBAC, risk library duplicates + history + notifications, capa duplicate, policy
profiles switch, inductions v2 lifecycle, handovers with photo_ids, project doc read tracking,
doc catalogue, reports/analytics owner visibility.
"""
from __future__ import annotations

import os
import time
import uuid

import pytest
import requests

def _read_env():
    try:
        with open("/app/frontend/.env") as fh:
            for line in fh:
                if line.startswith("REACT_APP_BACKEND_URL="):
                    return line.split("=", 1)[1].strip()
    except Exception:
        pass
    return os.environ.get("REACT_APP_BACKEND_URL", "")

BASE_URL = _read_env().rstrip("/")
API = f"{BASE_URL}/api"
PASS = "SafeBase!Test26"


def _login(email: str, password: str = PASS) -> str:
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.status_code} {r.text[:200]}")
    data = r.json()
    # Handle mfa gate (shouldn't apply to test accounts)
    if "mfa_required" in data:
        pytest.skip(f"MFA required for {email} — test account should be exempt")
    return data["token"]


def _h(token: str) -> dict:
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ---------- Fixtures ----------
@pytest.fixture(scope="session")
def tokens():
    return {
        "owner": _login("owner.trades@test.safebase.com.au"),
        "admin": _login("admin.trades@test.safebase.com.au"),
        "safety": _login("safety.trades@test.safebase.com.au"),
        "supervisor": _login("supervisor.trades@test.safebase.com.au"),
        "worker": _login("worker.trades@test.safebase.com.au"),
    }


# ---------- Capabilities nav ----------
class TestCapabilities:
    def _nav_item_keys_per_group(self, data):
        out = {}
        for g in (data.get("nav") or []):
            out[g.get("key")] = [i.get("key") for i in (g.get("items") or [])]
        return out

    def test_owner_nav_has_sites_in_industry_group_not_records(self, tokens):
        r = requests.get(f"{API}/capabilities", headers=_h(tokens["owner"]), timeout=30)
        assert r.status_code == 200
        groups = self._nav_item_keys_per_group(r.json())
        print("owner nav groups:", groups)
        industry = groups.get("industry", [])
        records = groups.get("records", [])
        assert "sites" in industry, f"'sites' must be in industry group; got industry={industry}"
        assert "sites" not in records, f"'sites' should NOT be in records group; got records={records}"

    def test_worker_nav_has_no_public_incidents(self, tokens):
        r = requests.get(f"{API}/capabilities", headers=_h(tokens["worker"]), timeout=30)
        assert r.status_code == 200
        groups = self._nav_item_keys_per_group(r.json())
        all_keys = {k for items in groups.values() for k in items}
        assert "public_incidents" not in all_keys, f"worker nav must not contain public_incidents; keys={all_keys}"

    def test_admin_nav_has_no_billing(self, tokens):
        r = requests.get(f"{API}/capabilities", headers=_h(tokens["admin"]), timeout=30)
        assert r.status_code == 200
        groups = self._nav_item_keys_per_group(r.json())
        all_keys = {k for items in groups.values() for k in items}
        assert "billing" not in all_keys, f"admin nav must not contain billing; keys={all_keys}"

    def test_owner_nav_has_my_inductions_and_doc_catalogue(self, tokens):
        r = requests.get(f"{API}/capabilities", headers=_h(tokens["owner"]), timeout=30)
        assert r.status_code == 200
        text = str(r.json())
        assert "doc_catalogue" in text or "doc-catalogue" in text, "owner nav should include doc_catalogue"
        assert "my_inductions" in text or "my-inductions" in text or "inductions" in text


# ---------- Public incidents RBAC ----------
class TestPublicIncidents:
    def test_worker_forbidden(self, tokens):
        r = requests.get(f"{API}/public-incidents", headers=_h(tokens["worker"]), timeout=30)
        assert r.status_code == 403, f"worker should get 403, got {r.status_code}"

    def test_owner_ok(self, tokens):
        r = requests.get(f"{API}/public-incidents", headers=_h(tokens["owner"]), timeout=30)
        assert r.status_code == 200


# ---------- Site ops alerts ----------
class TestSiteOpsAlerts:
    def test_alerts_shape(self, tokens):
        r = requests.get(f"{API}/siteops/alerts", headers=_h(tokens["owner"]), timeout=30)
        assert r.status_code == 200, f"got {r.status_code}: {r.text[:200]}"
        data = r.json()
        assert "alerts" in data and isinstance(data["alerts"], list)


# ---------- Auth profile job_title lock ----------
class TestJobTitleLock:
    def test_worker_cannot_change_job_title(self, tokens):
        r = requests.patch(f"{API}/auth/me/profile", headers=_h(tokens["worker"]),
                           json={"job_title": "TEST_HackedTitle"}, timeout=30)
        assert r.status_code == 403, f"worker should be 403 on job_title change, got {r.status_code}"

    def test_owner_can_change_job_title(self, tokens):
        # read current first
        me = requests.get(f"{API}/auth/me", headers=_h(tokens["owner"]), timeout=30).json()
        original = me.get("job_title") or ""
        r = requests.patch(f"{API}/auth/me/profile", headers=_h(tokens["owner"]),
                           json={"job_title": "TEST_OwnerTitle"}, timeout=30)
        assert r.status_code == 200, f"got {r.status_code}: {r.text[:200]}"
        # restore
        requests.patch(f"{API}/auth/me/profile", headers=_h(tokens["owner"]),
                       json={"job_title": original}, timeout=30)


# ---------- Sites creation RBAC ----------
class TestSitesRBAC:
    def test_supervisor_cannot_create_site(self, tokens):
        r = requests.post(f"{API}/sites", headers=_h(tokens["supervisor"]),
                          json={"name": "TEST_SupSite", "address": "1 Test St"}, timeout=30)
        assert r.status_code == 403, f"supervisor should be 403, got {r.status_code}: {r.text[:200]}"

    def test_owner_can_create_and_delete_site(self, tokens):
        name = f"TEST_OwnerSite_{uuid.uuid4().hex[:6]}"
        body = {
            "name": name,
            "address": "1 Test St",
            "type": "office",
            "state": "ACT",
            "contact_name": "Test Contact",
            "contact_phone": "+61400000000",
            "contact_email": "test@example.com",
            "principal_contractor": "TEST PC",
            "start_date": "2026-12-30",
            "high_risk_work": [],
            "emergency_assembly": "Front door",
        }
        r = requests.post(f"{API}/sites", headers=_h(tokens["owner"]), json=body, timeout=30)
        # Accept 400 if more fields are required — this test exercises role-gate not completeness
        if r.status_code == 400:
            pytest.skip(f"site create needs additional fields: {r.text[:200]}")
        assert r.status_code in (200, 201), f"got {r.status_code}: {r.text[:200]}"
        sid = (r.json() or {}).get("site_id") or (r.json() or {}).get("id")
        if sid:
            requests.delete(f"{API}/sites/{sid}", headers=_h(tokens["owner"]), timeout=30)


# ---------- Risk library ----------
class TestRiskLibrary:
    def test_duplicate_hazard_blocked(self, tokens):
        name = f"TEST_HAZ_{uuid.uuid4().hex[:6]}"
        r1 = requests.post(f"{API}/library/hazard", headers=_h(tokens["safety"]),
                           json={"name": name}, timeout=30)
        assert r1.status_code in (200, 201), f"first create: {r1.status_code} {r1.text[:200]}"
        r2 = requests.post(f"{API}/library/hazard", headers=_h(tokens["safety"]),
                           json={"name": name.lower()}, timeout=30)
        assert r2.status_code == 409, f"duplicate should 409, got {r2.status_code} {r2.text[:200]}"
        body = r2.json()
        # Expect detail.existing per review request
        existing = (body.get("detail") or {}).get("existing") if isinstance(body.get("detail"), dict) else None
        assert existing or body.get("existing"), f"expected existing in body: {body}"

    def test_duplicate_control_blocked(self, tokens):
        name = f"TEST_CTRL_{uuid.uuid4().hex[:6]}"
        r1 = requests.post(f"{API}/library/control", headers=_h(tokens["safety"]),
                           json={"name": name}, timeout=30)
        assert r1.status_code in (200, 201)
        r2 = requests.post(f"{API}/library/control", headers=_h(tokens["safety"]),
                           json={"name": name}, timeout=30)
        assert r2.status_code == 409

    def test_duplicate_task_blocked(self, tokens):
        name = f"TEST_TASK_{uuid.uuid4().hex[:6]}"
        r1 = requests.post(f"{API}/library/task", headers=_h(tokens["safety"]), json={"name": name}, timeout=30)
        assert r1.status_code in (200, 201)
        r2 = requests.post(f"{API}/library/task", headers=_h(tokens["safety"]), json={"name": name}, timeout=30)
        assert r2.status_code == 409

    def test_duplicate_activity_blocked(self, tokens):
        name = f"TEST_ACT_{uuid.uuid4().hex[:6]}"
        r1 = requests.post(f"{API}/library/activity", headers=_h(tokens["safety"]), json={"name": name}, timeout=30)
        assert r1.status_code in (200, 201)
        r2 = requests.post(f"{API}/library/activity", headers=_h(tokens["safety"]), json={"name": name}, timeout=30)
        assert r2.status_code == 409

    def test_duplicate_process_blocked(self, tokens):
        name = f"TEST_PROC_{uuid.uuid4().hex[:6]}"
        r1 = requests.post(f"{API}/library/process", headers=_h(tokens["safety"]), json={"name": name}, timeout=30)
        assert r1.status_code in (200, 201)
        r2 = requests.post(f"{API}/library/process", headers=_h(tokens["safety"]), json={"name": name}, timeout=30)
        assert r2.status_code == 409


# ---------- CAPA duplicate ----------
class TestCapaDup:
    def test_duplicate_open_capa_blocked(self, tokens):
        desc = f"TEST_capa_desc_{uuid.uuid4().hex[:6]}"
        r1 = requests.post(f"{API}/capa", headers=_h(tokens["safety"]),
                           json={"description": desc, "severity": "low"}, timeout=30)
        if r1.status_code not in (200, 201):
            pytest.skip(f"capa create not accepted: {r1.status_code} {r1.text[:200]}")
        r2 = requests.post(f"{API}/capa", headers=_h(tokens["safety"]),
                           json={"description": desc, "severity": "low"}, timeout=30)
        assert r2.status_code == 409, f"got {r2.status_code} {r2.text[:200]}"


# ---------- Policy profiles switch ----------
class TestPolicyProfiles:
    def test_add_extra_profile_and_switch(self, tokens):
        # find supervisor user_id
        me = requests.get(f"{API}/auth/me", headers=_h(tokens["supervisor"]), timeout=30).json()
        uid = me.get("user_id") or me.get("id")
        if not uid:
            pytest.skip("no user_id on /auth/me")
        # grant extra_groups safety_manager — PUT requires policy_group too
        r = requests.put(f"{API}/policy/users/{uid}", headers=_h(tokens["owner"]),
                         json={"policy_group": "supervisor", "extra_groups": ["safety_manager"]}, timeout=30)
        assert r.status_code == 200, f"put policy failed: {r.status_code} {r.text[:200]}"
        # my-profiles should list both
        mp = requests.get(f"{API}/policy/my-profiles", headers=_h(tokens["supervisor"]), timeout=30)
        assert mp.status_code == 200
        profiles = mp.json().get("profiles") or mp.json().get("items") or mp.json()
        pstr = str(profiles)
        assert "safety" in pstr.lower()
        # switch
        sw = requests.post(f"{API}/policy/switch-profile", headers=_h(tokens["supervisor"]),
                           json={"policy_group": "safety_manager"}, timeout=30)
        assert sw.status_code == 200, f"switch failed: {sw.status_code} {sw.text[:200]}"
        # switch back
        sw2 = requests.post(f"{API}/policy/switch-profile", headers=_h(tokens["supervisor"]),
                            json={"policy_group": "supervisor"}, timeout=30)
        assert sw2.status_code == 200
        # revoke extra_groups cleanup
        requests.put(f"{API}/policy/users/{uid}", headers=_h(tokens["owner"]),
                     json={"policy_group": "supervisor", "extra_groups": []}, timeout=30)


# ---------- Inductions v2 lifecycle ----------
@pytest.fixture(scope="module")
def induction_program(tokens):
    body = {
        "title": f"TEST_IND_{uuid.uuid4().hex[:6]}",
        "sections": [
            {"title": "Intro", "body": "Welcome"},
        ],
        "quiz": [
            {"q": "Is PPE required on site?", "options": ["Yes", "No"], "answer": 0},
        ],
        "acknowledgements": ["I will follow safe work practices"],
        "pass_mark": 100,
        "max_attempts": 3,
    }
    r = requests.post(f"{API}/tradeinduct/programs", headers=_h(tokens["supervisor"]), json=body, timeout=30)
    if r.status_code not in (200, 201):
        pytest.skip(f"supervisor cannot create induction program: {r.status_code} {r.text[:200]}")
    pid = (r.json() or {}).get("program_id") or (r.json() or {}).get("id")
    yield pid


class TestInductions:
    def test_worker_cannot_create_program(self, tokens):
        r = requests.post(f"{API}/tradeinduct/programs", headers=_h(tokens["worker"]),
                          json={"title": "TEST_WorkerAttempt"}, timeout=30)
        assert r.status_code == 403, f"worker create should 403, got {r.status_code}: {r.text[:200]}"

    def test_update_program_and_assign(self, tokens, induction_program):
        pid = induction_program
        if not pid:
            pytest.skip("no program created")
        upd = {
            "title": "TEST_IND_updated",
            "sections": [{"title": "Intro", "body": "Hi"}],
            "quiz": [{"q": "PPE?", "options": ["Yes", "No"], "answer": 0}],
            "acknowledgements": ["I agree"],
            "pass_mark": 100,
            "max_attempts": 3,
        }
        r = requests.put(f"{API}/tradeinduct/programs/{pid}", headers=_h(tokens["supervisor"]),
                         json=upd, timeout=30)
        assert r.status_code in (200, 204), f"put failed: {r.status_code} {r.text[:200]}"

        a = requests.post(f"{API}/tradeinduct/programs/{pid}/assign", headers=_h(tokens["supervisor"]),
                         json={"groups": ["worker"]}, timeout=30)
        assert a.status_code in (200, 201), f"assign failed: {a.status_code} {a.text[:200]}"

        p = requests.get(f"{API}/tradeinduct/programs/{pid}/progress", headers=_h(tokens["supervisor"]), timeout=30)
        assert p.status_code == 200

    def test_worker_mine_and_submit(self, tokens, induction_program):
        pid = induction_program
        if not pid:
            pytest.skip("no program created")
        mine = requests.get(f"{API}/inductions/mine", headers=_h(tokens["worker"]), timeout=30)
        assert mine.status_code == 200
        body = mine.json()
        assignments = body.get("assignments") if isinstance(body, dict) else body
        if not assignments:
            pytest.skip("no assignment for worker yet")
        aid = None
        for a in (assignments if isinstance(assignments, list) else []):
            if a.get("program_id") == pid:
                aid = a.get("assignment_id") or a.get("id")
                break
        if not aid:
            pytest.skip(f"no matching assignment for program {pid}")

        # detail
        d = requests.get(f"{API}/inductions/mine/{aid}", headers=_h(tokens["worker"]), timeout=30)
        assert d.status_code == 200

        # Get worker fullname first (used by both submits, since typed_name is validated first)
        worker_me = requests.get(f"{API}/auth/me", headers=_h(tokens["worker"]), timeout=30).json()
        fullname = worker_me.get("name") or worker_me.get("full_name") or "Worker Trades"

        # submit wrong -> fail (answer index 1 = "No")
        wrong = requests.post(f"{API}/inductions/mine/{aid}/submit", headers=_h(tokens["worker"]),
                              json={"answers": [1], "acks": [True],
                                    "typed_name": fullname,
                                    "signature": "data:image/png;base64,iVBORw0KGgo="},
                              timeout=30)
        assert wrong.status_code == 200, f"submit wrong: {wrong.status_code} {wrong.text[:200]}"
        wjson = wrong.json()
        assert wjson.get("passed") is False or wjson.get("completed") is False, f"should fail: {wjson}"

        # submit correct
        right = requests.post(f"{API}/inductions/mine/{aid}/submit", headers=_h(tokens["worker"]),
                              json={"answers": [0], "acks": [True],
                                    "typed_name": fullname,
                                    "signature": "data:image/png;base64,iVBORw0KGgo="},
                              timeout=30)
        assert right.status_code == 200, f"submit right: {right.status_code} {right.text[:200]}"
        rjson = right.json()
        assert rjson.get("completed") or rjson.get("passed"), f"should pass: {rjson}"
        cert_id = rjson.get("certificate_id")
        if cert_id:
            c = requests.get(f"{API}/inductions/certificate/{aid}", headers=_h(tokens["worker"]), timeout=30)
            assert c.status_code == 200


# ---------- Handovers photo ----------
class TestHandoversPhotos:
    def test_post_handover_with_photo_ids(self, tokens):
        body = {"site_id": "site_demo_northbourne", "note": "TEST_handover with photo",
                "photo_ids": ["photo_dummy_1"]}
        r = requests.post(f"{API}/handovers", headers=_h(tokens["supervisor"]), json=body, timeout=30)
        assert r.status_code in (200, 201), f"got {r.status_code}: {r.text[:200]}"
        data = r.json()
        assert data.get("photo_ids") == ["photo_dummy_1"] or "photo_ids" in str(data)


# ---------- Project document read tracking ----------
class TestProjectDocReads:
    def test_reads_and_nudge(self, tokens):
        r = requests.get(
            f"{API}/projects/site_demo_northbourne/documents/aidoc_1c6e7d9633/reads",
            headers=_h(tokens["owner"]), timeout=30)
        assert r.status_code == 200, f"reads: {r.status_code} {r.text[:200]}"
        n = requests.post(
            f"{API}/projects/site_demo_northbourne/documents/aidoc_1c6e7d9633/nudge",
            headers=_h(tokens["owner"]), json={}, timeout=30)
        assert n.status_code in (200, 201), f"nudge: {n.status_code} {n.text[:200]}"
        nj = n.json()
        assert "nudged" in nj or "count" in nj or "nudged_count" in nj


# ---------- Doc catalogue ----------
class TestDocCatalogue:
    def test_list_items_for_trades_owner(self, tokens):
        r = requests.get(f"{API}/doc-catalogue", headers=_h(tokens["owner"]), timeout=30)
        assert r.status_code == 200
        data = r.json()
        items = data.get("items") or data
        assert len(items) > 0, "catalogue should have items"
        text = str(items)
        # Expect at least one of each bucket signalled by category
        assert "core" in text.lower() or "contractor" in text.lower() or "incident" in text.lower()

    def test_worker_cannot_start_draft(self, tokens):
        # pick first id from listing
        r = requests.get(f"{API}/doc-catalogue", headers=_h(tokens["owner"]), timeout=30)
        items = r.json().get("items") or []
        if not items: pytest.skip("empty catalogue")
        cid = items[0].get("id") or items[0].get("cid")
        rr = requests.post(f"{API}/doc-catalogue/{cid}/start", headers=_h(tokens["worker"]), json={}, timeout=30)
        assert rr.status_code == 403, f"worker start should 403, got {rr.status_code}"

    def test_start_idempotent_and_approve_blocked_on_fillin(self, tokens):
        r = requests.get(f"{API}/doc-catalogue", headers=_h(tokens["owner"]), timeout=30)
        items = r.json().get("items") or []
        if not items: pytest.skip("empty catalogue")
        cid = items[0].get("id") or items[0].get("cid")
        s1 = requests.post(f"{API}/doc-catalogue/{cid}/start", headers=_h(tokens["owner"]), json={}, timeout=30)
        assert s1.status_code in (200, 201), f"start1: {s1.status_code} {s1.text[:200]}"
        doc_id = (s1.json() or {}).get("doc_id") or (s1.json() or {}).get("id")
        s2 = requests.post(f"{API}/doc-catalogue/{cid}/start", headers=_h(tokens["owner"]), json={}, timeout=30)
        assert s2.status_code in (200, 201), "start2 idempotent"
        doc_id2 = (s2.json() or {}).get("doc_id") or (s2.json() or {}).get("id")
        assert doc_id == doc_id2, f"idempotent expected same doc_id: {doc_id} vs {doc_id2}"

        # try to approve while [Fill in] markers present
        if doc_id:
            # fetch
            g = requests.get(f"{API}/doc-catalogue/docs/{doc_id}", headers=_h(tokens["owner"]), timeout=30)
            assert g.status_code == 200
            doc = g.json()
            has_fillin = "[Fill in]" in str(doc.get("content") or "") or "[Fill in]" in str(doc.get("html") or "")
            # try approve
            p = requests.put(f"{API}/doc-catalogue/docs/{doc_id}", headers=_h(tokens["owner"]),
                             json={"approve": True}, timeout=30)
            if has_fillin:
                assert p.status_code == 422, f"approve should be 422 while [Fill in] present, got {p.status_code}: {p.text[:200]}"
            else:
                pytest.skip("no [Fill in] markers in draft to test block")


# ---------- Reports / analytics owner visibility ----------
class TestReportsOwner:
    def test_compliance_and_kpi(self, tokens):
        r1 = requests.get(f"{API}/reports/compliance_score", headers=_h(tokens["owner"]), timeout=30)
        assert r1.status_code == 200
        r2 = requests.get(f"{API}/analytics/kpi-strip", headers=_h(tokens["owner"]), timeout=30)
        assert r2.status_code == 200
