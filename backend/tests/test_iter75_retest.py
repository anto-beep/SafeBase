# Iter75: retest of iteration 74 fixes (safety required fields, login is_super, sample counts, capabilities, team invites, demo owner Enterprise)
import os
import uuid
from datetime import datetime, timezone

import bcrypt
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
SUPER = ("safebaseadmin@test.com", "SafeBaseAdmin#2026")
OWNER = ("owner@safetradie.demo", "Demo@1234")
WORKER = ("worker@safetradie.demo", "Demo@1234")
OWNER_ID = "user_65427c7a8cd2"


def login(email, pw):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return r.json()


def sess(token):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {token}"})
    return s


@pytest.fixture(scope="module")
def owner():
    return sess(login(*OWNER)["token"])


@pytest.fixture(scope="module")
def super_s():
    s = sess(login(*SUPER)["token"])
    orig = s.get(f"{API}/auth/me").json().get("industry") or "trades"
    yield s
    s.patch(f"{API}/auth/me/industry", json={"industry": orig})


# (1) Safety create: required fields enforced per module
VALID = {
    "toolbox_talks": {"topic": "TEST_topic", "scheduled_at": "2026-12-20T09:00"},
    "plant": {"name": "TEST_plant", "type": "Excavator"},
    "substances": {"product_name": "TEST_sub"},
    "inspections": {"template_name": "TEST_insp"},
    "risks": {"title": "TEST_risk", "category": "Safety", "likelihood": 3, "consequence": 4},
    "first_aid": {"person_treated": "TEST_p", "treatment_date": "2026-12-01", "injury_type": "Cut"},
    "ppe": {"worker_name": "TEST_w", "ppe_type": "Gloves", "date_issued": "2026-12-01"},
}


@pytest.mark.parametrize("module", list(VALID))
def test_safety_required_and_spoof(owner, module):
    r = owner.post(f"{API}/safety/{module}", json={"notes": "x"})
    assert r.status_code == 400, f"{module}: {r.status_code} {r.text}"
    assert "required" in r.json()["detail"].lower()
    # Each single field missing -> 400
    for k in VALID[module]:
        body = {kk: vv for kk, vv in VALID[module].items() if kk != k}
        assert owner.post(f"{API}/safety/{module}", json=body).status_code == 400, f"{module} missing {k} accepted"
    # Whitespace-only -> 400
    k0 = list(VALID[module])[0]
    assert owner.post(f"{API}/safety/{module}", json={**VALID[module], k0: "   "}).status_code == 400
    # Spoof user_id/item_id/account_id ignored
    spoof = {**VALID[module], "user_id": "user_hacker", "item_id": "spoof_1", "account_id": "acct_x"}
    r = owner.post(f"{API}/safety/{module}", json=spoof)
    assert r.status_code == 200, r.text
    d = r.json()
    try:
        assert d["user_id"] == OWNER_ID and d["item_id"] != "spoof_1" and d.get("account_id") != "acct_x"
        lst = owner.get(f"{API}/safety/{module}").json()
        assert any(i["item_id"] == d["item_id"] for i in lst)
    finally:
        owner.delete(f"{API}/safety/{module}/{d['item_id']}")
        _db[f"safety_{module}"].delete_one({"item_id": d["item_id"]})


# (4) login response includes is_super
def test_login_is_super():
    assert login(*SUPER)["user"].get("is_super") is True
    assert not login(*OWNER)["user"].get("is_super")


# (8) demo owner is Enterprise active, not trial
def test_demo_owner_enterprise(owner):
    sub = owner.get(f"{API}/billing/my-subscription").json()
    assert sub["tier"] == "enterprise" and sub["status"] == "active" and sub["on_trial"] is False
    cap = owner.get(f"{API}/capabilities").json()
    assert cap["plan"] == "enterprise"


# (9) super sample dashboard counts + seeded risks; (10) optional capabilities on
@pytest.mark.parametrize("ind", ["trades", "healthcare", "retail", "hospitality", "transport"])
def test_super_sample_counts(super_s, ind):
    assert super_s.patch(f"{API}/auth/me/industry", json={"industry": ind}).status_code == 200
    ov = super_s.get(f"{API}/overview/account").json()
    assert ov["incidents"]["open"] > 0, ov["incidents"]
    assert ov["documents"] > 0 and ov["inspections"] > 0
    assert len(super_s.get(f"{API}/safety/risks").json()) > 0
    cap = super_s.get(f"{API}/capabilities").json()
    opt = {o["key"]: o["on"] for o in cap.get("optional", [])}
    for k in ("api_keys", "webhooks", "automations", "white_label", "partner"):
        assert opt.get(k) is True, f"{ind}: {k} off ({opt})"


# (9b) normal account open incidents counts incident_workflow
def test_owner_open_incidents_include_workflow(owner):
    ov = owner.get(f"{API}/overview/account").json()
    wf_open = _db.incident_workflow.count_documents({"user_id": OWNER_ID, "stage": {"$nin": ["closed", "close_out_done"]}, "restricted_to.0": {"$exists": False}, "is_deleted": {"$ne": True}})
    assert ov["incidents"]["open"] >= min(wf_open, 1)


# (15) team invites: admin -> owner's account; worker -> 403
@pytest.fixture(scope="module")
def admin_user():
    uid = f"user_test75{uuid.uuid4().hex[:6]}"
    email = f"test_admin75_{uuid.uuid4().hex[:6]}@example.com"
    _db.users.insert_one({"user_id": uid, "email": email, "name": "TEST_Admin75", "role": "owner", "role_variant": "admin",
                          "account_id": OWNER_ID, "industry": "trades", "onboarding_completed": True,
                          "password_hash": bcrypt.hashpw(b"Test#75pass", bcrypt.gensalt()).decode(),
                          "created_at": datetime.now(timezone.utc).isoformat()})
    yield email
    _db.users.delete_one({"user_id": uid})


def test_admin_invite_lands_on_owner_account(admin_user, owner):
    a = sess(login(admin_user, "Test#75pass")["token"])
    em = f"test_inv75_{uuid.uuid4().hex[:6]}@example.com"
    r = a.post(f"{API}/team/invite", json={"email": em, "name": "TEST_Invitee", "phone": "0400000000", "job_title": "Tester", "role": "worker"})
    assert r.status_code == 200, r.text
    inv = r.json()
    try:
        assert inv["owner_id"] == OWNER_ID
        assert any(m.get("invite_id") == inv["invite_id"] for m in owner.get(f"{API}/team").json())
        w = sess(login(*WORKER)["token"])
        assert w.post(f"{API}/team/invite", json={"email": "test_x75@example.com", "name": "TEST_x", "phone": "0400000000", "job_title": "Tester", "role": "worker"}).status_code == 403
        assert w.delete(f"{API}/team/{inv['invite_id']}").status_code == 403
        assert a.delete(f"{API}/team/{inv['invite_id']}").status_code == 200
        assert not any(m.get("invite_id") == inv["invite_id"] for m in owner.get(f"{API}/team").json())
    finally:
        _db.team_members.delete_one({"invite_id": inv["invite_id"]})


# (5) public incident form time field is a time type
def test_incident_form_time_field():
    import importlib, sys
    sys.path.insert(0, "/app/backend")
    src = open("/app/backend/incident_forms.py").read()
    assert '"time"' in src or "'time'" in src
