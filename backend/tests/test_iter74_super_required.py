# Iter74: super account (per-industry sample, act-as, training), Enterprise demo owner, file leaks, legacy pricing, team list, docs required fields
import os
import uuid
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
SUPER = ("safebaseadmin@test.com", "SafeBaseAdmin#2026")
OWNER = ("owner@safetradie.demo", "Demo@1234")
WORKER = ("worker@safetradie.demo", "Demo@1234")
INDUSTRIES = ["trades", "healthcare", "retail", "hospitality", "transport"]
LABEL = {"trades": "Trades", "hospitality": "Hospitality", "transport": "Transport", "healthcare": "Healthcare", "retail": "Retail"}


def tok(email, pw):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def sess(token, act=None):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {token}"})
    if act:
        s.headers["X-SB-Act-As"] = act
    return s


@pytest.fixture(scope="module")
def super_s():
    s = sess(tok(*SUPER))
    orig = s.get(f"{API}/auth/me").json().get("industry") or "trades"
    yield s
    s.patch(f"{API}/auth/me/industry", json={"industry": orig})


# Super: per-industry sample business with all modules + seeded data
@pytest.mark.parametrize("ind", INDUSTRIES)
def test_super_sample_per_industry(super_s, ind):
    assert super_s.patch(f"{API}/auth/me/industry", json={"industry": ind}).status_code == 200
    cap = super_s.get(f"{API}/capabilities").json()
    assert cap["industry"] == ind
    assert cap["business_name"] == f"{LABEL[ind]} sample business"
    assert cap["plan"] == "enterprise" and cap["account"]["state"] == "paid"
    assert not cap.get("disabled_features"), cap.get("disabled_features")
    w = super_s.get(f"{API}/workers").json()
    sites = super_s.get(f"{API}/sites").json()
    assert len(w if isinstance(w, list) else w.get("workers", [])) > 0, "no seeded workers"
    assert len(sites if isinstance(sites, list) else sites.get("sites", [])) > 0, "no seeded sites"


# Super: customer list + act-as scope
def test_super_accounts_and_act_as(super_s):
    super_s.patch(f"{API}/auth/me/industry", json={"industry": "trades"})
    acc = super_s.get(f"{API}/super/accounts").json()
    assert acc["industry"] == "trades" and acc["sample"].startswith("sbx_trades_")
    assert any(a["account_id"] == "user_65427c7a8cd2" for a in acc["accounts"]), "owner@safetradie.demo not listed in trades"
    for a in acc["accounts"]:
        u = _db.users.find_one({"user_id": a["account_id"]}, {"industry": 1, "is_training": 1, "is_sample": 1})
        assert (u.get("industry") or "trades") == "trades" and not u.get("is_training") and not u.get("is_sample")
    tokn = super_s.headers["Authorization"].split()[1]
    cust = sess(tokn, "user_65427c7a8cd2")
    cap = cust.get(f"{API}/capabilities")
    assert cap.status_code == 200
    owner_cap = sess(tok(*OWNER)).get(f"{API}/capabilities").json()
    assert cap.json()["business_name"] == owner_cap["business_name"]
    # cross industry customer -> 404
    other = _db.users.find_one({"industry": "hospitality", "is_training": {"$ne": True}, "is_sample": {"$ne": True}, "is_super": {"$ne": True}, "account_id": None}, {"user_id": 1})
    if other:
        assert sess(tokn, other["user_id"]).get(f"{API}/capabilities").status_code == 404
    # super id, worker id, training id -> 404
    super_id = _db.users.find_one({"email": SUPER[0]})["user_id"]
    assert sess(tokn, super_id).get(f"{API}/capabilities").status_code == 404
    wid = _db.users.find_one({"email": WORKER[0]})["user_id"]
    assert sess(tokn, wid).get(f"{API}/capabilities").status_code == 404
    trn = _db.users.find_one({"user_id": {"$regex": "^trn_"}, "industry": "trades"}, {"user_id": 1})
    if trn:
        assert sess(tokn, trn["user_id"]).get(f"{API}/capabilities").status_code == 404


def test_non_super_cannot_use_super_routes():
    s = sess(tok(*OWNER))
    assert s.get(f"{API}/super/accounts").status_code == 403
    # Owner sending act-as header must be ignored (stays own data)
    me = s.get(f"{API}/capabilities").json()["business_name"]
    s.headers["X-SB-Act-As"] = "user_949b6b7fa624"
    assert s.get(f"{API}/capabilities").json()["business_name"] == me


# Super training: sample (training), switch industry inside training
def test_super_training_switch_industry(super_s):
    super_s.patch(f"{API}/auth/me/industry", json={"industry": "trades"})
    r = super_s.post(f"{API}/training/enter")
    assert r.status_code == 200, r.text
    t = sess(r.json()["token"])
    cap = t.get(f"{API}/capabilities").json()
    assert cap["business_name"] == "Trades sample business (training)", cap["business_name"]
    assert not cap.get("disabled_features")
    assert t.patch(f"{API}/auth/me/industry", json={"industry": "retail"}).status_code == 200
    cap2 = t.get(f"{API}/capabilities").json()
    assert cap2["industry"] == "retail" and cap2["business_name"] == "Retail sample business (training)", cap2["business_name"]
    w = t.get(f"{API}/workers").json()
    assert len(w if isinstance(w, list) else w.get("workers", [])) > 0
    t.patch(f"{API}/auth/me/industry", json={"industry": "trades"})


def test_demo_owner_enterprise():
    p = sess(tok(*OWNER)).get(f"{API}/plan").json()
    assert p["plan"] == "enterprise"


# Legacy pricing removed
def test_no_legacy_prices():
    tiers = requests.get(f"{API}/billing/tiers").json()
    plans = requests.get(f"{API}/billing/plans", params={"industry": "trades"}).json()["plans"]
    amounts = {t["amount"] for t in tiers} | {p["amount"] for p in plans}
    for bad in (3999, 799, 1599, 2499):
        assert float(bad) not in amounts, f"legacy price {bad} present"
    ent = {p["cycle"]: p["amount"] for p in plans if p["tier"] == "trades_enterprise"}
    assert ent == {"monthly": 1199.0, "annual": 11990.0}


def test_checkout_rejects_unknown_tier():
    s = sess(tok(*OWNER))
    r = s.post(f"{API}/billing/checkout", json={"tier_slug": "enterprise_monthly", "origin_url": BASE_URL})
    assert r.status_code == 400


# Team list
def test_team_owner_first():
    rows = sess(tok(*OWNER)).get(f"{API}/team").json()
    assert rows[0]["kind"] == "owner" and rows[0]["email"] == OWNER[0]
    assert sum(1 for r in rows if r["role"] == "owner") == 1
    ids = [r["invite_id"] for r in rows]
    assert len(ids) == len(set(ids))


# Incident default time follows the user's timezone
def test_autofill_reported_at_user_tz():
    s = sess(tok(*OWNER))
    prev = _db.users.find_one({"email": OWNER[0]}).get("timezone")
    try:
        _db.users.update_one({"email": OWNER[0]}, {"$set": {"timezone": "Australia/Perth"}})
        a = s.get(f"{API}/autofill", params={"form": "incident"}).json()
        ra = a.get("fields", a).get("reported_at") if isinstance(a.get("fields", a), dict) else None
        val = ra["value"] if isinstance(ra, dict) else ra
        now = datetime.now(ZoneInfo("Australia/Perth"))
        got = datetime.strptime(val, "%Y-%m-%dT%H:%M").replace(tzinfo=ZoneInfo("Australia/Perth"))
        assert abs((now - got).total_seconds()) < 180, (val, now)
    finally:
        _db.users.update_one({"email": OWNER[0]}, {"$set": {"timezone": prev}})


# Files: listing / attach for incidents the worker cannot open
def _sub(desc):
    return {"involved_type": "self", "description": desc, "category": "Slip", "was_hurt": "no", "treatment_given": "no",
            "date": "2026-12-01", "time": "09:00", "state": "NSW", "witnessed": "no", "site": "TEST_ Site"}


def test_worker_file_list_and_attach_blocked():
    owner, worker = sess(tok(*OWNER)), sess(tok(*WORKER))
    iid = owner.post(f"{API}/incident-workflow", json={"submission": _sub("TEST_ iter74 owner only")}).json()["incident_id"]
    fid = f"fil_t74{uuid.uuid4().hex[:6]}"
    _db.files.insert_one({"file_id": fid, "account_id": "user_65427c7a8cd2", "storage_path": "x", "filename": "TEST_74.png", "content_type": "image/png", "size": 1,
                          "record_type": "incident", "record_id": iid, "purpose": "attachment", "uploaded_by": "user_65427c7a8cd2", "is_deleted": False,
                          "created_at": datetime.now(timezone.utc).isoformat()})
    try:
        assert fid not in [f["file_id"] for f in worker.get(f"{API}/files", params={"record_type": "incident", "record_id": iid}).json()["files"]]
        assert fid in [f["file_id"] for f in owner.get(f"{API}/files", params={"record_type": "incident", "record_id": iid}).json()["files"]]
        r = worker.post(f"{API}/files/attach", json={"file_ids": [fid], "record_type": "risk", "record_id": "TEST_x"}).json()
        assert r["attached"] == 0
        assert _db.files.find_one({"file_id": fid})["record_id"] == iid
    finally:
        _db.files.delete_many({"file_id": fid})
        _db.incident_workflow.delete_many({"incident_id": iid})


# Docs: final blocked on missing required, draft ok
def test_docs_final_requires_fields():
    s = sess(tok(*OWNER))
    r = s.post(f"{API}/docs/jsa", json={"task": "TEST_ iter74", "status": "final"})
    assert r.status_code == 400, r.text
    assert "Site" in r.text or "site" in r.text
    d = s.post(f"{API}/docs/jsa", json={"task": "TEST_ iter74 draft", "status": "draft"})
    assert d.status_code in (200, 201), d.text
    did = d.json()["doc_id"]
    try:
        p = s.patch(f"{API}/docs/{did}", json={"status": "final"})
        assert p.status_code == 400 and "required" in p.text.lower()
    finally:
        _db.compliance_docs.delete_many({"doc_id": did})
