# Iter61: launch spec backend checks - async AI docs, capabilities nav, search, industry change, view-only lock, worker archive, quotes
import os
import time
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
PW = "Demo@1234"
IND_GROUP = {"trades": "Site work", "hospitality": "Food safety", "transport": "Fleet and fatigue",
             "healthcare": "Care quality", "retail": "Store operations"}

_mongo = MongoClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))
mdb = _mongo[os.environ.get("DB_NAME", "test_database")]
_tokens = {}


def tok(ind):
    if ind not in _tokens:
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": f"{ind}.demo@safebase.com.au", "password": PW})
        if r.status_code != 200:
            pytest.skip(f"login failed {ind}")
        _tokens[ind] = r.json()["token"]
    return _tokens[ind]


def H(ind):
    return {"Authorization": f"Bearer {tok(ind)}"}


# ---- Capabilities nav tree ----
@pytest.mark.parametrize("ind", list(IND_GROUP))
def test_capabilities_nav(ind):
    r = requests.get(f"{BASE_URL}/api/capabilities", headers=H(ind))
    assert r.status_code == 200
    d = r.json()
    labels = [g["label"] for g in d["nav"]]
    assert labels == ["Today", "People", IND_GROUP[ind], "Records", "Risk", "Insight", "Settings"], labels
    assert all("allowed" in m for m in d["modules"])
    mods = {m["key"]: m for m in d["modules"]}
    if ind == "trades":
        assert mods["food_safety"]["allowed"] is False
        nav_paths = [i["path"] for g in d["nav"] for i in g["items"]]
        assert "/dashboard/food-safety" not in nav_paths
    dts = [x["doc_type"] for x in d["document_types"]]
    if ind == "healthcare":
        assert not any("swms" in x.lower() for x in dts), dts
    assert d["industry"] == ind


# ---- Command search ----
def test_search_actions_generate_swms():
    r = requests.get(f"{BASE_URL}/api/search", params={"q": "generate"}, headers=H("trades"))
    assert r.status_code == 200
    groups = {g["type"]: g for g in r.json()["groups"]}
    assert "actions" in groups
    assert any(i["label"] == "Generate SWMS" for i in groups["actions"]["items"])


def test_search_workers_scoped():
    acct_workers = requests.get(f"{BASE_URL}/api/workers", headers=H("trades")).json()
    if not acct_workers:
        pytest.skip("no trades workers")
    name = acct_workers[0]["name"]
    q = name.split()[0][:5]
    r = requests.get(f"{BASE_URL}/api/search", params={"q": q}, headers=H("trades"))
    groups = {g["type"]: g for g in r.json()["groups"]}
    assert "workers" in groups, r.json()
    # cross account: retail must not find this exact trades worker
    r2 = requests.get(f"{BASE_URL}/api/search", params={"q": name}, headers=H("retail"))
    for g in r2.json()["groups"]:
        if g["type"] == "workers":
            trades_ids_paths = {w["name"] for w in acct_workers}
            retail_names = {w["name"] for w in requests.get(f"{BASE_URL}/api/workers", headers=H("retail")).json()}
            for it in g["items"]:
                assert it["label"] in retail_names, f"leak {it}"


# ---- Industry change preview + optional capability ----
def test_industry_change_preview():
    r = requests.get(f"{BASE_URL}/api/capabilities/industry-change", params={"to": "transport"}, headers=H("trades"))
    assert r.status_code == 200
    d = r.json()
    assert "Chain of responsibility" in d["modules_added"]
    assert "SWMS" in d["modules_removed"]
    r = requests.get(f"{BASE_URL}/api/capabilities/industry-change", params={"to": "xx"}, headers=H("trades"))
    assert r.status_code == 400


def test_optional_webhooks_toggle():
    r = requests.put(f"{BASE_URL}/api/capabilities/optional/webhooks", json={"on": True}, headers=H("trades"))
    assert r.status_code == 200
    s = [g for g in r.json()["nav"] if g["key"] == "settings"][0]
    assert any(i["key"] == "webhooks" for i in s["items"])
    r = requests.put(f"{BASE_URL}/api/capabilities/optional/webhooks", json={"on": False}, headers=H("trades"))
    s = [g for g in r.json()["nav"] if g["key"] == "settings"][0]
    assert not any(i["key"] == "webhooks" for i in s["items"])


# ---- View-only lock ----
def test_view_only_lock():
    email = "trades.demo@safebase.com.au"
    user = mdb.users.find_one({"email": email})
    orig = user.get("trial_ends_at")
    sub = (user.get("subscription_tier"), user.get("subscription_status"))
    try:
        mdb.users.update_one({"email": email}, {"$set": {"trial_ends_at": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()}})
        if sub[0] and sub[1] == "active":
            pytest.skip("demo has active subscription")
        r = requests.post(f"{BASE_URL}/api/workers", json={"name": "TEST_viewonly", "role": "Labourer"}, headers=H("trades"))
        assert r.status_code == 402, r.text
        d = r.json()
        assert d["code"] == "view_only"
        assert d["detail"] == "Read only while your trial has ended. Choose a plan to edit."
        assert requests.get(f"{BASE_URL}/api/workers", headers=H("trades")).status_code == 200
        caps = requests.get(f"{BASE_URL}/api/capabilities", headers=H("trades")).json()
        assert caps["can_write"] is False and caps["account"]["state"] == "view_only"
    finally:
        mdb.users.update_one({"email": email}, {"$set": {"trial_ends_at": "2027-12-31T00:00:00+00:00"}})


# ---- Worker archive / restore ----
def test_worker_archive_restore():
    r = requests.post(f"{BASE_URL}/api/workers", json={"name": f"TEST_Arch {uuid.uuid4().hex[:4]}", "role": "Labourer"}, headers=H("trades"))
    assert r.status_code == 200, r.text
    wid = r.json()["worker_id"]
    try:
        r = requests.delete(f"{BASE_URL}/api/workers/{wid}", headers=H("trades"))
        assert r.status_code == 200 and r.json()["archived"] is True
        assert mdb.workers.find_one({"worker_id": wid}) is not None
        ids = [w["worker_id"] for w in requests.get(f"{BASE_URL}/api/workers", headers=H("trades")).json()]
        assert wid not in ids
        ids = [w["worker_id"] for w in requests.get(f"{BASE_URL}/api/workers", params={"include_archived": "true"}, headers=H("trades")).json()]
        assert wid in ids
        r = requests.post(f"{BASE_URL}/api/workers/{wid}/restore", headers=H("trades"))
        assert r.status_code == 200
        ids = [w["worker_id"] for w in requests.get(f"{BASE_URL}/api/workers", headers=H("trades")).json()]
        assert wid in ids
    finally:
        mdb.workers.delete_one({"worker_id": wid})


def test_pricing_quote_no_auth():
    r = requests.post(f"{BASE_URL}/api/pricing/quotes", json={"answers": {"segment": "trades", "qty": 10}, "tier": "professional", "monthly": 299})
    assert r.status_code == 200
    assert r.json()["quote_id"].startswith("q_")
    mdb.pricing_quotes.delete_one({"quote_id": r.json()["quote_id"]})


# ---- Async AI docs contract (one generate for trades, one retry for hospitality) ----
@pytest.mark.skipif(os.environ.get("RUN_AI_GEN") != "1", reason="costs AI credits; set RUN_AI_GEN=1")
def test_ai_doc_async_contract():
    types = requests.get(f"{BASE_URL}/api/ai-docs/types", headers=H("trades")).json()["types"]
    dt = types[0]["doc_type"]
    t0 = time.time()
    r = requests.post(f"{BASE_URL}/api/ai-docs/trades/{dt}/generate", json={"inputs": {"business_name": "TEST_Co", "task": "TEST task", "site_address": "1 Test St"}}, headers=H("trades"))
    el = time.time() - t0
    assert r.status_code == 202, r.text
    assert el < 2.5, el
    d = r.json()
    assert d["job_id"] and d["generation_status"] == "generating" and d["content"] == ""
    j = requests.get(f"{BASE_URL}/api/ai-docs/jobs/{d['job_id']}", headers=H("trades"))
    assert j.status_code == 200 and j.json()["generation_status"] in ("generating", "ready", "failed")
    rr = requests.post(f"{BASE_URL}/api/ai-docs/jobs/{d['job_id']}/retry", headers=H("trades"))
    assert rr.status_code == 409
    # cross-account job lookup denied
    assert requests.get(f"{BASE_URL}/api/ai-docs/jobs/{d['job_id']}", headers=H("retail")).status_code == 404
    print("TRADES_JOB", d["job_id"])


@pytest.mark.skipif(os.environ.get("RUN_AI_GEN") != "1", reason="costs AI credits; set RUN_AI_GEN=1")
def test_ai_doc_retry_failed_reuses_id():
    u = mdb.users.find_one({"email": "hospitality.demo@safebase.com.au"})
    from_doc = mdb.compliance_docs.find_one({"user_id": u["user_id"], "ai_generated": True}) or {}
    acct = from_doc.get("account_id") or u.get("account_id") or u["user_id"]
    did = f"aidoc_test{uuid.uuid4().hex[:6]}"
    mdb.compliance_docs.insert_one({"doc_id": did, "account_id": acct, "user_id": u["user_id"], "industry": "hospitality",
                                    "doc_type": "haccp_plan", "label": "TEST_HACCP", "generation_status": "failed", "status": "failed",
                                    "generation_error": "TEST", "content": "", "inputs": {"venue_name": "TEST_Venue", "venue_type": "cafe", "process": "TEST"},
                                    "updated_at": datetime.now(timezone.utc).isoformat()})
    r = requests.post(f"{BASE_URL}/api/ai-docs/jobs/{did}/retry", headers=H("hospitality"))
    assert r.status_code == 202, r.text
    assert r.json()["job_id"] == did
    assert mdb.compliance_docs.count_documents({"doc_id": did}) == 1
    print("HOSP_JOB", did)


def test_no_please_retry_bodies():
    n = mdb.compliance_docs.count_documents({"content": {"$regex": "please retry", "$options": "i"}})
    assert n == 0, n
