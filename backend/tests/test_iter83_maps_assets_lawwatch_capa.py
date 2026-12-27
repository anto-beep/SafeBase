# Iter83: food safety + aged care evidence maps, HVA map regression, asset service reminders / DNO tagging,
# regulatory change watch flags + review, CAPA edit/delete/restore
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
TAG = uuid.uuid4().hex[:6]
C = {"assets": [], "risks": [], "capa": [], "packs": [], "marks": [], "reviews": []}


def _db():
    from pymongo import MongoClient
    from dotenv import dotenv_values
    env = dotenv_values("/app/backend/.env")
    return MongoClient(env["MONGO_URL"])[env["DB_NAME"]]


def _login(email):
    ss = requests.Session()
    r = ss.post(f"{API}/auth/login", json={"email": email, "password": "Demo@1234"})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}")
    ss.headers.update({"Authorization": f"Bearer {r.json().get('token') or r.json().get('access_token')}", "Origin": BASE_URL})
    ss.acct = (r.json().get("user") or {}).get("account_id") or (r.json().get("user") or {}).get("user_id")
    return ss


@pytest.fixture(scope="module")
def tr():
    return _login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def ho():
    return _login("hospitality.demo@safebase.com.au")


@pytest.fixture(scope="module")
def hc():
    s = _login("healthcare.demo@safebase.com.au")
    orig = s.get(f"{API}/evidence-maps/aged-care").json().get("category")
    yield s
    s.put(f"{API}/evidence-maps/aged-care/category", json={"category": orig or "6"})


@pytest.fixture(scope="module")
def tp():
    return _login("transport.demo@safebase.com.au")


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    db = _db()
    yield
    try:
        db.assets.delete_many({"asset_id": {"$in": C["assets"]}})
        db.notifications.delete_many({"tag": "Asset service", "title": {"$regex": f"TEST_svc {TAG}"}})
        db.risks.delete_many({"risk_id": {"$in": C["risks"]}})
        db.capa_items.delete_many({"capa_id": {"$in": C["capa"]}})
        db.evidence_packs.delete_many({"pack_id": {"$in": C["packs"]}})
        for acct, el, prev in C["marks"]:
            if prev:
                db.hva_assessments.replace_one({"account_id": acct, "element": el}, prev)
            else:
                db.hva_assessments.delete_one({"account_id": acct, "element": el})
        for q in C["reviews"]:
            db.law_change_reviews.delete_one(q)
    except Exception as e:  # noqa: BLE001
        print("cleanup warning", e)


def _remember_mark(s, element):
    db = _db()
    acct = s.acct
    prev = db.hva_assessments.find_one({"account_id": acct, "element": element}, {"_id": 0})
    C["marks"].append((acct, element, prev))


# --- Food safety evidence map (hospitality)
def test_food_map_structure(ho):
    r = ho.get(f"{API}/evidence-maps/food")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["pack"] == "food"
    assert len(d["outcomes"]) == 5
    for o in d["outcomes"]:
        for e in o["elements"]:
            assert set(e["psoe"]) == {"present", "suitable", "operating", "effective"}
            assert isinstance(e["gaps"], list)


def test_food_mark_suitable(ho):
    d = ho.get(f"{API}/evidence-maps/food").json()
    el = d["outcomes"][0]["elements"][0]["key"]
    assert el.startswith("food.")
    assert ho.post(f"{API}/evidence-maps/food/{el}", json={"suitable": True, "note": "abc"}).status_code == 400
    assert ho.post(f"{API}/evidence-maps/food/food.bogus", json={"suitable": True, "note": "abcdef"}).status_code == 404
    _remember_mark(ho, el)
    r = ho.post(f"{API}/evidence-maps/food/{el}", json={"suitable": True, "note": "TEST_ fits our kitchen"})
    assert r.status_code == 200, r.text
    d2 = ho.get(f"{API}/evidence-maps/food").json()
    e2 = d2["outcomes"][0]["elements"][0]
    assert e2["psoe"]["suitable"] is True
    assert e2["note"] == "TEST_ fits our kitchen"


def test_food_pack_generate(ho):
    defs = ho.get(f"{API}/gov/packs/definitions").json()
    assert any(p["key"] == "food" for p in defs)
    r = ho.post(f"{API}/gov/packs", json={"pack": "food", "date_from": (date.today() - timedelta(days=365)).isoformat(),
                                          "date_to": date.today().isoformat(), "audience": "TEST_ council inspector"})
    assert r.status_code == 200, r.text
    C["packs"].append(r.json()["pack_id"])
    assert r.json()["label"] == "Food safety inspector pack"
    assert len(r.json()["sections"]) > 0


def test_food_pack_not_for_trades(tr):
    defs = tr.get(f"{API}/gov/packs/definitions").json()
    assert not any(p["key"] in ("food", "aged_standards") for p in defs)


# --- Aged care map (healthcare)
def test_aged_default_and_categories(hc):
    assert hc.put(f"{API}/evidence-maps/aged-care/category", json={"category": "6"}).status_code == 200
    d = hc.get(f"{API}/evidence-maps/aged-care").json()
    assert d["category"] == "6" and len(d["outcomes"]) == 7 and d["pack"] == "aged_standards"
    assert hc.put(f"{API}/evidence-maps/aged-care/category", json={"category": "4"}).status_code == 200
    d = hc.get(f"{API}/evidence-maps/aged-care").json()
    assert [o["key"] for o in d["outcomes"]] == ["s1", "s2", "s3", "s4"]
    assert len(d["not_applicable"]) == 3
    assert hc.put(f"{API}/evidence-maps/aged-care/category", json={"category": "1"}).status_code == 200
    d = hc.get(f"{API}/evidence-maps/aged-care").json()
    assert d["outcomes"] == [] and len(d["not_applicable"]) == 7


def test_aged_invalid_category(hc):
    for bad in ("7", "", "abc", None):
        r = hc.put(f"{API}/evidence-maps/aged-care/category", json={"category": bad})
        assert r.status_code == 400, (bad, r.text)


def test_aged_pack_defs(hc):
    defs = hc.get(f"{API}/gov/packs/definitions").json()
    assert any(p["key"] == "aged_standards" for p in defs)


# --- HVA regression (transport)
def test_hva_map_still_works(tp):
    d = tp.get(f"{API}/hva/evidence-map").json()
    el = d["outcomes"][0]["elements"][0]["key"]
    assert tp.post(f"{API}/hva/evidence-map/{el}", json={"suitable": True, "note": "x"}).status_code == 400
    _remember_mark(tp, el)
    r = tp.post(f"{API}/hva/evidence-map/{el}", json={"suitable": True, "note": "TEST_ suits our fleet"})
    assert r.status_code == 200
    d2 = tp.get(f"{API}/hva/evidence-map").json()
    assert d2["outcomes"][0]["elements"][0]["psoe"]["suitable"] is True


# --- Asset service reminders / Do Not Operate
def _asset(s, days, suffix):
    r = s.post(f"{API}/assets", json={"name": f"TEST_svc {TAG} {suffix}", "asset_type": "Vehicle", "asset_number": f"S-{TAG}-{suffix}",
                                      "site": "TEST site", "next_service_date": (date.today() + timedelta(days=days)).isoformat()})
    assert r.status_code == 200, r.text
    C["assets"].append(r.json()["asset_id"])
    return r.json()["asset_id"]


def test_asset_service_reminder_and_lock(tr):
    due = _asset(tr, 10, "due")
    over = _asset(tr, -3, "over")
    rows = {a["asset_id"]: a for a in tr.get(f"{API}/assets").json()["assets"]}
    assert rows[due]["service_days_left"] == 10
    assert rows[over]["service_overdue"] is True
    r1 = tr.post(f"{API}/assets/service-check")
    assert r1.status_code == 200, r1.text
    assert r1.json()["reminded"] >= 1 and r1.json()["locked"] >= 1
    r2 = tr.post(f"{API}/assets/service-check").json()
    db = _db()
    n_due = db.notifications.count_documents({"title": {"$regex": f"Service due: TEST_svc {TAG} due"}})
    n_lock = db.notifications.count_documents({"title": {"$regex": f"DO NOT OPERATE: TEST_svc {TAG} over"}})
    assert n_due == 1 and n_lock == 1, (n_due, n_lock, r2)
    rows = {a["asset_id"]: a for a in tr.get(f"{API}/assets").json()["assets"]}
    o = rows[over]
    exp = (date.today() - timedelta(days=3)).strftime("%d/%m/%Y")
    assert o["locked"] is True and o["status"] == "do_not_operate"
    assert o["locked_reason"] == f"Service overdue since {exp}"
    # pre-start still rejected
    assert tr.post(f"{API}/assets/{over}/prestart", json={"items": {"brakes": "pass"}}).status_code == 409
    # clear requires future service date
    base = {"name": "TEST Fixer", "repair": "Serviced the vehicle"}
    assert tr.post(f"{API}/assets/{over}/clear", json=base).status_code == 400
    assert tr.post(f"{API}/assets/{over}/clear", json={**base, "next_service_date": date.today().isoformat()}).status_code == 400
    nd = (date.today() + timedelta(days=180)).isoformat()
    c = tr.post(f"{API}/assets/{over}/clear", json={**base, "next_service_date": nd})
    assert c.status_code == 200, c.text
    assert c.json()["status"] == "in_service" and c.json()["next_service_date"] == nd and c.json()["locked"] is False
    # re-run does not re-lock
    tr.post(f"{API}/assets/service-check")
    a = next(x for x in tr.get(f"{API}/assets").json()["assets"] if x["asset_id"] == over)
    assert a["locked"] is False


def test_asset_service_check_scoped(tr, ho):
    other = _asset(tr, -5, "scope")
    ho.post(f"{API}/assets/service-check")
    a = next(x for x in tr.get(f"{API}/assets").json()["assets"] if x["asset_id"] == other)
    assert a["locked"] is False, "hospitality service-check locked a trades asset"


# --- Regulatory change watch
def test_law_watch_flag_and_review(tr, ho):
    r = tr.post(f"{API}/risks", json={"title": f"TEST_fatigue psychosocial {TAG}", "primary_hazard": "Psychosocial", "specific_hazard": f"TEST_stress {TAG}",
                                      "hazard_description": "workload stress", "inherent_likelihood": 3, "inherent_consequence": 3, "residual_likelihood": 2,
                                      "residual_consequence": 2, "controls": [{"name": "TEST_c", "hierarchy_level": "administrative", "effectiveness": "medium"}],
                                      "review_frequency": "quarterly"})
    assert r.status_code in (200, 201), r.text
    rid = r.json()["risk_id"]
    C["risks"].append(rid)
    _db().risks.update_one({"risk_id": rid}, {"$set": {"updated_at": "2025-01-01T00:00:00+00:00", "created_at": "2025-01-01T00:00:00+00:00"}})
    w = tr.get(f"{API}/gov/law-watch", params={"kind": "risk"}).json()
    assert w["count"] >= 1 and all(i["kind"] == "risk" for i in w["items"])
    mine = [i for i in w["items"] if i["record_id"] == rid]
    assert mine, "backdated psychosocial risk not flagged"
    cid = mine[0]["change_id"]
    dw = tr.get(f"{API}/gov/law-watch", params={"kind": "document"}).json()
    assert "count" in dw and all(i["kind"] == "document" for i in dw["items"])
    ch = next(c for c in tr.get(f"{API}/gov/law-changes").json() if c["change_id"] == cid)
    assert any(f["record_id"] == rid for f in ch["flagged"])
    # cross-account
    assert ho.post(f"{API}/gov/law-changes/{cid}/flags/risk/{rid}/review", json={"note": "TEST_ reviewed"}).status_code == 404
    assert tr.post(f"{API}/gov/law-changes/{cid}/flags/risk/{rid}/review", json={"note": ""}).status_code == 400
    assert tr.post(f"{API}/gov/law-changes/bogus/flags/risk/{rid}/review", json={"note": "TEST_ ok"}).status_code == 404
    rv = tr.post(f"{API}/gov/law-changes/{cid}/flags/risk/{rid}/review", json={"note": "TEST_ reviewed controls"})
    assert rv.status_code == 200, rv.text
    C["reviews"].append({"account_id": rv.json()["account_id"], "change_id": cid, "kind": "risk", "record_id": rid})
    w2 = tr.get(f"{API}/gov/law-watch", params={"kind": "risk"}).json()
    assert not any(i["record_id"] == rid and i["change_id"] == cid for i in w2["items"])


# --- CAPA edit / delete / restore
def test_capa_edit_delete_restore(tr):
    r = tr.post(f"{API}/capa", json={"description": f"TEST_capa {TAG}", "action_type": "corrective", "priority": "medium",
                                     "due_date": (date.today() + timedelta(days=7)).isoformat()})
    assert r.status_code == 200, r.text
    cid = r.json()["capa_id"]
    C["capa"].append(cid)
    s0 = tr.get(f"{API}/capa/summary").json()
    p = tr.patch(f"{API}/capa/{cid}", json={"description": f"TEST_capa edited {TAG}", "priority": "high"})
    assert p.status_code == 200 and p.json()["description"] == f"TEST_capa edited {TAG}"
    g = tr.get(f"{API}/capa/{cid}").json()
    assert g["priority"] == "high"
    d = tr.post(f"{API}/explore/actions/{cid}/delete")
    assert d.status_code == 200, d.text
    assert not any(x["capa_id"] == cid for x in tr.get(f"{API}/capa").json())
    s1 = tr.get(f"{API}/capa/summary").json()
    assert s1["total"] == s0["total"] - 1, (s0, s1)
    rs = tr.post(f"{API}/explore/actions/{cid}/restore")
    assert rs.status_code == 200, rs.text
    assert any(x["capa_id"] == cid for x in tr.get(f"{API}/capa").json())
    assert tr.get(f"{API}/capa/summary").json()["total"] == s0["total"]
