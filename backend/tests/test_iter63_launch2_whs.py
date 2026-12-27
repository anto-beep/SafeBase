# Iter63: launch prompts part 2 (people access, policy groups, clearance gate, SoD, routing, autofill,
# measures, events/speak-up, safe delete) + WHS missing modules 18-22 (injury/RTW, permits, observations,
# health monitoring, meetings & drills). Records are TEST_ prefixed; nothing is hard deleted.
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = BASE_URL.rstrip("/") + "/api"
PW = "Demo@1234"
S = {}  # shared state across tests in this module


def login(email, pw=PW):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def O():
    return login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def W():
    return login("worker@safetradie.demo")


@pytest.fixture(scope="module")
def site(O):
    r = requests.post(f"{API}/sites", headers=O, json={"name": f"TEST_Site_{uuid.uuid4().hex[:5]}", "address": "1 Test St", "state": "NSW"})
    assert r.status_code in (200, 201), r.text
    return r.json()["site_id"]


@pytest.fixture(scope="module")
def worker(O):
    r = requests.post(f"{API}/workers", headers=O, json={"name": f"TEST_Worker_{uuid.uuid4().hex[:5]}", "role": "Labourer"})
    assert r.status_code in (200, 201), r.text
    return r.json()["worker_id"]


@pytest.fixture(scope="module")
def manager(O):
    """A second approver (safety_manager) created via the bulk invite + accept flow."""
    email = f"test_sm_{uuid.uuid4().hex[:6]}@example.com"
    r = requests.post(f"{API}/people/invites/bulk", headers=O, json={"emails": f"{email}, not-an-email", "policy_group": "safety_manager"})
    assert r.status_code == 200, r.text
    tok = r.json()["sent"][0]["link"].rsplit("/", 1)[1]
    assert requests.post(f"{API}/public/invites/{tok}/accept", json={"name": "TEST_SM", "password": PW}).status_code == 200
    return login(email)


# ---------- policy groups / worker read-only ----------
class TestPolicy:
    def test_policy_me(self, O, W):
        o = requests.get(f"{API}/policy/me", headers=O).json()
        w = requests.get(f"{API}/policy/me", headers=W).json()
        assert o.get("policy_group") == "owner", o
        assert w.get("policy_group") == "worker" and w.get("can_edit") is False, w

    def test_worker_write_forbidden(self, O, W, worker, site):
        lic = requests.get(f"{API}/licences", headers=O).json()
        calls = [
            requests.patch(f"{API}/workers/{worker}", headers=W, json={"phone": "1"}),
            requests.put(f"{API}/business-profile", headers=W, json={"business_name": "x"}),
            requests.patch(f"{API}/sites/{site}/fields", headers=W, json={"state": "VIC"}),
            requests.post(f"{API}/sites", headers=W, json={"name": "TEST_w", "state": "NSW"}),
        ]
        if lic:
            calls.append(requests.post(f"{API}/licences/{lic[0]['licence_id']}/verify", headers=W, json={"decision": "verified"}))
        assert [c.status_code for c in calls] == [403] * len(calls), [(c.status_code, c.text[:80]) for c in calls]

    def test_worker_compliance_score_account_wide(self, W):
        d = requests.get(f"{API}/compliance/score", headers=W).json()
        assert d.get("has_records") is True and isinstance(d.get("score"), (int, float)), d


# ---------- people access ----------
class TestPeopleAccess:
    def test_bulk_invite_and_accept_login(self, O):
        email = f"test_inv_{uuid.uuid4().hex[:6]}@example.com"
        r = requests.post(f"{API}/people/invites/bulk", headers=O, json={"emails": f"{email}; garbage owner@safetradie.demo", "policy_group": "worker"})
        d = r.json()
        assert r.status_code == 200 and len(d["sent"]) == 1 and len(d["skipped"]) == 1, d
        tok = d["sent"][0]["link"].rsplit("/", 1)[1]
        g = requests.get(f"{API}/public/invites/{tok}")
        assert g.status_code == 200 and g.json()["email"] == email
        assert requests.post(f"{API}/public/invites/{tok}/accept", json={"name": "TEST_Inv", "password": "short"}).status_code == 400
        assert requests.post(f"{API}/public/invites/{tok}/accept", json={"name": "TEST_Inv", "password": PW}).status_code == 200
        assert requests.post(f"{API}/public/invites/{tok}/accept", json={"name": "TEST_Inv", "password": PW}).status_code == 404
        h = login(email)
        assert requests.get(f"{API}/policy/me", headers=h).json()["policy_group"] == "worker"

    def test_self_register_and_approve(self, O):
        tok = requests.get(f"{API}/people/self-register", headers=O).json()["token"]
        assert requests.get(f"{API}/public/join/{tok}").status_code == 200
        r = requests.post(f"{API}/public/join/{tok}", json={"first_name": "TEST_Q", "last_name": uuid.uuid4().hex[:5], "phone": "0400000000", "induction_acknowledged": True,
                                                              "credentials": [{"licence_type": "White Card", "expiry_date": "2030-01-01"}]})
        assert r.status_code == 200, r.text
        pend = requests.get(f"{API}/people/pending", headers=O).json()
        rows = pend.get("pending", pend) if isinstance(pend, dict) else pend
        mine = [p for p in rows if str(p.get("name", "")).startswith("TEST_Q")]
        assert mine and mine[0].get("status") in ("pending_verification", None), mine[:1]
        a = requests.post(f"{API}/people/pending/{mine[0]['worker_id']}/approve", headers=O, json={})
        assert a.status_code == 200, a.text

    def test_contractor_portal(self, O):
        c = requests.post(f"{API}/contractors", headers=O, json={"business_name": f"TEST_Ctr_{uuid.uuid4().hex[:4]}", "contact_email": "test_ctr@example.com", "mobile": "0400000001", "main_contact": "TEST Main", "location": "Sydney"})
        assert c.status_code == 200, c.text
        ct, cid = c.json()["token"], c.json().get("contractor_id")
        assert requests.post(f"{API}/public/contractor/{ct}/people", json={"name": "TEST_Sam", "phone": "0411"}).status_code == 200
        assert requests.post(f"{API}/public/contractor/{ct}/documents", json={"doc_type": "Public liability", "expiry_date": "2027-01-01"}).status_code == 200
        lst = requests.get(f"{API}/contractors", headers=O).json()
        rows = lst.get("contractors", lst) if isinstance(lst, dict) else lst
        me = [x for x in rows if x.get("contractor_id") == cid or x.get("business_name") == c.json().get("business_name")]
        assert me and me[0].get("next_expiry") and (me[0].get("people") or me[0].get("people_count")), me

    def test_clearance_block_override_assign(self, O, site, worker):
        r = requests.post(f"{API}/sites/{site}/assign", headers=O, json={"worker_id": worker})
        assert r.status_code == 409 and r.json()["detail"]["error"] == "clearance_blocked" and r.json()["detail"]["blockers"], r.text
        assert requests.post(f"{API}/clearance/override", headers=O, json={"worker_id": worker, "site_id": site, "reason": "short"}).status_code == 400
        ov = requests.post(f"{API}/clearance/override", headers=O, json={"worker_id": worker, "site_id": site, "reason": "TEST emergency cover tonight"})
        assert ov.status_code == 200, ov.text
        a = requests.post(f"{API}/sites/{site}/assign", headers=O, json={"worker_id": worker})
        assert a.status_code == 200 and a.json()["via_override"] is True, a.text
        ids = [o["override_id"] for o in requests.get(f"{API}/clearance-overrides", headers=O).json()["overrides"]]
        assert ov.json()["override_id"] in ids

    def test_licence_verify_reject(self, O, worker):
        lic = requests.post(f"{API}/licences", headers=O, json={"worker_id": worker, "licence_type": "TEST_White Card", "licence_number": "T1", "expiry_date": "2030-01-01"})
        assert lic.status_code in (200, 201), lic.text
        lid = lic.json()["licence_id"]
        assert requests.post(f"{API}/licences/{lid}/verify", headers=O, json={"decision": "rejected"}).status_code == 400
        rj = requests.post(f"{API}/licences/{lid}/verify", headers=O, json={"decision": "rejected", "note": "Photo unreadable"})
        assert rj.status_code == 200 and rj.json().get("verification_status") == "rejected", rj.text
        v = requests.post(f"{API}/licences/{lid}/verify", headers=O, json={"decision": "verified"})
        assert v.status_code == 200 and v.json().get("verification_status") == "verified", v.text


# ---------- routing / alerts / SoD ----------
class TestRoutingSoD:
    def test_routing_legal_guard(self, O):
        g = requests.get(f"{API}/policy/routing", headers=O).json()
        legal = [k for k, v in g["events"].items() if v.get("legal")][0]
        routing = g["routing"]
        routing["safety_manager"][legal] = []
        r = requests.put(f"{API}/policy/routing", headers=O, json={"routing": routing, "escalation_hours": g["escalation_hours"]})
        assert r.status_code == 400, r.text

    def test_alert_raise_ack(self, O, site):
        a = requests.post(f"{API}/alerts/raise", headers=O, json={"event_type": "incident_reported", "site_id": site, "title": "TEST alert"})
        assert a.status_code == 200 and a.json()["history"], a.text
        assert requests.post(f"{API}/alerts/{a.json()['alert_id']}/ack", headers=O).status_code == 200
        assert requests.post(f"{API}/alerts/{a.json()['alert_id']}/ack", headers=O).status_code == 404

    def test_capa_separation_of_duties(self, O, manager):
        c = requests.post(f"{API}/capa", headers=O, json={"description": "TEST_SoD action"}).json()
        cl = requests.post(f"{API}/capa/{c['capa_id']}/close", headers=O, json={"closure_notes": "done"})
        assert cl.status_code == 200, cl.text
        same = requests.post(f"{API}/capa/{c['capa_id']}/approve-closure", headers=O)
        assert same.status_code == 403, same.text
        other = requests.post(f"{API}/capa/{c['capa_id']}/approve-closure", headers=manager)
        assert other.status_code == 200 and other.json()["self_approved"] is False, other.text


# ---------- autofill / site policy overrides / measures / dashboards ----------
class TestAutofillMeasures:
    def test_autofill(self, O, site, worker):
        d = requests.get(f"{API}/autofill", headers=O, params={"site_id": site, "worker_id": worker}).json()
        fields = d.get("fields")
        assert fields and "gaps" in d, d
        vals = list(fields.values()) if isinstance(fields, dict) else fields
        assert all(v.get("source") for v in vals), vals[:3]

    def test_site_policy_override_reason(self, O, site):
        assert requests.put(f"{API}/sites/{site}/policy-overrides/inspection_schedule", headers=O, json={"value": "Weekly"}).status_code == 400
        assert requests.put(f"{API}/sites/{site}/policy-overrides/inspection_schedule", headers=O, json={"value": "Weekly", "reason": "TEST high risk"}).status_code == 200
        p = requests.post(f"{API}/policies/business/inspection_schedule/preview", headers=O)
        assert p.status_code == 200 and any(s.startswith("TEST_Site") for s in p.json()["overridden_sites"]), p.text[:300]

    def test_measures_query_drill(self, O):
        ms = requests.get(f"{API}/measures", headers=O)
        assert ms.status_code == 200
        q = requests.get(f"{API}/measures/open_incidents/query", headers=O, params={"period": "last_90", "compare": "previous", "slice": "site"})
        assert q.status_code == 200, q.text
        d = requests.get(f"{API}/measures/open_incidents/records", headers=O)
        assert d.status_code == 200, d.text

    def test_dashboards_crud(self, O):
        d = requests.post(f"{API}/dashboards", headers=O, json={"template": "trades", "name": "TEST_dash"})
        assert d.status_code == 200, d.text
        did = d.json()["dashboard_id"]
        assert requests.get(f"{API}/dashboards/{did}/render", headers=O).status_code == 200
        u = requests.put(f"{API}/dashboards/{did}", headers=O, json={"name": "TEST_dash2", "widgets": d.json().get("widgets", [])})
        assert u.status_code == 200, u.text
        lst = requests.get(f"{API}/dashboards", headers=O).text
        assert "TEST_dash2" in lst
        assert requests.delete(f"{API}/dashboards/{did}", headers=O).status_code in (200, 204)


# ---------- events / speak-up / safe delete ----------
class TestEventsDelete:
    def test_events_attach_conflict(self, O, site):
        inc = requests.post(f"{API}/incidents", headers=O, json={"title": "TEST_ev inc", "description": "x", "severity": "minor", "incident_type": "near_miss", "site_id": site}).json()
        S["inc_minor"] = inc["incident_id"]
        e1 = requests.post(f"{API}/events", headers=O, json={"name": "TEST_Storm1", "event_type": "weather", "start": "2026-11-01", "incident_ids": [inc["incident_id"]]})
        e2 = requests.post(f"{API}/events", headers=O, json={"name": "TEST_Storm2", "event_type": "weather", "start": "2026-11-01"})
        assert e1.status_code == 200 and e2.status_code == 200
        r = requests.post(f"{API}/events/{e2.json()['event_id']}/attach", headers=O, json={"kind": "incident", "id": inc["incident_id"]})
        assert r.status_code == 409, r.text
        assert requests.get(f"{API}/events-suggestions", headers=O).status_code == 200

    def test_speak_up(self, O):
        t = requests.get(f"{API}/speak-up/settings", headers=O).json()["token"]
        sub = requests.post(f"{API}/public/speak-up/{t}", json={"level": "anonymous", "report_type": "Hazard", "what_happened": "TEST loose rail", "acknowledged_regulator_notice": True, "acknowledged_reread": True})
        assert sub.status_code == 200 and sub.json().get("claim_code"), sub.text
        th = requests.post(f"{API}/public/speak-up-thread", json={"claim_code": sub.json()["claim_code"]})
        assert th.status_code == 200 and th.json().get("report_type") == "Hazard"
        assert requests.post(f"{API}/public/speak-up-thread", json={"claim_code": "WRONG-CODE"}).status_code in (400, 404)
        assert "TEST loose rail" in requests.get(f"{API}/speak-up/reports", headers=O).text

    def test_safe_delete(self, O, site):
        assert requests.post(f"{API}/records/site/{site}/delete", headers=O, json={"confirm_name": "nope"}).status_code == 400
        inc = requests.post(f"{API}/incidents", headers=O, json={"title": "TEST_serious", "description": "x", "severity": "serious", "incident_type": "injury", "site_id": site}).json()
        chk = requests.get(f"{API}/records/incident/{inc['incident_id']}/delete-check", headers=O).json()
        assert chk["action"] == "blocked", chk
        assert requests.post(f"{API}/records/incident/{inc['incident_id']}/delete", headers=O, json={"confirm_name": "TEST_serious"}).status_code == 423


# ---------- module 18: injury & RTW ----------
class TestInjury:
    def test_injury_flow(self, O, W, site, worker):
        today = datetime.now(timezone.utc).date()
        c = requests.post(f"{API}/injury-cases", headers=O, json={"worker_id": worker, "injury_date": str(today), "mechanism": "Fall", "diagnosis": "SECRET_DX", "jurisdiction": "NSW"})
        assert c.status_code == 200, c.text
        cid = c.json()["case_id"]
        cert = requests.post(f"{API}/injury-cases/{cid}/certificates", headers=O, json={"practitioner": "Dr A", "issue_date": str(today), "period_from": str(today), "period_to": str(today + timedelta(days=5)), "capacity": "partial", "restrictions": {"no_heights": True, "max_lift_kg": 10}})
        assert cert.status_code == 200, cert.text
        assert requests.post(f"{API}/injury-cases/{cid}/rtw-plans", headers=O, json={"duties": [{"duty": "Ladder", "tags": ["work_at_heights"]}]}).status_code == 409
        assert requests.post(f"{API}/injury-cases/{cid}/rtw-plans", headers=O, json={"duties": [{"duty": "Admin", "tags": []}], "hours_by_week": [20]}).status_code == 200
        est = requests.post(f"{API}/injury-cases/{cid}/estimate", headers=O, json={"pre_injury_weekly_earnings": 1500, "weeks_off": 20, "medical_costs": 2000})
        assert est.status_code == 200 and "internal" in est.text.lower(), est.text
        assert requests.get(f"{API}/injury-cases/{cid}", headers=W).status_code == 403
        assert requests.get(f"{API}/records/injury_case/{cid}/delete-check", headers=O).json()["action"] == "blocked"
        # worker has an active override (TestPeopleAccess) and a no_heights certificate
        r = requests.post(f"{API}/sites/{site}/assign", headers=O, json={"worker_id": worker, "task_types": ["work_at_heights"]})
        assert r.status_code == 409 and r.json()["detail"]["error"] == "assignment_blocked", r.text
        assert "SECRET_DX" not in r.text and "height" in r.text.lower()


# ---------- module 19: permits ----------
class TestPermits:
    def test_permit_state_machine(self, O, manager, site, worker):
        now = datetime.now(timezone.utc)
        p = requests.post(f"{API}/permits", headers=O, json={"permit_type": "custom", "title": "TEST_permit", "site_id": site, "start": now.isoformat(), "end": (now + timedelta(hours=8)).isoformat()}).json()
        pid = p["permit_id"]
        assert requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "active"}).status_code == 409  # skip
        assert requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "requested"}).status_code == 200
        assert requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "approved"}).status_code == 403
        assert requests.post(f"{API}/permits/{pid}/transition", headers=manager, json={"to": "approved"}).status_code == 200
        r = requests.post(f"{API}/permits/{pid}/transition", headers=manager, json={"to": "active"})
        assert r.status_code == 409 and "preconditions_unverified" in r.text, r.text
        for pre in p["preconditions"]:
            assert requests.post(f"{API}/permits/{pid}/preconditions/{pre['key']}/verify", headers=manager).status_code == 200
        r = requests.post(f"{API}/permits/{pid}/transition", headers=manager, json={"to": "active"})
        assert r.status_code == 200 and r.json()["state"] == "active", r.text
        so = requests.post(f"{API}/permits/{pid}/sign-on", headers=O, json={"worker_id": worker, "read_conditions": True})
        S["signon"] = so.status_code
        if so.status_code == 200:
            r = requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "closed", "work_complete": True, "area_safe": True})
            assert r.status_code == 409, r.text
            requests.post(f"{API}/permits/{pid}/sign-off", headers=O, json={"worker_id": worker})
        iso = requests.post(f"{API}/permits/{pid}/isolations", headers=O, json={"point": "DB1", "lock": "L1"}).json()
        r = requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "closed", "work_complete": True, "area_safe": True})
        assert r.status_code == 409 and "lock" in r.text.lower(), r.text
        requests.post(f"{API}/permits/{pid}/isolations/{iso['isolations'][0]['iso_id']}/remove", headers=O)
        pub = requests.get(f"{API}/public/permits/{p['qr_token']}")
        assert pub.status_code == 200 and pub.json()["state"] == "active" and "account_id" not in pub.json()
        r = requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "closed", "work_complete": True, "area_safe": True})
        assert r.status_code == 200 and r.json()["state"] == "closed", r.text

    def test_permit_auto_expiry(self, O, manager, site):
        now = datetime.now(timezone.utc)
        p = requests.post(f"{API}/permits", headers=O, json={"permit_type": "custom", "title": "TEST_expiring", "site_id": site, "start": (now - timedelta(hours=2)).isoformat(), "end": (now + timedelta(seconds=8)).isoformat()}).json()
        pid = p["permit_id"]
        requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "requested"})
        requests.post(f"{API}/permits/{pid}/transition", headers=manager, json={"to": "approved"})
        for pre in p["preconditions"]:
            requests.post(f"{API}/permits/{pid}/preconditions/{pre['key']}/verify", headers=manager)
        assert requests.post(f"{API}/permits/{pid}/transition", headers=manager, json={"to": "active"}).status_code == 200
        import time
        time.sleep(10)
        rows = requests.get(f"{API}/permits", headers=O).json()["permits"]
        assert [x["state"] for x in rows if x["permit_id"] == pid] == ["expired"]


# ---------- modules 20-22 ----------
class TestObsHealthMeetings:
    def test_observations(self, O, site):
        o = requests.post(f"{API}/observations", headers=O, json={"obs_type": "unsafe_condition", "what": "TEST trip cable", "site_id": site, "area": "Gate"})
        assert o.status_code == 200, o.text
        oid = o.json()["observation_id"]
        assert oid not in requests.get(f"{API}/incidents", headers=O).text
        assert requests.post(f"{API}/observations/{oid}/promote", headers=O, json={"to": "hazard"}).status_code == 200
        assert requests.post(f"{API}/observations/{oid}/promote", headers=O, json={"to": "incident"}).status_code == 409
        a = requests.get(f"{API}/observations/analytics", headers=O)
        assert a.status_code == 200 and "suppressed" in a.text, a.text[:300]

    def test_health_monitoring(self, O, worker):
        e = requests.post(f"{API}/health-monitoring/exposures", headers=O, json={"worker_id": worker, "exposure": "silica", "source": "task", "reference": "TEST benchtop"})
        assert e.status_code == 200 and e.json()["created"], e.text
        req = e.json()["created"][0]
        assert "silica" in str(req).lower()
        r = requests.post(f"{API}/health-monitoring/records", headers=O, json={"requirement_id": req["requirement_id"], "provider": "Clinic", "date_conducted": str(datetime.now(timezone.utc).date()), "outcome": "fit", "clinical": {"fev1": 3.2}})
        assert r.status_code == 200, r.text
        rid = r.json()["record_id"]
        assert "fev1" not in r.text
        assert requests.get(f"{API}/health-monitoring/records/{rid}/clinical", headers=O).status_code == 403
        chk = requests.get(f"{API}/records/health_record/{rid}/delete-check", headers=O).json()
        assert chk["action"] == "blocked" and chk.get("kept_until"), chk

    def test_meetings_drills(self, O, site, worker):
        m1 = requests.post(f"{API}/meetings", headers=O, json={"meeting_type": "hs_committee", "date": "2026-10-01", "site_id": site, "chair": "Owner", "attendee_ids": [worker], "actions": [{"title": "TEST fix rail"}]})
        assert m1.status_code == 200, m1.text
        m2 = requests.post(f"{API}/meetings", headers=O, json={"meeting_type": "hs_committee", "date": "2026-11-01", "site_id": site, "chair": "Owner"})
        assert m2.status_code == 200 and "TEST fix rail" in str(m2.json().get("carried_actions")), m2.text[:400]
        assert requests.post(f"{API}/drills", headers=O, json={"drill_type": "evacuation", "date": "2026-11-01", "site_id": site, "run_by": "Owner"}).status_code == 400
        ok = requests.post(f"{API}/drills", headers=O, json={"drill_type": "evacuation", "date": "2026-11-01", "site_id": site, "run_by": "Owner", "no_deficiency_reason": "TEST all clear in 3 minutes"})
        S["drill_ok"] = (ok.status_code, ok.text[:200])
        requests.put(f"{API}/preparedness/schedule", headers=O, json={"site_id": site, "kind": "drill", "type": "fire", "interval_days": 1})
        g = requests.get(f"{API}/preparedness/gaps", headers=O)
        assert g.status_code == 200 and "overdue" in g.text.lower(), g.text[:300]
        assert requests.get(f"{API}/emergency-plans", headers=O).status_code == 200
