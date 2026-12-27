# Iter73: regulator alerts all industries, team list, billing price, training challenges, email logs,
# trial gate for members, files visibility, timezone, stage order, anonymous reporter, public file upload.
import io
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
OWNER_ACCT = "user_65427c7a8cd2"
C = {"users": [], "incidents": [], "files": [], "public": [], "automations": [], "emails": []}

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")


def login(email, pw):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, f"login {email}: {r.status_code} {r.text[:200]}"
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {r.json()['token']}"})
    return s


def register(tag):
    email = f"test_iter73_{tag}_{uuid.uuid4().hex[:6]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": "TestPass#2026x", "name": f"TEST_Iter73 {tag}", "company_name": "TEST_Iter73 Co"})
    assert r.status_code in (200, 201), r.text
    u = _db.users.find_one({"email": email})
    C["users"].append(u["user_id"])
    s = login(email, "TestPass#2026x")
    s.user_id, s.email = u["user_id"], email
    return s


@pytest.fixture(scope="module")
def owner():
    return login("owner@safetradie.demo", "Demo@1234")


@pytest.fixture(scope="module")
def worker():
    return login("worker@safetradie.demo", "Demo@1234")


@pytest.fixture(scope="module")
def essential():
    return login("plan.essential@example.com", "PlanTest#2026")


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    _db.incident_workflow.delete_many({"incident_id": {"$in": C["incidents"]}})
    _db.files.delete_many({"file_id": {"$in": C["files"]}})
    _db.files.delete_many({"record_id": {"$in": C["incidents"] + C["public"]}, "record_type": {"$regex": "^(incident|public_incident)"}, "filename": {"$regex": "^TEST_"}})
    _db.public_incidents.delete_many({"public_id": {"$in": C["public"]}})
    _db.automations.delete_many({"automation_id": {"$in": C["automations"]}})
    for uid in C["users"]:
        tid = f"trn_{uid}"
        for coll in ("sites", "workers", "incident_workflow", "risks", "licences", "files"):
            _db[coll].delete_many({"$or": [{"account_id": tid}, {"user_id": tid}]})
            _db[coll].delete_many({"$or": [{"account_id": uid}, {"user_id": uid}]})
        _db.users.delete_many({"user_id": {"$in": [uid, tid]}})
        _db.email_log.delete_many({"account_id": uid})


def _sub(**kw):
    base = {"involved_type": "self", "description": "TEST_ iter73 worker slipped on wet floor", "category": "Slip", "was_hurt": "no",
            "treatment_given": "no", "date": "2026-12-01", "time": "09:00", "state": "NSW", "witnessed": "no", "site": "TEST_ Site"}
    base.update(kw)
    return base


# --- (1) Regulator alerts in every industry
class TestRegulatorAllIndustries:
    @pytest.mark.parametrize("industry", ["trades", "transport", "retail", "hospitality"])
    def test_death_description_flags_whs(self, owner, industry):
        r = owner.post(f"{API}/regulator-pipeline/triage", json={"industry": industry, "state": "NSW", "description": "worker fell from height and died"})
        assert r.status_code == 200, r.text
        m = [x for x in r.json()["matches"] if x["pipeline"] == "WHS notifiable incident"]
        assert m, f"{industry}: {r.json()}"
        assert "SafeWork NSW" in m[0]["regulator"]

    @pytest.mark.parametrize("industry", ["trades", "transport", "retail", "hospitality"])
    def test_death_incident_type_flags_whs(self, owner, industry):
        r = owner.post(f"{API}/regulator-pipeline/triage", json={"industry": industry, "incident_type": "death"})
        assert r.status_code == 200 and r.json()["requires_regulator_notification"] is True, r.text

    def test_create_incident_sets_notifiable(self, owner):
        r = owner.post(f"{API}/incident-workflow", json={"submission": _sub(description="TEST_ worker fell from height and died")})
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        C["incidents"].append(iid)
        doc = owner.get(f"{API}/incident-workflow/{iid}/workspace").json()["incident"]
        assert doc.get("notifiable") is True and doc.get("notifiable_category") == "WHS notifiable incident", doc.get("notifiable")

    def test_essential_plan_can_create_notifiable(self, essential):
        r = essential.post(f"{API}/incident-workflow", json={"submission": _sub(description="TEST_ worker fell from height and died")})
        assert r.status_code == 200, r.text
        C["incidents"].append(r.json()["incident_id"])
        assert r.json().get("notifiable") in (True, None)


# --- (2) Team tab lists everyone, role change gated
class TestTeam:
    def test_team_lists_all_users(self, owner):
        r = owner.get(f"{API}/team")
        assert r.status_code == 200
        n_db = _db.users.count_documents({"account_id": OWNER_ACCT, "user_id": {"$ne": OWNER_ACCT}, "is_training": {"$ne": True}})
        users = [x for x in r.json() if x.get("kind") == "user"]
        assert len(users) == n_db and n_db >= 10, (len(users), n_db)

    def test_role_change_and_forbidden_for_worker(self, owner, worker):
        uid = f"user_t73{uuid.uuid4().hex[:6]}"
        _db.users.insert_one({"user_id": uid, "email": f"test_iter73_role_{uid}@example.com", "name": "TEST_ Role user", "account_id": OWNER_ACCT, "role_variant": "worker"})
        C["users"].append(uid)
        r = owner.patch(f"{API}/team/{uid}", json={"role": "supervisor"})
        assert r.status_code == 200, r.text
        assert _db.users.find_one({"user_id": uid})["role_variant"] == "supervisor"
        row = next(x for x in owner.get(f"{API}/team").json() if x["invite_id"] == uid)
        assert row["role"] == "supervisor"
        assert worker.patch(f"{API}/team/{uid}", json={"role": "admin"}).status_code == 403


# --- (3) Billing price: no legacy 3999 in API
class TestBilling:
    def test_tiers_no_legacy(self, owner):
        r = owner.get(f"{API}/billing/tiers")
        assert r.status_code == 200
        assert "3999" not in r.text.replace(",", ""), r.text[:400]


# --- (4) Training challenges
class TestTraining:
    def test_challenges_flow(self):
        fresh = register("trn")
        r = fresh.post(f"{API}/training/enter")
        assert r.status_code == 200, r.text
        t = requests.Session()
        t.headers.update({"Authorization": f"Bearer {r.json()['token']}"})
        c = t.get(f"{API}/training/challenges")
        assert c.status_code == 200, c.text
        d = c.json()
        assert d["total"] == 6 and len(d["challenges"]) == 6 and len(d["badges"]) == 3
        assert d["completed"] == 0, d
        assert fresh.get(f"{API}/training/challenges").status_code == 400
        rk = t.post(f"{API}/risks", json={"title": "TEST_ trn risk", "hazard": "TEST_ hazard", "likelihood": 3, "consequence": 3})
        assert rk.status_code in (200, 201), rk.text
        d2 = t.get(f"{API}/training/challenges").json()
        assert any(x["key"] == "add_risk" and x["done"] for x in d2["challenges"]), d2["challenges"]
        assert "Getting started" in d2["new_badges"], d2
        assert t.get(f"{API}/training/challenges").json()["new_badges"] == []


# --- (5) Email logs
class TestEmailLogs:
    def test_automation_email_logged(self, owner):
        r = owner.post(f"{API}/automations", json={"action": "resend_email", "event": "worker.added", "label": "TEST_ iter73 auto",
                                                  "config": {"api_key": "re_test_invalid", "from_email": "test@example.com", "to_email": "test_iter73@example.com", "subject": "TEST_ iter73 automation"}})
        assert r.status_code == 200, r.text
        aid = r.json()["automation_id"]
        C["automations"].append(aid)
        owner.post(f"{API}/automations/{aid}/test")
        rows = list(_db.email_log.find({"subject": "TEST_ iter73 automation"}, {"_id": 0}))
        assert rows and rows[0]["kind"] == "automation", rows
        lg = owner.get(f"{API}/system-logs", params={"tab": "emails", "q": "TEST_ iter73 automation"})
        assert lg.status_code == 200, lg.text
        assert "TEST_ iter73 automation" in lg.text
        _db.email_log.delete_many({"subject": "TEST_ iter73 automation"})


# --- (6) Trial gate for team members
class TestTrialGate:
    def test_member_of_expired_account_view_only(self):
        own = register("expown")
        mem = register("expmem")
        past = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
        _db.users.update_one({"user_id": own.user_id}, {"$set": {"trial_ends_at": past}, "$unset": {"subscription_status": "", "subscription_tier": ""}})
        _db.users.update_one({"user_id": mem.user_id}, {"$set": {"account_id": own.user_id, "role_variant": "supervisor", "trial_ends_at": (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()}})
        w = mem.post(f"{API}/risks", json={"title": "TEST_ blocked", "hazard": "x", "likelihood": 1, "consequence": 1})
        assert w.status_code == 402, w.text
        cap = mem.get(f"{API}/capabilities").json()
        assert cap["account"]["state"] == "view_only" and cap["can_write"] is False


# --- (7) Files visibility
class TestFilesVisibility:
    def test_worker_library_only_own(self, worker):
        up = worker.post(f"{API}/files", files={"file": ("TEST_iter73_worker.png", io.BytesIO(PNG), "image/png")}, data={"purpose": "attachment"})
        assert up.status_code == 200, up.text
        C["files"].append(up.json()["file_id"])
        me = worker.get(f"{API}/auth/me").json()["user_id"]
        rows = worker.get(f"{API}/files-library").json()["files"]
        assert any(f["file_id"] == up.json()["file_id"] for f in rows)
        ids = [f["file_id"] for f in rows]
        others = [d["file_id"] for d in _db.files.find({"file_id": {"$in": ids}, "uploaded_by": {"$ne": me}})]
        assert not others, others

    def test_restricted_incident_files_hidden(self, owner, worker):
        recips = owner.get(f"{API}/people-directory").json()
        recips = recips.get("people", recips) if isinstance(recips, dict) else recips
        owner_id = owner.get(f"{API}/auth/me").json()["user_id"]
        wid = worker.get(f"{API}/auth/me").json()["user_id"]
        rid = next((p.get("id") or p.get("user_id") for p in recips if (p.get("id") or p.get("user_id")) not in (owner_id, wid)), None)
        if not rid:
            pytest.skip("no recipient")
        r = worker.post(f"{API}/incident-workflow", json={"submission": {"sensitive_type": "sexual_assault", "date": "2026-12-01", "description": "TEST_ iter73 sensitive"}, "restricted_to": [rid]})
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        C["incidents"].append(iid)
        fid = f"fil_t73{uuid.uuid4().hex[:6]}"
        _db.files.insert_one({"file_id": fid, "account_id": OWNER_ACCT, "storage_path": "x", "filename": "TEST_iter73_restricted.png", "content_type": "image/png", "size": 1,
                              "record_type": "incident", "record_id": iid, "purpose": "attachment", "uploaded_by": rid, "is_deleted": False, "created_at": datetime.now(timezone.utc).isoformat()})
        C["files"].append(fid)
        lib = owner.get(f"{API}/files-library").json()["files"]
        assert fid not in [f["file_id"] for f in lib]
        lst = owner.get(f"{API}/files", params={"record_type": "incident", "record_id": iid}).json()["files"]
        assert fid not in [f["file_id"] for f in lst]


# --- (8) Timezone
class TestTimezone:
    def test_patch_timezone(self):
        s = register("tz")
        assert s.patch(f"{API}/auth/me/timezone", json={"timezone": "Mars/Base"}).status_code == 400
        r = s.patch(f"{API}/auth/me/timezone", json={"timezone": "Australia/Perth"})
        assert r.status_code == 200 and r.json()["timezone"] == "Australia/Perth"
        assert s.get(f"{API}/auth/me").json().get("timezone") == "Australia/Perth"


# --- (10) Stage order + (11) anonymous reporter
class TestStagesAndAnon:
    def test_stage_out_of_order_409(self, owner):
        r = owner.post(f"{API}/incident-workflow", json={"submission": _sub()})
        iid = r.json()["incident_id"]
        C["incidents"].append(iid)
        p = owner.put(f"{API}/incident-workflow/{iid}/stage/whs_response", json={"data": {}})
        assert p.status_code == 409, p.text
        assert owner.put(f"{API}/incident-workflow/{iid}/stage/triage", json={"data": {}}).status_code == 200

    def test_anonymous_reporter_opens_own(self, worker, owner):
        r = worker.post(f"{API}/incident-workflow", json={"submission": _sub(description="TEST_ iter73 anon report"), "anonymous": True})
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        C["incidents"].append(iid)
        w = worker.get(f"{API}/incident-workflow/{iid}/workspace")
        assert w.status_code == 200, w.text
        o = owner.get(f"{API}/incident-workflow/{iid}/workspace")
        assert o.status_code == 200 and o.json()["incident"].get("created_by_name") == "Anonymous"


# --- (12) Public incident upload
class TestPublicUpload:
    def test_public_upload_submit_approve(self, owner):
        tok = owner.get(f"{API}/public-incidents/link").json()["token"]
        bad = requests.post(f"{API}/public/incident-files/{tok}", files={"file": ("TEST_x.txt", io.BytesIO(b"hi"), "text/plain")})
        assert bad.status_code == 400
        up = requests.post(f"{API}/public/incident-files/{tok}", files={"file": ("TEST_iter73_pub.png", io.BytesIO(PNG), "image/png")})
        assert up.status_code == 200, up.text
        fid = up.json()["file_id"]
        C["files"].append(fid)
        data = {"reporter_name": "TEST_ Public", "reporter_email": "test_public@example.com", "reporter_phone": "0400000000", "reporter_type": "Visitor",
                "date": "2026-12-01", "time": "10:00", "location": "TEST_ Foyer", "description": "TEST_ iter73 public with photo", "was_hurt": "No", "treatment": ["None"]}
        s = requests.post(f"{API}/public/incidents/{tok}", json={"data": data, "file_ids": [fid]})
        assert s.status_code == 200, s.text
        row = next(x for x in owner.get(f"{API}/public-incidents").json()["incidents"] if x["number"] == s.json()["number"])
        C["public"].append(row["public_id"])
        assert fid in row["data"].get("files", [])
        pf = owner.get(f"{API}/files", params={"record_type": "public_incident", "record_id": row["public_id"]}).json()["files"]
        assert any(f["file_id"] == fid for f in pf)
        ap = owner.post(f"{API}/public-incidents/{row['public_id']}/review", json={"decision": "approve"})
        assert ap.status_code == 200, ap.text
        iid = ap.json()["incident_id"]
        C["incidents"].append(iid)
        copies = list(_db.files.find({"record_id": {"$regex": f"^{iid}"}, "filename": "TEST_iter73_pub.png"}, {"_id": 0, "file_id": 1, "record_type": 1}))
        C["files"] += [c["file_id"] for c in copies]
        assert copies, "approved incident has no copied files"


# --- Regression: worker-lodged incident visible to owner; role tier of Team-tab roles
class TestRegressionRoles:
    def test_worker_incident_in_owner_register(self, worker, owner):
        r = worker.post(f"{API}/incident-workflow", json={"submission": _sub(description="TEST_ iter73 worker lodged visible")})
        assert r.status_code == 200, r.text
        iid = r.json()["incident_id"]
        C["incidents"].append(iid)
        ids = [x["incident_id"] for x in owner.get(f"{API}/incident-workflow").json()]
        assert iid in ids

    def test_safety_manager_role_is_not_owner_tier(self):
        """Team tab offers safety_manager; ROLE_TIER has no such key so role_tier() defaults to 4 (owner)."""
        own = register("smown")
        sm = register("smmem")
        _db.users.update_one({"user_id": sm.user_id}, {"$set": {"account_id": own.user_id, "role_variant": "safety_manager"}})
        uid = f"user_t73{uuid.uuid4().hex[:6]}"
        _db.users.insert_one({"user_id": uid, "email": f"test_iter73_tgt_{uid}@example.com", "name": "TEST_ tgt", "account_id": own.user_id, "role_variant": "worker"})
        C["users"].append(uid)
        r = sm.patch(f"{API}/team/{uid}", json={"role": "admin"})
        assert r.status_code == 403, f"safety_manager could promote to admin: {r.status_code}"


# --- (5b) Billing trial reminder email is written to the email log
class TestBillingEmailLog:
    def test_trial_reminder_logged(self):
        s = register("bill")
        ends = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
        _db.users.update_one({"user_id": s.user_id}, {"$set": {"trial_ends_at": ends}, "$unset": {"trial_reminder_sent_at": ""}})
        s.get(f"{API}/billing/my-subscription")
        s.get(f"{API}/auth/me")
        rows = list(_db.email_log.find({"to": s.email}, {"_id": 0, "kind": 1, "status": 1, "subject": 1}))
        assert any(r.get("kind") == "billing" for r in rows), rows
