# Iter80: Risk library lists (hazard/control/task/activity) CRUD + soft delete, risk->library sync, nav entries, observations Other type
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


def _login(email, pw="Demo@1234"):
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code}")
    s.headers.update({"Authorization": f"Bearer {r.json()['token']}"})
    return s


@pytest.fixture(scope="module")
def owner():
    return _login("owner@safetradie.demo")


@pytest.fixture(scope="module")
def created():
    return {"lib": [], "risk": [], "obs": []}


@pytest.fixture(scope="module", autouse=True)
def cleanup(created, owner):
    yield
    for kind, iid in created["lib"]:
        owner.delete(f"{API}/library/{kind}/{iid}")
    for rid in created["risk"]:
        owner.delete(f"{API}/risks/{rid}")
    for oid in created["obs"]:
        owner.post(f"{API}/explore/observations/{oid}/delete", json={})


@pytest.mark.parametrize("kind,extra", [
    ("hazard", {"category": "Biological"}),
    ("control", {"hierarchy_level": "engineering", "effectiveness": "high"}),
    ("activity", {}),
    ("task", {}),
])
def test_library_crud_and_soft_delete(owner, created, kind, extra):
    body = {"name": f"TEST_{kind}_{uuid.uuid4().hex[:6]}", "description": "TEST desc", **extra}
    if kind == "activity":
        procs = owner.get(f"{API}/library/process").json()
        assert procs, "no processes"
        body.update(parent_process_id=procs[0]["id"], parent_process_name=procs[0]["name"])
    if kind == "task":
        acts = owner.get(f"{API}/library/activity").json()
        body.update(parent_activity_id=acts[0]["id"], parent_activity_name=acts[0]["name"])
    r = owner.post(f"{API}/library/{kind}", json=body)
    assert r.status_code == 200, r.text
    item = r.json()
    created["lib"].append((kind, item["id"]))
    assert item["name"] == body["name"]
    for k, v in extra.items():
        assert item[k] == v
    rows = owner.get(f"{API}/library/{kind}").json()
    assert any(x["id"] == item["id"] for x in rows)
    # edit
    r = owner.patch(f"{API}/library/{kind}/{item['id']}", json={"description": "TEST edited"})
    assert r.status_code == 200 and r.json()["description"] == "TEST edited"
    # delete -> must disappear from list
    r = owner.delete(f"{API}/library/{kind}/{item['id']}")
    assert r.status_code == 200
    rows = owner.get(f"{API}/library/{kind}").json()
    assert not any(x["id"] == item["id"] for x in rows), "deleted item still returned by GET /library/{kind}"


def test_library_create_requires_name(owner):
    r = owner.post(f"{API}/library/hazard", json={"name": ""})
    assert r.status_code == 400


def test_library_unknown_kind(owner):
    assert owner.get(f"{API}/library/bogus").status_code == 400


def test_risk_save_syncs_library(owner, created):
    tag = uuid.uuid4().hex[:6]
    hz, ct = f"TEST_hazard_{tag}", f"TEST_control_{tag}"
    procs = owner.get(f"{API}/library/process").json()
    acts = owner.get(f"{API}/library/activity").json()
    payload = {"title": f"TEST_risk_{tag}", "status": "active", "process_id": procs[0]["id"], "process_name": procs[0]["name"],
               "activity_id": acts[0]["id"], "activity_name": acts[0]["name"], "task_ids": ["x"], "primary_hazard": hz,
               "toocs_mechanism": "Biological", "toocs_agency": "Other", "hazard_description": "TEST hz", "description": "TEST",
               "risk_owner": "me", "source": "other", "inherent_likelihood": 3, "inherent_consequence": 3,
               "controls": [{"name": ct, "hierarchy_level": "engineering", "effectiveness": "high"}],
               "residual_likelihood": 2, "residual_consequence": 2, "residual_acceptable": "yes", "review_frequency": "quarterly", "notify_days_before": 14}
    r = owner.post(f"{API}/risks", json=payload)
    assert r.status_code == 200, r.text
    created["risk"].append(r.json()["risk_id"])
    hazards = owner.get(f"{API}/library/hazard").json()
    h = next((x for x in hazards if x["name"] == hz), None)
    assert h and h["source"] == "risk"
    created["lib"].append(("hazard", h["id"]))
    controls = owner.get(f"{API}/library/control").json()
    c = next((x for x in controls if x["name"] == ct), None)
    assert c and c["source"] == "risk" and c["hierarchy_level"] == "engineering"
    created["lib"].append(("control", c["id"]))
    hu = owner.get(f"{API}/library/hazard/usage").json()
    assert hu.get(hz.lower(), 0) >= 1
    cu = owner.get(f"{API}/library/control/usage").json()
    assert cu.get(ct.lower(), 0) >= 1
    # save again -> no duplicate
    owner.patch(f"{API}/risks/{created['risk'][-1]}", json={"description": "TEST2"})
    hazards = owner.get(f"{API}/library/hazard").json()
    assert sum(1 for x in hazards if x["name"] == hz) == 1


def test_capabilities_nav_order(owner):
    import sys
    sys.path.insert(0, "/app/backend")
    src = open("/app/backend/routes/capabilities.py").read()
    keys = ["\"risk_register\"", "\"risk_hazards\"", "\"risk_controls\"", "\"risk_tasks\"", "\"risk_activities\""]
    pos = [src.find('M(' + k) for k in keys]
    assert all(p > 0 for p in pos) and pos == sorted(pos)


def test_explore_risk_registers(owner):
    r = owner.get(f"{API}/explore/risk_hazards")
    assert r.status_code == 200, r.text


# Observations: Other type requires text; no type blocked
def test_obs_type_validation(owner, created):
    r = owner.post(f"{API}/observations", json={"what": "TEST obs"})
    assert r.status_code == 400
    r = owner.post(f"{API}/observations", json={"obs_type": "other", "what": "TEST obs"})
    assert r.status_code == 400
    r = owner.post(f"{API}/observations", json={"obs_type": "other", "obs_type_other": "TEST_Housekeeping", "what": "TEST_obs other"})
    assert r.status_code == 200, r.text
    d = r.json()
    oid = d.get("observation_id") or d.get("observation", {}).get("observation_id")
    created["obs"].append(oid)
    lst = owner.get(f"{API}/observations").json()["observations"]
    o = next(x for x in lst if x["observation_id"] == oid)
    assert o["obs_type"] == "other" and o["obs_type_other"] == "TEST_Housekeeping"


# Picking a seeded library control on a risk must not create a duplicate "From a risk" control
def test_seeded_control_not_duplicated(owner, created):
    ctrls = owner.get(f"{API}/library/control").json()
    seed = next((c for c in ctrls if c.get("source") != "risk" and not c.get("account_id")), None)
    if not seed:
        pytest.skip("no seeded control without account_id")
    r = owner.post(f"{API}/risks", json={"title": "TEST_dupcheck", "status": "draft", "controls": [{"name": seed["name"], "library_id": seed["id"]}]})
    assert r.status_code == 200
    created["risk"].append(r.json()["risk_id"])
    after = [c for c in owner.get(f"{API}/library/control").json() if c["name"].lower() == seed["name"].lower()]
    for c in after:
        if c.get("source_risk_id") == r.json()["risk_id"]:
            created["lib"].append(("control", c["id"]))
    assert len(after) == 1
