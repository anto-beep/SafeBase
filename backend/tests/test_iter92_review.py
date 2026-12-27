"""Iter92 backend review tests:
- Investigator assignment (PUT /api/incident-workflow/{id}/investigator, 403 worker, 400 non-business, inbox notify)
- Risk review approval reminders endpoint (owner 200, worker 403)
- Review comparison endpoint shape + direction
- Risk review DELETE soft delete + history
"""
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://whs-evidence-hub--60ojzmiv.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

OWNER = {"email": "owner@safetradie.demo", "password": "Demo@1234"}
WORKER = {"email": "worker@safetradie.demo", "password": "Demo@1234"}


def _login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, f"login failed {r.status_code} {r.text}"
    data = r.json()
    return data.get("access_token") or data["token"]


@pytest.fixture(scope="module")
def owner_token():
    return _login(**OWNER)


@pytest.fixture(scope="module")
def worker_token():
    return _login(**WORKER)


def _h(t):
    return {"Authorization": f"Bearer {t}"}


# ---------- Investigator assignment ----------

@pytest.fixture(scope="module")
def incident_id(owner_token):
    r = requests.get(f"{API}/incident-workflow", headers=_h(owner_token), timeout=20)
    if r.status_code != 200:
        # fallback: try /incidents list and use any id
        r2 = requests.get(f"{API}/incidents", headers=_h(owner_token), timeout=20)
        if r2.status_code == 200 and r2.json():
            return r2.json()[0]["incident_id"]
        pytest.skip(f"no incidents available {r.status_code}")
    rows = r.json() if isinstance(r.json(), list) else r.json().get("items", [])
    assert rows, "no incidents to test with"
    return rows[0]["incident_id"]


@pytest.fixture(scope="module")
def worker_user_id():
    return "user_demoworker01"


def test_investigator_worker_forbidden(worker_token, incident_id, worker_user_id):
    r = requests.put(f"{API}/incident-workflow/{incident_id}/investigator",
                     json={"investigator": {"user_id": worker_user_id}}, headers=_h(worker_token), timeout=20)
    # Worker can't assign; may also be 404 if worker can't view the incident
    assert r.status_code in (403, 404), f"expected 403/404 got {r.status_code} {r.text}"


def test_investigator_requires_user_id(owner_token, incident_id):
    r = requests.put(f"{API}/incident-workflow/{incident_id}/investigator",
                     json={"investigator": {}}, headers=_h(owner_token), timeout=20)
    assert r.status_code == 400


def test_investigator_rejects_outside_business(owner_token, incident_id):
    r = requests.put(f"{API}/incident-workflow/{incident_id}/investigator",
                     json={"investigator": {"user_id": "user_does_not_exist_xx"}}, headers=_h(owner_token), timeout=20)
    assert r.status_code == 400


def test_investigator_assign_ok_and_inbox(owner_token, worker_token, incident_id, worker_user_id):
    r = requests.put(f"{API}/incident-workflow/{incident_id}/investigator",
                     json={"investigator": {"user_id": worker_user_id}}, headers=_h(owner_token), timeout=20)
    assert r.status_code == 200, f"{r.status_code} {r.text}"
    data = r.json()["investigator"]
    assert data["user_id"] == worker_user_id
    assert data.get("display_name")
    # Worker inbox should include an incident_investigation entry
    time.sleep(0.5)
    ib = requests.get(f"{API}/me/inbox", headers=_h(worker_token), timeout=20)
    assert ib.status_code == 200
    items = ib.json() if isinstance(ib.json(), list) else ib.json().get("items", [])
    kinds = [i.get("type") or i.get("kind") for i in items]
    assert any("incident_investigation" == k for k in kinds), f"no incident_investigation entry in {kinds[:10]}"


# ---------- Risk review approval reminders ----------

def test_run_approval_reminders_owner_ok(owner_token):
    r = requests.post(f"{API}/risk-reviews/run-approval-reminders", headers=_h(owner_token), timeout=30)
    assert r.status_code == 200, f"{r.status_code} {r.text}"
    data = r.json()
    assert "sent" in data
    assert isinstance(data["sent"], int)


def test_run_approval_reminders_worker_forbidden(worker_token):
    r = requests.post(f"{API}/risk-reviews/run-approval-reminders", headers=_h(worker_token), timeout=30)
    assert r.status_code == 403


# ---------- Review comparison ----------

@pytest.fixture(scope="module")
def created_review_ids():
    return []


def _find_or_create_risk(token):
    r = requests.get(f"{API}/risks", headers=_h(token), timeout=20)
    assert r.status_code == 200
    rows = r.json() if isinstance(r.json(), list) else r.json().get("items", [])
    if rows:
        return rows[0]["risk_id"]
    pytest.skip("no risks to attach reviews to")


def test_comparison_endpoint_shape(owner_token, created_review_ids):
    risk_id = _find_or_create_risk(owner_token)
    payload = {
        "risk_id": risk_id,
        "title": f"TEST_iter92_cmp_{uuid.uuid4().hex[:6]}",
        "updated_likelihood": 2,
        "updated_consequence": 3,
    }
    cr = requests.post(f"{API}/risk-reviews", json=payload, headers=_h(owner_token), timeout=20)
    assert cr.status_code in (200, 201), f"{cr.status_code} {cr.text}"
    rev = cr.json()
    rid = rev.get("review_id") or rev.get("id")
    assert rid
    created_review_ids.append(rid)

    cmp_r = requests.get(f"{API}/risk-reviews/{rid}/comparison", headers=_h(owner_token), timeout=20)
    assert cmp_r.status_code == 200, f"{cmp_r.status_code} {cmp_r.text}"
    data = cmp_r.json()
    for key in ("before", "after", "change", "direction"):
        assert key in data, f"missing key {key} in {data}"
    for sub in ("before", "after"):
        for sk in ("likelihood", "consequence", "score", "level", "source", "label"):
            assert sk in data[sub], f"missing {sub}.{sk}"
    # after should be 2*3=6
    assert data["after"]["likelihood"] == 2
    assert data["after"]["consequence"] == 3
    assert data["after"]["score"] == 6
    assert data["direction"] in (None, "up", "down", "same")


# ---------- Risk review DELETE ----------

def test_delete_review_owner_soft_delete(owner_token, created_review_ids):
    # Create a throwaway review
    risk_id = _find_or_create_risk(owner_token)
    cr = requests.post(f"{API}/risk-reviews", json={"risk_id": risk_id, "title": f"TEST_iter92_del_{uuid.uuid4().hex[:6]}"},
                       headers=_h(owner_token), timeout=20)
    assert cr.status_code in (200, 201)
    rid = cr.json().get("review_id")
    assert rid
    # Don't track in created_review_ids - we are deleting here

    d = requests.delete(f"{API}/risk-reviews/{rid}", headers=_h(owner_token), timeout=20)
    assert d.status_code == 200, f"{d.status_code} {d.text}"
    assert d.json().get("deleted") is True

    # Subsequent GET should 404 (soft deleted)
    g = requests.get(f"{API}/risk-reviews/{rid}", headers=_h(owner_token), timeout=20)
    assert g.status_code == 404


def test_delete_review_worker_forbidden(worker_token, owner_token):
    # Owner creates a draft review
    risk_id = _find_or_create_risk(owner_token)
    cr = requests.post(f"{API}/risk-reviews", json={"risk_id": risk_id, "title": f"TEST_iter92_wdel_{uuid.uuid4().hex[:6]}"},
                       headers=_h(owner_token), timeout=20)
    assert cr.status_code in (200, 201)
    rid = cr.json().get("review_id")
    assert rid

    # Worker attempts delete
    d = requests.delete(f"{API}/risk-reviews/{rid}", headers=_h(worker_token), timeout=20)
    assert d.status_code in (403, 404), f"expected 403/404 got {d.status_code}"

    # Clean up as owner
    requests.delete(f"{API}/risk-reviews/{rid}", headers=_h(owner_token), timeout=20)


# ---------- Cleanup ----------

@pytest.fixture(scope="module", autouse=True)
def _cleanup(created_review_ids):
    yield
    try:
        tok = _login(**OWNER)
    except Exception:
        return
    for rid in created_review_ids:
        try:
            requests.delete(f"{API}/risk-reviews/{rid}", headers=_h(tok), timeout=10)
        except Exception:
            pass
