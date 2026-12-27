"""Safe deletion (launch spec prompt 9): archive by default, typed confirmation, and retention blocks.

Nothing here hard deletes. A permitted delete sets deleted_at; retention periods block it entirely.
"""
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for, log_audit
from policy import require_cap, now_iso

TYPES = {
    "site": ("sites", "site_id", "name"),
    "worker": ("workers", "worker_id", "name"),
    "incident": ("incidents", "incident_id", "title"),
    "credential": ("licences", "licence_id", "licence_type"),
    "document": ("documents", "document_id", "title"),
    "health_record": ("health_records", "record_id", "type_label"),
    "injury_case": ("injury_cases", "case_id", "worker_name"),
}


def _years_from(v, years):
    try:
        d = datetime.fromisoformat(str(v)[:10]).date()
        return d.replace(year=d.year + years)
    except (TypeError, ValueError):
        return None


def register_safe_delete_routes(api_router, *, db, get_current_user_dep):
    async def load(rtype, rid, user):
        if rtype not in TYPES:
            raise HTTPException(404, "Unknown record type")
        coll, key, label = TYPES[rtype]
        acct = account_id_for(user)
        rec = await db[coll].find_one({key: rid, "$or": [{"account_id": acct}, {"user_id": acct}, {"user_id": user.user_id}]}, {"_id": 0})
        if not rec:
            raise HTTPException(404, "Record not found")
        return coll, key, rec, rec.get(label) or rec.get("name") or rid

    async def check(rtype, rec, name):
        today = datetime.now(timezone.utc).date()
        if rtype == "incident":
            notifiable = rec.get("notify_regulator") or rec.get("severity") in ("serious", "critical") or rec.get("notifiable")
            until = _years_from(rec.get("occurred_at") or rec.get("created_at"), 5 if notifiable else 0) if notifiable else None
            if until and until > today:
                return {"action": "blocked", "rule": "Notifiable incident records must be kept for at least five years under the WHS Regulations.",
                        "kept_until": until.isoformat(), "message": f"This record cannot be deleted until {until.isoformat()}. You can close it, but it stays in reports and exports."}
            return {"action": "archive", "message": "Incidents are archived, not deleted. They stay in reports and audit exports."}
        if rtype == "health_record":
            if rec.get("retention_until", "9999") > today.isoformat():
                return {"action": "blocked", "rule": f"Health monitoring records are kept for {rec.get('retention_source')}. No user at any permission level can delete one inside that period.",
                        "kept_until": rec["retention_until"], "message": f"This record cannot be deleted until {rec['retention_until']}. Archiving the worker keeps it."}
        if rtype == "injury_case":
            from routes.whs_injury_permits import RTW_RULES
            yrs = RTW_RULES.get(rec.get("jurisdiction"), {}).get("retention_years", 5)
            until = _years_from(rec.get("closed_at") or rec.get("created_at"), yrs)
            if until and until > today:
                return {"action": "blocked", "rule": f"Claim and return to work records are kept for {yrs} years in {rec.get('jurisdiction')}.", "kept_until": until.isoformat(),
                        "message": f"This case cannot be deleted until {until.isoformat()}."}
        if rtype == "document" and "health" in str(rec.get("doc_type") or rec.get("title") or "").lower():
            until = _years_from(rec.get("created_at"), 30)
            if until and until > today:
                return {"action": "blocked", "rule": "Health monitoring reports must be kept for 30 years.", "kept_until": until.isoformat(),
                        "message": f"This record cannot be deleted until {until.isoformat()}."}
        if rtype == "worker":
            n_inc = await db.incidents.count_documents({"workers_involved": rec["worker_id"]})
            n_lic = await db.licences.count_documents({"worker_id": rec["worker_id"], "deleted_at": {"$exists": False}})
            return {"action": "archive", "dependents": [f"{n_lic} credentials", f"{n_inc} incidents"],
                    "message": f"{name} will be archived, not deleted. Their history stays as evidence.", "typed": n_inc + n_lic > 0}
        if rtype == "site":
            n = await db.workers.count_documents({"site_ids": rec["site_id"], "archived_at": {"$exists": False}})
            m = await db.incidents.count_documents({"site_id": rec["site_id"]})
            return {"action": "archive", "dependents": [f"{n} assigned workers", f"{m} incidents"], "typed": True,
                    "message": f"{name} will be archived. Its {n} workers and {m} incidents keep their history."}
        if rtype == "credential":
            return {"action": "delete", "typed": True, "message": f"The {name} record will be removed from registers. The change is kept in the audit trail."}
        return {"action": "delete", "typed": True, "message": f"{name} will be removed. The change is kept in the audit trail."}

    @api_router.get("/records/{rtype}/{rid}/delete-check")
    async def delete_check(rtype: str, rid: str, current_user=Depends(get_current_user_dep)):
        _, _, rec, name = await load(rtype, rid, current_user)
        return {"record_type": rtype, "record_id": rid, "name": name, **await check(rtype, rec, name)}

    @api_router.post("/records/{rtype}/{rid}/undo")
    async def undo_delete(rtype: str, rid: str, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records", "Your access lets you view these records but not restore them.")
        coll, key, rec, name = await load(rtype, rid, current_user)
        if rtype == "site" and rec.get("status") == "archived":
            from plan_gates import assert_site_room
            await assert_site_room(db, current_user)
        upd = {"$unset": {"deleted_at": "", "deleted_by": "", "archived_at": "", "archived_by": ""}}
        if rtype == "site":
            upd["$set"] = {"status": "active"}
        await db[coll].update_one({key: rid}, upd)
        await log_audit(db, user=current_user, action="restore", record_type=rtype, record_id=rid, request=request, detail={"name": str(name)[:120]})
        return {"ok": True, "name": name}

    @api_router.post("/records/{rtype}/{rid}/delete")
    async def safe_delete(rtype: str, rid: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records", "Your access lets you view these records but not remove them.")
        coll, key, rec, name = await load(rtype, rid, current_user)
        res = await check(rtype, rec, name)
        if res["action"] == "blocked":
            raise HTTPException(423, {"error": "retention_block", **res})
        if res.get("typed", True) and (body.get("confirm_name") or "").strip().lower() != str(name).strip().lower():
            raise HTTPException(400, f"Type {name} exactly to confirm")
        now = now_iso()
        if rtype == "site":
            upd = {"status": "archived", "archived_at": now}
        elif res["action"] == "archive":
            upd = {"archived_at": now, "archived_by": current_user.user_id}
        else:
            upd = {"deleted_at": now, "deleted_by": current_user.user_id}
        await db[coll].update_one({key: rid}, {"$set": upd})
        await log_audit(db, user=current_user, action=res["action"], record_type=rtype, record_id=rid, request=request, detail={"name": str(name)[:120]})
        return {"ok": True, "action": res["action"], "name": name}
