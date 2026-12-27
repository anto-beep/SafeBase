# Iter79: SWMS blank drafts + core-field gating, emissions custom activity, worker visitor delete, visitors by_month, docs list fields
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def _login(email, pw="Demo@1234"):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.status_code}")
    s.headers.update({"Authorization": f"Bearer {r.json()['token']}"})
    return s


@pytest.fixture(scope="module")
def owner():
    return _login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def worker():
    return _login("worker@safetradie.demo")


@pytest.fixture(scope="module")
def created():
    d = {"swms": [], "em": [], "vis": []}
    yield d


@pytest.fixture(scope="module", autouse=True)
def cleanup(created, owner):
    yield
    for sid in created["swms"]:
        owner.delete(f"{BASE_URL}/api/swms/{sid}")
        owner.delete(f"{BASE_URL}/api/swms/{sid}")
    for eid in created["em"]:
        owner.post(f"{BASE_URL}/api/explore/env_emissions/{eid}/delete")
    for vid in created["vis"]:
        owner.post(f"{BASE_URL}/api/explore/visitors/{vid}/delete")


# ---- SWMS blank draft + gating ----
class TestSwmsDraft:
    def test_blank_draft_saves(self, owner, created):
        r = owner.post(f"{BASE_URL}/api/swms", json={})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["status"] == "draft"
        assert d["company_name"] == "" and d["site_location"] == ""
        created["swms"].append(d["swms_id"])
        g = owner.get(f"{BASE_URL}/api/swms/{d['swms_id']}")
        assert g.status_code == 200
        assert g.json()["status"] == "draft"

    def test_send_links_blocked_when_blank(self, owner, created):
        sid = created["swms"][0]
        r = owner.post(f"{BASE_URL}/api/swms/{sid}/send-sign-links")
        assert r.status_code == 400
        assert "Complete the required fields" in r.json().get("detail", "")

    def test_status_awaiting_blocked_when_blank(self, owner, created):
        sid = created["swms"][0]
        r = owner.post(f"{BASE_URL}/api/swms/{sid}/status", json={"status": "awaiting_signatures"})
        assert r.status_code == 400
        assert "Site location" in r.json().get("detail", "")

    def test_status_draft_and_archived_allowed_blank(self, owner, created):
        sid = created["swms"][0]
        r = owner.post(f"{BASE_URL}/api/swms/{sid}/status", json={"status": "draft"})
        assert r.status_code == 200, r.text

    def test_status_allowed_when_filled(self, owner, created):
        sid = created["swms"][0]
        p = owner.patch(f"{BASE_URL}/api/swms/{sid}", json={"company_name": "TEST_Co", "work_activity": "TEST work", "site_location": "1 Test St, Sydney NSW", "trade": "Electrical"})
        assert p.status_code == 200
        r = owner.post(f"{BASE_URL}/api/swms/{sid}/status", json={"status": "awaiting_signatures"})
        assert r.status_code == 200, r.text


# ---- Environment emissions custom activity ----
class TestEmissions:
    def test_custom_with_factor_ok(self, owner, created):
        r = owner.post(f"{BASE_URL}/api/gov/emissions", json={"activity": "TEST_Biogas burner", "quantity": 100, "period": "2026-12", "factor_override": 2.5, "scope": "1"})
        assert r.status_code == 200, r.text
        d = r.json()
        created["em"].append(d["id"])
        assert d["scope"] == 1 and d["factor"] == 2.5 and d["t_co2e"] == 0.25
        assert d["label"] == "TEST_Biogas burner"
        rows = owner.get(f"{BASE_URL}/api/gov/emissions").json()["rows"]
        assert any(x["id"] == d["id"] for x in rows)

    def test_custom_scope2(self, owner, created):
        r = owner.post(f"{BASE_URL}/api/gov/emissions", json={"activity": "TEST_Other power", "quantity": 10, "period": "2026-12", "factor_override": 1, "scope": "2"})
        assert r.status_code == 200, r.text
        created["em"].append(r.json()["id"])
        assert r.json()["scope"] == 2

    def test_custom_without_factor_400(self, owner):
        r = owner.post(f"{BASE_URL}/api/gov/emissions", json={"activity": "TEST_NoFactor", "quantity": 10, "period": "2026-12"})
        assert r.status_code == 400
        assert "Factor" in r.json()["detail"]

    def test_custom_scope3_400(self, owner):
        r = owner.post(f"{BASE_URL}/api/gov/emissions", json={"activity": "TEST_S3", "quantity": 10, "period": "2026-12", "factor_override": 1, "scope": "3"})
        assert r.status_code == 400


# ---- Worker visitor delete + by_month chart ----
class TestVisitors:
    def test_worker_signs_in_and_deletes(self, worker, owner, created):
        r = worker.post(f"{BASE_URL}/api/gov/visitors/sign-in", json={"name": "TEST_Visitor W", "company": "TEST Co", "host_name": "Host", "site_name": "Main", "phone": "0400000000", "induction_ack": True})
        assert r.status_code == 200, r.text
        vid = r.json()["id"]
        created["vis"].append(vid)
        assert r.json()["created_by_id"]
        assert r.json()["created_at"]
        d = worker.post(f"{BASE_URL}/api/explore/visitors/{vid}/delete")
        assert d.status_code == 200, d.text
        assert d.json()["state"] == "deleted"

    def test_worker_cannot_delete_other_visitor(self, worker, owner, created):
        r = owner.post(f"{BASE_URL}/api/gov/visitors/sign-in", json={"name": "TEST_Visitor O", "company": "TEST Co", "host_name": "Host", "site_name": "Main", "phone": "0400000000", "induction_ack": True})
        assert r.status_code == 200
        vid = r.json()["id"]
        created["vis"].append(vid)
        d = worker.post(f"{BASE_URL}/api/explore/visitors/{vid}/delete")
        assert d.status_code == 403

    def test_deleted_visitor_hidden_from_visitor_list(self, owner, created):
        vid = created["vis"][0]
        rows = owner.get(f"{BASE_URL}/api/gov/visitors").json()
        ids = [x["id"] for x in rows["rows"]]
        on_site = [x["id"] for x in rows["on_site"]]
        assert vid not in on_site, "Soft-deleted visitor still in on_site evacuation list"
        assert vid not in ids, "Soft-deleted visitor still in /gov/visitors rows"

    def test_by_month_chart_not_not_set(self, owner):
        r = owner.get(f"{BASE_URL}/api/explore/visitors")
        assert r.status_code == 200, r.text
        bm = r.json()["charts"]["by_month"]
        labels = [str(x.get("label") or x.get("key") or x.get("_id")) for x in bm]
        print("by_month", bm)
        assert bm and not all(lbl.lower() in ("not set", "none") for lbl in labels)


# ---- Document library list fields ----
class TestDocs:
    def test_docs_list_has_fields(self, owner):
        r = owner.get(f"{BASE_URL}/api/docs")
        assert r.status_code == 200
        data = r.json()
        rows = data if isinstance(data, list) else (data.get("rows") or data.get("docs") or data.get("items") or [])
        if not rows:
            pytest.skip("no docs")
        for k in ("title", "site", "prepared_by"):
            assert k in rows[0], f"{k} missing in docs list row"
