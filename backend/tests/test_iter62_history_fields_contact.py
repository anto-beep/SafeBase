# Iter62: record history + undo, field dictionary / site readiness, contact form, honest compliance score, quotes
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
PW = "Demo@1234"


def login(email):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": PW})
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.status_code}")
    tok = r.json().get("token") or r.json().get("access_token")
    if tok:
        s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


@pytest.fixture(scope="module")
def trades():
    return login("trades.demo@safebase.com.au")


# --- Compliance score honesty (healthcare demo has no records)
def test_healthcare_score_null():
    s = login("healthcare.demo@safebase.com.au")
    d = s.get(f"{BASE_URL}/api/compliance/score").json()
    print("healthcare score:", {k: d.get(k) for k in ("score", "has_records")})
    assert d.get("has_records") is False
    assert d.get("score") is None


def test_trades_score_has_records(trades):
    d = trades.get(f"{BASE_URL}/api/compliance/score").json()
    assert d.get("has_records") is True
    assert isinstance(d.get("score"), int)


# --- Workers edit + history + undo
def test_worker_edit_history_undo(trades):
    ws = trades.get(f"{BASE_URL}/api/workers").json()
    ws = ws if isinstance(ws, list) else ws.get("workers", [])
    assert len(ws) == 6, f"expected 6 workers got {len(ws)}"
    w = ws[0]
    wid, orig = w["worker_id"], w.get("phone")
    r = trades.patch(f"{BASE_URL}/api/workers/{wid}", json={"phone": "0400 000 999"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["record"]["phone"] == "0400 000 999"
    hid = body["history"]["history_id"]
    assert "\u2014" not in body["summary"]
    h = trades.get(f"{BASE_URL}/api/history/worker/{wid}").json()["rows"]
    row = next(x for x in h if x["history_id"] == hid)
    assert row["actor_name"] and row["lines"][0]["after"] == "0400 000 999"
    assert row["lines"][0]["before"] == orig
    u = trades.post(f"{BASE_URL}/api/history/{hid}/undo")
    assert u.status_code == 200
    assert u.json()["record"].get("phone") == orig
    u2 = trades.post(f"{BASE_URL}/api/history/{hid}/undo")
    assert u2.status_code == 409


def test_worker_patch_nothing_and_404(trades):
    assert trades.patch(f"{BASE_URL}/api/workers/nope_123", json={"phone": "1"}).status_code == 404
    ws = trades.get(f"{BASE_URL}/api/workers").json()
    ws = ws if isinstance(ws, list) else ws.get("workers", [])
    assert trades.patch(f"{BASE_URL}/api/workers/{ws[0]['worker_id']}", json={"bogus": 1}).status_code == 400


def test_licence_edit_history_undo(trades):
    lics = trades.get(f"{BASE_URL}/api/licences").json()
    assert len(lics) >= 1
    lic = lics[0]
    lid, orig = lic["licence_id"], lic.get("licence_number")
    r = trades.patch(f"{BASE_URL}/api/licences/{lid}", json={"licence_number": "TEST_9999"})
    assert r.status_code == 200, r.text
    hid = r.json()["history"]["history_id"]
    rows = trades.get(f"{BASE_URL}/api/history/credential/{lid}").json()["rows"]
    assert any(x["history_id"] == hid for x in rows)
    u = trades.post(f"{BASE_URL}/api/history/{hid}/undo")
    assert u.status_code == 200 and u.json()["record"]["licence_number"] == orig
    assert trades.post(f"{BASE_URL}/api/history/{hid}/undo").status_code == 409


def test_incident_history_endpoint(trades):
    incs = trades.get(f"{BASE_URL}/api/incidents").json()
    incs = incs if isinstance(incs, list) else incs.get("incidents", [])
    if not incs:
        pytest.skip("no incidents")
    r = trades.get(f"{BASE_URL}/api/history/incident/{incs[0]['incident_id']}")
    assert r.status_code == 200 and "rows" in r.json()
    assert trades.get(f"{BASE_URL}/api/history/bogus/x").status_code == 404


# --- Field dictionary
def test_fields_and_business_profile(trades):
    d = trades.get(f"{BASE_URL}/api/fields").json()
    assert set(["business", "site", "worker"]).issubset(d["levels"].keys())
    assert d["thresholds"]["VIC"] == 350000
    b = trades.get(f"{BASE_URL}/api/business-profile").json()
    assert "blocked_for_documents" in b
    print("business blocked:", [x["label"] for x in b["blocked_for_documents"]])


def test_site_threshold_vic(trades):
    sites = trades.get(f"{BASE_URL}/api/sites-readiness").json()["sites"]
    if not sites:
        pytest.skip("no sites")
    print("sites:", [(s["name"], s["state"], [b["label"] for b in s["blocked_by"]]) for s in sites])
    raw = trades.get(f"{BASE_URL}/api/sites").json()
    raw = raw if isinstance(raw, list) else raw.get("sites", [])
    site = next((x for x in raw if x["site_id"] == sites[0]["site_id"]), {})
    sid = sites[0]["site_id"]
    orig = {k: site.get(k) for k in ("state", "project_value")}
    try:
        r = trades.patch(f"{BASE_URL}/api/sites/{sid}/fields", json={"state": "VIC", "project_value": 300000})
        assert r.status_code == 200 and r.json()["whs_management_plan_required"] is False
        r = trades.patch(f"{BASE_URL}/api/sites/{sid}/fields", json={"state": "VIC", "project_value": 360000})
        assert r.json()["whs_management_plan_required"] is True
    finally:
        trades.patch(f"{BASE_URL}/api/sites/{sid}/fields", json=orig)


def test_workers_completeness(trades):
    r = trades.get(f"{BASE_URL}/api/workers-completeness")
    assert r.status_code == 200 and len(r.json()["workers"]) == 6


# --- Contact
def test_contact_validation_and_success():
    assert requests.post(f"{BASE_URL}/api/contact", json={}).status_code == 400
    r = requests.post(f"{BASE_URL}/api/contact", json={"name": "TEST_Contact", "email": "test@example.com",
                                                         "message": "TEST_ message from iteration 62"})
    assert r.status_code == 200 and r.json()["received"] is True


# --- Signup duplicate email does not crash
def test_signup_duplicate_email():
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": "trades.demo@safebase.com.au",
                                                              "password": "Demo@12345", "name": "TEST_dup"})
    print("dup register:", r.status_code, r.text[:200])
    assert r.status_code in (400, 409, 422)
