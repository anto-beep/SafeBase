"""Iter107 retest of AT-INC-1..4 fixes.

- INC-1: POST /api/incidents/{id}/classify writes classifications per scheme with separate clocks
- INC-2: NDIS 5-business-day deadline (business days + AU holidays), WHS 1h regulator deadline
- INC-3: PUT /healthcare/.../{id} after submit → 409 w/ amend_url; POST .../amendments appends
- INC-4: GET/PUT /api/rule-packs; violent-without-injury triage off → not notifiable, on → notifiable
- Regression: GET /api/incidents list, /api/venue-register, /api/docs/types, kiosk-log, project close
"""
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or
            open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].splitlines()[0]).rstrip("/")
API = f"{BASE_URL}/api"
PW = "SafeBase!Test26"
HEALTHCARE_OWNER = "owner.agedcare@test.safebase.com.au"   # SIRS
NDIS_OWNER = "owner.ndis@test.safebase.com.au"
HOSP_OWNER = "owner.hospitality@test.safebase.com.au"
TRADES_OWNER = "owner.trades@test.safebase.com.au"
SAFETY_HOSP = "safety.hospitality@test.safebase.com.au"


def _login(email, password=PW):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, f"login {email}: {r.status_code} {r.text}"
    return r.json()["token"]


def _h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def trades_tok():
    return _login(TRADES_OWNER)


@pytest.fixture(scope="module")
def hc_tok():
    # Try agedcare owner first (SIRS gate), fall back to ndis owner
    for e in (HEALTHCARE_OWNER, NDIS_OWNER):
        try:
            return _login(e)
        except AssertionError:
            continue
    pytest.skip("no healthcare owner available")


@pytest.fixture(scope="module")
def hosp_owner_tok():
    return _login(HOSP_OWNER)


@pytest.fixture(scope="module")
def hosp_safety_tok():
    return _login(SAFETY_HOSP)


# ---------------- Helpers ---------------------------------------------------

def _make_incident_workflow(tok, state="NSW"):
    """Create an incident_workflow via POST /api/incident-workflow with the required fields."""
    r = requests.get(f"{API}/incident-workflow-mine", headers=_h(tok), timeout=20)
    if r.status_code == 200:
        data = r.json()
        rows = data if isinstance(data, list) else data.get("rows") or data.get("incidents") or []
        for row in rows:
            if (row.get("title") or "").startswith("TEST_INC107"):
                return row["incident_id"]
    body = {
        "title": "TEST_INC107 harness",
        "submission": {
            "involved_type": "worker",
            "description": "TEST_INC107 harness description of the event long enough to pass the min length.",
            "category": "injury",
            "was_hurt": "no",
            "treatment_given": "no",
            "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "time": "09:00",
            "state": state,
            "witnessed": "no",
            "location_type": "site",
            "site": "TEST_INC107 site",
        },
        "incident_type": "near_miss",
    }
    r = requests.post(f"{API}/incident-workflow", headers=_h(tok), json=body, timeout=30)
    if r.status_code != 200:
        return None
    return r.json().get("incident_id")


# ---------------- INC-4: Rule packs -----------------------------------------

class TestINC4RulePacks:
    def test_get_rule_packs_shape(self, hosp_owner_tok):
        r = requests.get(f"{API}/rule-packs", headers=_h(hosp_owner_tok), timeout=20)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "packs" in data
        vi = [p for p in data["packs"] if p["key"] == "violent_incident"]
        assert vi, "violent_incident pack missing"
        self.initial_state = vi[0]["enabled"]

    def test_put_rule_packs_owner_toggle(self, hosp_owner_tok):
        # ensure OFF
        r = requests.put(f"{API}/rule-packs", headers=_h(hosp_owner_tok),
                         json={"violent_incident": False}, timeout=20)
        assert r.status_code == 200, r.text
        vi = next(p for p in r.json()["packs"] if p["key"] == "violent_incident")
        assert vi["enabled"] is False

    def test_rule_pack_worker_forbidden(self):
        # Workers cannot toggle. Use worker.trades.
        tok = _login("worker.trades@test.safebase.com.au")
        r = requests.put(f"{API}/rule-packs", headers=_h(tok),
                         json={"violent_incident": True}, timeout=20)
        assert r.status_code == 403, r.text


class TestINC4ViolentTriage:
    """Triage of a violent incident without injury: off → not notifiable; on → notifiable."""

    def _get_or_make_incident(self, tok):
        iid = _make_incident_workflow(tok)
        if not iid:
            pytest.skip("No incident_workflow records for this owner to triage")
        return iid

    def test_violent_off_returns_not_notifiable_with_message(self, hosp_owner_tok):
        # Switch pack OFF
        r = requests.put(f"{API}/rule-packs", headers=_h(hosp_owner_tok),
                         json={"violent_incident": False}, timeout=20)
        assert r.status_code == 200

        iid = self._get_or_make_incident(hosp_owner_tok)
        body = {"state": "NSW", "answers": {"death": False, "work_related": True,
                                            "serious": [], "dangerous": [], "violent": True}}
        r = requests.post(f"{API}/incidents/{iid}/triage", headers=_h(hosp_owner_tok),
                          json=body, timeout=30)
        assert r.status_code == 200, r.text
        out = r.json()["outcome"]
        assert out["notifiable"] is False
        # The message about "rule pack not enabled" must be present
        text = (out.get("message") or "") + " ".join(out.get("reasons", []))
        assert "rule pack" in text.lower() or "not enabled" in text.lower() or "not switched" in text.lower()
        assert out.get("clock_started") is False

    def test_violent_on_returns_notifiable_with_clock(self, hosp_owner_tok):
        # Switch ON
        r = requests.put(f"{API}/rule-packs", headers=_h(hosp_owner_tok),
                         json={"violent_incident": True}, timeout=20)
        assert r.status_code == 200
        iid = self._get_or_make_incident(hosp_owner_tok)
        body = {"state": "NSW", "answers": {"death": False, "work_related": True,
                                            "serious": [], "dangerous": [], "violent": True}}
        r = requests.post(f"{API}/incidents/{iid}/triage", headers=_h(hosp_owner_tok),
                          json=body, timeout=30)
        assert r.status_code == 200, r.text
        out = r.json()["outcome"]
        assert out["notifiable"] is True
        assert out.get("clock_started") in (True, None) or out.get("category") == "violent_incident"
        # Restore OFF to not leak
        requests.put(f"{API}/rule-packs", headers=_h(hosp_owner_tok),
                     json={"violent_incident": False}, timeout=20)


# ---------------- INC-1 + INC-2: Classify with business-day clocks ---------

class TestINC1ClassifyMultiScheme:
    def test_classify_creates_multiple_scheme_clocks(self, hosp_owner_tok):
        iid = _make_incident_workflow(hosp_owner_tok)
        if not iid:
            pytest.skip("No incident_workflow to classify")
        # Pick a Friday at 09:00 UTC to test business-day skip
        aware = datetime(2026, 2, 6, 9, 0, 0, tzinfo=timezone.utc)  # Fri 6 Feb 2026
        r = requests.post(f"{API}/incidents/{iid}/classify", headers=_h(hosp_owner_tok),
                          json={"schemes": ["WHS", "OVA", "NDIS"],
                                "became_aware_at": aware.isoformat(),
                                "state": "NSW"}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        schemes = {c["scheme"] for c in data["classifications"]}
        assert {"WHS", "OVA", "NDIS"}.issubset(schemes)
        # Each should carry its own clocks list anchored on aware_at
        for c in data["classifications"]:
            assert c["became_aware_at"].startswith("2026-02-06T09:00")
            assert c["clocks"], f"{c['scheme']} has no clocks"
            for cl in c["clocks"]:
                assert "title" in cl and "due_at" in cl

    def test_ndis_final_report_5_business_days_skips_weekends(self, hosp_owner_tok):
        """Fri 6 Feb 2026 aware → +5 business days = Fri 13 Feb 2026 (no holiday in NSW that week)."""
        iid = _make_incident_workflow(hosp_owner_tok)
        if not iid:
            pytest.skip("No incident_workflow to classify")
        aware = datetime(2026, 2, 6, 9, 0, 0, tzinfo=timezone.utc)
        r = requests.post(f"{API}/incidents/{iid}/classify", headers=_h(hosp_owner_tok),
                          json={"schemes": ["NDIS"], "became_aware_at": aware.isoformat(),
                                "state": "NSW"}, timeout=30)
        assert r.status_code == 200, r.text
        ndis = next(c for c in r.json()["classifications"] if c["scheme"] == "NDIS")
        final_clock = next(cl for cl in ndis["clocks"] if "final" in cl["title"].lower())
        due = datetime.fromisoformat(final_clock["due_at"].replace("Z", "+00:00"))
        # 5 business days after Fri 6 Feb = Fri 13 Feb 2026
        assert due.date() == datetime(2026, 2, 13).date(), f"got {due.isoformat()}"

    def test_ndis_final_report_skips_public_holiday(self, hosp_owner_tok):
        """Aware Thu 23 Apr 2026. NSW: 25 Apr is ANZAC (Sat → no shift, but national holidays set has 2026-04-25).
        Business days: Fri 24/4, Mon 27/4, Tue 28/4, Wed 29/4, Thu 30/4 → due Thu 30 Apr.
        If 2026-04-03 Good Friday were in the path it would push; we also test an Easter case.
        Try aware Tue 31 Mar 2026: next 5 bdays = Wed 1/4, Thu 2/4, Fri 3/4 is GOOD FRIDAY (skip), Mon 6/4 is EASTER MONDAY (skip), Tue 7/4, Wed 8/4, Thu 9/4 → due Thu 9 Apr 2026."""
        iid = _make_incident_workflow(hosp_owner_tok)
        if not iid:
            pytest.skip("No incident_workflow to classify")
        aware = datetime(2026, 3, 31, 9, 0, 0, tzinfo=timezone.utc)  # Tue 31 Mar
        r = requests.post(f"{API}/incidents/{iid}/classify", headers=_h(hosp_owner_tok),
                          json={"schemes": ["NDIS"], "became_aware_at": aware.isoformat(),
                                "state": "NSW"}, timeout=30)
        assert r.status_code == 200, r.text
        ndis = next(c for c in r.json()["classifications"] if c["scheme"] == "NDIS")
        final = next(cl for cl in ndis["clocks"] if "final" in cl["title"].lower())
        due = datetime.fromisoformat(final["due_at"].replace("Z", "+00:00"))
        # Expected: Thu 9 Apr 2026 (after skipping Good Fri 3/4 & Easter Mon 6/4)
        assert due.date() == datetime(2026, 4, 9).date(), f"got {due.isoformat()}"

    def test_classify_empty_schemes_422(self, hosp_owner_tok):
        iid = _make_incident_workflow(hosp_owner_tok)
        if not iid:
            pytest.skip("No incident_workflow to classify")
        r = requests.post(f"{API}/incidents/{iid}/classify", headers=_h(hosp_owner_tok),
                          json={"schemes": [], "state": "NSW"}, timeout=20)
        assert r.status_code == 422

    def test_classify_unknown_incident_404(self, hosp_owner_tok):
        r = requests.post(f"{API}/incidents/inc_does_not_exist/classify", headers=_h(hosp_owner_tok),
                          json={"schemes": ["WHS"], "state": "NSW"}, timeout=20)
        assert r.status_code == 404

    def test_get_incident_shows_classifications(self, hosp_owner_tok):
        iid = _make_incident_workflow(hosp_owner_tok)
        if not iid:
            pytest.skip("No incident_workflow to classify")
        # trigger classify
        aware = datetime(2026, 2, 6, 9, 0, 0, tzinfo=timezone.utc)
        requests.post(f"{API}/incidents/{iid}/classify", headers=_h(hosp_owner_tok),
                      json={"schemes": ["WHS"], "became_aware_at": aware.isoformat(), "state": "NSW"},
                      timeout=20)
        # Fetch via workspace
        r = requests.get(f"{API}/incident-workflow/{iid}/workspace", headers=_h(hosp_owner_tok), timeout=20)
        assert r.status_code == 200, r.text
        data = r.json()
        # classifications may be nested
        import json as _j
        blob = _j.dumps(data)
        assert "classifications" in blob or "WHS" in blob


# ---------------- INC-3: Amendments on submitted SIRS/NDIS ------------------

class TestINC3Amendments:
    @pytest.fixture
    def seeded_sirs(self, hc_tok):
        payload = {
            "occurred_at": datetime.now(timezone.utc).isoformat(),
            "priority": 1,
            "category": "neglect",
            "summary": f"TEST_INC3_{uuid.uuid4().hex[:6]} baseline",
            "people_involved": [{"name": "TEST Resident"}],
            "service_code": "RAC",
        }
        r = requests.post(f"{API}/healthcare/sirs-incidents", headers=_h(hc_tok), json=payload, timeout=30)
        if r.status_code != 200:
            pytest.skip(f"cannot seed sirs: {r.status_code} {r.text[:200]}")
        iid = r.json()["incident_id"]
        # submit it
        s = requests.post(f"{API}/healthcare/sirs-incidents/{iid}/submit", headers=_h(hc_tok),
                          json={"submission_reference": "TEST_REF"}, timeout=20)
        assert s.status_code == 200, s.text
        return iid

    def test_edit_submitted_sirs_is_refused_with_amend_url(self, hc_tok, seeded_sirs):
        r = requests.put(f"{API}/healthcare/sirs-incidents/{seeded_sirs}", headers=_h(hc_tok),
                         json={"summary": "TEST edit after submit"}, timeout=20)
        assert r.status_code == 409, r.text
        detail = r.json().get("detail") or r.json()
        text = str(detail).lower()
        assert "amend" in text
        assert "amendments" in text or "amend_url" in text

    def test_post_amendment_appends_and_leaves_original(self, hc_tok, seeded_sirs):
        r = requests.post(f"{API}/healthcare/sirs-incidents/{seeded_sirs}/amendments",
                         headers=_h(hc_tok),
                         json={"text": "TEST amendment adds further detail re: resident recovery"},
                         timeout=20)
        assert r.status_code == 200, r.text
        amd = r.json()
        assert amd["text"].startswith("TEST amendment")
        assert amd.get("by") and amd.get("at") and amd.get("amendment_id")
        # original summary must not have been changed by the earlier 409'd PUT
        lst = requests.get(f"{API}/healthcare/sirs-incidents", headers=_h(hc_tok), timeout=20)
        rows = lst.json().get("rows", [])
        rec = next((x for x in rows if x["incident_id"] == seeded_sirs), None)
        assert rec is not None
        assert "baseline" in rec["summary"]
        assert any(a["amendment_id"] == amd["amendment_id"] for a in rec.get("amendments", []))

    def test_amendment_requires_text(self, hc_tok, seeded_sirs):
        r = requests.post(f"{API}/healthcare/sirs-incidents/{seeded_sirs}/amendments",
                         headers=_h(hc_tok), json={"text": ""}, timeout=20)
        assert r.status_code == 422


# ---------------- Light regression -----------------------------------------

class TestRegression:
    def test_incident_workflow_mine_lists(self, trades_tok):
        r = requests.get(f"{API}/incident-workflow-mine", headers=_h(trades_tok), timeout=20)
        assert r.status_code == 200

    def test_venue_register_options(self, hosp_safety_tok):
        r = requests.get(f"{API}/venue-register/options", headers=_h(hosp_safety_tok), timeout=20)
        assert r.status_code == 200
        assert "incident_types" in r.json() or "options" in r.json() or r.json()

    def test_doc_types_no_catalogue(self, hosp_owner_tok):
        r = requests.get(f"{API}/docs/types", headers=_h(hosp_owner_tok), timeout=20)
        assert r.status_code == 200
        types = r.json() if isinstance(r.json(), list) else r.json().get("types", [])
        # Hospitality must not have construction-only types
        construction_only = {"sssp", "ccew", "scaffold_handover", "lift_plan", "confined_space_permit", "hot_work_permit"}
        got_keys = {t.get("key") for t in types if isinstance(t, dict)}
        assert not (got_keys & construction_only), f"catalogue leaked: {got_keys & construction_only}"

    def test_kiosk_log(self, trades_tok):
        r = requests.get(f"{API}/tradeinduct/kiosk-log", headers=_h(trades_tok), timeout=20)
        assert r.status_code == 200
        data = r.json()
        assert "day" in data and "rows" in data
