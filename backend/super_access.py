"""SafeBase super account: per-industry sample businesses and audited view-as of customer organisations."""
from datetime import datetime, timezone
import uuid

from fastapi import Depends as Depends_, HTTPException

SEED_HOOK = {}
EXEMPT = ("/api/auth/", "/api/super/", "/api/training/enter", "/api/internal-admin/")
LABEL = {"trades": "Trades", "hospitality": "Hospitality", "transport": "Transport", "healthcare": "Healthcare", "retail": "Retail"}


def _now():
    return datetime.now(timezone.utc).isoformat()


async def ensure_sample(db, prefix, industry, real, training):
    sid = f"{prefix}{industry}_{real['user_id']}"
    doc = await db.users.find_one({"user_id": sid}, {"_id": 0})
    if doc:
        return doc
    doc = {"user_id": sid, "email": f"{prefix.rstrip('_')}.{industry}+{real['user_id']}@sample.safebase.invalid", "name": real.get("name") or "SafeBase",
           "role": "owner", "role_variant": "owner", "role_title": "owner", "industry": industry, "active_industries": [industry], "primary_industry": industry,
           "business_name": f"{LABEL.get(industry, industry.title())} sample business{' (training)' if training else ''}", "company_name": f"{LABEL.get(industry, '')} sample business",
           "plan": "enterprise", "subscription_tier": "enterprise", "subscription_status": "active", "onboarding_complete": True,
           "is_training": training, "is_sample": True, "sample_of": real["user_id"], "timezone": real.get("timezone"), "created_at": _now()}
    await db.users.insert_one(dict(doc))
    if SEED_HOOK.get("fn"):
        await SEED_HOOK["fn"](sid, industry, doc["name"], training)
    return doc


async def principal_for(db, user, request, User):
    path = request.url.path if request else ""
    if any(path.startswith(p) for p in EXEMPT):
        return user
    if user.is_super and not user.is_training:
        real = await db.users.find_one({"user_id": user.user_id}, {"_id": 0, "password_hash": 0})
        industry = (real.get("industry") or "trades").lower()
        act = (request.headers.get("x-sb-act-as") or "").strip() if request else ""
        if act and not act.startswith("sbx_"):
            target = await db.users.find_one({"user_id": act, "is_training": {"$ne": True}, "is_sample": {"$ne": True}, "is_super": {"$ne": True}}, {"_id": 0, "password_hash": 0})
            if not target or (target.get("account_id") and target["account_id"] != act) or (target.get("industry") or "trades") != industry:
                raise HTTPException(404, "That organisation is not available in this industry")
            if request.method not in ("GET", "HEAD", "OPTIONS"):
                await db.super_audit.insert_one({"audit_id": f"sau_{uuid.uuid4().hex[:12]}", "super_id": user.user_id, "account_id": act,
                                                 "method": request.method, "path": path, "at": _now()})
            return User(**{**target, "acting_for": user.user_id})
        sample = await ensure_sample(db, "sbx_", industry, real, False)
        return User(**{**sample, "is_super": True, "timezone": real.get("timezone"), "acting_for": user.user_id})
    if user.is_training and user.training_of and user.user_id.startswith("trn_") and not user.user_id.startswith("trn_sbx_"):
        real = await db.users.find_one({"user_id": user.training_of}, {"_id": 0, "password_hash": 0})
        if real and real.get("is_super"):
            t = await db.users.find_one({"user_id": user.user_id}, {"_id": 0, "industry": 1})
            sample = await ensure_sample(db, "trn_sbx_", (t or {}).get("industry") or "trades", real, True)
            return User(**{**sample, "training_of": real["user_id"], "timezone": real.get("timezone"), "acting_for": real["user_id"]})
    return user


def register_super_routes(api_router, *, db, get_current_user_dep):
    def _require(u):
        if not u.is_super:
            raise HTTPException(403, "Only the SafeBase super account can do this")

    @api_router.get("/super/accounts")
    async def super_accounts(current_user=Depends_(get_current_user_dep)):
        _require(current_user)
        real = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "industry": 1})
        industry = (real or {}).get("industry") or "trades"
        q = {"industry": industry, "is_training": {"$ne": True}, "is_sample": {"$ne": True}, "is_super": {"$ne": True},
             "$or": [{"account_id": None}, {"account_id": {"$exists": False}}, {"$expr": {"$eq": ["$account_id", "$user_id"]}}]}
        rows = await db.users.find(q, {"_id": 0, "user_id": 1, "business_name": 1, "company_name": 1, "email": 1, "plan": 1}).sort("business_name", 1).to_list(1000)
        return {"industry": industry, "sample": f"sbx_{industry}_{current_user.user_id}",
                "accounts": [{"account_id": r["user_id"], "name": r.get("business_name") or r.get("company_name") or r.get("email"), "email": r.get("email"), "plan": r.get("plan") or "essential"} for r in rows]}

    @api_router.post("/super/act-as")
    async def super_act_as(body: dict, current_user=Depends_(get_current_user_dep)):
        _require(current_user)
        act = body.get("account_id")
        await db.super_audit.insert_one({"audit_id": f"sau_{uuid.uuid4().hex[:12]}", "super_id": current_user.user_id, "account_id": act or "sample",
                                         "method": "VIEW", "path": "start", "at": _now()})
        return {"ok": True}

