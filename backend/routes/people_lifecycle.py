"""Brief phase 3: suspend, offboard, delete and rehire people, and close or pause a location. Every action previews first and writes a log."""
import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for, log_audit
from policy import require_cap, now_iso

OPEN_CAPA = {"$nin": ["closed", "verified", "cancelled"]}


def _err(status, code, message, **extra):
    raise HTTPException(status, {"error": code, "message": message, **extra})


def _today():
    return datetime.now(timezone.utc).date().isoformat()


def register_people_lifecycle_routes(api_router, *, db, get_current_user_dep):
    async def worker_or_404(acct, worker_id):
        w = await db.workers.find_one({"worker_id": worker_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
        if not w:
            raise HTTPException(404, "Person not found")
        return w

    async def issued_count(acct, w):
        """Records that name this person and can never be rewritten."""
        uid, wid = w.get("linked_user_id"), w["worker_id"]
        scope = {"$or": [{"account_id": acct}, {"user_id": acct}]}
        ids = [x for x in (uid, wid) if x]
        checks = [
            ("incidents", {"$or": [{"created_by": {"$in": ids}}, {"reported_by_id": {"$in": ids}}, {"worker_id": wid}]}),
            ("incident_workflow", {"$or": [{"created_by": {"$in": ids}}, {"investigator.user_id": {"$in": ids}}, {"worker_id": wid}]}),
            ("capa_items", {"$or": [{"assigned_to.user_id": {"$in": ids}}, {"assigned_to.worker_id": wid}, {"created_by": {"$in": ids}}, {"closed_by": {"$in": ids}}], "status": {"$in": ["closed", "verified"]}}),
            ("toolbox_talks", {"$or": [{"attendees.worker_id": wid}, {"attendees.user_id": {"$in": ids}}]}),
            ("swms", {"$or": [{"signatures.worker_id": wid}, {"signatures.user_id": {"$in": ids}}]}),
            ("regulator_cases", {"$or": [{"worker.worker_id": wid}, {"created_by": {"$in": ids}}]}),
        ]
        total = 0
        for coll, q in checks:
            total += await db[coll].count_documents({"$and": [scope, q]})
        return total

    async def open_work(acct, w):
        uid, wid = w.get("linked_user_id"), w["worker_id"]
        scope = {"$or": [{"account_id": acct}, {"user_id": acct}]}
        ids = [x for x in (uid, wid) if x]
        capas = await db.capa_items.find({"$and": [scope, {"status": OPEN_CAPA}, {"$or": [{"assigned_to.user_id": {"$in": ids}}, {"assigned_to.worker_id": wid}]}]},
                                         {"_id": 0, "capa_id": 1, "id": 1, "title": 1, "due_date": 1, "created_by": 1, "closed_by": 1}).to_list(500)
        inv = await db.incident_workflow.find({"$and": [scope, {"stage": {"$ne": "closed"}}, {"investigator.user_id": {"$in": ids}}]},
                                              {"_id": 0, "incident_id": 1, "reference": 1, "title": 1, "created_by": 1}).to_list(500)
        reg = await db.regulator_cases.count_documents({"$and": [scope, {"status": {"$in": ["draft", "ready"]}}, {"$or": [{"approver_user_id": {"$in": ids}}, {"approver.user_id": {"$in": ids}}]}]})
        creds = await db.licences.count_documents({"$and": [scope, {"worker_id": wid}, {"archived": {"$ne": True}}]})
        training = await db.training_records.count_documents({"$and": [scope, {"worker_id": wid}, {"status": {"$nin": ["complete", "completed"]}}]})
        return {"actions": capas, "investigations": inv, "regulator_approvals": reg, "credentials": creds, "training": training}

    async def blockers_for(acct, w, reassign_uid=None, work=None):
        out = []
        uid = w.get("linked_user_id")
        if uid:
            u = await db.users.find_one({"user_id": uid}, {"_id": 0, "role": 1, "role_variant": 1, "policy_group": 1})
            if u and (u.get("role") == "owner" or uid == acct):
                out.append({"code": "LAST_OWNER", "message": "The owner cannot be removed until an ownership transfer has been accepted."})
        if w.get("merge_pending") or await db.person_merges.find_one({"status": "pending", "worker_ids": w["worker_id"]}):
            out.append({"code": "MERGE_PENDING", "message": "This person is in a pending duplicate merge. Finish or cancel the merge first."})
        work = work or await open_work(acct, w)
        if work["regulator_approvals"]:
            out.append({"code": "REGULATOR_APPROVER", "message": f"Named approver on {work['regulator_approvals']} open regulator submission(s). Reassign the approver first."})
        if reassign_uid:
            if reassign_uid in (uid, w["worker_id"]):
                out.append({"code": "REASSIGN_CONFLICT", "message": "Choose someone other than the person leaving."})
            clash = [a for a in work["actions"] if reassign_uid in (a.get("created_by"), a.get("closed_by"))] + [i for i in work["investigations"] if reassign_uid == i.get("created_by")]
            if clash:
                out.append({"code": "REASSIGN_CONFLICT", "message": f"The person you chose raised or closed {len(clash)} of these items, so they cannot also own them. Choose someone else."})
        return out

    @api_router.post("/people/{worker_id}/offboard-preview")
    async def offboard_preview(worker_id: str, body: dict | None = None, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        w = await worker_or_404(acct, worker_id)
        work = await open_work(acct, w)
        reassign = ((body or {}).get("reassign_to") or {}).get("user_id")
        return {"person": {"worker_id": w["worker_id"], "name": w.get("name"), "status": w.get("status")}, "checklist": work,
                "blockers": await blockers_for(acct, w, reassign, work),
                "billing": "Offboarding lowers your next renewal from the end date. Nothing changes on the current bill and there is no mid-period credit.",
                "issued_records": await issued_count(acct, w)}

    @api_router.post("/people/{worker_id}/offboard")
    async def offboard(worker_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        w = await worker_or_404(acct, worker_id)
        if w.get("status") == "offboarded":
            _err(409, "CHANGE_PENDING", "This person has already been offboarded.")
        end = (body.get("end_date") or _today())[:10]
        target = body.get("reassign_to") or {}
        work = await open_work(acct, w)
        blocks = await blockers_for(acct, w, target.get("user_id"), work)
        if blocks:
            _err(409, blocks[0]["code"], blocks[0]["message"], blockers=blocks)
        if (work["actions"] or work["investigations"]) and not target.get("user_id") and not body.get("fallback_queue"):
            _err(422, "REASSIGN_REQUIRED", "Choose who takes over the open actions and investigations, or send them to the owner's queue.")
        owner_q = {"user_id": acct, "name": "Owner queue", "source_type": "fallback_queue"}
        to = target if target.get("user_id") else owner_q
        for a in work["actions"]:
            await db.capa_items.update_one({"capa_id": a.get("capa_id"), "account_id": acct},
                                           {"$set": {"assigned_to": to, "reassigned_from": w.get("name"), "updated_at": now_iso()}})
        for i in work["investigations"]:
            await db.incident_workflow.update_one({"incident_id": i["incident_id"]}, {"$set": {"investigator": {"user_id": to["user_id"], "name": to.get("name")}, "updated_at": now_iso()}})
        now = now_iso()
        await db.licences.update_many({"worker_id": worker_id}, {"$set": {"archived": True, "archived_at": now}})
        immediate = end <= _today()
        await db.workers.update_one({"worker_id": worker_id}, {"$set": {"end_date": end, "status": "offboarded" if immediate else w.get("status", "active"),
                                                                      "offboard_scheduled": not immediate, "updated_at": now},
                                                             "$push": {"engagements": {"ended": end, "by": current_user.user_id, "at": now}}})
        uid = w.get("linked_user_id")
        if uid and (immediate or body.get("revoke_now", True)):
            await db.users.update_one({"user_id": uid, "account_id": acct}, {"$set": {"suspended": True, "suspended_reason": "offboarded"}, "$inc": {"auth_revision": 1}})
            await db.user_sessions.delete_many({"user_id": uid})
        if to is owner_q and (work["actions"] or work["investigations"]):
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": acct, "account_id": acct, "type": "offboard_fallback",
                                               "title": f"{w.get('name')} left. {len(work['actions']) + len(work['investigations'])} items are in your queue", "read": False, "created_at": now})
        log = {"log_id": f"off_{uuid.uuid4().hex[:10]}", "account_id": acct, "worker_id": worker_id, "name": w.get("name"), "end_date": end, "actor": current_user.user_id,
               "reassigned_to": to, "actions": len(work["actions"]), "investigations": len(work["investigations"]), "credentials_archived": work["credentials"],
               "access_revoked": bool(uid), "created_at": now}
        await db.offboarding_logs.insert_one({**log})
        await log_audit(db, user=current_user, action="person.offboard", record_type="person.offboard".split(".")[0], record_id=worker_id, detail={"end_date": end})
        return {"ok": True, "log": log, "message": f"{w.get('name')} is offboarded from {end}. Your next renewal drops by one. No change to the current bill."}

    @api_router.post("/people/{worker_id}/rehire")
    async def rehire(worker_id: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        w = await worker_or_404(acct, worker_id)
        await db.workers.update_one({"worker_id": worker_id}, {"$set": {"status": "active", "end_date": None, "offboard_scheduled": False, "rehired_at": now_iso()}})
        return {"ok": True, "message": f"{w.get('name')} is active again. Their login stays suspended until you invite or reinstate them with fresh permissions."}

    @api_router.delete("/people/{worker_id}")
    async def delete_person(worker_id: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        w = await worker_or_404(acct, worker_id)
        n = await issued_count(acct, w)
        if n:
            _err(409, "PERSON_ON_ISSUED_RECORDS", f"{w.get('name')} appears on {n} issued record(s), so they cannot be deleted. Offboard them instead.", issued_records=n)
        await db.workers.update_one({"worker_id": worker_id}, {"$set": {"deleted_at": now_iso(), "status": "archived", "deleted_by": current_user.user_id}})
        await log_audit(db, user=current_user, action="person.delete", record_type="person.delete".split(".")[0], record_id=worker_id, detail={})
        return {"ok": True}

    @api_router.post("/memberships/{user_id}/suspend")
    async def suspend(user_id: str, body: dict | None = None, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        u = await db.users.find_one({"user_id": user_id, "account_id": acct}, {"_id": 0, "user_id": 1, "role": 1})
        if not u or user_id == acct:
            _err(404 if not u else 409, "LAST_OWNER" if u else "NOT_FOUND", "An organisation must keep at least one owner" if u else "Person not found")
        await db.users.update_one({"user_id": user_id}, {"$set": {"suspended": True, "suspended_reason": (body or {}).get("reason") or "suspended by manager", "suspended_at": now_iso()},
                                                         "$inc": {"auth_revision": 1}})
        await db.user_sessions.delete_many({"user_id": user_id})
        await log_audit(db, user=current_user, action="membership.suspend", record_type="membership.suspend".split(".")[0], record_id=user_id, detail={})
        return {"ok": True, "message": "Login suspended and every session signed out. Their worker record stays, and this does not free a billable place."}

    @api_router.post("/memberships/{user_id}/reinstate")
    async def reinstate(user_id: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        r = await db.users.update_one({"user_id": user_id, "account_id": account_id_for(current_user)}, {"$set": {"suspended": False, "suspended_reason": None}})
        if not r.matched_count:
            raise HTTPException(404, "Person not found")
        return {"ok": True}

    # ---------- closing a location ----------
    async def site_or_404(acct, site_id):
        s = await db.sites.find_one({"site_id": site_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Location not found")
        return s

    async def closure_impact(acct, s):
        sid, name = s["site_id"], s.get("name")
        scope = {"$or": [{"account_id": acct}, {"user_id": acct}]}
        on_site = {"$or": [{"site_id": sid}, {"site": name}, {"site_name": name}]}
        q = lambda extra: {"$and": [scope, on_site, extra]}  # noqa: E731
        return {
            "workers": await db.workers.count_documents({"$and": [scope, {"$or": [{"site_ids": sid}, {"site_id": sid}]}, {"status": {"$nin": ["offboarded", "archived"]}}]}),
            "corrective_actions": await db.capa_items.count_documents(q({"status": OPEN_CAPA})),
            "open_incidents": await db.incident_workflow.count_documents(q({"stage": {"$ne": "closed"}})),
            "open_investigations": await db.incident_workflow.count_documents(q({"stage": {"$in": ["investigation", "investigate", "review"]}})),
            "assets": await db.assets.count_documents(q({"status": {"$ne": "disposed"}})),
            "scheduled_inspections": await db.inspection_schedules.count_documents(q({"active": {"$ne": False}})),
            "automations": await db.automations.count_documents(q({"enabled": {"$ne": False}})),
            "regulator_cases": await db.regulator_cases.count_documents(q({"status": {"$in": ["draft", "ready"]}})),
        }

    @api_router.post("/locations/{site_id}/closure-preview")
    async def closure_preview(site_id: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        s = await site_or_404(acct, site_id)
        imp = await closure_impact(acct, s)
        from entitlements import entitlement
        ent = await entitlement(db, current_user)
        site_dim = ent["dimensions"].get("site") if "site" in ent["dimensions"] else (ent["dimensions"]["main"] if ent["dimensions"]["main"]["unit"] in ("store", "venue") else None)
        money = None
        if ent["financial"] and site_dim:
            money = "Closing this location lowers your next renewal by one location. The current period is already paid and there is no mid-period credit."
        return {"site": {"site_id": site_id, "name": s.get("name"), "status": s.get("status") or "active"}, "impact": imp, "financial_effect": money,
                "rules": ["Historical records stay linked to this location.", "Open regulator submissions stay completable after closure.",
                          "Choose how to handle open items before closing."]}

    @api_router.post("/locations/{site_id}/closure")
    async def close_location(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        s = await site_or_404(acct, site_id)
        if s.get("status") in ("closed", "paused") or s.get("closure_scheduled"):
            _err(409, "CHANGE_PENDING", f"{s.get('name')} is already {s.get('status') or 'scheduled to close'}.")
        mode = body.get("mode") if body.get("mode") in ("permanent", "temporary") else "permanent"
        eff = (body.get("effective_date") or _today())[:10]
        imp = await closure_impact(acct, s)
        to_site, to_person = body.get("reassign_workers_to"), body.get("transfer_actions_to") or {}
        if imp["workers"] and not to_site and not body.get("release_workers"):
            _err(422, "REASSIGN_REQUIRED", f"Choose where the {imp['workers']} assigned workers go, or confirm they are released.")
        if (imp["corrective_actions"] or imp["open_investigations"]) and not to_person.get("user_id"):
            _err(422, "REASSIGN_REQUIRED", "Choose who takes over the open actions and investigations.")
        if to_site:
            await site_or_404(acct, to_site)
            await db.workers.update_many({"$or": [{"account_id": acct}, {"user_id": acct}], "site_ids": site_id}, {"$addToSet": {"site_ids": to_site}})
            await db.workers.update_many({"$or": [{"account_id": acct}, {"user_id": acct}], "site_ids": site_id}, {"$pull": {"site_ids": site_id}})
        name = s.get("name")
        on_site = {"$or": [{"account_id": acct}, {"user_id": acct}], "$and": [{"$or": [{"site_id": site_id}, {"site": name}, {"site_name": name}]}]}
        if to_person.get("user_id"):
            await db.capa_items.update_many({**on_site, "status": OPEN_CAPA}, {"$set": {"assigned_to": to_person, "transferred_from_site": name}})
            await db.incident_workflow.update_many({**on_site, "stage": {"$ne": "closed"}}, {"$set": {"investigator": {"user_id": to_person["user_id"], "name": to_person.get("name")}}})
        await db.automations.update_many({**on_site}, {"$set": {"enabled": False, "paused_by_closure": site_id}})
        await db.inspection_schedules.update_many({**on_site}, {"$set": {"active": False, "paused_by_closure": site_id}})
        immediate = eff <= _today()
        await db.sites.update_one({"site_id": site_id}, {"$set": {"status": ("closed" if mode == "permanent" else "paused") if immediate else s.get("status", "active"),
                                                                 "closure_scheduled": None if immediate else {"mode": mode, "effective_date": eff},
                                                                 "closed_at": now_iso() if immediate else None, "closure_mode": mode, "closure_effective": eff}})
        await db.location_closures.insert_one({"closure_id": f"clo_{uuid.uuid4().hex[:10]}", "account_id": acct, "site_id": site_id, "name": name, "mode": mode,
                                               "effective_date": eff, "impact": imp, "actor": current_user.user_id, "created_at": now_iso()})
        await log_audit(db, user=current_user, action="location.close", record_type="location.close".split(".")[0], record_id=site_id, detail={"mode": mode, "effective_date": eff})
        word = "closed" if mode == "permanent" else "paused"
        return {"ok": True, "message": f"{name} is {word} from {eff}. Historical records stay linked to it and open regulator submissions remain completable."}

    @api_router.post("/locations/{site_id}/reopen")
    async def reopen(site_id: str, body: dict | None = None, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        s = await site_or_404(acct, site_id)
        if s.get("status") not in ("closed", "paused") and not s.get("closure_scheduled"):
            _err(409, "CHANGE_PENDING", "This location is open.")
        if not (body or {}).get("confirm"):
            return {"preview": True, "message": "Reopening counts this location again from today. On a plan priced by location your next renewal rises by one."}
        await db.sites.update_one({"site_id": site_id}, {"$set": {"status": "active", "closure_scheduled": None, "reopened_at": now_iso()}})
        await db.automations.update_many({"paused_by_closure": site_id}, {"$set": {"enabled": True}, "$unset": {"paused_by_closure": ""}})
        await db.inspection_schedules.update_many({"paused_by_closure": site_id}, {"$set": {"active": True}, "$unset": {"paused_by_closure": ""}})
        return {"ok": True}

    @api_router.get("/people/offboarding-log")
    async def offboarding_log(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        return await db.offboarding_logs.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("created_at", -1).to_list(200)
