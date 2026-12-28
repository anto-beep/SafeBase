"""Worker tools: credential submissions for supervisor approval, the ready-to-start check, and the supervisor crew overview."""
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import group_of, now_iso

APPROVERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")


def _days(exp):
    try:
        return (date.fromisoformat(str(exp)[:10]) - datetime.now(timezone.utc).date()).days
    except ValueError:
        return None


def register_worker_tools_routes(api_router, *, db, get_current_user_dep):
    def scope(acct):
        return {"$or": [{"account_id": acct}, {"user_id": acct}]}

    async def my_worker(user):
        return await db.workers.find_one({"linked_user_id": user.user_id, "deleted_at": None}, {"_id": 0}) or \
            await db.workers.find_one({**scope(account_id_for(user)), "email": user.email, "deleted_at": None}, {"_id": 0})

    async def my_creds(user):
        w = await my_worker(user)
        ids = [x for x in (user.user_id, (w or {}).get("worker_id")) if x]
        return await db.licences.find({"$and": [scope(account_id_for(user)), {"$or": [{"worker_id": {"$in": ids}}, {"holder_user_id": user.user_id}]},
                                                {"deleted_at": None}, {"archived": {"$ne": True}}]}, {"_id": 0}).to_list(200)

    # ---------- credential submissions ----------
    @api_router.post("/credentials/submissions")
    async def submit_credential(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        for k, label in (("licence_type", "the credential type"), ("expiry_date", "the expiry date"), ("file_id", "a photo of the credential")):
            if not str(body.get(k) or "").strip():
                raise HTTPException(422, f"Add {label}")
        if _days(body["expiry_date"]) is None:
            raise HTTPException(422, "Enter the expiry date as a date")
        f = await db.files.find_one({"file_id": body["file_id"], "account_id": acct}, {"_id": 0, "file_id": 1})
        if not f:
            raise HTTPException(422, "Upload the photo again")
        w = await my_worker(current_user)
        doc = {"submission_id": f"csub_{uuid.uuid4().hex[:10]}", "account_id": acct, "user_id": current_user.user_id, "user_name": current_user.name,
               "worker_id": (w or {}).get("worker_id"), "licence_type": str(body["licence_type"]).strip()[:80], "licence_number": str(body.get("licence_number") or "").strip()[:60],
               "issuing_authority": str(body.get("issuing_authority") or "").strip()[:80], "expiry_date": str(body["expiry_date"])[:10], "file_id": body["file_id"],
               "status": "pending", "created_at": now_iso()}
        await db.credential_submissions.insert_one({**doc})
        await db.files.update_one({"file_id": body["file_id"]}, {"$set": {"record_type": "credential_submission", "record_id": doc["submission_id"]}})
        async for u in db.users.find({"$or": [{"user_id": acct}, {"account_id": acct, "policy_group": {"$in": list(APPROVERS)}}], "suspended": {"$ne": True}}, {"_id": 0, "user_id": 1}):
            if u["user_id"] != current_user.user_id:
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": u["user_id"], "account_id": acct, "type": "credential_submission",
                                                   "title": f"{current_user.name} uploaded a {doc['licence_type']} to approve", "link": "/dashboard/licences?review=1",
                                                   "read": False, "created_at": now_iso()})
        return doc

    @api_router.get("/credentials/submissions")
    async def list_submissions(status: str = "", current_user=Depends(get_current_user_dep)):
        q = {"account_id": account_id_for(current_user)}
        if group_of(current_user) not in APPROVERS:
            q["user_id"] = current_user.user_id
        if status:
            q["status"] = status
        return await db.credential_submissions.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)

    async def decide(sid, user, approve, reason=""):
        if group_of(user) not in APPROVERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only a supervisor or manager can approve credentials."})
        acct = account_id_for(user)
        sub = await db.credential_submissions.find_one({"submission_id": sid, "account_id": acct}, {"_id": 0})
        if not sub:
            raise HTTPException(404, "Submission not found")
        if sub["status"] != "pending":
            raise HTTPException(409, f"Already {sub['status']}")
        if sub["user_id"] == user.user_id:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Someone else must approve your own credential."})
        upd = {"status": "approved" if approve else "rejected", "decided_by": user.user_id, "decided_by_name": user.name, "decided_at": now_iso(), "reason": reason[:300]}
        if approve:
            lic = {"licence_id": f"lic_{uuid.uuid4().hex[:10]}", "worker_id": sub.get("worker_id") or sub["user_id"], "holder_user_id": sub["user_id"],
                   "licence_type": sub["licence_type"], "licence_number": sub["licence_number"], "issuing_authority": sub["issuing_authority"] or None,
                   "expiry_date": sub["expiry_date"], "user_id": user.user_id, "account_id": acct, "verification_status": "verified", "verified_by": user.user_id,
                   "evidence_file_id": sub["file_id"], "source": "worker_upload", "created_at": now_iso()}
            await db.licences.insert_one({**lic})
            upd["licence_id"] = lic["licence_id"]
        await db.credential_submissions.update_one({"submission_id": sid}, {"$set": upd})
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": sub["user_id"], "account_id": acct, "type": "credential_decision",
                                           "title": f"Your {sub['licence_type']} was {'approved' if approve else 'not approved'}" + (f": {reason}" if reason and not approve else ""),
                                           "link": "/dashboard/licences?mine=1", "read": False, "created_at": now_iso()})
        return {**sub, **upd}

    @api_router.post("/credentials/submissions/{sid}/approve")
    async def approve(sid: str, current_user=Depends(get_current_user_dep)):
        return await decide(sid, current_user, True)

    @api_router.post("/credentials/submissions/{sid}/reject")
    async def reject(sid: str, body: dict, current_user=Depends(get_current_user_dep)):
        reason = str(body.get("reason") or "").strip()
        if not reason:
            raise HTTPException(422, "Say why so the worker can fix it")
        return await decide(sid, current_user, False, reason)

    # ---------- ready to start ----------
    async def checklist(user):
        acct, today = account_id_for(user), datetime.now(timezone.utc).date().isoformat()
        caps_doc = await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1}) or {}
        items = []
        if (caps_doc.get("industry") or "trades") == "trades":
            active = await db.swms.find({**scope(acct), "status": {"$nin": ["archived", "draft"]}, "deleted_at": None}, {"_id": 0, "swms_id": 1, "title": 1, "signatures": 1}).to_list(200)
            unsigned = [s for s in active if not any(x.get("user_id") == user.user_id for x in s.get("signatures") or [])]
            items.append({"key": "swms", "label": "SWMS signed", "ok": not unsigned, "detail": f"{len(unsigned)} to sign" if unsigned else "All signed", "path": "/dashboard/swms"})
        start = f"{today}T00:00:00"
        done = await db.assets.count_documents({**scope(acct), "prestarts": {"$elemMatch": {"at": {"$gte": start}, "$or": [{"by_id": user.user_id}, {"by": user.name}]}}})
        failed = await db.assets.count_documents({**scope(acct), "prestarts": {"$elemMatch": {"at": {"$gte": start}, "result": "fail", "$or": [{"by_id": user.user_id}, {"by": user.name}]}}})
        items.append({"key": "prestart", "label": "Pre-start done", "ok": done > 0 and not failed,
                      "detail": "A pre-start failed today. Do not operate" if failed else "Done today" if done else "No pre-start today", "path": "/dashboard/assets"})
        creds = await my_creds(user)
        bad = [c for c in creds if (_days(c.get("expiry_date")) or 0) < 0]
        items.append({"key": "credentials", "label": "Credentials current", "ok": not bad, "detail": f"{len(bad)} expired" if bad else f"{len(creds)} current" if creds else "None on file",
                      "path": "/dashboard/licences?mine=1"})
        last = await db.shift_checkins.find_one({"user_id": user.user_id, "date": today}, {"_id": 0})
        return {"date": today, "items": items, "ready": all(i["ok"] for i in items), "checked_in": last}

    @api_router.get("/shift/ready")
    async def ready_get(current_user=Depends(get_current_user_dep)):
        return await checklist(current_user)

    @api_router.post("/shift/ready")
    async def ready_post(current_user=Depends(get_current_user_dep)):
        c = await checklist(current_user)
        if not c["ready"]:
            raise HTTPException(409, {"error": "NOT_READY", "message": "Finish the items marked below before you start.", "items": c["items"]})
        doc = {"user_id": current_user.user_id, "name": current_user.name, "account_id": account_id_for(current_user), "date": c["date"], "at": now_iso(), "items": c["items"]}
        await db.shift_checkins.update_one({"user_id": current_user.user_id, "date": c["date"]}, {"$set": doc}, upsert=True)
        return {**c, "ready": True, "checked_in": doc}

    # ---------- supervisor crew overview ----------
    @api_router.get("/crew/overview")
    async def crew(current_user=Depends(get_current_user_dep)):
        if group_of(current_user) == "worker":
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "This view is for supervisors and managers."})
        acct, today = account_id_for(current_user), datetime.now(timezone.utc).date().isoformat()
        me = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "site_ids": 1, "scope_site_ids": 1}) or {}
        my_sites = me.get("scope_site_ids") or me.get("site_ids") or []
        wq = {**scope(acct), "deleted_at": None, "status": {"$nin": ["archived", "offboarded", "inactive"]}}
        if my_sites:
            wq["site_ids"] = {"$in": my_sites}
        workers = await db.workers.find(wq, {"_id": 0, "worker_id": 1, "name": 1, "role": 1, "linked_user_id": 1, "site_ids": 1}).to_list(1000)
        ids = [w["worker_id"] for w in workers]
        lic = await db.licences.find({**scope(acct), "worker_id": {"$in": ids}, "deleted_at": None, "archived": {"$ne": True}}, {"_id": 0, "worker_id": 1, "licence_type": 1, "expiry_date": 1}).to_list(5000)
        expired = [x for x in lic if (_days(x.get("expiry_date")) or 0) < 0]
        soon = [x for x in lic if 0 <= (_days(x.get("expiry_date")) or 99) <= 30]
        uids = [w["linked_user_id"] for w in workers if w.get("linked_user_id")]
        ready = await db.shift_checkins.find({"account_id": acct, "date": today, "user_id": {"$in": uids}}, {"_id": 0, "user_id": 1, "at": 1}).to_list(1000)
        ready_ids = {r["user_id"] for r in ready}
        site_names = {s["site_id"]: s.get("name") async for s in db.sites.find({**scope(acct)}, {"_id": 0, "site_id": 1, "name": 1})}
        open_actions = await db.capa_items.count_documents({**scope(acct), "status": {"$nin": ["closed", "verified", "cancelled"]}})
        overdue = await db.capa_items.count_documents({**scope(acct), "status": {"$nin": ["closed", "verified", "cancelled"]}, "due_date": {"$lt": today, "$ne": None}})
        week = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
        incidents = await db.incident_workflow.find({**scope(acct), "created_at": {"$gte": week}}, {"_id": 0, "incident_id": 1, "reference": 1, "title": 1, "stage": 1, "created_at": 1}).sort("created_at", -1).to_list(5)
        pending = await db.credential_submissions.count_documents({"account_id": acct, "status": "pending"})
        exp_by = {}
        for x in expired:
            exp_by.setdefault(x["worker_id"], []).append(x["licence_type"])
        rows = [{"worker_id": w["worker_id"], "name": w["name"], "role": w.get("role"), "sites": [site_names.get(s) for s in w.get("site_ids") or [] if site_names.get(s)],
                 "ready_today": w.get("linked_user_id") in ready_ids, "has_login": bool(w.get("linked_user_id")), "expired": exp_by.get(w["worker_id"], [])} for w in workers]
        return {"crew_size": len(workers), "ready_today": len(ready_ids), "with_login": len(uids), "credentials_expired": len(expired), "credentials_soon": len(soon),
                "open_actions": open_actions, "overdue_actions": overdue, "recent_incidents": incidents, "pending_credentials": pending,
                "sites": [site_names[s] for s in my_sites if s in site_names] or list(site_names.values())[:6], "crew": rows}
