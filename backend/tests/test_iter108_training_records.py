"""Iter108: Training Records API (induction + toolbox), manager vs own scope, filters, tenant isolation."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
PW = "SafeBase!Test26"


def login(email, password=PW):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login {email} -> {r.status_code} {r.text[:200]}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def tokens():
    return {
        "owner_trades": login("owner.trades@test.safebase.com.au"),
        "worker_trades": login("worker.trades@test.safebase.com.au"),
        "owner_hospitality": login("owner.hospitality@test.safebase.com.au"),
        "supervisor_trades": login("supervisor.trades@test.safebase.com.au"),
        "safety_trades": login("safety.trades@test.safebase.com.au"),
    }


def _get(token, params=None):
    r = requests.get(f"{API}/training-records", params=params or {},
                     headers={"Authorization": f"Bearer {token}"}, timeout=30)
    assert r.status_code == 200, f"{r.status_code} {r.text[:200]}"
    return r.json()


def test_owner_trades_team_scope(tokens):
    d = _get(tokens["owner_trades"])
    assert d["scope"] == "team"
    assert set(d["counts"]) == {"induction", "toolbox", "people"}
    assert isinstance(d["rows"], list)
    # counts match
    assert d["counts"]["induction"] == sum(1 for r in d["rows"] if r["kind"] == "induction")
    assert d["counts"]["toolbox"] == sum(1 for r in d["rows"] if r["kind"] == "toolbox")


def test_safety_manager_group_sees_team(tokens):
    d = _get(tokens["safety_trades"])
    assert d["scope"] == "team"


def test_supervisor_group_sees_team(tokens):
    d = _get(tokens["supervisor_trades"])
    assert d["scope"] == "team"


def test_worker_mine_scope(tokens):
    d = _get(tokens["worker_trades"])
    assert d["scope"] == "mine"
    # Each row the worker sees must belong to them (we can only check structure)
    for r in d["rows"]:
        assert r["kind"] in ("induction", "toolbox")


def test_kind_filter_induction(tokens):
    d = _get(tokens["owner_trades"], {"kind": "induction"})
    assert all(r["kind"] == "induction" for r in d["rows"])
    assert d["counts"]["toolbox"] == 0


def test_kind_filter_toolbox(tokens):
    d = _get(tokens["owner_trades"], {"kind": "toolbox"})
    assert all(r["kind"] == "toolbox" for r in d["rows"])
    assert d["counts"]["induction"] == 0


def test_search_filter_empty_match(tokens):
    d = _get(tokens["owner_trades"], {"q": "zzz_no_match_xyz_" + os.urandom(3).hex()})
    assert d["rows"] == []
    assert d["counts"]["induction"] == 0 and d["counts"]["toolbox"] == 0


def test_search_filters_substring(tokens):
    d_all = _get(tokens["owner_trades"])
    if not d_all["rows"]:
        pytest.skip("no training rows to search")
    # Pick a person name substring
    person = next((r["person"] for r in d_all["rows"] if r.get("person")), None)
    if not person:
        pytest.skip("no person name in rows")
    needle = person.split()[0][:3].lower()
    d = _get(tokens["owner_trades"], {"q": needle})
    for r in d["rows"]:
        hay = f"{r.get('person') or ''} {r.get('title') or ''} {r.get('certificate_id') or ''}".lower()
        assert needle in hay


def test_tenant_isolation(tokens):
    trades = _get(tokens["owner_trades"])
    hosp = _get(tokens["owner_hospitality"])
    trades_ids = {r["id"] for r in trades["rows"]}
    hosp_ids = {r["id"] for r in hosp["rows"]}
    overlap = trades_ids & hosp_ids
    assert not overlap, f"Cross-tenant leakage: {overlap}"


def test_row_shape(tokens):
    d = _get(tokens["owner_trades"])
    if not d["rows"]:
        pytest.skip("no rows")
    r = d["rows"][0]
    for k in ("id", "kind", "person", "title", "at", "certificate_id", "score", "expires_at", "source", "current"):
        assert k in r, f"missing key {k} in row"
