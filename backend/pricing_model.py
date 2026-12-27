"""Single server-side pricing model. Mirrors frontend/src/lib/pricing.js. A$ ex GST, annual = monthly x 10."""
import math

PLANS = ("essential", "professional", "enterprise")


def _seg(label, unit, rows, min_tier="essential", sites=None):
    tiers = {p: {"base": r[0], "incl": r[1], "rate": r[2]} for p, r in zip(PLANS, rows)}
    if sites:
        for p, (incl, rate) in zip(PLANS, sites):
            tiers[p].update({"incl_sites": incl, "site_rate": rate})
    return {"label": label, "unit": unit, "tiers": tiers, "min_tier": min_tier}


import catalogue as _cat

# Built from the versioned catalogue (catalogue.py) so every older caller quotes the same figures.
SEGMENTS = {
    k: {"label": v["label"], "unit": v["unit"], "min_tier": "essential",
        "tiers": {p: {"base": t["base_cents"] / 100, "incl": t["included"], "rate": t["rate_cents"] / 100,
                      **({"incl_sites": _cat.SITES[p]["included"] if _cat.SITES[p]["included"] is not None else math.inf,
                          "site_rate": (_cat.SITES[p]["rate_cents"] or 0) / 100 if _cat.SITES[p]["rate_cents"] is not None else None} if k == "trades" else {})}
                  for p, t in v["tiers"].items()}}
    for k, v in _cat.SEGMENTS.items()
}
INDUSTRY_SEGMENTS = {"trades": ["trades"], "retail": ["retail"], "hospitality": ["hospitality"], "transport": ["transport"],
                     "healthcare": ["aged_care", "ndis", "allied"]}


def segment_for(owner: dict) -> str:
    seg = (owner or {}).get("segment")
    if seg in SEGMENTS:
        return seg
    return {"healthcare": "aged_care"}.get((owner or {}).get("industry"), (owner or {}).get("industry") or "trades") if (owner or {}).get("industry") in INDUSTRY_SEGMENTS else "trades"


def price_for(seg: str, plan: str, qty: int = 1, sites: int = 1, cycle: str = "monthly"):
    t = SEGMENTS[seg]["tiers"][plan]
    monthly = t["base"] + max(0, (qty or 1) - t["incl"]) * t["rate"]
    if "incl_sites" in t and math.isfinite(t["incl_sites"]):
        extra = max(0, (sites or 1) - t["incl_sites"])
        if extra and not t["site_rate"]:
            return None
        monthly += extra * (t["site_rate"] or 0)
    return float(monthly * (10 if cycle == "annual" else 1))


async def account_quantities(db, acct: str, seg: str):
    unit_coll = "sites" if seg in ("retail", "hospitality") else "workers"
    qty = await db[unit_coll].count_documents({"$or": [{"account_id": acct}, {"user_id": acct}], "status": {"$ne": "archived"}, "deleted_at": {"$in": [None]}})
    sites = await db.sites.count_documents({"account_id": acct, "status": {"$ne": "archived"}})
    return max(1, qty), max(1, sites)


def legacy_table() -> dict:
    """Slug table kept for the older checkout endpoints, built from the current model (base prices)."""
    out = {}
    for seg, s in SEGMENTS.items():
        for plan in PLANS:
            for cycle in ("monthly", "annual"):
                out[f"{seg}_{plan}_{cycle}"] = {"amount": price_for(seg, plan, 1, 1, cycle), "currency": "aud", "tier": f"{seg}_{plan}", "cycle": cycle,
                                               "plan": plan, "segment": seg, "label": f"{s['label']} {plan.title()} ({cycle})"}
    return out
