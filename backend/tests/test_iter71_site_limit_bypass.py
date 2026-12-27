# Iteration 71: Essential single-site limit must hold when an archived site is restored (undo / PATCH status)
import os
import requests
from test_iter71_plans_ops_tools import H, ESS, API, site_payload, OWNER


def test_essential_restore_bypass():
    h = H(ESS)
    allsites = requests.get(f"{API}/sites", headers=h, params={"active_only": False}).json()
    archived = [s for s in allsites if s.get("status") == "archived"]
    active = [s for s in allsites if s.get("status") != "archived"]
    made = []
    if not active:
        r = requests.post(f"{API}/sites", headers=h, json=site_payload("TEST_Ess_Active"))
        assert r.status_code == 200, r.text
        made.append(r.json()["site_id"])
    assert archived, "need an archived site"
    results = {}
    try:
        u = requests.post(f"{API}/records/site/{archived[0]['site_id']}/undo", headers=h)
        results["undo"] = u.status_code
        if len(archived) > 1:
            p = requests.patch(f"{API}/sites/{archived[1]['site_id']}", headers=h, json={"status": "active"})
            results["patch"] = p.status_code
        n_active = len(requests.get(f"{API}/sites", headers=h).json())
        print("results", results, "active sites now", n_active)
        assert n_active <= 1, f"Essential now has {n_active} active sites via restore ({results})"
    finally:
        for s in requests.get(f"{API}/sites", headers=h).json():
            if s["name"].startswith("TEST_"):
                requests.delete(f"{API}/sites/{s['site_id']}", headers=h)


def test_site_archive_has_undo_header():
    h = H(ESS)
    r = requests.post(f"{API}/sites", headers=h, json=site_payload("TEST_Ess_UndoHdr"))
    if r.status_code != 200:
        print("create", r.status_code, r.text[:200])
    sid = r.json()["site_id"]
    d = requests.delete(f"{API}/sites/{sid}", headers=h)
    print("headers", d.headers.get("X-SB-Confirm"), d.headers.get("X-SB-Undo"))
    assert d.headers.get("X-SB-Undo"), "DELETE /api/sites/{id} (archive on Sites page) has no X-SB-Undo -> no Undo toast"


def test_non_owner_cannot_change_plan():
    from test_iter71_plans_ops_tools import WORKER
    r = requests.put(f"{API}/plan", headers=H(*WORKER), json={"plan": "essential"})
    assert r.status_code == 403
