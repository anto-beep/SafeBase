"""Incident reviewers: named people (for example Registered Nurses or Team Leaders) who receive and investigate incidents reported by others."""
from fastapi import Depends, HTTPException

from data_isolation import account_id_for, role_tier
from policy import group_of, now_iso

MANAGERS = ("owner", "administrator", "safety_manager", "site_manager")
TITLES = ["Registered Nurse", "Team Leader", "Shift Leader", "Clinical Lead", "Care Manager", "Incident Investigator"]
CARE_INDUSTRIES = {"healthcare", "agedcare", "aged_care", "ndis", "allied"}


async def reviewers_for(db, acct, site_id, reporter_id):
    """Designated reviewers for the site, then supervisors and site managers assigned to it."""
    cfg = await db.incident_reviewer_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
    named = [r for r in cfg.get("reviewers") or [] if not r.get("site_ids") or (site_id and site_id in r["site_ids"])]
    leads = await db.users.find({"account_id": acct, "suspended": {"$ne": True}, "policy_group": {"$in": ["supervisor", "site_manager"]},
                                 **({"site_ids": site_id} if site_id else {})}, {"_id": 0, "user_id": 1, "name": 1}).to_list(50)
    out, seen = [], {reporter_id}
    for r in named + [{"user_id": u["user_id"], "name": u.get("name"), "title": "Team Leader"} for u in leads]:
        if r["user_id"] not in seen:
            seen.add(r["user_id"])
            out.append({"user_id": r["user_id"], "name": r.get("name"), "title": r.get("title"), "designated": r in named})
    return out


def register_incident_reviewer_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/incident-reviewers")
    async def get_reviewers(current_user=Depends(get_current_user_dep)):
        if role_tier(current_user) < 2:
            raise HTTPException(403, "Only supervisors and managers can see incident reviewers")
        acct = account_id_for(current_user)
        cfg = await db.incident_reviewer_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
        people = await db.users.find({"$or": [{"account_id": acct}, {"user_id": acct}], "suspended": {"$ne": True}},
                                     {"_id": 0, "user_id": 1, "name": 1, "email": 1, "policy_group": 1, "role_variant": 1}).to_list(500)
        return {"reviewers": cfg.get("reviewers") or [], "titles": TITLES, "can_edit": group_of(current_user) in MANAGERS,
                "people": [{"user_id": p["user_id"], "name": p.get("name") or p.get("email"), "group": p.get("policy_group") or "owner"} for p in people]}

    @api_router.put("/incident-reviewers")
    async def put_reviewers(body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in MANAGERS:
            raise HTTPException(403, "Only the owner, administrators, safety managers and site managers can choose incident reviewers")
        acct = account_id_for(current_user)
        ids = {u["user_id"]: u for u in await db.users.find({"$or": [{"account_id": acct}, {"user_id": acct}], "suspended": {"$ne": True}}, {"_id": 0, "user_id": 1, "name": 1}).to_list(500)}
        rows = []
        for r in body.get("reviewers") or []:
            uid = (r or {}).get("user_id")
            if uid not in ids:
                raise HTTPException(400, "Each reviewer must be an active person in your business")
            if uid in {x["user_id"] for x in rows}:
                continue
            rows.append({"user_id": uid, "name": ids[uid].get("name"), "title": str(r.get("title") or "Incident Investigator").strip()[:60],
                         "site_ids": [str(s) for s in r.get("site_ids") or []][:50]})
        await db.incident_reviewer_settings.update_one({"account_id": acct}, {"$set": {"reviewers": rows, "updated_by": current_user.name, "updated_at": now_iso()}}, upsert=True)
        return {"reviewers": rows}
