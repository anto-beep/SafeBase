# Iter81: implementation brief phases - triage, control failures, automations, eligibility, evidence packs,
# doc versions/amendments, Ask SafeBase, compliance score threshold, risk library links/control review, search gating
import io
import os
import uuid
import zipfile
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
CREATED = {"risks": [], "docs": [], "workers": [], "licences": [], "capa": [], "incidents_wf": [], "users": [], "packs": [],
           "lib_names": [], "determinations": [], "failures": [], "ask": []}


def _cleanup(s):
    """Delete only what this run created, by id."""
    for rid in CREATED["risks"]:
        s.delete(f"{API}/risks/{rid}")
    for did in CREATED["docs"]:
        s.delete(f"{API}/docs/{did}")
    for lid in CREATED["licences"]:
        s.delete(f"{API}/licences/{lid}")
    for wid in CREATED["workers"]:
        s.delete(f"{API}/workers/{wid}")
    try:
        from pymongo import MongoClient
        from dotenv import dotenv_values
        env = dotenv_values("/app/backend/.env")
        db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
        iids = CREATED["incidents_wf"]
        # API deletes are soft (archive), so remove this run's own records by id
        db.risks.delete_many({"risk_id": {"$in": CREATED["risks"]}, "title": {"$regex": "^TEST_risk "}})
        db.compliance_docs.delete_many({"doc_id": {"$in": CREATED["docs"]}})
        db.licences.delete_many({"licence_id": {"$in": CREATED["licences"]}})
        db.workers.delete_many({"worker_id": {"$in": CREATED["workers"]}})
        db.capa_items.delete_many({"incident_id": {"$in": iids}, "source": {"$in": ["notifiable_triage", "control_failure"]}})
        db.notifiable_determinations.delete_many({"incident_id": {"$in": iids}})
        db.control_failures.delete_many({"incident_id": {"$in": iids}})
        db.notifications.delete_many({"link": {"$in": [f"/dashboard/incidents/{i}" for i in iids]}, "tag": "Notifiable incident"})
        db.incident_workflow.delete_many({"incident_id": {"$in": iids}})
        db.evidence_packs.delete_many({"pack_id": {"$in": CREATED["packs"]}})
        db.evidence_pack_log.delete_many({"pack_id": {"$in": CREATED["packs"]}})
        db.ask_log.delete_many({"answer_id": {"$in": CREATED["ask"]}})
        db.doc_versions.delete_many({"doc_id": {"$in": CREATED["docs"]}})
        for coll in ("library_hazard", "library_control"):
            db[coll].delete_many({"name": {"$in": CREATED["lib_names"]}})
        for em in CREATED["users"]:
            u = db.users.find_one({"email": em})
            if u:
                db.users.delete_one({"user_id": u["user_id"]})
                db.user_sessions.delete_many({"user_id": u["user_id"]})
    except Exception as e:  # noqa: BLE001
        print("cleanup warning", e)


@pytest.fixture(scope="session")
def s():
    ss = requests.Session()
    r = ss.post(f"{API}/auth/login", json={"email": "owner@safetradie.demo", "password": "Demo@1234"})
    if r.status_code != 200:
        pytest.skip("login failed")
    ss.headers.update({"Authorization": f"Bearer {r.json().get('token') or r.json().get('access_token')}"})
    yield ss
    if not os.environ.get("KEEP_TEST_DATA"):
        _cleanup(ss)


@pytest.fixture(scope="session")
def risk(s):
    tag = uuid.uuid4().hex[:6]
    body = {"title": f"TEST_risk {tag}", "primary_hazard": "Falls", "specific_hazard": f"TEST_Fall from mezzanine {tag}",
            "hazard_description": "test", "likelihood": 4, "consequence": 4, "residual_likelihood": 3, "residual_consequence": 3,
            "controls": [{"name": f"TEST_Harness only {tag}", "hierarchy_level": "ppe", "effectiveness": "low"}], "review_frequency": "quarterly"}
    r = s.post(f"{API}/risks", json=body)
    assert r.status_code in (200, 201), r.text
    d = r.json()
    CREATED["risks"].append(d["risk_id"])
    CREATED["lib_names"] += [body["specific_hazard"], body["controls"][0]["name"]]
    return {**d, "_body": body}


@pytest.fixture(scope="session")
def incident(s):
    lst = s.get(f"{API}/incident-workflow").json()
    lst = lst if isinstance(lst, list) else lst.get("items") or lst.get("incidents") or []
    src = None
    for i in lst[:10]:
        full = s.get(f"{API}/incident-workflow/{i['incident_id']}").json()
        if full.get("submission"):
            src = full["submission"]
            break
    if not src:
        pytest.skip("no source incident submission to copy")
    sub = {**src, "description": "TEST_ worker fell from mezzanine edge while unloading", "witnessed": "no", "witnesses": []}
    for k in ("email", "phone"):
        sub.pop(k, None)
    r = s.post(f"{API}/incident-workflow", json={"submission": sub})
    assert r.status_code in (200, 201), r.text
    iid = r.json().get("incident_id")
    CREATED["incidents_wf"].append(iid)
    return iid


# --- Risk library: specific hazard, links, control review
class TestRiskLibrary:
    def test_specific_hazard_in_library(self, s, risk):
        r = s.get(f"{API}/library/hazard")
        assert r.status_code == 200
        rows = r.json() if isinstance(r.json(), list) else r.json().get("items", [])
        assert any(x.get("name") == risk["_body"]["specific_hazard"] for x in rows)

    def test_links(self, s, risk):
        r = s.get(f"{API}/library/hazard/links")
        assert r.status_code == 200
        refs = r.json().get(risk["_body"]["specific_hazard"].lower())
        assert refs and refs[0]["risk_id"] == risk["risk_id"]
        rc = s.get(f"{API}/library/control/links").json()
        assert rc.get(risk["_body"]["controls"][0]["name"].lower())

    def test_control_review(self, s, risk):
        d = s.get(f"{API}/risk-controls/review").json()
        assert any(w["risk_id"] == risk["risk_id"] for w in d["low_effectiveness"])
        assert any(w["risk_id"] == risk["risk_id"] for w in d["ppe_only"])
        assert "failed_in_incidents" in d and "admin_and_ppe_only" in d


# --- Notifiable triage
class TestTriage:
    def test_questions(self, s):
        d = s.get(f"{API}/triage/questions?state=VIC").json()
        assert d["state"] == "VIC" and d["rule_version"] and len(d["questions"]) == 5

    def test_validation(self, s, incident):
        r = s.post(f"{API}/incidents/{incident}/triage", json={"state": "NSW", "answers": {}})
        assert r.status_code == 400
        r = s.post(f"{API}/incidents/{incident}/triage", json={"state": "XX", "answers": {"death": False, "work_related": True}})
        assert r.status_code == 400

    def test_not_notifiable(self, s, incident):
        r = s.post(f"{API}/incidents/{incident}/triage", json={"state": "NSW", "answers": {"death": False, "work_related": True}})
        assert r.status_code == 200
        assert r.json()["outcome"]["notifiable"] is False

    def test_run_confirm_lock(self, s, incident):
        a = {"death": False, "work_related": True, "serious": ["Immediate treatment for a spinal injury"], "dangerous": []}
        r = s.post(f"{API}/incidents/{incident}/triage", json={"state": "NSW", "answers": a})
        assert r.status_code == 200
        d = r.json()
        o = d["outcome"]
        assert o["notifiable"] and o["category"] == "serious_injury" and o["regulator"] == "SafeWork NSW" and o["timing"]
        assert d["rule_version"] and d["status"] == "awaiting_confirmation"
        r2 = s.post(f"{API}/incidents/{incident}/triage", json={"state": "NSW", "answers": a})
        assert r2.json()["outcome"] == o  # deterministic
        bad = s.post(f"{API}/incidents/{incident}/triage/{d['determination_id']}/confirm", json={"confirmed_name": ""})
        assert bad.status_code == 400
        c = s.post(f"{API}/incidents/{incident}/triage/{d['determination_id']}/confirm", json={"confirmed_name": "TEST Owner"})
        assert c.status_code == 200 and c.json()["status"] == "confirmed"
        again = s.post(f"{API}/incidents/{incident}/triage/{d['determination_id']}/confirm", json={"confirmed_name": "TEST Owner"})
        assert again.status_code == 409
        hist = s.get(f"{API}/incidents/{incident}/triage").json()
        assert any(h["determination_id"] == d["determination_id"] and h["confirmed_by"] == "TEST Owner" for h in hist)
        capa = s.get(f"{API}/capa").json()
        capa = capa if isinstance(capa, list) else capa.get("items", [])
        mine = [c for c in capa if c.get("determination_id") == d["determination_id"] or (c.get("incident_id") == incident and c.get("source") == "notifiable_triage")]
        assert len(mine) >= 4, f"CAPA from triage not listed: {len(mine)}"

    def test_vic_timing(self, s, incident):
        r = s.post(f"{API}/incidents/{incident}/triage", json={"state": "VIC", "answers": {"death": True, "work_related": True}})
        o = r.json()["outcome"]
        assert o["regulator"] == "WorkSafe Victoria" and "48 hours" in o["timing"] and o["category"] == "death"


# --- Incident -> failed control
class TestControlFailure:
    def test_controls_and_fail(self, s, incident, risk):
        d = s.get(f"{API}/incidents/{incident}/controls").json()
        assert "modes" in d and any(r["risk_id"] == risk["risk_id"] for r in d["risks"]), [r["risk_id"] for r in d["risks"]]
        bad = s.post(f"{API}/incidents/{incident}/control-failures", json={"control": "x"})
        assert bad.status_code == 400
        ctrl = risk["_body"]["controls"][0]["name"]
        r = s.post(f"{API}/incidents/{incident}/control-failures", json={"control": ctrl, "risk_id": risk["risk_id"], "mode": "not_followed", "why": "TEST no anchor", "action": "TEST_install guardrail"})
        assert r.status_code == 200
        f = r.json()
        assert f["capa_id"]
        hist = s.get(f"{API}/control-failures").json()
        assert ctrl.lower() in hist
        rev = s.get(f"{API}/risk-controls/review").json()
        assert any(x["control"] == ctrl for x in rev["failed_in_incidents"])


# --- Automations preview
class TestAutomations:
    def test_preview_no_side_effects(self, s):
        n1 = s.get(f"{API}/notifications").json()
        n1c = len(n1 if isinstance(n1, list) else n1.get("items", n1.get("notifications", [])))
        r = s.get(f"{API}/compliance/automations")
        assert r.status_code == 200
        d = r.json()
        keys = {x["key"] for x in d["rules"]}
        assert {"clearance_before_job"} <= keys and len(keys) >= 3, keys
        assert isinstance(d["today"], list)
        n2 = s.get(f"{API}/notifications").json()
        assert len(n2 if isinstance(n2, list) else n2.get("items", n2.get("notifications", []))) == n1c


# --- Eligibility on date
class TestEligibility:
    def test_licence_expires_before_job(self, s):
        tag = uuid.uuid4().hex[:6]
        w = s.post(f"{API}/workers", json={"name": f"TEST_Worker {tag}", "email": f"test_{tag}@example.com", "phone": "0400000000", "role": "Labourer"})
        assert w.status_code in (200, 201), w.text
        wid = w.json()["worker_id"]
        CREATED["workers"].append(wid)
        exp = (date.today() + timedelta(days=40)).isoformat()
        lic = s.post(f"{API}/licences", json={"worker_id": wid, "licence_type": "White Card", "licence_number": "TEST123", "expiry_date": exp})
        assert lic.status_code in (200, 201)
        CREATED["licences"].append(lic.json()["licence_id"])
        on = (date.today() + timedelta(days=60)).isoformat()
        r = s.get(f"{API}/scheduling/check-eligibility/{wid}?on={on}")
        assert r.status_code == 200, r.text
        kinds = [b["kind"] for b in r.json()["blockers"]]
        assert "licence_expires_before_job" in kinds, kinds
        r2 = s.get(f"{API}/scheduling/check-eligibility/{wid}?on={(date.today() + timedelta(days=10)).isoformat()}")
        assert "licence_expires_before_job" not in [b["kind"] for b in r2.json()["blockers"]]


# --- Evidence packs
class TestPacks:
    def test_defs_and_pdf_zip(self, s):
        defs = s.get(f"{API}/gov/packs/definitions").json()
        labels = [d["label"] for d in defs]
        for want in ("Inspector notice pack", "Scheduled audit pack", "Incident bundle"):
            assert any(want.lower() in l.lower() for l in labels), labels
        key = next(d["key"] for d in defs if "inspector" in d["label"].lower())
        bad = s.post(f"{API}/gov/packs", json={"pack": key})
        assert bad.status_code == 400
        r = s.post(f"{API}/gov/packs", json={"pack": key, "date_from": "2026-01-01", "date_to": "2026-12-31", "audience": "TEST_Inspector"})
        assert r.status_code == 200, r.text
        pid = r.json()["pack_id"]
        CREATED["packs"].append(pid)
        p1 = s.get(f"{API}/gov/packs/{pid}/pdf")
        p2 = s.get(f"{API}/gov/packs/{pid}/pdf")
        assert p1.status_code == 200 and p1.content[:4] == b"%PDF"
        assert p1.content == p2.content, "PDF not deterministic"
        z = s.get(f"{API}/gov/packs/{pid}/zip")
        names = zipfile.ZipFile(io.BytesIO(z.content)).namelist()
        assert "evidence-pack.pdf" in names and "manifest.json" in names and any(n.endswith(".csv") for n in names), names

    def test_site_scope(self, s):
        defs = s.get(f"{API}/gov/packs/definitions").json()
        r = s.post(f"{API}/gov/packs", json={"pack": defs[0]["key"], "date_from": "2026-01-01", "date_to": "2026-12-31", "audience": "TEST_aud", "site": "TEST_NoSuchSite"})
        assert r.status_code == 200
        CREATED["packs"].append(r.json()["pack_id"])
        assert r.json()["scope_label"] == "Site: TEST_NoSuchSite"


# --- Document versions & amendments
class TestDocVersions:
    def test_amend_and_restore(self, s):
        r = s.post(f"{API}/docs/toolbox_talk_record", json={"topic": "TEST_Topic v1", "site": "TEST_Site"})
        assert r.status_code in (200, 201), r.text
        did = r.json()["doc_id"]
        CREATED["docs"].append(did)
        f = s.patch(f"{API}/docs/{did}", json={"status": "final"})
        assert f.status_code == 200, f.text
        no_reason = s.patch(f"{API}/docs/{did}", json={"topic": "TEST_Topic v2"})
        assert no_reason.status_code == 400
        amend = s.patch(f"{API}/docs/{did}", json={"topic": "TEST_Topic v2", "amendment_reason": "TEST correcting topic"})
        assert amend.status_code == 200, f"Amendment with reason rejected: {amend.text}"
        assert amend.json().get("amended") is True
        vs = s.get(f"{API}/docs/{did}/versions").json()
        rows = vs if isinstance(vs, list) else vs.get("versions", [])
        assert any(v.get("reason") == "TEST correcting topic" for v in rows)
        rs = s.post(f"{API}/docs/{did}/versions/1/restore")
        assert rs.status_code == 200, rs.text
        doc = s.get(f"{API}/docs/{did}").json()
        assert doc["status"] == "draft" and doc["topic"] == "TEST_Topic v1"


# --- Ask SafeBase
class TestAsk:
    def test_metric(self, s):
        r = s.post(f"{API}/ask", json={"question": "open incidents this month"})
        assert r.status_code == 200
        d = r.json()
        CREATED["ask"].append(d["answer_id"])
        assert d["kind"] == "metric" and d["metric"] == "open_incidents" and d["value"] == d["record_count"] and d["interpretation"]
        assert d["date_from"].endswith("-01")

    def test_clarify_and_log(self, s):
        d = s.post(f"{API}/ask", json={"question": "what is the weather in Sydney tomorrow"}).json()
        CREATED["ask"].append(d["answer_id"])
        assert d["kind"] == "clarify" and d["suggestions"]
        assert s.post(f"{API}/ask", json={"question": "x"}).status_code == 400
        log = s.get(f"{API}/ask/log").json()
        assert any(l["answer_id"] == d["answer_id"] for l in log)


# --- Compliance score threshold for new account
class TestScoreThreshold:
    def test_new_account_null_score(self):
        tag = uuid.uuid4().hex[:6]
        ss = requests.Session()
        r = ss.post(f"{API}/auth/register", json={"email": f"test_iter81_{tag}@example.com", "password": "Test@12345!", "name": "TEST_Iter81", "company_name": "TEST_Co", "industry": "trades"})
        assert r.status_code in (200, 201), r.text
        tok = r.json().get("token") or r.json().get("access_token")
        CREATED["users"].append(f"test_iter81_{tag}@example.com")
        ss.headers.update({"Authorization": f"Bearer {tok}"})
        d = ss.get(f"{API}/compliance/score").json()
        assert d["score"] is None, d


# --- Search industry gating
class TestSearch:
    def test_search_gated(self, s):
        import sys
        sys.path.insert(0, "/app/backend")
        h = s.get(f"{API}/search?q=HACCP")  # owner (trades) has seeded haccp_plan docs which must stay hidden
        assert h.status_code == 200 and "haccp" not in h.text.lower().replace('"query":"haccp"', "")
        r = s.get(f"{API}/search?q=a")
        assert r.status_code == 200
        from docs_module import DOC_TYPES
        gated_other = {k for k, v in DOC_TYPES.items() if v.get("industries") and "trades" not in v["industries"]}
        body = r.json()
        items = body if isinstance(body, list) else [x for v in body.values() if isinstance(v, list) for x in v] if isinstance(body, dict) else []
        bad = [i for i in items if isinstance(i, dict) and i.get("doc_type") in gated_other]
        assert not bad, bad[:3]
