# Iter70: Location profile overview endpoint + X-SB-Confirm confirmation header middleware
import os
import sys
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")

sys.path.insert(0, "/app/backend")


@pytest.fixture(scope="module")
def s():
    ses = requests.Session()
    r = ses.post(f"{BASE_URL}/api/auth/login", json={"email": "owner@safetradie.demo", "password": "Demo@1234"})
    if r.status_code != 200:
        pytest.skip("login failed")
    tok = r.json().get("token") or r.json().get("access_token")
    if tok:
        ses.headers["Authorization"] = f"Bearer {tok}"
    ses.login_headers = r.headers
    return ses


@pytest.fixture(scope="module")
def sites(s):
    r = s.get(f"{BASE_URL}/api/sites")
    assert r.status_code == 200
    d = r.json()
    return d if isinstance(d, list) else d.get("sites", d.get("items", []))


# Login must not carry a confirmation
def test_login_no_confirm_header(s):
    assert "x-sb-confirm" not in {k.lower() for k in s.login_headers.keys()}


# Site overview
def test_site_overview_shape(s, sites):
    assert sites, "no sites seeded"
    sid = sites[0]["site_id"]
    r = s.get(f"{BASE_URL}/api/sites/{sid}/overview")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["site"]["site_id"] == sid
    for k in ("incidents", "inspections", "workers", "documents"):
        assert isinstance(d[k], list)
        assert d["counts"][k] == len(d[k])
    assert "_id" not in d["site"]
    assert "x-sb-confirm" not in {k.lower() for k in r.headers.keys()}


def test_site_overview_404(s):
    r = s.get(f"{BASE_URL}/api/sites/site_doesnotexist999/overview")
    assert r.status_code == 404


def test_site_overview_unauth():
    r = requests.get(f"{BASE_URL}/api/sites/anything/overview")
    assert r.status_code in (401, 403)


def test_site_overview_other_account(sites):
    # worker.test belongs to another account? Ensure no leakage for a fresh TEST user
    ses = requests.Session()
    r = ses.post(f"{BASE_URL}/api/auth/login", json={"email": "worker.test@example.com", "password": "Demo@1234"})
    if r.status_code != 200:
        pytest.skip("second user login failed")
    tok = r.json().get("token") or r.json().get("access_token")
    if tok:
        ses.headers["Authorization"] = f"Bearer {tok}"
    me = ses.get(f"{BASE_URL}/api/auth/me").json()
    acct = me.get("account_id") or me.get("user_id")
    if acct == "user_65427c7a8cd2":
        pytest.skip("same account")
    r = ses.get(f"{BASE_URL}/api/sites/{sites[0]['site_id']}/overview")
    assert r.status_code in (403, 404)


SITE = {"name": "TEST_Iter70 Site", "address": "1 Test St", "state": "NSW", "site_type": "Workshop", "site_contact_name": "TEST Contact", "site_contact_phone": "0400000000", "site_contact_email": "test_iter70@example.com", "details": {"principal_contractor": "TEST PC", "start_date": "2026-12-01", "high_risk_work": "No", "assembly_point": "Front gate", "first_aid_location": "Office"}}


# Confirm header via real CRUD on sites (TEST_ site)
def test_site_create_update_delete_headers(s):
    r = s.post(f"{BASE_URL}/api/sites", json=SITE)
    assert r.status_code in (200, 201), r.text
    print("POST", r.headers.get("X-SB-Confirm"))
    assert r.headers.get("X-SB-Confirm") == "Site added"
    sid = r.json().get("site_id") or r.json().get("site", {}).get("site_id")
    assert sid
    r2 = s.put(f"{BASE_URL}/api/sites/{sid}", json={**SITE, "name": "TEST_Iter70 Site edited"})
    print("PUT", r2.status_code, r2.headers.get("X-SB-Confirm"))
    if r2.status_code == 405:
        r2 = s.patch(f"{BASE_URL}/api/sites/{sid}", json={"name": "TEST_Iter70 Site edited"})
    assert r2.status_code == 200
    assert r2.headers.get("X-SB-Confirm") == "Site updated"
    ov = s.get(f"{BASE_URL}/api/sites/{sid}/overview")
    assert ov.status_code == 200 and ov.json()["site"]["name"] == "TEST_Iter70 Site edited"
    r3 = s.delete(f"{BASE_URL}/api/sites/{sid}")
    print("DELETE", r3.status_code, r3.headers.get("X-SB-Confirm"))
    assert r3.status_code in (200, 204)
    assert r3.headers.get("X-SB-Confirm") == "Site deleted"
    # DELETE only archives; hard-remove the TEST_ site we created, by id
    from pymongo import MongoClient
    from dotenv import dotenv_values
    env = dotenv_values("/app/backend/.env")
    MongoClient(env["MONGO_URL"])[env["DB_NAME"]].sites.delete_one({"site_id": sid, "name": {"$regex": "^TEST_Iter70"}})


def test_cors_exposes_header(s):
    r = requests.options(f"{BASE_URL}/api/sites", headers={"Origin": BASE_URL, "Access-Control-Request-Method": "POST"})
    g = requests.get(f"{BASE_URL}/api/health", headers={"Origin": BASE_URL})
    exp = (g.headers.get("access-control-expose-headers") or "").lower()
    print("expose:", exp, r.status_code)
    assert "x-sb-confirm" in exp


# Unit tests of the phrase builder
@pytest.mark.parametrize("m,p,exp", [
    ("POST", "/api/risks", "Risk added"),
    ("PUT", "/api/workers/wrk_abc123def456", "Worker updated"),
    ("DELETE", "/api/sites/site_abc123def456", "Site deleted"),
    ("POST", "/api/auth/login", None),
    ("POST", "/api/ai/generate", None),
    ("POST", "/api/search", None),
    ("GET", "/api/sites", None),
])
def test_confirmation_phrases(m, p, exp):
    from confirm_middleware import confirmation
    assert confirmation(m, p) == exp
