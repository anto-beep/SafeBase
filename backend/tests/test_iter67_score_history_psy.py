# Iter67: compliance score deductions, licence expiry-today, psy survey reminders + cron, record history middleware
import os
import time
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def _secret():
    for line in open("/app/backend/.env"):
        if line.startswith("WEBHOOK_CRON_SECRET="):
            return line.split("=", 1)[1].strip().strip('"')


@pytest.fixture(scope="module")
def s():
    ses = requests.Session()
    r = ses.post(f"{BASE_URL}/api/auth/login", json={"email": "owner@safetradie.demo", "password": "Demo@1234"})
    if r.status_code != 200:
        pytest.skip("login failed")
    ses.headers["Authorization"] = f"Bearer {r.json().get('token') or r.json().get('access_token')}"
    return ses


@pytest.fixture(scope="module")
def created():
    return {"licences": [], "surveys": [], "env": []}


@pytest.fixture(scope="module", autouse=True)
def cleanup(s, created):
    yield
    for lid in created["licences"]:
        s.delete(f"{BASE_URL}/api/licences/{lid}")


def _today():
    return datetime.now(timezone.utc).date()


# --- Score review ---
class TestScore:
    def test_score_deductions(self, s):
        r = s.get(f"{BASE_URL}/api/compliance/score")
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d["deductions"], list)
        for x in d["deductions"]:
            assert set(["key", "label", "count", "points", "each", "fix", "path"]) <= set(x)
            assert x["points"] == x["count"] * x["each"]
            assert x["path"].startswith("/dashboard/")
        assert d["points_lost"] == sum(x["points"] for x in d["deductions"])
        if d["points_lost"] <= 100:
            assert d["score"] == 100 - d["points_lost"]


# --- Licence expiry today ---
class TestLicenceExpiry:
    def test_today_yesterday_tomorrow(self, s, created):
        workers = s.get(f"{BASE_URL}/api/workers").json()
        workers = workers if isinstance(workers, list) else workers.get("workers") or workers.get("items")
        wid = workers[0]["worker_id"]
        before = s.get(f"{BASE_URL}/api/compliance/score").json()
        b = {x["key"]: x["count"] for x in before["deductions"]}
        ids = {}
        for name, delta in (("today", 0), ("yesterday", -1), ("tomorrow", 1)):
            r = s.post(f"{BASE_URL}/api/licences", json={"worker_id": wid, "licence_type": "first_aid", "licence_number": f"TEST_{name}",
                                                          "expiry_date": (_today() + timedelta(days=delta)).isoformat()})
            assert r.status_code in (200, 201), r.text
            ids[name] = r.json()["licence_id"]
            created["licences"].append(ids[name])
        lics = {l["licence_id"]: l for l in s.get(f"{BASE_URL}/api/licences").json()}
        assert lics[ids["today"]]["days_until_expiry"] == 0
        assert lics[ids["today"]]["status"] == "expiring_soon"
        assert lics[ids["yesterday"]]["days_until_expiry"] == -1
        assert lics[ids["yesterday"]]["status"] == "expired"
        assert lics[ids["tomorrow"]]["days_until_expiry"] == 1
        after = s.get(f"{BASE_URL}/api/compliance/score").json()
        a = {x["key"]: x["count"] for x in after["deductions"]}
        assert a.get("expiring", 0) - b.get("expiring", 0) == 2  # today + tomorrow
        assert a.get("expired", 0) - b.get("expired", 0) == 1


# --- Psychosocial surveys + reminders ---
class TestPsy:
    def test_close_date_required(self, s):
        r = s.post(f"{BASE_URL}/api/gov/psy/surveys", json={"title": "TEST_x", "period": "Q4", "work_groups": ["A"]})
        assert r.status_code == 400
        assert "Close date" in r.text

    def test_past_close_rejected(self, s):
        r = s.post(f"{BASE_URL}/api/gov/psy/surveys", json={"title": "TEST_x", "period": "Q4", "work_groups": ["A"],
                                                            "close_date": (_today() - timedelta(days=1)).isoformat()})
        assert r.status_code == 400

    def test_create_and_reminders(self, s, created):
        r = s.post(f"{BASE_URL}/api/gov/psy/surveys", json={"title": "TEST_psy_iter67", "period": "TEST Q4", "work_groups": ["Crew"],
                                                            "close_date": (_today() + timedelta(days=1)).isoformat()})
        assert r.status_code == 200, r.text
        sid = r.json()["survey_id"]
        created["surveys"].append(sid)
        time.sleep(6)
        sv = next(x for x in s.get(f"{BASE_URL}/api/gov/psy/surveys").json() if x["survey_id"] == sid)
        kinds = [x["kind"] for x in sv["reminders"]]
        assert "opened" in kinds
        rem = sv["reminders"][0]
        assert {"kind", "at", "sent", "attempted"} <= set(rem)
        assert rem["attempted"] >= 1
        r = s.post(f"{BASE_URL}/api/gov/psy/surveys/{sid}/remind")
        assert r.status_code == 200 and r.json()["ok"] is True
        time.sleep(6)
        sv = next(x for x in s.get(f"{BASE_URL}/api/gov/psy/surveys").json() if x["survey_id"] == sid)
        assert "manual" in [x["kind"] for x in sv["reminders"]]
        # cron: closing reminder (close in 1 day)
        h = {"Authorization": f"Bearer {_secret()}", "X-Webhook-Id": f"TEST_run_{time.time()}"}
        r1 = requests.post(f"{BASE_URL}/api/cron/psy-reminders", headers=h, json={})
        assert r1.status_code == 200 and r1.json() == {"ok": True}
        r2 = requests.post(f"{BASE_URL}/api/cron/psy-reminders", headers=h, json={})
        assert r2.json().get("duplicate") is True
        time.sleep(10)
        sv = next(x for x in s.get(f"{BASE_URL}/api/gov/psy/surveys").json() if x["survey_id"] == sid)
        assert [x["kind"] for x in sv["reminders"]].count("closing") == 1
        # second run should not add another closing reminder
        h["X-Webhook-Id"] = f"TEST_run2_{time.time()}"
        requests.post(f"{BASE_URL}/api/cron/psy-reminders", headers=h, json={})
        time.sleep(10)
        sv = next(x for x in s.get(f"{BASE_URL}/api/gov/psy/surveys").json() if x["survey_id"] == sid)
        assert [x["kind"] for x in sv["reminders"]].count("closing") == 1

    def test_cron_no_auth(self):
        assert requests.post(f"{BASE_URL}/api/cron/psy-reminders").status_code == 401
        assert requests.post(f"{BASE_URL}/api/cron/psy-reminders", headers={"Authorization": "Bearer wrong"}).status_code == 401


# --- Record history middleware ---
class TestHistory:
    def test_gov_reg_patch_history(self, s, created):
        r = s.post(f"{BASE_URL}/api/gov/reg/env-aspects", json={"aspect": "TEST_dust", "impact": "Air", "site_name": "TEST site"})
        assert r.status_code == 200, r.text
        rid = r.json()["id"]
        created["env"].append(rid)
        r = s.patch(f"{BASE_URL}/api/gov/reg/env-aspects/{rid}", json={"impact": "Air quality TEST"})
        assert r.status_code == 200
        time.sleep(1)
        rows = s.get(f"{BASE_URL}/api/history/any/{rid}").json()["rows"]
        assert any(x["action"] == "created" for x in rows)
        ed = [x for x in rows if x["action"] == "edited"]
        assert ed, rows
        line = next(l for l in ed[0]["lines"] if l["field"].lower() == "impact")
        assert line["after"] == "Air quality TEST"
        assert ed[0]["actor_name"]
        # before value should be captured
        assert line["before"] == "Air", f"before value not captured: {line}"

    def test_contractor_patch_history(self, s):
        cs = s.get(f"{BASE_URL}/api/contractors").json()
        cs = cs if isinstance(cs, list) else cs.get("contractors") or cs.get("items") or []
        if not cs:
            pytest.skip("no contractors")
        full = [c for c in cs if all(c.get(k) for k in ("business_name", "contact_email", "mobile", "main_contact", "location"))]
        if not full:
            pytest.skip("no contractor with complete required fields")
        c = full[0]
        r = s.patch(f"{BASE_URL}/api/contractors/{c['contractor_id']}", json={"stage": "prequal" if c.get("stage") != "prequal" else "details"})
        s.patch(f"{BASE_URL}/api/contractors/{c['contractor_id']}", json={"stage": c.get("stage") or "details"}) if c.get("stage") in ("details", "prequal", "verification") else None
        assert r.status_code == 200, r.text
        rows = s.get(f"{BASE_URL}/api/history/any/{c['contractor_id']}").json()["rows"]
        assert rows and rows[0]["actor_name"]

    def test_risk_patch_history(self, s):
        risks = s.get(f"{BASE_URL}/api/risks").json()
        risks = risks if isinstance(risks, list) else risks.get("risks") or risks.get("items") or []
        if not risks:
            pytest.skip("no risks")
        rk = risks[0]
        new = (rk.get("description") or "") + " "
        r = s.patch(f"{BASE_URL}/api/risks/{rk['risk_id']}", json={"description": new.strip() + " TEST"})
        assert r.status_code == 200
        s.patch(f"{BASE_URL}/api/risks/{rk['risk_id']}", json={"description": rk.get("description")})
        rows = s.get(f"{BASE_URL}/api/history/risk/{rk['risk_id']}").json()["rows"]
        assert rows, f"no history rows for risk {rk['risk_id']}"

    def test_licence_edit_not_duplicated(self, s, created):
        lid = created["licences"][0] if created["licences"] else None
        if not lid:
            pytest.skip("no licence")
        r = s.patch(f"{BASE_URL}/api/licences/{lid}", json={"licence_number": "TEST_edited"})
        assert r.status_code == 200
        rows = s.get(f"{BASE_URL}/api/history/credential/{lid}").json()["rows"]
        edits = [x for x in rows if x["action"] in ("edit", "edited")]
        assert len(edits) == 1, rows
        assert edits[0]["can_undo"] is True

    def test_capa_patch_history_before(self, s):
        rows = s.get(f"{BASE_URL}/api/capa").json()
        rows = rows if isinstance(rows, list) else rows.get("items") or rows.get("capa") or []
        if not rows:
            pytest.skip("no capa")
        c = rows[0]
        orig = c.get("title")
        s.patch(f"{BASE_URL}/api/capa/{c['capa_id']}", json={"title": f"{orig} TEST"})
        s.patch(f"{BASE_URL}/api/capa/{c['capa_id']}", json={"title": orig})
        h = s.get(f"{BASE_URL}/api/history/any/{c['capa_id']}").json()["rows"]
        assert h, "no history for capa"
        line = next(l for l in h[1]["lines"] if l["field"].lower() == "title")
        assert line["before"] == orig, f"before not captured: {line}"
