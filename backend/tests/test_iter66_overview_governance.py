# Iter66: account overview, governance v1 modules (psychosocial, packs, law changes, board pack, registers,
from datetime import datetime, timedelta, timezone
# emissions, quality NCR->CAPA, visitors, AI log), resources guides, contractor PATCH fixes.
# Records are TEST_ prefixed; nothing is hard deleted.
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = BASE_URL.rstrip("/") + "/api"
PW = "Demo@1234"


def login(email, pw=PW):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}: {r.status_code}")
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def O():
    return login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def W():
    return login("worker@safetradie.demo")


# Account overview
class TestOverview:
    def test_shape(self, O):
        r = requests.get(f"{API}/overview/account", headers=O)
        assert r.status_code == 200, r.text
        d = r.json()
        print("overview", d)
        assert d["industry"] == "trades"
        assert len(d["incidents"]["by_month"]) == 6
        assert set(d["actions"]["by_priority"]) == {"critical", "high", "medium", "low"}
        assert set(d["credentials"]) >= {"current", "expiring", "expired", "total"}
        assert d["credential_rate"] is None or 0 <= d["credential_rate"] <= 100
        assert len(d["panels"]) == 4 and all(isinstance(p["value"], int) for p in d["panels"])
        assert isinstance(d["risks"]["by_level"], dict)

    @pytest.mark.parametrize("email,ind", [("hospitality.demo@safebase.com.au", "hospitality"), ("transport.demo@safebase.com.au", "transport"),
                                           ("healthcare.demo@safebase.com.au", "healthcare"), ("retail.demo@safebase.com.au", "retail")])
    def test_other_industries(self, email, ind):
        h = login(email)
        d = requests.get(f"{API}/overview/account", headers=h).json()
        assert d["industry"] == ind, d
        assert len(d["panels"]) == 4

    def test_unauth(self):
        assert requests.get(f"{API}/overview/account").status_code in (401, 403)


# Psychosocial
class TestPsy:
    st = {}

    def test_required(self, O):
        for body in ({"period": "Q4", "work_groups": ["A"]}, {"title": "TEST", "work_groups": ["A"]}, {"title": "TEST", "period": "Q4", "work_groups": []}):
            r = requests.post(f"{API}/gov/psy/surveys", headers=O, json=body)
            assert r.status_code == 400, (body, r.text)

    def test_open_and_answer(self, O, W):
        hz = requests.get(f"{API}/gov/psy/hazards", headers=O).json()
        assert len(hz["hazards"]) == 14 and hz["suppression_threshold"] == 5
        r = requests.post(f"{API}/gov/psy/surveys", headers=O, json={"title": f"TEST_psy_{uuid.uuid4().hex[:5]}", "period": "Q4 2026", "work_groups": ["Site crew", "Office"], "close_date": (datetime.now(timezone.utc).date() + timedelta(days=14)).isoformat()})
        assert r.status_code == 200, r.text
        sid = r.json()["survey_id"]
        scores = {h: 3 for h in hz["hazards"]}
        bad = requests.post(f"{API}/gov/psy/surveys/{sid}/respond", headers=O, json={"work_group": "Site crew", "scores": {**scores, hz["hazards"][0]: 6}})
        assert bad.status_code == 400
        r1 = requests.post(f"{API}/gov/psy/surveys/{sid}/respond", headers=O, json={"work_group": "Site crew", "scores": scores})
        assert r1.status_code == 200, r1.text
        r2 = requests.post(f"{API}/gov/psy/surveys/{sid}/respond", headers=O, json={"work_group": "Site crew", "scores": scores})
        assert r2.status_code == 409
        rw = requests.post(f"{API}/gov/psy/surveys/{sid}/respond", headers=W, json={"work_group": "Site crew", "scores": scores})
        print("worker respond", rw.status_code, rw.text)
        assert rw.status_code == 200
        res = requests.get(f"{API}/gov/psy/surveys/{sid}/results", headers=O).json()
        g = next(x for x in res["groups"] if x["work_group"] == "Site crew")
        assert g["suppressed"] is True and g["scores"] is None
        TestPsy.st["sid"] = sid

    def test_training_control_rejected(self, O):
        base = {"hazard": "Job demands", "owner": "TEST owner"}
        r = requests.post(f"{API}/gov/reg/psy-controls", headers=O, json={**base, "work_design_change": "Resilience training course"})
        assert r.status_code == 400 and "Training on its own" in r.json()["detail"]
        ok = requests.post(f"{API}/gov/reg/psy-controls", headers=O, json={**base, "work_design_change": "TEST_ Add a second supervisor on night shifts and cap rostered hours at 10"})
        assert ok.status_code == 200, ok.text
        TestPsy.st["ctl"] = ok.json()["id"]

    def test_training_patch_bypass(self, O):
        cid = TestPsy.st.get("ctl")
        r = requests.patch(f"{API}/gov/reg/psy-controls/{cid}", headers=O, json={"work_design_change": "Resilience training course"})
        print("PATCH training-only control:", r.status_code)
        assert r.status_code == 400, "PATCH bypasses training-only control validation"


# Evidence packs
class TestPacks:
    def test_defs_filtered(self, O):
        keys = {d["key"] for d in requests.get(f"{API}/gov/packs/definitions", headers=O).json()}
        assert "builder" in keys and "nhvr" not in keys and "council" not in keys

    def test_required_and_industry(self, O):
        r = requests.post(f"{API}/gov/packs", headers=O, json={"pack": "builder", "date_from": "2026-01-01", "date_to": "2026-12-31"})
        assert r.status_code == 400 and "Who it is for" in r.json()["detail"]
        r = requests.post(f"{API}/gov/packs", headers=O, json={"pack": "nhvr", "date_from": "2026-01-01", "date_to": "2026-12-31", "audience": "TEST"})
        assert r.status_code == 400

    def test_generate(self, O):
        r = requests.post(f"{API}/gov/packs", headers=O, json={"pack": "insurer", "date_from": "2000-01-01", "date_to": "2000-01-31", "audience": "TEST_insurer"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["seal"] and len(d["sections"]) == 5
        assert all(s["missing"] and "No evidence was found" in s["note"] for s in d["sections"])
        assert any(p["pack_id"] == d["pack_id"] for p in requests.get(f"{API}/gov/packs", headers=O).json())


# Law changes, board pack
class TestLawBoard:
    def test_law_list_and_log(self, O):
        rows = requests.get(f"{API}/gov/law-changes", headers=O).json()
        assert rows and all("applies_to_you" in r for r in rows)
        assert any(r["change_id"] == "silica_28" for r in rows) and not any(r["change_id"] == "hva" for r in rows)
        r = requests.post(f"{API}/gov/law-changes/psy_2025/log", headers=O)
        assert r.status_code == 200 and r.json()["reviewed_by"]
        assert requests.post(f"{API}/gov/law-changes/nope/log", headers=O).status_code == 404

    def test_board(self, O):
        d = requests.get(f"{API}/gov/board-pack", headers=O).json()
        for k in ("notifiable_events", "high_risk_actions_overdue", "credential_compliance_rate", "regulator_interactions", "enterprise_risks_unsupported", "psychosocial_trend"):
            assert k in d


# Generic registers, emissions, quality
class TestRegisters:
    def test_enterprise_risk(self, O):
        r = requests.post(f"{API}/gov/reg/enterprise-risks", headers=O, json={"title": "TEST_er"})
        assert r.status_code == 400 and "Executive owner" in r.json()["detail"]
        r = requests.post(f"{API}/gov/reg/enterprise-risks", headers=O, json={"title": "TEST_er", "executive_owner": "CEO", "appetite": "Low", "treatment": "Mitigate"})
        assert r.status_code == 200
        rid = r.json()["id"]
        row = next(x for x in requests.get(f"{API}/gov/reg/enterprise-risks", headers=O).json() if x["id"] == rid)
        assert row["supported"] is False and row["linked_count"] == 0

    def test_unknown_register(self, O):
        assert requests.get(f"{API}/gov/reg/bogus", headers=O).status_code == 404

    def test_env_condition_expired(self, O):
        r = requests.post(f"{API}/gov/reg/env-conditions", headers=O, json={"condition": "TEST_cond", "expiry_date": "2020-01-01"})
        assert r.status_code == 200
        rid = r.json()["id"]
        row = next(x for x in requests.get(f"{API}/gov/reg/env-conditions", headers=O).json() if x["id"] == rid)
        assert row["expired"] is True
        assert requests.post(f"{API}/gov/reg/env-waste", headers=O, json={"waste_type": "TEST"}).status_code == 400
        assert requests.post(f"{API}/gov/reg/env-aspects", headers=O, json={"aspect": "TEST"}).status_code == 400

    def test_emissions(self, O):
        before = requests.get(f"{API}/gov/emissions", headers=O).json()
        r = requests.post(f"{API}/gov/emissions", headers=O, json={"activity": "diesel_l", "quantity": "1000", "period": "TEST_2026-11"})
        assert r.status_code == 200 and r.json()["t_co2e"] == 2.71 and r.json()["scope"] == 1
        r2 = requests.post(f"{API}/gov/emissions", headers=O, json={"activity": "electricity_kwh_NSW", "quantity": "1000", "period": "TEST_2026-11"})
        assert r2.json()["scope"] == 2 and r2.json()["t_co2e"] == 0.66
        after = requests.get(f"{API}/gov/emissions", headers=O).json()
        assert round(after["scope1_t"] - before["scope1_t"], 3) == 2.71
        assert round(after["scope2_t"] - before["scope2_t"], 3) == 0.66
        assert requests.post(f"{API}/gov/emissions", headers=O, json={"activity": "diesel_l", "quantity": "abc", "period": "x"}).status_code == 400
        assert requests.post(f"{API}/gov/emissions", headers=O, json={"activity": "scope3", "quantity": "1", "period": "x"}).status_code == 400

    def test_ncr_raises_capa(self, O):
        r = requests.post(f"{API}/gov/reg/quality-ncrs", headers=O, json={"title": "TEST_ncr", "category": "Product", "containment": "Quarantined"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["capa_id"] and d["status"] == "open"
        capa = requests.get(f"{API}/capa", headers=O)
        if capa.status_code == 200:
            body = capa.json()
            items = body if isinstance(body, list) else body.get("items") or body.get("capa_items") or []
            assert any(c.get("capa_id") == d["capa_id"] for c in items), "CAPA not listed"


# Visitors and AI log
class TestVisitorsAI:
    def test_visitors(self, O):
        assert "contractor flow" in requests.post(f"{API}/gov/visitors/sign-in", headers=O, json={"visitor_type": "contractor", "name": "x"}).json()["detail"]
        base = {"name": "TEST_vis", "company": "TEST co", "host_name": "Host", "site_name": "Site A", "phone": "0400000000"}
        assert requests.post(f"{API}/gov/visitors/sign-in", headers=O, json={**base, "company": ""}).status_code == 400
        assert requests.post(f"{API}/gov/visitors/sign-in", headers=O, json=base).status_code == 400  # no induction ack
        r = requests.post(f"{API}/gov/visitors/sign-in", headers=O, json={**base, "induction_ack": True})
        assert r.status_code == 200
        vid = r.json()["id"]
        assert any(v["id"] == vid for v in requests.get(f"{API}/gov/visitors", headers=O).json()["on_site"])
        assert requests.post(f"{API}/gov/visitors/{vid}/sign-out", headers=O).status_code == 200
        assert requests.post(f"{API}/gov/visitors/{vid}/sign-out", headers=O).status_code == 404
        assert not any(v["id"] == vid for v in requests.get(f"{API}/gov/visitors", headers=O).json()["on_site"])

    def test_ai_log(self, O):
        rows = requests.get(f"{API}/gov/ai-log", headers=O)
        assert rows.status_code == 200
        rows = rows.json()
        print("ai log rows", len(rows))
        if rows:
            lid = rows[0]["log_id"]
            assert requests.post(f"{API}/gov/ai-log/{lid}/review", headers=O, json={"decision": "overridden", "reason": "no"}).status_code == 400
        assert requests.post(f"{API}/gov/ai-log/none/review", headers=O, json={"decision": "accepted"}).status_code == 404


# Resources guides and contractor PATCH fixes
class TestResourcesContractors:
    def test_guides(self):
        r = requests.get(f"{API}/resources/articles")
        assert r.status_code == 200
        arts = r.json() if isinstance(r.json(), list) else r.json().get("articles", [])
        titles = [a.get("title", "") for a in arts]
        print("titles", titles)
        assert not any("Fines for Small Builders" in t for t in titles)
        inds = {a.get("industry") for a in arts}
        print("industries", inds)

    def test_contractor_abn_clear_and_prequal(self, O):
        body = {"business_name": "TEST_Ctr66 Pty Ltd", "contact_email": "test_ctr66@example.com", "mobile": "0400999777",
                "main_contact": "TEST Main", "location": "Sydney", "abn": "12345678901"}
        r = requests.post(f"{API}/contractors", headers=O, json=body)
        assert r.status_code == 200, r.text
        cid = r.json()["contractor_id"]
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"abn": ""})
        assert r.status_code == 200 and r.json()["abn"] == ""
        lst = requests.get(f"{API}/contractors", headers=O).json()["contractors"]
        assert next(c for c in lst if c["contractor_id"] == cid).get("abn") in ("", None)
        r = requests.patch(f"{API}/contractors/{cid}", headers=O, json={"stage": "verification"})
        assert r.status_code == 400
        assert requests.post(f"{API}/contractors//reviews", headers=O, json={}).status_code in (404, 405)
