# Iter72: super account, industry switch, plan gates (fail closed + free triage), incident v2 workspace,
# sensitive restriction, public incidents, drafts, inbox count, form configuration, files library, view-only.
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]

CREATED = {"users": [], "incidents": [], "public": [], "drafts": []}


def login(email, pw):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, f"login {email}: {r.status_code} {r.text[:200]}"
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {r.json()['token']}"})
    return s


@pytest.fixture(scope="module")
def sup():
    return login("safebaseadmin@test.com", "SafeBaseAdmin#2026")


@pytest.fixture(scope="module")
def owner():
    return login("owner@safetradie.demo", "Demo@1234")


@pytest.fixture(scope="module")
def worker():
    return login("worker@safetradie.demo", "Demo@1234")


@pytest.fixture(scope="module")
def essential():
    return login("plan.essential@example.com", "PlanTest#2026")


@pytest.fixture(scope="module")
def fresh():
    """A brand new TEST_ owner registered through the API (no plan set)."""
    email = f"test_iter72_{uuid.uuid4().hex[:6]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": "TestPass#2026x", "name": "TEST_Iter72 Owner", "company_name": "TEST_Iter72 Co"})
    assert r.status_code in (200, 201), r.text
    u = _db.users.find_one({"email": email})
    CREATED["users"].append(u["user_id"])
    s = login(email, "TestPass#2026x")
    s.user_id = u["user_id"]
    return s


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    if CREATED["incidents"]:
        _db.incident_workflow.delete_many({"incident_id": {"$in": CREATED["incidents"]}})
    if CREATED["public"]:
        _db.public_incidents.delete_many({"public_id": {"$in": CREATED["public"]}})
    if CREATED["drafts"]:
        _db.drafts.delete_many({"draft_id": {"$in": CREATED["drafts"]}})
    for uid in CREATED["users"]:
        _db.form_configs.delete_many({"account_id": uid})
        _db.users.delete_many({"user_id": uid})


# --- Super account + industry switching
class TestSuperAndIndustry:
    def test_super_switch_any_industry(self, sup):
        me = sup.get(f"{API}/auth/me").json()
        orig = me.get("industry") or "trades"
        r = sup.patch(f"{API}/auth/me/industry", json={"industry": "healthcare"})
        assert r.status_code == 200 and r.json()["industry"] == "healthcare"
        sup.patch(f"{API}/auth/me/industry", json={"industry": orig})

    def test_super_form_config_access(self, sup):
        r = sup.get(f"{API}/form-config")
        assert r.status_code == 200 and len(r.json()["forms"]) == 6

    def test_normal_owner_cannot_switch_to_inactive_industry(self, fresh):
        r = fresh.patch(f"{API}/auth/me/industry", json={"industry": "hospitality"})
        assert r.status_code == 403, r.text


# --- Plan gates
class TestPlanGates:
    def test_essential_triage_free(self, essential):
        r = essential.post(f"{API}/regulator-pipeline/triage", json={"industry": "trades", "description": "Worker fell from scaffold and died", "incident_type": "fall"})
        assert r.status_code == 200, r.text
        assert "requires_regulator_notification" in r.json()

    def test_essential_regulator_cases_still_paid(self, essential):
        r = essential.get(f"{API}/regulator-cases")
        assert r.status_code == 402

    def test_no_plan_fails_closed(self, fresh):
        p = fresh.get(f"{API}/plan").json()
        assert p["plan"] != "enterprise", f"Account with no plan resolves to {p['plan']}"

    def test_no_plan_blocked_from_enterprise_path(self, fresh):
        r = fresh.get(f"{API}/custom-dash")
        assert r.status_code == 402, f"no-plan account got {r.status_code} on enterprise-only /custom-dash"


# --- Incident v2 workspace, stages, sensitive restriction
def _sub(**kw):
    base = {"involved_type": "self", "description": "TEST_ iter72 worker slipped on wet floor", "category": "Slip", "was_hurt": "no",
            "treatment_given": "no", "date": "2026-12-01", "time": "09:00", "state": "NSW", "witnessed": "no", "site": "TEST_ Site"}
    base.update(kw)
    return base


class TestIncidentWorkspace:
    def test_create_and_workspace_stages(self, owner):
        r = owner.post(f"{API}/incident-workflow", json={"submission": _sub()})
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        CREATED["incidents"].append(iid)
        w = owner.get(f"{API}/incident-workflow/{iid}/workspace")
        assert w.status_code == 200
        keys = [s["key"] for s in w.json()["stages"]]
        assert keys[:5] == ["lodgement", "triage", "manager_response", "whs_response", "close_out"]
        assert w.json()["current"] == "triage"
        # save progress
        s = owner.put(f"{API}/incident-workflow/{iid}/stage/triage", json={"data": {"description": "partial"}})
        assert s.status_code == 200 and s.json()["completed"] is False
        # complete with missing fields -> 400
        bad = owner.put(f"{API}/incident-workflow/{iid}/stage/triage", json={"data": {"description": "partial"}, "complete": True})
        assert bad.status_code == 400
        data = {"description": "d", "outline": "o", "death": "No", "sexual_assault": "No", "serious_treatment": "No, none of these apply",
                "dangerous_exposure": "No, none of these apply", "primary": "No injury or illness", "involves": ["None of these"], "severity": "Minor",
                "restricted": "No", "completed_by": "Owner", "completed_at": "2026-12-01T10:00"}
        ok = owner.put(f"{API}/incident-workflow/{iid}/stage/triage", json={"data": data, "complete": True})
        assert ok.status_code == 200, ok.text
        w2 = owner.get(f"{API}/incident-workflow/{iid}/workspace").json()
        assert w2["current"] == "manager_response"
        assert w2["incident"]["severity_label"] == "Minor"
        # lodgement locked after triage
        lk = owner.put(f"{API}/incident-workflow/{iid}/stage/lodgement", json={"data": {"description": "x"}})
        assert lk.status_code == 409

    def test_sensitive_hidden_from_non_recipient(self, owner, worker, sup):
        people = worker.get(f"{API}/people-directory").json()["people"]
        owner_id = owner.get(f"{API}/auth/me").json()["user_id"]
        recips = [p for p in people if p["kind"] == "user" and p["id"] not in (owner_id, "user_demoworker01")]
        if not recips:
            pytest.skip("No third team user to be the sole recipient")
        rid = recips[0]["id"]
        r = worker.post(f"{API}/incident-workflow", json={"submission": {"sensitive_type": "sexual_assault", "date": "2026-12-01", "description": "TEST_ sensitive"},
                                                         "restricted_to": [rid], "anonymous": True})
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        CREATED["incidents"].append(iid)
        assert owner.get(f"{API}/incident-workflow/{iid}/workspace").status_code in (403, 404)
        assert owner.get(f"{API}/incident-workflow/{iid}").status_code in (403, 404)
        ids = [x["incident_id"] for x in owner.get(f"{API}/incident-workflow").json()]
        assert iid not in ids, "Owner (not recipient) sees sensitive incident in classic list"


# --- Public incidents
class TestPublicIncidents:
    def _submit(self, tok, desc):
        data = {"reporter_name": "TEST_ Public", "reporter_email": "test_public@example.com", "reporter_phone": "0400000000", "reporter_type": "Visitor",
                "date": "2026-12-01", "time": "10:00", "location": "TEST_ Foyer", "description": desc, "was_hurt": "No", "treatment": ["None"]}
        return requests.post(f"{API}/public/incidents/{tok}", json={"data": data})

    def test_public_flow_approve_reject(self, owner):
        link = owner.get(f"{API}/public-incidents/link").json()
        tok = link["token"]
        assert link["path"].startswith("/report-incident/")
        assert requests.get(f"{API}/public/incident-form/{tok}").status_code == 200
        assert requests.post(f"{API}/public/incidents/{tok}", json={"data": {}}).status_code == 400
        a = self._submit(tok, "TEST_ iter72 approve me")
        b = self._submit(tok, "TEST_ iter72 reject me")
        assert a.status_code == 200 and b.status_code == 200
        rows = owner.get(f"{API}/public-incidents").json()["incidents"]
        pa = next(x for x in rows if x["number"] == a.json()["number"])
        pb = next(x for x in rows if x["number"] == b.json()["number"])
        CREATED["public"] += [pa["public_id"], pb["public_id"]]
        ap = owner.post(f"{API}/public-incidents/{pa['public_id']}/review", json={"decision": "approve"})
        assert ap.status_code == 200 and ap.json()["status"] == "approved"
        CREATED["incidents"].append(ap.json()["incident_id"])
        assert owner.get(f"{API}/incident-workflow/{ap.json()['incident_id']}/workspace").status_code == 200
        assert owner.post(f"{API}/public-incidents/{pb['public_id']}/review", json={"decision": "reject"}).status_code == 400
        rj = owner.post(f"{API}/public-incidents/{pb['public_id']}/review", json={"decision": "reject", "reason": "TEST_ duplicate"})
        assert rj.status_code == 200
        rej = owner.get(f"{API}/public-incidents?status=rejected").json()["incidents"]
        assert any(x["public_id"] == pb["public_id"] for x in rej)

    def test_bad_token_404(self):
        assert requests.get(f"{API}/public/incident-form/nope_bad").status_code == 404


# --- Drafts + inbox
class TestDraftsInbox:
    def test_drafts_crud_and_inbox(self, worker):
        before = worker.get(f"{API}/inbox-count").json()
        r = worker.post(f"{API}/drafts", json={"form_key": "incident", "title": "TEST_ draft", "link": "/dashboard/incidents/new", "data": {"a": 1}})
        did = r.json()["draft_id"]
        CREATED["drafts"].append(did)
        assert worker.get(f"{API}/drafts/{did}").json()["data"] == {"a": 1}
        assert any(d["draft_id"] == did for d in worker.get(f"{API}/drafts").json()["drafts"])
        after = worker.get(f"{API}/inbox-count").json()
        assert after["drafts"] == before["drafts"] + 1 and after["total"] == after["unread"] + after["drafts"]
        assert worker.delete(f"{API}/drafts/{did}").status_code == 200
        assert all(d["draft_id"] != did for d in worker.get(f"{API}/drafts").json()["drafts"])

    def test_draft_settings(self, owner, worker):
        orig = owner.get(f"{API}/draft-settings").json()
        assert owner.put(f"{API}/draft-settings", json={"enabled": True, "days": 99}).status_code == 400
        assert owner.put(f"{API}/draft-settings", json={"enabled": True, "days": 5}).json()["days"] == 5
        assert worker.put(f"{API}/draft-settings", json={"days": 3}).status_code == 403
        owner.put(f"{API}/draft-settings", json=orig)
        assert owner.post(f"{API}/drafts/run-reminders").status_code == 200


# --- Form configuration
class TestFormConfig:
    def test_worker_forbidden(self, worker):
        assert worker.get(f"{API}/form-config").status_code == 403

    def test_stage_approve_history_revert(self, fresh):
        live = fresh.get(f"{API}/form-config/triage").json()["live"]
        new = {**live, "sections": [s for s in live["sections"] if s["key"] != "outline"]}
        st = fresh.put(f"{API}/form-config/triage/stage", json={"form": new, "note": "TEST_"})
        assert st.status_code == 200 and "Incident outline" in st.json()["retired"]
        ap = fresh.post(f"{API}/form-config/triage/approve")
        assert ap.status_code == 200 and ap.json()["version"] == 1
        f = fresh.get(f"{API}/incident-forms/triage").json()
        retired = [x for s in f["sections"] for x in s["fields"] if x["key"] == "outline"]
        assert retired and retired[0]["hidden"] is True
        det = fresh.get(f"{API}/form-config/triage").json()
        assert det["history"][0]["version"] == 1 and det["staged"] is None
        rv = fresh.post(f"{API}/form-config/triage/revert/1")
        assert rv.status_code == 200 and fresh.get(f"{API}/form-config/triage").json()["staged"] is not None


# --- Files library + view-only trial
class TestFilesAndViewOnly:
    def test_files_library(self, owner):
        r = owner.get(f"{API}/files-library")
        assert r.status_code == 200

    def test_view_only_blocks_writes(self, fresh):
        _db.users.update_one({"user_id": fresh.user_id}, {"$set": {"trial_ends_at": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()}})
        try:
            w = fresh.post(f"{API}/drafts", json={"title": "TEST_ blocked"})
            assert w.status_code == 402
            assert fresh.get(f"{API}/drafts").status_code == 200
        finally:
            _db.users.update_one({"user_id": fresh.user_id}, {"$set": {"trial_ends_at": (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()}})

    def test_plan_change_pending_when_paid(self, fresh):
        _db.users.update_one({"user_id": fresh.user_id}, {"$set": {"subscription_status": "active", "subscription_tier": "essential", "plan": "essential"}})
        r = fresh.put(f"{API}/plan", json={"plan": "professional"})
        assert r.status_code == 200 and r.json()["pending_plan"] == "professional"
        p = fresh.get(f"{API}/plan").json()
        assert p["plan"] == "essential" and p["pending_plan"] == "professional"
