"""Iter 102 backend coverage:
  - Project document bundle PDF (owner OK, worker 403)
  - Project doc review/approve (mgr review, owner approve, supervisor 403, already-final 422)
  - Approved doc syncs into project pack (worker /packs/mine + /documents/{doc_id})
  - Shift handovers (create/latest/list/seen, worker 403)
  - Confidential incident_workflow restricted_to visibility
  - Owner account-wide visibility (documents, tradeinduct, docs library, workflows summary)
  - Team setup endpoints and bulk invites
"""
import os
import uuid
import requests
from pathlib import Path


def _load_backend_url():
    url = os.environ.get("REACT_APP_BACKEND_URL") or ""
    if not url:
        env_path = Path("/app/frontend/.env")
        if env_path.exists():
            for line in env_path.read_text().splitlines():
                if line.startswith("REACT_APP_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip()
                    break
    assert url, "REACT_APP_BACKEND_URL not set"
    return url.rstrip("/")


BASE_URL = _load_backend_url()
PW = "SafeBase!Test26"
SEG = "trades"
SITE = "site_demo_northbourne"
PACK = "pck_demo_northbourne"
APPROVED_DOC = "aidoc_1c6e7d9633"


def login(role):
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"email": f"{role}.{SEG}@test.safebase.com.au", "password": PW}, timeout=20)
    assert r.status_code == 200, f"login {role} => {r.status_code} {r.text[:200]}"
    return r.json()["token"]


def hdr(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# --- Bundle endpoint -------------------------------------------------------
class TestDocsBundle:
    def test_owner_bundle_pdf(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/projects/{SITE}/documents-bundle", headers=hdr(tok), timeout=60)
        assert r.status_code == 200, f"{r.status_code} {r.text[:200]}"
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert r.content[:4] == b"%PDF"

    def test_worker_bundle_forbidden(self):
        tok = login("worker")
        r = requests.get(f"{BASE_URL}/api/projects/{SITE}/documents-bundle", headers=hdr(tok), timeout=20)
        assert r.status_code == 403


# --- Review & approve ------------------------------------------------------
class TestReviewApprove:
    def test_supervisor_review_ok(self):
        tok = login("supervisor")
        r = requests.get(f"{BASE_URL}/api/projects/{SITE}/documents/{APPROVED_DOC}", headers=hdr(tok), timeout=20)
        assert r.status_code == 200, r.text[:200]
        d = r.json()
        assert d["doc_id"] == APPROVED_DOC
        assert d.get("status") == "final"
        assert "<" in d.get("html", "")

    def test_worker_review_forbidden(self):
        tok = login("worker")
        r = requests.get(f"{BASE_URL}/api/projects/{SITE}/documents/{APPROVED_DOC}", headers=hdr(tok), timeout=20)
        assert r.status_code == 403

    def test_supervisor_cannot_approve(self):
        tok = login("supervisor")
        r = requests.post(f"{BASE_URL}/api/projects/{SITE}/documents/{APPROVED_DOC}/approve",
                          headers=hdr(tok), timeout=20)
        assert r.status_code == 403

    def test_owner_approve_already_final(self):
        tok = login("owner")
        r = requests.post(f"{BASE_URL}/api/projects/{SITE}/documents/{APPROVED_DOC}/approve",
                          headers=hdr(tok), timeout=20)
        assert r.status_code == 422


# --- Approved doc inside pack ---------------------------------------------
class TestPackWithDoc:
    def test_worker_sees_doc_item_in_mine(self):
        tok = login("worker")
        r = requests.get(f"{BASE_URL}/api/packs/mine/list", headers=hdr(tok), timeout=20)
        assert r.status_code == 200
        packs = r.json()
        mine = next((p for p in packs if p.get("pack_id") == PACK), None)
        assert mine, f"worker pack list missing {PACK}: {[p.get('pack_id') for p in packs]}"
        doc_items = [i for i in mine.get("items") or [] if i.get("kind") == "document" and i.get("ref_id") == APPROVED_DOC]
        assert doc_items, f"no document item for {APPROVED_DOC}: {mine.get('items')}"

    def test_worker_fetch_doc_content(self):
        tok = login("worker")
        r = requests.get(f"{BASE_URL}/api/packs/mine/{PACK}/documents/{APPROVED_DOC}", headers=hdr(tok), timeout=20)
        assert r.status_code == 200, r.text[:200]
        d = r.json()
        assert d.get("content") or d.get("html")


# --- Handovers -------------------------------------------------------------
class TestHandovers:
    created_ids = []

    def test_worker_cannot_create(self):
        tok = login("worker")
        r = requests.post(f"{BASE_URL}/api/handovers",
                          headers=hdr(tok), json={"site_id": SITE, "note": "TEST_ worker handover attempt"}, timeout=20)
        assert r.status_code == 403

    def test_worker_cannot_list(self):
        tok = login("worker")
        r = requests.get(f"{BASE_URL}/api/handovers/latest", headers=hdr(tok), timeout=20)
        assert r.status_code == 403

    def test_supervisor_create(self):
        tok = login("supervisor")
        r = requests.post(f"{BASE_URL}/api/handovers",
                          headers=hdr(tok),
                          json={"site_id": SITE, "note": f"TEST_ handover note {uuid.uuid4().hex[:6]} ok",
                                "open_issues": "TEST_ nothing open", "crew_notes": "TEST_ crew of 2"}, timeout=20)
        assert r.status_code == 200, r.text[:200]
        h = r.json()
        assert h["handover_id"].startswith("hnd_")
        assert h["site_id"] == SITE
        TestHandovers.created_ids.append(h["handover_id"])

    def test_owner_sees_latest_and_can_mark_seen(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/handovers/latest", headers=hdr(tok), timeout=20)
        assert r.status_code == 200
        rows = r.json()
        assert any(h.get("site_id") == SITE for h in rows), f"owner should see latest handover: {rows}"
        hid = rows[0]["handover_id"]
        r2 = requests.post(f"{BASE_URL}/api/handovers/{hid}/seen", headers=hdr(tok), timeout=20)
        assert r2.status_code == 200
        r3 = requests.get(f"{BASE_URL}/api/handovers/latest", headers=hdr(tok), timeout=20)
        assert all(h.get("handover_id") != hid for h in r3.json())

    def test_list_for_owner(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/handovers?site_id={SITE}", headers=hdr(tok), timeout=20)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_author_excluded_from_latest(self):
        # The supervisor who just authored should NOT see their own note in /latest
        tok = login("supervisor")
        r = requests.get(f"{BASE_URL}/api/handovers/latest", headers=hdr(tok), timeout=20)
        assert r.status_code == 200
        rows = r.json()
        assert all(h["handover_id"] not in TestHandovers.created_ids for h in rows)


# --- Confidential incidents ------------------------------------------------
class TestConfidentialIncidents:
    """
    Can't safely mutate real records. We test the shape of the endpoints:
    - Owner GET /api/incident-workflow returns a list, items with restricted_to must either
      be absent or include owner's user_id (we don't know ids; so we assert list shape + no 500).
    - Non-existent id returns 404.
    """
    def test_owner_incident_list_200(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/incident-workflow", headers=hdr(tok), timeout=20)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_unknown_incident_404(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/incident-workflow/does_not_exist_xx", headers=hdr(tok), timeout=20)
        assert r.status_code == 404


# --- Owner account-wide reads ---------------------------------------------
class TestOwnerVisibility:
    def test_documents_list(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/documents", headers=hdr(tok), timeout=30)
        assert r.status_code == 200
        assert isinstance(r.json(), (list, dict))

    def test_tradeinduct_programs(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/tradeinduct/programs", headers=hdr(tok), timeout=30)
        assert r.status_code == 200

    def test_docs_library(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/docs", headers=hdr(tok), timeout=30)
        assert r.status_code == 200

    def test_workflows_summary(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/workflows/summary", headers=hdr(tok), timeout=30)
        assert r.status_code == 200


# --- Team setup ------------------------------------------------------------
class TestTeamSetup:
    def test_auth_me_flag_present(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=hdr(tok), timeout=20)
        assert r.status_code == 200
        me = r.json()
        # The field should exist (true or false); existing owner is likely false
        assert "team_setup_pending" in me, f"team_setup_pending missing from /auth/me: keys={list(me.keys())[:20]}"

    def test_team_setup_options(self):
        tok = login("owner")
        r = requests.get(f"{BASE_URL}/api/team-setup", headers=hdr(tok), timeout=20)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        # List of {role, label, summary, permissions, max, remaining}
        assert isinstance(data, (list, dict))
        rows = data if isinstance(data, list) else data.get("roles") or []
        if rows:
            r0 = rows[0]
            for key in ("label", "summary", "permissions", "max", "remaining"):
                assert key in r0, f"team-setup row missing {key}: {r0}"

    def test_worker_cannot_see_team_setup(self):
        tok = login("worker")
        r = requests.get(f"{BASE_URL}/api/team-setup", headers=hdr(tok), timeout=20)
        assert r.status_code in (403, 404)

    def test_bulk_invite_max_enforced(self):
        tok = login("owner")
        setup = requests.get(f"{BASE_URL}/api/team-setup", headers=hdr(tok), timeout=20).json()
        rows = setup if isinstance(setup, list) else setup.get("roles") or []
        # Find a role with a positive cap (max); use policy_group key
        target = next((r for r in rows if (r.get("max") or 0) > 0 and r.get("policy_group")), None)
        if not target:
            import pytest; pytest.skip("No capped role to probe")
        cap = int(target["max"])
        payload_emails = "\n".join(f"TEST_cap_{i}_{uuid.uuid4().hex[:6]}@example.com" for i in range(cap + 5))
        r = requests.post(f"{BASE_URL}/api/people/invites/bulk",
                          headers=hdr(tok),
                          json={"policy_group": target["policy_group"], "emails": payload_emails}, timeout=30)
        assert r.status_code == 422, f"expected 422 over-cap, got {r.status_code}: {r.text[:200]}"

    def test_bulk_invite_list_payload_handled(self):
        """Regression: sending emails as a list must not 500."""
        tok = login("owner")
        r = requests.post(f"{BASE_URL}/api/people/invites/bulk",
                          headers=hdr(tok),
                          json={"policy_group": "worker",
                                "emails": [f"TEST_list_{uuid.uuid4().hex[:6]}@example.com"]}, timeout=30)
        assert r.status_code != 500, f"list payload crashed server: {r.text[:200]}"
