"""Versioned plan catalogue: the one source for public quotes, signup, entitlement and billing. Money in integer cents, AUD ex GST."""
import base64
import hashlib
import hmac
import json
import os
import time

PLANS = ("essential", "professional", "enterprise")
VERSION = "2026-12-28.1"
ANNUAL_MULTIPLIER = 10
CREDENTIAL_LADDER = [180, 90, 30, 14, 3]
LADDER_TEXT = ", ".join(str(d) for d in CREDENTIAL_LADDER[:-1]) + f" and {CREDENTIAL_LADDER[-1]}"
# Retail and hospitality Essential is a one-location plan: the rate stays for enforcement but is never advertised or quoted above one unit.
SINGLE_LOCATION = {"retail", "hospitality"}

ESSENTIAL_CAPS = ["document_generation", "credential_reminders", "incident_register", "hazard_register", "risk_register", "worker_mobile", "api", "data_export"]
PRO_CAPS = ESSENTIAL_CAPS + ["assignment_blocking", "regulator_clocks", "contractor_portal", "separation_of_duties", "saved_report_widgets", "multi_site_rollups"]
ENT_CAPS = PRO_CAPS + ["board_packs", "sso", "custom_dashboards", "custom_measures", "unlimited_sites", "priority_support", "audit_log_export"]
CAPABILITIES = {"essential": ESSENTIAL_CAPS, "professional": PRO_CAPS, "enterprise": ENT_CAPS}
CAP_LABELS = {"document_generation": "Document generation", "credential_reminders": f"Credential reminders at {LADDER_TEXT} days", "incident_register": "Incident register",
              "hazard_register": "Hazard register", "risk_register": "Industry risk register", "worker_mobile": "Worker mobile access", "api": "API", "data_export": "Data and document export",
              "assignment_blocking": "Credential-based assignment blocking", "regulator_clocks": "Regulator workflows with live clocks", "contractor_portal": "Contractor self-registration",
              "separation_of_duties": "Separation of duties", "saved_report_widgets": "Saved report widgets", "multi_site_rollups": "Multi-site rollups", "board_packs": "Board packs",
              "sso": "Single sign-on", "custom_dashboards": "Custom dashboards", "custom_measures": "Custom measures", "unlimited_sites": "Unlimited construction sites",
              "priority_support": "Priority support", "audit_log_export": "Audit log export"}


def _seg(label, unit, units, rows, counts, not_counted, source):
    return {"label": label, "unit": unit, "units": units, "counting_rule": counts, "not_counted": not_counted, "source": source,
            "tiers": {p: {"base_cents": b * 100, "included": inc, "rate_cents": int(round(r * 100)), "treatment": "purchasable"} for p, (b, inc, r) in zip(PLANS, rows)}}


SEGMENTS = {
    "trades": _seg("Trades and Construction", "worker", "workers", [(199, 10, 12), (549, 40, 9), (1199, 120, 7)],
                   "One active individual per organisation across all sites", "A subcontracting company, applicants, invited people with no active engagement, archived records", "workers register"),
    "retail": _seg("Retail", "store", "stores", [(169, 1, 299), (389, 2, 259), (1290, 6, 199)], "Each active trading store, once", "A department, register, room or shift", "sites register"),
    "hospitality": _seg("Hospitality", "venue", "venues", [(229, 1, 449), (479, 2, 369), (1590, 6, 329)], "Each active trading venue, once", "A department, room or shift", "sites register"),
    "transport": _seg("Transport and Logistics", "active driver", "active drivers", [(279, 5, 39), (549, 12, 36), (1299, 30, 32)],
                      "One active authorised driver across all depots", "Dispatch-only staff, vehicles, archived drivers, the same driver at a second depot", "workers register"),
    "aged_care": _seg("Residential Aged Care", "in-service bed", "in-service beds", [(549, 40, 39), (899, 50, 29), (2190, 100, 24)],
                      "Authorised in-service beds per facility, summed. A vacant in-service bed counts", "Occupancy, beds formally out of service", "owner-confirmed declaration"),
    "ndis": _seg("NDIS and Home Care", "active participant", "active participants", [(329, 15, 16), (749, 50, 12), (1799, 150, 9.5)],
                 "Distinct participants with an active service allocation", "Enquiries, waitlists, closed cases", "owner-confirmed declaration"),
    "allied": _seg("Allied Health", "clinician", "clinicians", [(259, 10, 19), (579, 40, 15), (1299, 100, 11)],
                   "One active clinician across covered clinics, part-time included", "Administrative staff", "workers register"),
}
# Construction sites are a second, independent dimension. None included means unlimited.
SITES = {"essential": {"included": 1, "rate_cents": None, "treatment": "fixed_cap", "hard_max": 1},
         "professional": {"included": 5, "rate_cents": 5900, "treatment": "purchasable", "hard_max": None},
         "enterprise": {"included": None, "rate_cents": 0, "treatment": "unlimited", "hard_max": None}}
INDUSTRY_SEGMENTS = {"trades": ["trades"], "retail": ["retail"], "hospitality": ["hospitality"], "transport": ["transport"], "healthcare": ["aged_care", "ndis", "allied"]}


class QuoteError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def validate(segment, tier):
    if segment not in SEGMENTS:
        raise QuoteError("UNKNOWN_SEGMENT", "Choose one of the listed industries")
    if tier not in PLANS:
        raise QuoteError("UNKNOWN_TIER", "Choose Essential, Professional or Enterprise")


def monthly_cents(segment, tier, qty, sites=1):
    t = SEGMENTS[segment]["tiers"][tier]
    if tier == "essential" and segment in SINGLE_LOCATION and qty > 1:
        return None
    total = t["base_cents"] + max(0, qty - t["included"]) * t["rate_cents"]
    if segment == "trades":
        s = SITES[tier]
        if s["hard_max"] is not None and sites > s["hard_max"]:
            return None
        if s["included"] is not None:
            total += max(0, sites - s["included"]) * (s["rate_cents"] or 0)
    return total


def quote(segment, tier, qty, sites=1, interval="monthly"):
    validate(segment, tier)
    if interval not in ("monthly", "annual"):
        raise QuoteError("UNKNOWN_INTERVAL", "Choose monthly or annual billing")
    qty, sites = max(1, int(qty)), max(1, int(sites if segment == "trades" else 1))
    seg, t = SEGMENTS[segment], SEGMENTS[segment]["tiers"][tier]
    m = monthly_cents(segment, tier, qty, sites)
    if m is None:
        single = segment in SINGLE_LOCATION
        pro = SEGMENTS[segment]["tiers"]["professional"]["base_cents"] // 100
        return {"eligible": False, "reason": f"Essential covers one {seg['unit']}. More than one location? Professional from A${pro}." if single else "Essential covers one construction site. Compare eligible plans.",
                "reason_code": "SINGLE_LOCATION" if single else "HARD_LIMIT", "pointer_tier": "professional" if single else None,
                "segment": segment, "tier": tier, "interval": interval, "qty": qty, "sites": sites}
    above = max(0, qty - t["included"])
    lines = [{"label": f"{tier.title()} base, includes {t['included']} {seg['units']}", "cents": t["base_cents"]}]
    if above:
        lines.append({"label": f"{above} {seg['units'] if above > 1 else seg['unit']} above the inclusion at A${t['rate_cents'] / 100:g}", "cents": above * t["rate_cents"]})
    if segment == "trades" and SITES[tier]["included"] is not None and sites > SITES[tier]["included"]:
        extra = sites - SITES[tier]["included"]
        lines.append({"label": f"{extra} extra {'sites' if extra > 1 else 'site'} at A${SITES[tier]['rate_cents'] / 100:g}", "cents": extra * SITES[tier]["rate_cents"]})
    others = {p: monthly_cents(segment, p, qty, sites) for p in PLANS}
    better = [p for p in PLANS if PLANS.index(p) > PLANS.index(tier) and others[p] is not None and others[p] <= m]
    total = m * (ANNUAL_MULTIPLIER if interval == "annual" else 1)
    return {"eligible": True, "segment": segment, "tier": tier, "interval": interval, "qty": qty, "sites": sites, "catalogue_version": VERSION,
            "monthly_cents": m, "total_cents": total, "lines": lines, "plus_gst": True,
            "dominated_by": better[0] if better else None,
            "dominated_reason": f"{better[0].title()} costs less than {tier.title()} at {qty} {seg['units']} and includes more." if better else None}


def crossovers(segment):
    """Price-only boundaries, one site: last unit at which each tier is the cheapest."""
    out, prev, start = [], None, 1
    for n in range(1, 2001):
        prices = {p: monthly_cents(segment, p, n) for p in PLANS}
        cheapest = min([p for p in PLANS if prices[p] is not None], key=lambda p: (prices[p], -PLANS.index(p)))
        if cheapest != prev:
            if prev:
                out.append({"tier": prev, "from": start, "to": n - 1})
            prev, start = cheapest, n
    out.append({"tier": prev, "from": start, "to": None})
    return out


def inversions(segment):
    r = [SEGMENTS[segment]["tiers"][p]["rate_cents"] for p in PLANS]
    return [f"{PLANS[i + 1]} rate above {PLANS[i]}" for i in range(2) if r[i + 1] > r[i]]


def public_catalogue():
    return {"version": VERSION, "currency": "AUD", "tax": "exclusive", "annual_multiplier": ANNUAL_MULTIPLIER, "plans": list(PLANS),
            "capabilities": CAPABILITIES, "capability_labels": CAP_LABELS, "sites": SITES, "credential_ladder": CREDENTIAL_LADDER, "credential_ladder_text": LADDER_TEXT,
            "single_location_segments": sorted(SINGLE_LOCATION),
            "segments": {k: {**v, "crossovers": crossovers(k), "inversions": inversions(k)} for k, v in SEGMENTS.items()}}


def _key():
    return hashlib.sha256((os.environ["JWT_SECRET"] + ":quote").encode()).digest()


def sign_quote(q, ttl=7 * 86400):
    body = {k: q[k] for k in ("segment", "tier", "interval", "qty", "sites")} | {"v": VERSION, "exp": int(time.time()) + ttl}
    raw = base64.urlsafe_b64encode(json.dumps(body, separators=(",", ":")).encode()).decode().rstrip("=")
    sig = base64.urlsafe_b64encode(hmac.new(_key(), raw.encode(), hashlib.sha256).digest()[:18]).decode().rstrip("=")
    return f"{raw}.{sig}"


def read_quote(quote_id):
    try:
        raw, sig = quote_id.split(".")
        good = base64.urlsafe_b64encode(hmac.new(_key(), raw.encode(), hashlib.sha256).digest()[:18]).decode().rstrip("=")
        if not hmac.compare_digest(sig, good):
            raise ValueError
        body = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
    except Exception:
        raise QuoteError("QUOTE_INVALID", "This quote link is not valid. Choose your plan again.")
    if body["exp"] < time.time():
        raise QuoteError("QUOTE_STALE", "This quote has expired. Choose your plan again.")
    q = quote(body["segment"], body["tier"], body["qty"], body["sites"], body["interval"])
    if not q["eligible"]:
        raise QuoteError(q["reason_code"], q["reason"])
    return q
