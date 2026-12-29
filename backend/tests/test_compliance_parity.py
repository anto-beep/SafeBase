"""Iter110 — Compliance Score parity between /api/compliance/score and /api/analytics/kpi-strip.

Also: other analytics endpoints must not 500 when score is None (owner.agedcare).
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
PWD = "SafeBase!Test26"


def _login(email: str) -> str:
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": PWD}, timeout=20)
    assert r.status_code == 200, f"login failed {email}: {r.status_code} {r.text[:200]}"
    return r.json()["access_token"] if "access_token" in r.json() else r.json()["token"]


@pytest.fixture(scope="module")
def trades_headers():
    return {"Authorization": f"Bearer {_login('owner.trades@test.safebase.com.au')}"}


@pytest.fixture(scope="module")
def agedcare_headers():
    return {"Authorization": f"Bearer {_login('owner.agedcare@test.safebase.com.au')}"}


def _score_from_strip(strip: dict):
    cards = strip.get("cards", [])
    for c in cards:
        if c.get("key") == "compliance_score":
            return c
    return None


class TestComplianceParity:
    def test_trades_score_equals_strip_card(self, trades_headers):
        s = requests.get(f"{BASE_URL}/api/compliance/score", headers=trades_headers, timeout=20)
        assert s.status_code == 200, s.text
        strip = requests.get(f"{BASE_URL}/api/analytics/kpi-strip", headers=trades_headers, timeout=20)
        assert strip.status_code == 200, strip.text
        score_value = s.json().get("score")
        card = _score_from_strip(strip.json())
        assert card is not None, "compliance_score card missing"
        assert card.get("value") == score_value, f"mismatch: /score={score_value} strip={card.get('value')}"
        # Expect the recorded value from the review brief
        assert score_value == 85, f"trades score expected 85, got {score_value}"
        assert card.get("tone") != "muted", f"tone should not be muted when score present: {card}"

    def test_agedcare_score_null_parity(self, agedcare_headers):
        s = requests.get(f"{BASE_URL}/api/compliance/score", headers=agedcare_headers, timeout=20)
        assert s.status_code == 200, s.text
        strip = requests.get(f"{BASE_URL}/api/analytics/kpi-strip", headers=agedcare_headers, timeout=20)
        assert strip.status_code == 200, strip.text
        assert s.json().get("score") is None, f"agedcare expected null score, got {s.json()}"
        card = _score_from_strip(strip.json())
        assert card is not None
        assert card.get("value") is None, f"strip card should be null too, got {card.get('value')}"
        assert card.get("tone") == "muted", f"expected muted tone when null, got {card.get('tone')}"


class TestAnalyticsEndpointsHandleNullScore:
    """Site-scores, trend, summary must not 500 when score is None."""

    @pytest.mark.parametrize("path", [
        "/api/analytics/compliance-score?chart=trend",
        "/api/analytics/compliance-score?chart=breakdown",
        "/api/analytics/compliance-score?chart=by_site",
    ])
    def test_compliance_charts_ok_when_null(self, agedcare_headers, path):
        r = requests.get(f"{BASE_URL}{path}", headers=agedcare_headers, timeout=25)
        assert r.status_code == 200, f"{path} -> {r.status_code} {r.text[:300]}"
        # shape sanity
        j = r.json()
        assert "chart" in j


class TestHealthcareSummary:
    def test_healthcare_lists_load(self, agedcare_headers):
        for ep in ["/api/healthcare/ahpra-register", "/api/healthcare/worker-screening",
                   "/api/healthcare/sirs-incidents", "/api/healthcare/ndis-reportable",
                   "/api/healthcare/acqsc-evidence"]:
            r = requests.get(f"{BASE_URL}{ep}", headers=agedcare_headers, timeout=20)
            assert r.status_code == 200, f"{ep}: {r.status_code} {r.text[:200]}"
