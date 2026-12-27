"""
Iter60 — backend tests for:
  (a) D2-D5 industry-specific analytics (16 charts) — auth + cross-industry 403.
  (b) Phase 5 Saved Views / Scheduled Reports / Report History CRUD + run-now.

All accounts use password Demo@1234.
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"

DEMO_PASSWORD = "Demo@1234"
DEMO = {
    "trades": "trades.demo@safebase.com.au",
    "hospitality": "hospitality.demo@safebase.com.au",
    "transport": "transport.demo@safebase.com.au",
    "healthcare": "healthcare.demo@safebase.com.au",
    "retail": "retail.demo@safebase.com.au",
}

# D2-D5 charts → backend chart name (must match analytics.py)
D2_CHARTS = ["temp_monitoring", "fss_coverage", "haccp_completion", "council_readiness"]
D3_CHARTS = ["pretrip_results", "fleet_availability", "cor_radar", "ffd_today"]
D4_CHARTS = ["sirs_dashboard", "ahpra_status", "qi_sparklines", "restrictive_practices"]
D5_CHARTS = ["lone_worker_status", "customer_injury_trends", "multi_store_heatmap", "age_restricted_sales"]

INDUSTRY_CHARTS = {
    "hospitality": D2_CHARTS,
    "transport": D3_CHARTS,
    "healthcare": D4_CHARTS,
    "retail": D5_CHARTS,
}


def _login(email: str) -> str:
    r = requests.post(
        f"{API}/auth/login",
        json={"email": email, "password": DEMO_PASSWORD},
        timeout=20,
    )
    assert r.status_code == 200, f"login failed for {email}: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def tokens():
    out = {}
    for k, v in DEMO.items():
        try:
            out[k] = _login(v)
        except AssertionError as e:
            pytest.skip(f"Could not login demo user {k}: {e}")
    return out


# ────────────── D2-D5 industry-specific analytics ──────────────
@pytest.mark.parametrize(
    "industry,chart",
    [(ind, ch) for ind, charts in INDUSTRY_CHARTS.items() for ch in charts],
)
def test_industry_chart_returns_200(tokens, industry, chart):
    tok = tokens[industry]
    r = requests.get(
        f"{API}/analytics/industry-specific",
        params={"industry": industry, "chart": chart},
        headers={"Authorization": f"Bearer {tok}"},
        timeout=20,
    )
    assert r.status_code == 200, f"{industry}/{chart} → {r.status_code} {r.text[:200]}"
    body = r.json()
    assert isinstance(body, dict), f"{industry}/{chart} not a dict: {body}"
    assert len(body.keys()) > 0, f"{industry}/{chart} empty response"


def test_cross_industry_403_trades_to_healthcare(tokens):
    r = requests.get(
        f"{API}/analytics/industry-specific",
        params={"industry": "healthcare", "chart": "sirs_dashboard"},
        headers={"Authorization": f"Bearer {tokens['trades']}"},
        timeout=20,
    )
    assert r.status_code == 403, f"expected 403, got {r.status_code} {r.text[:200]}"


# ────────────── Phase 5: Saved Views CRUD ──────────────
def test_saved_views_crud(tokens):
    tok = tokens["trades"]
    H = {"Authorization": f"Bearer {tok}"}
    payload = {"name": "TEST_iter60_view", "config": {"period": "fytd", "site_id": "all", "compare_to": "prior_period"}}
    c = requests.post(f"{API}/analytics/saved-views", json=payload, headers=H, timeout=20)
    assert c.status_code in (200, 201), f"create {c.status_code} {c.text[:200]}"
    cb = c.json()
    vid = cb.get("view_id") or cb.get("id")
    assert vid, f"no view_id in create response: {cb}"

    g = requests.get(f"{API}/analytics/saved-views", headers=H, timeout=20)
    assert g.status_code == 200
    rows = g.json()
    assert any((r.get("view_id") or r.get("id")) == vid for r in rows), "created view not listed"

    # NOTE: backend DELETE is currently mounted at the legacy path /reports/saved-views/{id},
    # but the frontend (ReportsPhase5Panel.jsx:60) calls /analytics/saved-views/{id}.
    # We probe the analytics path first to surface that bug, then fall back to legacy.
    d_analytics = requests.delete(f"{API}/analytics/saved-views/{vid}", headers=H, timeout=20)
    if d_analytics.status_code in (200, 204):
        delete_ok = True
    else:
        d_legacy = requests.delete(f"{API}/reports/saved-views/{vid}", headers=H, timeout=20)
        delete_ok = d_legacy.status_code in (200, 204)
        # Report the path mismatch loud and clear:
        assert delete_ok, f"both DELETE paths failed: analytics={d_analytics.status_code}, legacy={d_legacy.status_code}"
        pytest.fail(
            f"FRONTEND/BACKEND PATH MISMATCH: DELETE /analytics/saved-views/{{id}} returned "
            f"{d_analytics.status_code} but legacy /reports/saved-views/{{id}} works. "
            f"Either re-mount the route under /analytics or change frontend to /reports."
        )


# ────────────── Phase 5: Scheduled Reports + run-now + history ──────────────
def test_scheduled_reports_lifecycle_and_history(tokens):
    tok = tokens["trades"]
    H = {"Authorization": f"Bearer {tok}"}
    payload = {
        "name": "TEST_iter60_schedule",
        "recipients": ["owner@safebase.test"],
        "frequency": "weekly",
        "config": {"period": "fytd"},
    }
    c = requests.post(f"{API}/analytics/scheduled-reports", json=payload, headers=H, timeout=20)
    assert c.status_code in (200, 201), f"create {c.status_code} {c.text[:200]}"
    sid = c.json().get("schedule_id") or c.json().get("id")
    assert sid, f"no schedule_id: {c.json()}"

    g = requests.get(f"{API}/analytics/scheduled-reports", headers=H, timeout=20)
    assert g.status_code == 200
    assert any((s.get("schedule_id") or s.get("id")) == sid for s in g.json()), "schedule not listed"

    rn = requests.post(f"{API}/analytics/scheduled-reports/{sid}/run-now", headers=H, timeout=30)
    assert rn.status_code == 200, f"run-now {rn.status_code} {rn.text[:200]}"
    body = rn.json()
    # run-now returns the history row directly. Either email succeeded ('sent') or it was
    # attempted/skipped due to SMTP unavailability (failed:XXX / skipped). All of these
    # constitute "the endpoint executed and wrote a history row".
    assert "history_id" in body or body.get("status") in ("sent", "skipped", "queued", "ok"), (
        f"unexpected run-now shape: {body}"
    )

    hist = requests.get(f"{API}/analytics/report-history", headers=H, timeout=20)
    assert hist.status_code == 200
    rows = hist.json()
    assert isinstance(rows, list), f"history not list: {rows}"
    matching = [r for r in rows if r.get("schedule_id") == sid]
    assert matching, f"no history entry found for schedule {sid}; got {len(rows)} rows"

    # cleanup
    requests.delete(f"{API}/analytics/scheduled-reports/{sid}", headers=H, timeout=20)
