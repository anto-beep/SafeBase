# Iter82: score/overview parity, risk validation, triage 404, risk matrix, inspection templates, assets lockout,
# HVA evidence map (transport), consultation records -> evidence pack, pack email + public PDF link
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
TAG = uuid.uuid4().hex[:6]
CREATED = {"risks": [], "assets": [], "templates": [], "consults": [], "packs": [], "tokens": [], "hva": [], "pack_owner": []}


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
    return ss


@pytest.fixture(scope="session")
def s():
    ss = _login("owner@safetradie.demo")
    orig = ss.get(f"{API}/risk-matrix").json()
    yield ss
    # restore matrix and cleanup by id
    try:
        db = _db()
        if orig.get("account_id"):
            ss.put(f"{API}/risk-matrix", json={k: orig[k] for k in ("likelihood", "consequence", "bands")})
        elif CREATED["pack_owner"]:
            db.risk_matrix_config.delete_one({"account_id": CREATED["pack_owner"][0]})
        db.risks.delete_many({"risk_id": {"$in": CREATED["risks"]}})
        db.assets.delete_many({"asset_id": {"$in": CREATED["assets"]}})
        db.notifications.delete_many({"tag": "Asset defect", "title": {"$regex": f"TEST_asset {TAG}"}})
        db.inspection_templates.delete_many({"template_id": {"$in": CREATED["templates"]}})
        db.consultation_records.delete_many({"consultation_id": {"$in": CREATED["consults"]}})
        db.evidence_packs.delete_many({"pack_id": {"$in": CREATED["packs"]}})
        db.evidence_pack_log.delete_many({"pack_id": {"$in": CREATED["packs"]}})
        db.pack_shares.delete_many({"token": {"$in": CREATED["tokens"]}})
    except Exception as e:  # noqa: BLE001
        print("cleanup warning", e)


# --- Score vs overview parity
def test_score_open_incidents_matches_overview(s):
    sc = s.get(f"{API}/compliance/score").json()
    ov = s.get(f"{API}/overview/account").json()
    ded = {d["key"]: d for d in sc.get("deductions", [])}
    n = ded.get("open_incidents", {}).get("count", 0)
    print("score open", n, "overview", ov.get("incidents"))
    assert n == ov["incidents"]["open"]


# --- Risk validation
def _risk(s, **kw):
    body = {"title": f"TEST_risk {TAG}", "primary_hazard": "Falls", "specific_hazard": f"TEST_Fall {TAG}", "hazard_description": "t",
            "inherent_likelihood": 3, "inherent_consequence": 3, "residual_likelihood": 2, "residual_consequence": 2,
            "controls": [{"name": "TEST_rail", "hierarchy_level": "engineering", "effectiveness": "medium"}], "review_frequency": "quarterly"}
    body.update(kw)
    r = s.post(f"{API}/risks", json=body)
    if r.status_code in (200, 201):
        CREATED["risks"].append(r.json().get("risk_id"))
    return r


def test_risk_banana_400(s):
    r = _risk(s, inherent_likelihood="banana")
    assert r.status_code == 400, r.text
    assert "Likelihood" in r.json()["detail"]


def test_risk_possible_mapped(s):
    r = _risk(s, inherent_likelihood="possible")
    assert r.status_code in (200, 201), r.text
    assert r.json()["inherent_likelihood"] == 3


def test_risk_no_specific_hazard(s):
    r = _risk(s, specific_hazard="")
    assert r.status_code == 400, r.text
    r2 = _risk(s, specific_hazard="", status="draft")
    assert r2.status_code in (200, 201), r2.text


def test_triage_nonexistent_404(s):
    r = s.post(f"{API}/incidents/inc_doesnotexist_{TAG}/triage", json={"state": "NSW", "answers": {}})
    assert r.status_code == 404, r.text


# --- Risk matrix
def test_risk_matrix_put_and_validate(s):
    m = s.get(f"{API}/risk-matrix").json()
    assert len(m["likelihood"]) == 5
    bad = s.put(f"{API}/risk-matrix", json={**m, "likelihood": m["likelihood"][:4]})
    assert bad.status_code == 400
    new_l = list(m["likelihood"]); new_l[0] = f"TEST_Never {TAG}"
    r = s.put(f"{API}/risk-matrix", json={"likelihood": new_l, "consequence": m["consequence"], "bands": m["bands"]})
    assert r.status_code == 200, r.text
    CREATED["pack_owner"].append(r.json()["account_id"])
    assert s.get(f"{API}/risk-matrix").json()["likelihood"][0] == f"TEST_Never {TAG}"
    # custom label accepted as text likelihood
    r2 = _risk(s, inherent_likelihood=f"TEST_Never {TAG}")
    assert r2.status_code in (200, 201) and r2.json()["inherent_likelihood"] == 1


# --- Inspection templates
def test_inspection_templates(s):
    d = s.get(f"{API}/inspection-templates").json()
    assert len(d["regulation_tags"]) > 5
    bad = s.post(f"{API}/inspection-templates", json={"name": f"TEST_tpl {TAG}", "questions": [{"text": "Guard fitted?", "regulation": ""}]})
    assert bad.status_code == 400 and "Regulation" in bad.json()["detail"]
    r = s.post(f"{API}/inspection-templates", json={"name": f"TEST_tpl {TAG}", "questions": [{"text": "Guard fitted?", "regulation": d["regulation_tags"][9]}]})
    assert r.status_code == 200, r.text
    tid = r.json()["template_id"]; CREATED["templates"].append(tid)
    assert any(t["template_id"] == tid for t in s.get(f"{API}/inspection-templates").json()["templates"])


def test_inspection_template_delete_hidden(s):
    r = s.post(f"{API}/inspection-templates", json={"name": f"TEST_tpldel {TAG}", "questions": [{"text": "Q", "regulation": "Other reg"}]})
    tid = r.json()["template_id"]; CREATED["templates"].append(tid)
    s.delete(f"{API}/inspection-templates/{tid}")
    ids = [t["template_id"] for t in s.get(f"{API}/inspection-templates").json()["templates"]]
    assert tid not in ids, "deleted template still listed"


# --- Assets lockout
def test_asset_lockout_flow(s):
    bad = s.post(f"{API}/assets", json={"name": "x"})
    assert bad.status_code == 400
    a = s.post(f"{API}/assets", json={"name": f"TEST_asset {TAG}", "asset_type": "Vehicle", "asset_number": f"T-{TAG}", "site": "TEST site",
                                       "next_service_date": (date.today() + timedelta(days=90)).isoformat()}).json()
    aid = a["asset_id"]; CREATED["assets"].append(aid)
    d = s.post(f"{API}/assets/{aid}/defects", json={"description": "Brake failure", "severity": "major"}).json()
    assert d["locked"] is True and d["status"] == "do_not_operate"
    p = s.post(f"{API}/assets/{aid}/prestart", json={"items": {"brakes": "pass"}})
    assert p.status_code == 409
    c0 = s.post(f"{API}/assets/{aid}/clear", json={"name": "", "repair": ""})
    assert c0.status_code == 400
    c = s.post(f"{API}/assets/{aid}/clear", json={"name": "TEST Fixer", "repair": "Replaced brake pads"}).json()
    assert c["locked"] is False and c["status"] == "in_service"
    assert s.post(f"{API}/assets/{aid}/prestart", json={"items": {"brakes": "pass"}}).status_code == 200


# --- Consultation -> pack -> email -> public pdf
def test_consultation_pack_email(s):
    src = s.get(f"{API}/consultations/sources").json()
    cand = [x for x in src if not x["has_record"] and x["source_id"]]
    if not cand:
        pytest.skip("no source")
    x = cand[0]
    r = s.post(f"{API}/consultations/from/{x['source']}/{x['source_id']}")
    assert r.status_code == 200, r.text
    cid = r.json()["consultation_id"]; CREATED["consults"].append(cid)
    so = s.post(f"{API}/consultations/{cid}/signoff", json={"name": "TEST Signer"})
    assert so.status_code == 400 and "Decisions" in so.json()["detail"]
    s.patch(f"{API}/consultations/{cid}", json={"matters_discussed": "TEST matters", "worker_views": "TEST views", "decisions": "TEST decision",
                                                "attendees": ["TEST A", "TEST B"], "date": date.today().isoformat()})
    so = s.post(f"{API}/consultations/{cid}/signoff", json={"name": "TEST Signer"})
    assert so.status_code == 200, so.text
    assert s.patch(f"{API}/consultations/{cid}", json={"decisions": "x"}).status_code == 409
    p = s.post(f"{API}/gov/packs", json={"pack": "inspector", "date_from": (date.today() - timedelta(days=365)).isoformat(),
                                          "date_to": date.today().isoformat(), "audience": "TEST inspector"})
    assert p.status_code == 200, p.text
    pk = p.json(); CREATED["packs"].append(pk["pack_id"])
    sec = [z for z in pk["sections"] if z["section"] == "Consultation records"]
    print("consult section", [(z["section"], z["records"]) for z in sec])
    assert sec and sec[0]["records"] >= 1
    bad = s.post(f"{API}/gov/packs/{pk['pack_id']}/email", json={"to": "nope"})
    assert bad.status_code == 400
    e = s.post(f"{API}/gov/packs/{pk['pack_id']}/email", json={"to": "test.inspector@example.com", "message": "TEST"})
    assert e.status_code == 200, e.text
    link = e.json()["link"]
    print("link", link, "email", e.json().get("email"))
    tok = link.rsplit("/", 2)[-2]; CREATED["tokens"].append(tok)
    assert link.startswith("http")
    pub = requests.get(link)
    assert pub.status_code == 200 and pub.headers["content-type"].startswith("application/pdf") and pub.content[:4] == b"%PDF"
    assert requests.get(f"{API}/public/packs/invalid_{TAG}/pdf").status_code == 404
    _db().pack_shares.update_one({"token": tok}, {"$set": {"expires_at": "2000-01-01T00:00:00"}})
    assert requests.get(link).status_code == 404


def test_pack_email_without_origin_link(s):
    """Link must be absolute even without Origin header (e.g. API clients)."""
    if not CREATED["packs"]:
        pytest.skip("no pack")
    ss = requests.Session(); ss.headers.update({"Authorization": s.headers["Authorization"]})
    e = ss.post(f"{API}/gov/packs/{CREATED['packs'][0]}/email", json={"to": "test.inspector@example.com"})
    link = e.json()["link"]; CREATED["tokens"].append(link.rsplit("/", 2)[-2])
    print("no-origin link", link)
    assert link.startswith("http"), f"relative link emailed: {link}"


# --- HVA (transport)
@pytest.fixture(scope="module")
def t():
    return _login("transport.demo@safebase.com.au")


def test_hva_map_and_pack(t):
    m = t.get(f"{API}/hva/evidence-map")
    assert m.status_code == 200, m.text
    d = m.json()
    assert len(d["outcomes"]) == 5
    assert all("psoe" in el for o in d["outcomes"] for el in o["elements"])
    el = d["outcomes"][0]["elements"][0]
    prev = {"suitable": bool(el["psoe"]["suitable"]), "note": el.get("note")}
    assert t.post(f"{API}/hva/evidence-map/{el['key']}", json={"suitable": True, "note": "x"}).status_code == 400
    assert t.post(f"{API}/hva/evidence-map/bogus.key", json={"suitable": True, "note": "xxxxxx"}).status_code == 404
    r = t.post(f"{API}/hva/evidence-map/{el['key']}", json={"suitable": True, "note": "TEST fits our operation"})
    assert r.status_code == 200
    d2 = t.get(f"{API}/hva/evidence-map").json()
    assert d2["outcomes"][0]["elements"][0]["psoe"]["suitable"] is True
    if not prev["suitable"]:
        _db().hva_assessments.delete_one({"element": el["key"], "note": "TEST fits our operation"})
    defs = t.get(f"{API}/gov/packs/definitions").json()
    assert any(x["label"] == "HVA General Safety Accreditation audit pack" for x in defs)


def test_hva_pack_not_for_trades(s):
    defs = s.get(f"{API}/gov/packs/definitions").json()
    assert not any(x["key"] == "hva" for x in defs)
