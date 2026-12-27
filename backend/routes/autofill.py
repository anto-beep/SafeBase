"""Autofill resolution layer and business to site inheritance with override (launch spec prompt 14)."""
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for, log_audit
from policy import require_cap, site_scope, now_iso

TZ = {"NSW": "Australia/Sydney", "ACT": "Australia/Sydney", "VIC": "Australia/Melbourne", "TAS": "Australia/Hobart", "QLD": "Australia/Brisbane",
      "SA": "Australia/Adelaide", "NT": "Australia/Darwin", "WA": "Australia/Perth"}
NEVER_AUTOFILL = ["signature", "verification", "fitness_for_duty", "awareness_time", "witness_account", "risk_rating", "approval"]
POLICIES = {
    "reminder_cadence_days": {"label": "Credential reminder cadence", "unit": "days before expiry", "default": "60, 30, 7"},
    "inspection_schedule": {"label": "Workplace inspection schedule", "unit": "", "default": "Monthly"},
    "toolbox_frequency": {"label": "Toolbox talk frequency", "unit": "", "default": "Weekly"},
    "induction_template": {"label": "Induction template", "unit": "", "default": "Standard site induction"},
    "ppe_policy": {"label": "PPE policy", "unit": "", "default": "Hard hat, hi-vis and safety boots on site"},
}


def _f(value, source):
    return {"value": value, "source": source} if value not in (None, "", []) else None


def register_autofill_routes(api_router, *, db, get_current_user_dep):
    async def user_name(uid):
        if not uid:
            return None
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "name": 1})
        return (u or {}).get("name")

    @api_router.get("/autofill")
    async def resolve(form: str = "incident", site_id: str = None, worker_id: str = None, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        out, gaps = {}, []
        site = await db.sites.find_one({"site_id": site_id, "account_id": acct}, {"_id": 0}) if site_id else None
        me = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "password_hash": 0}) or {}
        biz = await db.users.find_one({"user_id": acct}, {"_id": 0, "password_hash": 0}) or {}
        bp = biz.get("business_profile") or {}
        if not site and form != "worker":
            last = await db.incidents.find_one({"account_id": acct, "created_by_user_id": current_user.user_id, "site_id": {"$exists": True}}, {"_id": 0, "site_id": 1}, sort=[("created_at", -1)])
            if last:
                site = await db.sites.find_one({"site_id": last["site_id"], "account_id": acct}, {"_id": 0})
                if site:
                    out["site_id"] = _f(site["site_id"], "from your last incident report")
        if site:
            src = f"from {site['name']} site record"
            out.setdefault("site_id", _f(site["site_id"], src))
            out["site_name"] = _f(site["name"], src)
            out["location"] = _f(site.get("address"), src)
            out["jurisdiction"] = _f(site.get("state"), src)
            mgr = await user_name(site.get("manager_user_id"))
            out["site_manager"] = _f(mgr, src)
            if not mgr:
                gaps.append({"field": "site_manager", "message": f"No site manager set for {site['name']}", "fix": "/dashboard/site-policies"})
            out["emergency_contact"] = _f(" ".join(x for x in (site.get("site_contact_name"), site.get("site_contact_phone")) if x), src) or _f(bp.get("emergency_contact"), "from Business profile")
            out["assembly_point"] = _f(site.get("assembly_point"), src)
            out["first_aiders"] = _f(site.get("first_aid"), src)
            out["site_hazards"] = _f(site.get("site_hazards"), src)
        out["reported_by"] = _f(me.get("name"), "from your sign in")
        out["reporter_role"] = _f(me.get("role_title") or me.get("role_variant"), "from your profile")
        user_tz = getattr(current_user, "timezone", None)
        tzname = user_tz or TZ.get(((site or {}).get("state") or biz.get("primary_state") or "").upper())
        if tzname:
            now = datetime.now(ZoneInfo(tzname))
            src = "your timezone" if user_tz else ("the site" if site and site.get("state") else "your primary state")
            out["reported_at"] = _f(now.strftime("%Y-%m-%dT%H:%M"), f"current time in {src} ({tzname.split('/')[-1].replace('_', ' ')})", )
        else:
            gaps.append({"field": "reported_at", "message": "No site or business state, so the local time zone is unknown", "fix": "/dashboard/setup"})
        if worker_id:
            w = await db.workers.find_one({"worker_id": worker_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
            if w:
                src = f"from {w['name']}'s worker record"
                out["employer"] = _f(w.get("employer") or biz.get("company_name"), src if w.get("employer") else "from Business profile")
                out["employment_type"] = _f(w.get("employment_type"), src)
                out["worker_role"] = _f(w.get("role"), src)
                sup = await user_name(w.get("supervisor_user_id"))
                if sup:
                    out["supervisor"] = _f(sup, src)
                else:
                    gaps.append({"field": "supervisor", "message": f"No supervisor set for {w['name']}", "fix": "/dashboard/workers"})
        out["legal_entity"] = _f(biz.get("company_name"), "from Business profile")
        out["abn"] = _f(bp.get("abn"), "from Business profile")
        out["whs_representative"] = _f(bp.get("whs_representative"), "from Business profile")
        return {"fields": {k: v for k, v in out.items() if v}, "gaps": gaps, "never_autofilled": NEVER_AUTOFILL}

    # ---------- inheritance with override ----------
    async def business_values(acct):
        doc = await db.business_policies.find_one({"account_id": acct}, {"_id": 0}) or {}
        return {k: (doc.get("values") or {}).get(k, m["default"]) for k, m in POLICIES.items()}

    @api_router.get("/policies/inheritance")
    async def inheritance(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        base = await business_values(acct)
        q = {"account_id": acct, "status": {"$ne": "archived"}}
        scope = site_scope(current_user)
        if scope is not None:
            q["site_id"] = {"$in": scope}
        sites = await db.sites.find(q, {"_id": 0, "site_id": 1, "name": 1, "manager_user_id": 1}).to_list(500)
        ovs = await db.site_policy_overrides.find({"account_id": acct, "active": True}, {"_id": 0}).to_list(2000)
        out = []
        for s in sites:
            vals = {}
            for k in POLICIES:
                o = next((x for x in ovs if x["site_id"] == s["site_id"] and x["key"] == k), None)
                vals[k] = {"value": o["value"], "source": "override", "reason": o["reason"], "by_name": o["by_name"], "at": o["at"]} if o else {"value": base[k], "source": "inherited"}
            out.append({**s, "manager_name": await user_name(s.get("manager_user_id")), "values": vals})
        return {"policies": POLICIES, "business": base, "sites": out}

    @api_router.post("/policies/business/{key}/preview")
    async def preview_business(key: str, current_user=Depends(get_current_user_dep)):
        if key not in POLICIES:
            raise HTTPException(404, "Unknown policy")
        acct = account_id_for(current_user)
        total = await db.sites.count_documents({"account_id": acct, "status": {"$ne": "archived"}})
        ovs = await db.site_policy_overrides.find({"account_id": acct, "key": key, "active": True}, {"_id": 0, "site_id": 1}).to_list(500)
        names = [s["name"] for s in await db.sites.find({"site_id": {"$in": [o["site_id"] for o in ovs]}}, {"_id": 0, "name": 1}).to_list(500)]
        return {"sites_affected": total - len(names), "overridden_sites": names}

    @api_router.put("/policies/business/{key}")
    async def put_business(key: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "Only an owner or safety manager changes business level policies.")
        if key not in POLICIES or not str(body.get("value") or "").strip():
            raise HTTPException(400, "Choose a policy and give it a value")
        acct = account_id_for(current_user)
        impact = await preview_business(key, current_user)
        await db.business_policies.update_one({"account_id": acct}, {"$set": {f"values.{key}": body["value"].strip(), "updated_at": now_iso()}}, upsert=True)
        await log_audit(db, user=current_user, action="set_business_policy", record_type="policy", record_id=key, request=request, detail={"value": body["value"][:120]})
        return impact

    @api_router.put("/sites/{site_id}/policy-overrides/{key}")
    async def override_site(site_id: str, key: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        scope = site_scope(current_user)
        if scope is not None and site_id not in scope:
            raise HTTPException(403, "You can only change your own sites")
        reason = (body.get("reason") or "").strip()
        if key not in POLICIES or not str(body.get("value") or "").strip() or not reason:
            raise HTTPException(400, "A value and the reason for the override are required")
        acct = account_id_for(current_user)
        if not await db.sites.find_one({"site_id": site_id, "account_id": acct}):
            raise HTTPException(404, "Site not found")
        await db.site_policy_overrides.update_many({"account_id": acct, "site_id": site_id, "key": key, "active": True}, {"$set": {"active": False, "replaced_at": now_iso()}})
        doc = {"account_id": acct, "site_id": site_id, "key": key, "value": body["value"].strip(), "reason": reason, "by": current_user.user_id,
               "by_name": current_user.name, "at": now_iso(), "active": True}
        await db.site_policy_overrides.insert_one({**doc})
        await log_audit(db, user=current_user, action="site_policy_override", record_type="site", record_id=site_id, request=request, detail={"key": key, "reason": reason[:200]})
        doc.pop("_id", None)
        return doc

    @api_router.post("/sites/{site_id}/policy-overrides/{key}/revert")
    async def revert_site(site_id: str, key: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        await db.site_policy_overrides.update_many({"account_id": acct, "site_id": site_id, "key": key, "active": True},
                                                   {"$set": {"active": False, "reverted_at": now_iso(), "reverted_by": current_user.name, "revert_reason": body.get("reason")}})
        await log_audit(db, user=current_user, action="site_policy_revert", record_type="site", record_id=site_id, request=request, detail={"key": key})
        return {"ok": True}

    @api_router.put("/sites/{site_id}/manager")
    async def set_manager(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        uid = body.get("user_id")
        if not await db.users.find_one({"user_id": uid, "$or": [{"user_id": acct}, {"account_id": acct}]}):
            raise HTTPException(400, "The site manager must be a real user in this business")
        res = await db.sites.update_one({"site_id": site_id, "account_id": acct}, {"$set": {"manager_user_id": uid, "updated_at": now_iso()}})
        if not res.matched_count:
            raise HTTPException(404, "Site not found")
        return {"ok": True}

    @api_router.put("/workers/{worker_id}/supervisor")
    async def set_supervisor(worker_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        uid = body.get("user_id")
        if not await db.users.find_one({"user_id": uid, "$or": [{"user_id": acct}, {"account_id": acct}]}):
            raise HTTPException(400, "The supervisor must be a real user in this business")
        res = await db.workers.update_one({"worker_id": worker_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"$set": {"supervisor_user_id": uid}})
        if not res.matched_count:
            raise HTTPException(404, "Worker not found")
        return {"ok": True}
