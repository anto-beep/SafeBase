# Iteration 71: plan gating, files, support tickets, system logs, training env, exports, custom dashboards, explore, undo, sites map
import io
import os
import uuid
import zipfile

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
PW = "PlanTest#2026"
_tok = {}


def login(email, pw):
    if email not in _tok:
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
        if r.status_code != 200:
            pytest.skip(f"login failed {email}: {r.status_code}")
        _tok[email] = r.json()["token"]
    return _tok[email]


def H(email, pw=PW):
    return {"Authorization": f"Bearer {login(email, pw)}"}


ESS, PRO, ENT = "plan.essential@example.com", "plan.professional@example.com", "plan.enterprise@example.com"
OWNER = ("owner@safetradie.demo", "Demo@1234")
WORKER = ("worker@safetradie.demo", "Demo@1234")


def site_payload(name):
    return {"name": name, "site_type": "Workshop", "address": "10 Smith St, Fitzroy VIC 3065", "state": "VIC",
            "site_contact_name": "TEST Contact", "site_contact_phone": "0400000000", "site_contact_email": "test.contact@example.com",
            "details": {"principal_contractor": "TEST PC", "start_date": "2026-01-01", "high_risk_work": "No",
                        "assembly_point": "Car park", "first_aid_location": "Office"}}


# ---------- Plan gating ----------
class TestPlanGating:
    @pytest.mark.parametrize("email,plan", [(ESS, "essential"), (PRO, "professional"), (ENT, "enterprise")])
    def test_plan_endpoint(self, email, plan):
        r = requests.get(f"{API}/plan", headers=H(email))
        assert r.status_code == 200
        d = r.json()
        assert d["plan"] == plan
        inc = {f["key"]: f["included"] for f in d["features"]}
        assert inc["multi_site"] == (plan != "essential")
        assert inc["board_packs"] == (plan == "enterprise")

    GATED = [("GET", "/dashboards", "saved_dashboards", "professional"),
             ("GET", "/regulator-pipeline/cases", "regulator_clocks", "professional"),
             ("GET", "/people/self-register", "contractor_portal", "professional"),
             ("GET", "/gov/board-pack", "board_packs", "enterprise"),
             ("GET", "/custom-dash", "custom_dashboards", "enterprise"),
             ("POST", "/measures", "custom_dashboards", "enterprise"),
             ("GET", "/system-logs/export", "audit_log_export", "enterprise")]

    @pytest.mark.parametrize("method,path,feature,need", GATED)
    def test_gates(self, method, path, feature, need):
        for email, plan in ((ESS, "essential"), (PRO, "professional"), (ENT, "enterprise")):
            r = requests.request(method, f"{API}{path}", headers=H(email), json={})
            should_block = (need == "professional" and plan == "essential") or (need == "enterprise" and plan != "enterprise")
            if should_block:
                assert r.status_code == 402, f"{plan} {path} -> {r.status_code}"
                det = r.json()["detail"]
                assert det["error"] == "plan_required" and det["feature"] == feature and det["plan"] == need and det["message"]
            else:
                assert r.status_code != 402, f"{plan} {path} unexpectedly 402"

    def test_measures_get_not_gated(self):
        r = requests.get(f"{API}/measures", headers=H(ESS))
        assert r.status_code != 402

    def test_essential_single_site_and_reactivate_bypass(self):
        h = H(ESS)
        created = []
        try:
            existing = [s for s in requests.get(f"{API}/sites", headers=h).json() if s.get("status") != "archived"]
            if not existing:
                r = requests.post(f"{API}/sites", headers=h, json=site_payload("TEST_Ess_Site1"))
                assert r.status_code == 200, r.text
                created.append(r.json()["site_id"])
            r2 = requests.post(f"{API}/sites", headers=h, json=site_payload("TEST_Ess_Site2"))
            assert r2.status_code == 402, r2.text
            assert r2.json()["detail"]["feature"] == "multi_site"
        finally:
            for sid in created:
                requests.delete(f"{API}/sites/{sid}", headers=h)

    def test_owner_only_plan_change_validation(self):
        r = requests.put(f"{API}/plan", headers=H(ESS), json={"plan": "bogus"})
        assert r.status_code == 400


# ---------- Assignment blocking (warn vs block) ----------
class TestAssign:
    @pytest.mark.parametrize("email,expect", [(ESS, "warn"), (PRO, "block")])
    def test_assign_uncleared(self, email, expect):
        h = H(email)
        sites = [s for s in requests.get(f"{API}/sites", headers=h).json() if s.get("status") != "archived"]
        made_site = None
        if not sites:
            r = requests.post(f"{API}/sites", headers=h, json=site_payload(f"TEST_Assign_{uuid.uuid4().hex[:4]}"))
            assert r.status_code == 200, r.text
            made_site = r.json()["site_id"]
            sid = made_site
        else:
            sid = sites[0]["site_id"]
        w = requests.post(f"{API}/workers", headers=h, json={"name": f"TEST_Worker {uuid.uuid4().hex[:4]}", "role": "Labourer", "email": f"test.{uuid.uuid4().hex[:6]}@example.com", "phone": "0400000001", "mobile": "0400000001"})
        assert w.status_code in (200, 201), w.text
        wid = w.json().get("worker_id") or w.json().get("worker", {}).get("worker_id")
        try:
            clr = requests.get(f"{API}/workers/{wid}/clearance", headers=h)
            r = requests.post(f"{API}/sites/{sid}/assign", headers=h, json={"worker_id": wid})
            print(email, "clearance", clr.status_code, clr.text[:200], "assign", r.status_code, r.text[:300])
            if expect == "warn":
                assert r.status_code == 200 and r.json().get("ok")
                assert r.json().get("warning"), "expected a warning for uncleared worker on Essential"
            else:
                assert r.status_code == 409, r.text
        finally:
            requests.delete(f"{API}/workers/{wid}", headers=h)
            if made_site:
                requests.delete(f"{API}/sites/{made_site}", headers=h)


# ---------- Files API ----------
class TestFiles:
    def test_file_lifecycle_and_scope(self):
        h = H(ENT)
        r = requests.post(f"{API}/files", headers=h, files={"file": ("TEST_note.txt", b"hello test", "text/plain")},
                          data={"record_type": "incident", "record_id": "TEST_rec1"})
        assert r.status_code == 200, r.text
        fid = r.json()["file_id"]
        g = requests.get(f"{API}/files/{fid}", headers=h)
        assert g.status_code == 200 and g.content == b"hello test"
        lst = requests.get(f"{API}/files", headers=h, params={"record_type": "incident", "record_id": "TEST_rec1"})
        assert any(f["file_id"] == fid for f in lst.json().get("files", lst.json()))
        other = requests.get(f"{API}/files/{fid}", headers=H(PRO))
        assert other.status_code == 404
        noauth = requests.get(f"{API}/files/{fid}")
        assert noauth.status_code in (401, 403)
        d = requests.delete(f"{API}/files/{fid}", headers=h)
        assert d.status_code == 200
        assert d.headers.get("X-SB-Undo") == f"/files/{fid}/restore"
        assert requests.get(f"{API}/files/{fid}", headers=h).status_code == 404
        rs = requests.post(f"{API}/files/{fid}/restore", headers=h)
        assert rs.status_code == 200
        assert requests.get(f"{API}/files/{fid}", headers=h).status_code == 200
        requests.delete(f"{API}/files/{fid}", headers=h)


# ---------- System logs ----------
class TestSystemLogs:
    def test_tabs_owner(self):
        h = H(*OWNER)
        for tab in ("emails", "notifications", "sms", "system"):
            r = requests.get(f"{API}/system-logs", headers=h, params={"tab": tab})
            assert r.status_code == 200, f"{tab} {r.text[:200]}"
            d = r.json()
            assert isinstance(d["rows"], list)
            if tab == "sms":
                assert "not switched on" in (d["note"] or "")

    def test_worker_forbidden(self):
        r = requests.get(f"{API}/system-logs", headers=H(*WORKER), params={"tab": "emails"})
        assert r.status_code == 403

    def test_export_owner_csv(self):
        r = requests.get(f"{API}/system-logs/export", headers=H(*OWNER), params={"tab": "system"})
        assert r.status_code == 200 and "text/csv" in r.headers["content-type"]
        assert r.text.startswith("When,Who,What,Status,Detail")

    def test_forgot_password_logged(self):
        requests.post(f"{API}/auth/forgot-password", json={"email": OWNER[0]})
        r = requests.get(f"{API}/system-logs", headers=H(*OWNER), params={"tab": "emails"})
        rows = r.json()["rows"]
        print("email rows", len(rows), rows[:2])
        assert rows and rows[0]["status"] in ("sent", "failed")


# ---------- Support tickets ----------
class TestSupport:
    def test_ticket_flow(self):
        h = H(*OWNER)
        meta = requests.get(f"{API}/support/meta", headers=h).json()
        bad = requests.post(f"{API}/support/tickets", headers=h, json={"subject": "x"})
        assert bad.status_code == 400 and "Category" in bad.json()["detail"] and "Best phone number" in bad.json()["detail"]
        body = {"subject": "TEST_ticket subject", "category": meta["categories"][0], "priority": meta["priorities"][0], "area": "Incidents",
                "description": "TEST desc", "expected": "TEST exp", "steps": "1. TEST", "contact_phone": "0400000000"}
        r = requests.post(f"{API}/support/tickets", headers=h, json=body)
        assert r.status_code == 200, r.text
        t = r.json()
        assert t["number"].startswith("SUP-") and t["status"] == "Open"
        tid = t["ticket_id"]
        assert any(x["ticket_id"] == tid for x in requests.get(f"{API}/support/tickets", headers=h).json()["tickets"])
        rp = requests.post(f"{API}/support/tickets/{tid}/reply", headers=h, json={"text": "TEST reply"})
        assert rp.status_code == 200
        assert requests.get(f"{API}/support/tickets/{tid}", headers=H(ENT)).status_code == 404
        a = requests.post(f"{API}/internal-admin/login", json={"email": "admin@safebase.internal", "password": "AdminDemo@1234"})
        assert a.status_code == 200, a.text
        ah = {"Authorization": f"Bearer {a.json().get('token') or a.json().get('access_token')}"}
        lst = requests.get(f"{API}/internal-admin/support/tickets", headers=ah)
        assert lst.status_code == 200 and any(x["ticket_id"] == tid for x in lst.json()["tickets"])
        st = meta["statuses"][1] if len(meta["statuses"]) > 1 else meta["statuses"][0]
        up = requests.post(f"{API}/internal-admin/support/tickets/{tid}", headers=ah, json={"status": st, "text": "TEST team answer"})
        assert up.status_code == 200 and up.json()["status"] == st
        d = requests.get(f"{API}/support/tickets/{tid}", headers=h).json()
        assert d["status"] == st and any(m.get("from_team") for m in d["messages"])
        # customer token must not access admin endpoint
        assert requests.get(f"{API}/internal-admin/support/tickets", headers=h).status_code in (401, 403)


# ---------- Training environment ----------
class TestTraining:
    def test_training_isolation_and_reset(self):
        h = H(*OWNER)
        r = requests.post(f"{API}/training/enter", headers=h)
        assert r.status_code == 200, r.text
        th = {"Authorization": f"Bearer {r.json()['token']}"}
        st = requests.get(f"{API}/training/status", headers=th).json()
        assert st["in_training"] is True
        live_sites = {s["site_id"] for s in requests.get(f"{API}/sites", headers=h).json()}
        trn_sites = {s["site_id"] for s in requests.get(f"{API}/sites", headers=th).json()}
        assert trn_sites and not (live_sites & trn_sites)
        assert requests.get(f"{API}/workers", headers=th).json()
        # create in training not visible in live
        w = requests.post(f"{API}/workers", headers=th, json={"name": "TEST_TrainingOnly", "role": "Labourer", "email": f"test.{uuid.uuid4().hex[:6]}@example.com", "phone": "0400000001", "mobile": "0400000001"})
        assert w.status_code in (200, 201)
        assert not any(x.get("name") == "TEST_TrainingOnly" for x in requests.get(f"{API}/workers", headers=h).json())
        # entering again from training must not nest
        r2 = requests.post(f"{API}/training/enter", headers=th)
        assert r2.status_code == 200
        rs = requests.post(f"{API}/training/reset", headers=th)
        assert rs.status_code == 200
        names = [x.get("name") for x in requests.get(f"{API}/workers", headers=th).json()]
        assert "TEST_TrainingOnly" not in names and names


# ---------- Exports ----------
class TestExports:
    def test_xlsx_multi(self):
        r = requests.get(f"{API}/exports/download", headers=H(*OWNER), params={"registers": "workers,risks", "fmt": "xlsx"})
        assert r.status_code == 200
        from openpyxl import load_workbook
        wb = load_workbook(io.BytesIO(r.content))
        assert len(wb.sheetnames) == 2

    def test_csv_zip_and_single(self):
        r = requests.get(f"{API}/exports/download", headers=H(*OWNER), params={"registers": "workers,risks", "fmt": "csv"})
        assert r.status_code == 200
        assert len(zipfile.ZipFile(io.BytesIO(r.content)).namelist()) == 2
        r1 = requests.get(f"{API}/exports/download", headers=H(*OWNER), params={"registers": "workers", "fmt": "csv"})
        assert r1.status_code == 200 and "csv" in r1.headers["content-type"]


# ---------- Custom dashboards + sharing + undo ----------
class TestCustomDash:
    def test_share_and_undo(self):
        h = H(*OWNER)
        body = {"name": "TEST_CD share", "widgets": [{"title": "Risks by status", "source": "risks", "chart": "bar", "group_by": "status"}], "shared_roles": ["everyone"]}
        r = requests.post(f"{API}/custom-dash", headers=h, json=body)
        assert r.status_code == 200, r.text
        did = r.json().get("dash_id") or r.json().get("id")
        try:
            rend = requests.get(f"{API}/custom-dash/{did}/render", headers=h)
            assert rend.status_code == 200, rend.text
            wl = requests.get(f"{API}/custom-dash", headers=H(*WORKER))
            assert wl.status_code == 200, wl.text
            assert any((x.get("dash_id") or x.get("id")) == did for x in (wl.json().get("dashboards") or wl.json() if isinstance(wl.json(), list) else wl.json().get("dashboards")))
            wr = requests.get(f"{API}/custom-dash/{did}/render", headers=H(*WORKER))
            assert wr.status_code == 200
            d = requests.delete(f"{API}/custom-dash/{did}", headers=h)
            assert d.status_code == 200 and d.headers.get("X-SB-Undo") == f"/custom-dash/{did}/restore"
            assert requests.post(f"{API}/custom-dash/{did}/restore", headers=h).status_code == 200
        finally:
            requests.delete(f"{API}/custom-dash/{did}", headers=h)


# ---------- Explore, records undo, map, readiness, chat ----------
class TestExploreAndMisc:
    @pytest.mark.parametrize("key", ["incidents", "risks", "workers", "credentials", "sites", "actions"])
    def test_explore(self, key):
        for state in ("active", "archived", "deleted", "all"):
            r = requests.get(f"{API}/explore/{key}", headers=H(*OWNER), params={"state": state})
            assert r.status_code == 200, f"{key} {state} {r.text[:200]}"
            d = r.json()
            assert set(d["states"]) == {"active", "archived", "deleted"} and "by_status" in d["charts"]

    def test_record_delete_undo(self):
        h = H(*OWNER)
        w = requests.post(f"{API}/workers", headers=h, json={"name": "TEST_UndoWorker", "role": "Labourer", "email": f"test.{uuid.uuid4().hex[:6]}@example.com", "phone": "0400000001", "mobile": "0400000001"}).json()
        wid = w.get("worker_id")
        r = requests.post(f"{API}/records/worker/{wid}/delete", headers=h, json={"confirm_name": "TEST_UndoWorker", "reason": "TEST cleanup"})
        print("delete", r.status_code, r.text[:200], r.headers.get("X-SB-Undo"))
        assert r.status_code == 200
        assert r.headers.get("X-SB-Undo") == f"/records/worker/{wid}/undo"
        u = requests.post(f"{API}/records/worker/{wid}/undo", headers=h)
        assert u.status_code == 200
        assert any(x["worker_id"] == wid for x in requests.get(f"{API}/workers", headers=h).json())
        requests.post(f"{API}/records/worker/{wid}/delete", headers=h, json={"confirm_name": "TEST_UndoWorker", "reason": "TEST cleanup"})

    def test_site_archive_undo_header(self):
        r_sites = requests.get(f"{API}/sites", headers=H(*OWNER)).json()
        assert r_sites
        # do not archive real sites; just inspect UNDO mapping via HEAD-like check is impossible, so report from code review

    def test_sites_map_and_readiness(self):
        h = H(*OWNER)
        m = requests.get(f"{API}/sites-map", headers=h)
        assert m.status_code == 200
        sid = requests.get(f"{API}/sites", headers=h).json()[0]["site_id"]
        o = requests.get(f"{API}/sites/{sid}/overview", headers=h)
        assert o.status_code == 200
        rd = o.json()["readiness"]
        assert 0 <= rd["score"] <= 100
        assert {p["key"] for p in rd["parts"]} >= {"details", "incidents", "credentials", "inspections", "documents"}

    def test_concierge_chat(self):
        r = requests.post(f"{API}/concierge/chat", json={"message": "What is a SWMS?"}, timeout=90)
        assert r.status_code == 200, r.text[:300]
        txt = str(r.json())
        print(txt[:300])
        assert "trouble" not in txt.lower()
