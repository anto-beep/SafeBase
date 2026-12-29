"""Regulatory RuleSet: versioned rules with source and verification status. Only verified rows are active. Changes need two people."""
import json
import os
import uuid

from fastapi import Depends, HTTPException

from policy import now_iso

SEED = json.load(open(os.path.join(os.path.dirname(__file__), "..", "data", "rulesets.json")))


def register_ruleset_routes(api_router, *, db, get_current_user_dep):
    async def ensure():
        if await db.rule_sets.count_documents({}) == 0:
            await db.rule_sets.insert_many([{**r, "rule_id": f"rs_{uuid.uuid4().hex[:10]}", "created_at": now_iso(), "verified_by": "SafeBase brief v1.0", "verified_at": "2026-12-29"} for r in SEED])

    def superuser(user):
        if not getattr(user, "is_super", False):
            raise HTTPException(403, "Only SafeBase rule administrators change regulatory rules")

    @api_router.get("/rulesets")
    async def list_rules(current_user=Depends(get_current_user_dep)):
        await ensure()
        rows = await db.rule_sets.find({"superseded": {"$ne": True}}, {"_id": 0}).sort("rule_key", 1).to_list(500)
        pending = await db.rule_changes.find({"status": "pending"}, {"_id": 0}).to_list(100)
        return {"rules": rows, "active": sum(1 for r in rows if r["active"]), "pending_changes": pending}

    @api_router.post("/rulesets/{rule_key}/propose")
    async def propose(rule_key: str, body: dict, current_user=Depends(get_current_user_dep)):
        superuser(current_user)
        cur = await db.rule_sets.find_one({"rule_key": rule_key, "superseded": {"$ne": True}}, {"_id": 0})
        if not cur:
            raise HTTPException(404, "Rule not found")
        status = str(body.get("verification_status") or cur["verification_status"])
        if status.startswith("V") and not str(body.get("source_url") or cur.get("source_url") or "").startswith("http"):
            raise HTTPException(422, "A verified rule needs a source URL")
        ch = {"change_id": f"rc_{uuid.uuid4().hex[:10]}", "rule_key": rule_key, "status": "pending", "proposed_by": current_user.user_id, "proposed_by_name": current_user.name,
              "proposed_at": now_iso(), "changes": {k: body[k] for k in ("rule", "effective", "verification_status", "source_url", "source_name", "parameters") if k in body}}
        await db.rule_changes.insert_one({**ch})
        ch.pop("_id", None)
        return ch

    @api_router.post("/rulesets/changes/{change_id}/approve")
    async def approve(change_id: str, current_user=Depends(get_current_user_dep)):
        superuser(current_user)
        ch = await db.rule_changes.find_one({"change_id": change_id, "status": "pending"}, {"_id": 0})
        if not ch:
            raise HTTPException(404, "Change not found")
        if ch["proposed_by"] == current_user.user_id:
            raise HTTPException(403, "A second person must approve rule changes")
        cur = await db.rule_sets.find_one({"rule_key": ch["rule_key"], "superseded": {"$ne": True}}, {"_id": 0})
        new = {**cur, **ch["changes"], "rule_id": f"rs_{uuid.uuid4().hex[:10]}", "version": cur["version"] + 1, "created_at": now_iso(),
               "verified_by": ch["proposed_by_name"], "approved_by": current_user.name, "verified_at": now_iso()}
        new["active"] = str(new["verification_status"]).startswith("V") and "bill" not in str(new["verification_status"])
        await db.rule_sets.update_one({"rule_id": cur["rule_id"]}, {"$set": {"superseded": True, "effective_to": now_iso()}})
        await db.rule_sets.insert_one({**new})
        await db.rule_changes.update_one({"change_id": change_id}, {"$set": {"status": "approved", "approved_by": current_user.user_id, "approved_at": now_iso()}})
        new.pop("_id", None)
        return new
