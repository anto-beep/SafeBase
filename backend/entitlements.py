"""Entitlement service: what this organisation and this person can do right now. Everything else asks it."""
from datetime import datetime, timedelta, timezone

import catalogue as cat
from data_isolation import account_id_for
from policy import group_of, has_cap

RETRIEVAL_MONTHS = 12
NON_OWNER_DAYS = 30
FALLBACK = {"label": "Report urgent incidents to your supervisor or health and safety representative, and to the regulator by phone where required.",
            "contact": "Your workplace escalation procedure"}


def _dt(v):
    if not v:
        return None
    d = v if isinstance(v, datetime) else datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _add_months(d, months):
    m = d.month - 1 + months
    y, m = d.year + m // 12, m % 12 + 1
    for day in (d.day, 30, 29, 28):
        try:
            return d.replace(year=y, month=m, day=day)
        except ValueError:
            continue


def resolve_state(owner: dict, now=None) -> dict:
    """Trial, active or read-only, from trusted server time. A scheduled job is never the access control."""
    now = now or datetime.now(timezone.utc)
    ends = _dt(owner.get("trial_ends_at"))
    if owner.get("billing_restricted"):
        # Payment overdue or subscription ended: the same read-only state and code path as trial expiry.
        return {"state": "read_only", "reason": owner.get("restricted_reason") or "payment_overdue", "write_allowed": False, "trial_ends_at": None,
                "access_ends_at": None, "non_owner_ends_at": None}
    if owner.get("subscription_status") == "active" or owner.get("account_state") == "active" or owner.get("demo") or owner.get("test_account") or not ends:
        return {"state": "active", "reason": None, "write_allowed": True, "trial_ends_at": None, "access_ends_at": None, "non_owner_ends_at": None}
    access_end = _dt(owner.get("access_ends_at")) or _add_months(ends, int(owner.get("retrieval_months") or RETRIEVAL_MONTHS))
    non_owner_end = ends + timedelta(days=NON_OWNER_DAYS)
    base = {"trial_ends_at": ends.isoformat(), "access_ends_at": access_end.isoformat(), "non_owner_ends_at": non_owner_end.isoformat()}
    if now < ends:
        return {"state": "trial", "reason": None, "write_allowed": True, **base}
    if now < access_end:
        return {"state": "read_only", "reason": "trial_ended", "write_allowed": False, **base}
    return {"state": "access_ended", "reason": "retrieval_window_ended", "write_allowed": False, **base}


async def owner_of(db, user):
    acct = account_id_for(user)
    return await db.users.find_one({"user_id": acct}, {"_id": 0, "password_hash": 0, "mfa_secret": 0, "mfa_backup_codes": 0}) or {}


def person_allowed(user, owner, st, now=None) -> bool:
    """Non-owner access ends 30 days after the trial cutoff unless the owner extended that person."""
    if st["state"] not in ("read_only", "access_ended") or group_of(user) == "owner":
        return st["state"] != "access_ended" or group_of(user) == "owner"
    now = now or datetime.now(timezone.utc)
    if user.user_id in (owner.get("extended_access") or []):
        return True
    return now < _dt(st["non_owner_ends_at"])


async def dimensions(db, owner, segment, tier, financial):
    acct = owner.get("user_id")
    seg, t = cat.SEGMENTS[segment], cat.SEGMENTS[segment]["tiers"][tier]
    q = {"$or": [{"account_id": acct}, {"user_id": acct}], "status": {"$nin": ["archived", "inactive", "offboarded"]}, "deleted_at": None}
    if seg["source"] == "workers register":
        active = await db.workers.count_documents(q)
    elif seg["source"] == "sites register":
        active = await db.sites.count_documents(q)
    else:
        decl = await db.capacity_declarations.find_one({"account_id": acct, "dimension": segment}, {"_id": 0}, sort=[("effective_at", -1)])
        active = (decl or {}).get("quantity")
    covered = max(t["included"], int(owner.get("paid_quantity") or 0))
    main = {"unit": seg["unit"], "units": seg["units"], "active": active, "included": t["included"], "covered": covered, "next_renewal": active,
            "counting_rule": seg["counting_rule"], "source": seg["source"], "unknown": active is None}
    if financial:
        main["rate_cents"] = t["rate_cents"]
    out = {"main": main}
    if segment == "trades":
        s = cat.SITES[tier]
        out["site"] = {"active": await db.sites.count_documents(q), "included": s["included"], "unlimited": s["included"] is None, "hard_max": s["hard_max"],
                       **({"rate_cents": s["rate_cents"]} if financial else {})}
    return out


async def entitlement(db, user) -> dict:
    owner = await owner_of(db, user)
    segment = owner.get("segment") if owner.get("segment") in cat.SEGMENTS else cat.INDUSTRY_SEGMENTS.get(owner.get("industry") or "trades", ["trades"])[0]
    tier = owner.get("tier") if owner.get("tier") in cat.PLANS else ("enterprise" if owner.get("subscription_status") == "active" else "essential")
    st = resolve_state(owner)
    financial = group_of(user) in ("owner", "billing_manager") or has_cap(user, "billing")
    caps = set(cat.CAPABILITIES[tier])
    now = datetime.now(timezone.utc)
    out = {"version": cat.VERSION, "access_revision": owner.get("access_revision", 1), "computed_at": now.isoformat(),
           "account_state": st["state"], "state_reason": st["reason"], "write_allowed": st["write_allowed"] and person_allowed(user, owner, st),
           "person_access": person_allowed(user, owner, st), "segment": segment, "segment_label": cat.SEGMENTS[segment]["label"], "tier": tier,
           "catalogue_version": owner.get("original_tier_version") or cat.VERSION,
           "capabilities": {c: c in caps for c in cat.CAP_LABELS}, "dimensions": await dimensions(db, owner, segment, tier, financial),
           "trial": {k: st[k] for k in ("trial_ends_at", "access_ends_at", "non_owner_ends_at")} | {"started_at": owner.get("trial_started_at")},
           "fallback_reporting_route": owner.get("fallback_reporting_route") or FALLBACK, "financial": financial}
    if st["state"] == "trial":
        out["trial"]["hours_left"] = max(0, int((_dt(st["trial_ends_at"]) - now).total_seconds() // 3600))
    if financial and owner.get("signup_quote"):
        out["quote"] = owner["signup_quote"]
    return out


def tier_granting(cap):
    return next((p for p in cat.PLANS if cap in cat.CAPABILITIES[p]), "enterprise")


async def require_capability(db, user, cap):
    from fastapi import HTTPException
    owner = await owner_of(db, user)
    tier = owner.get("tier") if owner.get("tier") in cat.PLANS else None
    if tier and cap not in cat.CAPABILITIES[tier]:
        raise HTTPException(403, {"error": "FEATURE_EXCLUDED", "capability": cap, "granted_by": tier_granting(cap),
                                  "message": f"{cat.CAP_LABELS.get(cap, cap)} is included with {tier_granting(cap).title()}. Your plan is {tier.title()}."})
