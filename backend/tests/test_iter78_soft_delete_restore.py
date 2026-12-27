# Iter78: soft delete / restore on registers via /api/explore, count exclusion, permissions
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def _login(email, pw="Demo@1234"):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}: {r.status_code}")
    s.headers.update({"Authorization": f"Bearer {r.json().get('token')}"})
    return s


@pytest.fixture(scope="module")
def owner():
    return _login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def worker():
    return _login("worker@safetradie.demo")


@pytest.fixture(scope="module")
def capa(owner):
    r = owner.post(f"{BASE_URL}/api/capa", json={"description": f"TEST_iter78 capa {uuid.uuid4().hex[:6]}", "priority": "medium"})
    assert r.status_code in (200, 201), r.text
    cid = r.json()["capa_id"]
    yield cid
    owner.post(f"{BASE_URL}/api/explore/actions/{cid}/delete")


def _explore(s, key, state="active"):
    r = s.get(f"{BASE_URL}/api/explore/{key}", params={"state": state})
    assert r.status_code == 200, r.text
    return r.json()


class TestCapaDeleteRestore:
    def test_detail_returns_fields(self, owner, capa):
        r = owner.get(f"{BASE_URL}/api/explore/actions/{capa}")
        assert r.status_code == 200
        d = r.json()
        assert d["summary"]["id"] == capa
        keys = [f["key"] for f in d["fields"]]
        assert "description" in keys
        assert not any("account_id" in k or "_id" == k for k in keys)

    def test_delete_hides_everywhere_and_restore(self, owner, capa):
        before = _explore(owner, "actions")
        ov_before = owner.get(f"{BASE_URL}/api/overview/account").json()["actions"]["open"]
        r = owner.post(f"{BASE_URL}/api/explore/actions/{capa}/delete")
        assert r.status_code == 200 and r.json()["state"] == "deleted"
        after = _explore(owner, "actions")
        assert after["total"] == before["total"] - 1
        assert after["states"]["deleted"] == before["states"]["deleted"] + 1
        lst = owner.get(f"{BASE_URL}/api/capa").json()
        rows = lst if isinstance(lst, list) else (lst.get("items") or lst.get("rows") or lst.get("capa") or [])
        assert capa not in [x.get("capa_id") for x in rows]
        ov_after = owner.get(f"{BASE_URL}/api/overview/account").json()["actions"]["open"]
        assert ov_after == ov_before - 1, (ov_before, ov_after)
        deleted = _explore(owner, "actions", "deleted")
        assert capa in [x["id"] for x in deleted["rows"]]
        # detail still reachable while deleted
        assert owner.get(f"{BASE_URL}/api/explore/actions/{capa}").status_code == 200
        r = owner.post(f"{BASE_URL}/api/explore/actions/{capa}/restore")
        assert r.status_code == 200 and r.json()["state"] == "active"
        again = _explore(owner, "actions")
        assert again["total"] == before["total"]
        lst = owner.get(f"{BASE_URL}/api/capa").json()
        rows = lst if isinstance(lst, list) else (lst.get("items") or lst.get("rows") or lst.get("capa") or [])
        assert capa in [x.get("capa_id") for x in rows]

    def test_worker_cannot_delete_owner_record(self, worker, capa):
        r = worker.post(f"{BASE_URL}/api/explore/actions/{capa}/delete")
        assert r.status_code == 403, r.text

    def test_unknown_register_404(self, owner):
        assert owner.post(f"{BASE_URL}/api/explore/nope/x/delete").status_code == 404
        assert owner.post(f"{BASE_URL}/api/explore/actions/capa_doesnotexist/delete").status_code == 404


class TestSafetyInspectionDelete:
    def test_inspection_delete_restore(self, owner):
        r = owner.post(f"{BASE_URL}/api/safety/inspections", json={"title": "TEST_iter78 insp", "site": "TEST site", "inspection_date": "2026-12-01", "inspector": "TEST", "status": "open", "template_name": "TEST template"})
        if r.status_code not in (200, 201):
            pytest.skip(f"cannot create inspection: {r.status_code} {r.text[:200]}")
        iid = r.json().get("item_id")
        summ_before = owner.get(f"{BASE_URL}/api/safety/summary").json()["inspections"]
        assert owner.post(f"{BASE_URL}/api/explore/inspections/{iid}/delete").status_code == 200
        ids = [x.get("item_id") for x in owner.get(f"{BASE_URL}/api/safety/inspections").json()]
        assert iid not in ids
        assert owner.get(f"{BASE_URL}/api/safety/summary").json()["inspections"] == summ_before - 1
        assert owner.post(f"{BASE_URL}/api/explore/inspections/{iid}/restore").status_code == 200
        ids = [x.get("item_id") for x in owner.get(f"{BASE_URL}/api/safety/inspections").json()]
        assert iid in ids
        owner.post(f"{BASE_URL}/api/explore/inspections/{iid}/delete")


class TestSiteDelete:
    def test_site_delete_restore(self, owner):
        r = owner.post(f"{BASE_URL}/api/sites", json={"name": f"TEST_iter78 site {uuid.uuid4().hex[:4]}", "address": "1 Test St, Sydney NSW 2000", "state": "NSW", "site_type": "Office", "site_contact_name": "TEST C", "site_contact_phone": "0400000000", "site_contact_email": "test_c@example.com", "details": {"principal_contractor": "TEST PC", "start_date": "2026-12-01", "high_risk_work": "No", "assembly_point": "Gate", "first_aid_location": "Office"}})
        if r.status_code not in (200, 201):
            pytest.skip(f"cannot create site: {r.status_code} {r.text[:200]}")
        sid = r.json().get("site_id")
        n_before = owner.get(f"{BASE_URL}/api/overview/account").json()["sites"]
        assert owner.post(f"{BASE_URL}/api/explore/sites/{sid}/delete").status_code == 200
        lst = owner.get(f"{BASE_URL}/api/sites").json()
        rows = lst if isinstance(lst, list) else (lst.get("sites") or lst.get("items") or [])
        assert sid not in [x.get("site_id") for x in rows]
        assert owner.get(f"{BASE_URL}/api/overview/account").json()["sites"] == n_before - 1
        assert owner.post(f"{BASE_URL}/api/explore/sites/{sid}/restore").status_code == 200
        lst = owner.get(f"{BASE_URL}/api/sites").json()
        rows = lst if isinstance(lst, list) else (lst.get("sites") or lst.get("items") or [])
        assert sid in [x.get("site_id") for x in rows]
        owner.post(f"{BASE_URL}/api/explore/sites/{sid}/delete")


class TestNotifiableIncident:
    def test_notifiable_incident_409(self, owner):
        for key in ("incidents", "legacy_incidents"):
            page = 1
            while page < 5:
                d = owner.get(f"{BASE_URL}/api/explore/{key}", params={"page": page}).json()
                for row in d["rows"]:
                    det = owner.get(f"{BASE_URL}/api/explore/{key}/{row['id']}").json()
                    vals = {f["key"]: f["value"] for f in det["fields"]}
                    if vals.get("notifiable") is True or vals.get("notify_regulator") is True or vals.get("severity") in ("serious", "critical"):
                        r = owner.post(f"{BASE_URL}/api/explore/{key}/{row['id']}/delete")
                        if r.status_code == 200:
                            owner.post(f"{BASE_URL}/api/explore/{key}/{row['id']}/restore")
                        assert r.status_code == 409, r.text
                        return
                if len(d["rows"]) < 50:
                    break
                page += 1
        pytest.skip("no notifiable incident found")


class TestGovVisitor:
    def test_visitor_other_type_and_delete(self, owner):
        r = owner.post(f"{BASE_URL}/api/gov/visitors/sign-in", json={"name": "TEST_iter78 visitor", "company": "TEST Co", "host_name": "Host", "site_name": "TEST site", "phone": "0400000000", "visitor_type": "Courier", "induction_ack": True})
        assert r.status_code == 200, r.text
        vid = r.json()["id"]
        assert r.json()["visitor_type"] == "Courier"
        assert owner.post(f"{BASE_URL}/api/explore/visitors/{vid}/delete").status_code == 200
        rows = owner.get(f"{BASE_URL}/api/gov/visitors").json()["rows"]
        assert vid not in [x["id"] for x in rows]

    def test_visitor_required(self, owner):
        r = owner.post(f"{BASE_URL}/api/gov/visitors/sign-in", json={"name": "TEST_x", "induction_ack": True})
        assert r.status_code == 400
