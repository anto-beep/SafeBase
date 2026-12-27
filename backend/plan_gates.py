"""Plan inclusions from the pricing page, enforced server side.

The account owner's `plan` (essential | professional | enterprise) is set from the plan picked at signup.
Accounts created before plans existed keep every feature (enterprise).
"""
import jwt
from fastapi import Depends, HTTPException
from fastapi.responses import JSONResponse

from data_isolation import account_id_for

RANK = {"essential": 0, "starter": 0, "professional": 1, "business": 1, "growing_business": 1, "enterprise": 2}
PLAN_LABEL = {"essential": "Essential", "professional": "Professional", "enterprise": "Enterprise"}

# feature -> (minimum plan, plain label)
FEATURES = {
    "assignment_blocking": ("professional", "Assignment blocking on lapsed credentials"),
    "regulator_clocks": ("professional", "Regulator pipelines with live clocks"),
    "contractor_portal": ("professional", "Contractor self registration portal"),
    "separation_of_duties": ("professional", "Separation of duties on sign off"),
    "saved_dashboards": ("professional", "Saved reports as dashboard widgets"),
    "multi_site": ("professional", "More than one site"),
    "board_packs": ("enterprise", "Board packs"),
    "sso": ("enterprise", "Single sign on"),
    "custom_dashboards": ("enterprise", "Custom dashboards and measures"),
    "audit_log_export": ("enterprise", "Audit log export"),
    "unlimited_sites": ("enterprise", "Unlimited sites"),
    "priority_support": ("enterprise", "Priority support"),
}
# Sidebar modules that belong to a higher plan.
MODULE_FEATURE = {"regulator_cases": "regulator_clocks", "my_dashboards": "saved_dashboards", "measures": "custom_dashboards",
                  "board_pack": "board_packs", "custom_dashboards": "custom_dashboards"}
# Write or read paths that belong to a higher plan. (prefix, methods or None for all, feature)
PATHS = [
    ("/api/regulator-pipeline", None, "regulator_clocks"),
    ("/api/regulator-cases", None, "regulator_clocks"),
    ("/api/people/self-register", None, "contractor_portal"),
    ("/api/gov/board-pack", None, "board_packs"),
    ("/api/dashboards", None, "saved_dashboards"),
    ("/api/measures", {"POST", "PUT", "PATCH", "DELETE"}, "custom_dashboards"),
    ("/api/custom-dash", None, "custom_dashboards"),
    ("/api/system-logs/export", None, "audit_log_export"),
]


# The check of whether an incident must be reported to a regulator runs on every plan.
FREE_PATHS = {"/api/regulator-pipeline/triage"}


def norm(plan):
    p = (plan or "").lower()
    if p in ("starter",):
        return "essential"
    if p in ("business", "growing_business"):
        return "professional"
    return p if p in PLAN_LABEL else "essential"


async def plan_of(db, user) -> str:
    acct = account_id_for(user)
    owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "plan": 1, "tier": 1})
    return norm((owner or {}).get("tier") or (owner or {}).get("plan"))


def has(plan: str, feature: str) -> bool:
    return RANK[norm(plan)] >= RANK[FEATURES[feature][0]]


CAP_ID = {"saved_dashboards": "saved_report_widgets", "multi_site": "multi_site_rollups"}


def gate_error(feature):
    need, label = FEATURES[feature]
    return {"error": "FEATURE_EXCLUDED", "capability": CAP_ID.get(feature, feature), "granted_by": need, "feature": feature, "plan": need,
            "message": f"{label} is part of the {PLAN_LABEL[need]} plan. Change plan in Settings, Billing to use it."}


async def require(db, user, feature):
    if not has(await plan_of(db, user), feature):
        raise HTTPException(403, gate_error(feature))


def site_limit(plan, industry):
    if industry == "trades" and norm(plan) == "essential":
        return 1
    return None


async def assert_site_room(db, user):
    """Raise 402 when the plan's site limit is already used by active sites."""
    acct = account_id_for(user)
    owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1, "plan": 1})
    limit = site_limit(norm((owner or {}).get("plan")), (owner or {}).get("industry") or getattr(user, "industry", None))
    if limit and await db.sites.count_documents({"account_id": acct, "status": {"$ne": "archived"}}) >= limit:
        raise HTTPException(402, {"error": "plan_required", "feature": "multi_site", "plan": "professional",
                                  "message": f"Essential covers one site. Change to {PLAN_LABEL['professional']} in Settings, Billing to add more."})


def register_plan_gates(app, api_router, *, db, get_current_user_dep, jwt_secret, jwt_algo):
    @app.middleware("http")
    async def plan_mw(request, call_next):
        path = request.url.path
        hit = None if path in FREE_PATHS else next((f for p, m, f in PATHS if path.startswith(p) and (m is None or request.method in m)), None)
        if hit and request.method != "OPTIONS":
            auth = request.headers.get("authorization", "")
            token = auth.split(" ", 1)[1].strip() if auth.lower().startswith("bearer ") else request.cookies.get("session_token")
            uid = None
            if token:
                sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0, "user_id": 1})
                uid = (sess or {}).get("user_id")
                if not uid:
                    try:
                        uid = jwt.decode(token, jwt_secret, algorithms=[jwt_algo]).get("user_id")
                    except Exception:
                        uid = None
            if uid:
                u = await db.users.find_one({"user_id": uid}, {"_id": 0, "account_id": 1, "user_id": 1})
                owner = await db.users.find_one({"user_id": (u or {}).get("account_id") or uid}, {"_id": 0, "plan": 1, "tier": 1})
                if not has((owner or {}).get("tier") or (owner or {}).get("plan"), hit):
                    return JSONResponse({"detail": gate_error(hit)}, status_code=403)
        return await call_next(request)

    @api_router.get("/plan")
    async def my_plan(current_user=Depends(get_current_user_dep)):
        plan = await plan_of(db, current_user)
        acct = account_id_for(current_user)
        owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1, "segment": 1, "pending_plan": 1, "pending_effective": 1, "subscription_status": 1, "trial_ends_at": 1, "billing_cycle": 1})
        owner = owner or {}
        seg = owner.get("segment") or {"healthcare": "aged_care"}.get(owner.get("industry"), owner.get("industry") or "trades")
        unit_coll = "sites" if seg in ("retail", "hospitality") else "workers"
        qty = await db[unit_coll].count_documents({"$or": [{"account_id": acct}, {"user_id": acct}], "status": {"$ne": "archived"}, "deleted_at": {"$in": [None]}})
        sites = await db.sites.count_documents({"account_id": acct, "status": {"$ne": "archived"}})
        return {"plan": plan, "label": PLAN_LABEL[plan], "segment": seg, "industry": owner.get("industry") or "trades", "quantity": max(1, qty), "sites": max(1, sites),
                "billing_cycle": owner.get("billing_cycle") or "monthly", "in_trial": owner.get("subscription_status") != "active",
                "pending_plan": owner.get("pending_plan"), "pending_effective": owner.get("pending_effective"),
                "features": [{"key": k, "label": v[1], "plan": PLAN_LABEL[v[0]], "included": has(plan, k)} for k, v in FEATURES.items()]}

    @api_router.put("/plan")
    async def change_plan(body: dict, current_user=Depends(get_current_user_dep)):
        new = (body.get("plan") or "").lower()
        if new not in PLAN_LABEL:
            raise HTTPException(400, "Choose Essential, Professional or Enterprise")
        if account_id_for(current_user) != current_user.user_id:
            raise HTTPException(403, "Only the account owner can change the plan")
        owner = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "subscription_status": 1, "current_period_end": 1})
        if (owner or {}).get("subscription_status") == "active" and not getattr(current_user, "is_super", False):
            from datetime import datetime, timedelta, timezone
            eff = (owner or {}).get("current_period_end") or (datetime.now(timezone.utc) + timedelta(days=30)).date().isoformat()
            await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"pending_plan": new, "pending_effective": eff}})
            return {"plan": None, "pending_plan": new, "pending_effective": eff, "label": PLAN_LABEL[new]}
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"plan": new, "subscription_tier": new, "pending_plan": None}})
        return {"plan": new, "label": PLAN_LABEL[new]}
