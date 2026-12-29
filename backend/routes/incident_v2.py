"""Incident workspace: staged forms (triage, manager response, WHS response, close out, coding), restriction, public incidents."""
import re
import secrets
import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for, role_tier
from incident_forms import FORMS, STAGE_ORDER, STAGE_LABEL, to_json, missing_required


def now():
    return datetime.now(timezone.utc).isoformat()


def register_incident_v2(api_router, *, db, get_current_user_dep):
    async def form(key, acct=None):
        cfg = await db.form_configs.find_one({"form_key": key, "account_id": acct, "status": "live"}, {"_id": 0}, sort=[("version", -1)]) if acct else None
        return cfg["form"] if cfg else to_json(FORMS[key])

    async def can_view(doc, user):
        uid = user.user_id
        if uid in (doc.get("restricted_to") or []) or uid == doc.get("reporter_id") or uid == (doc.get("investigator") or {}).get("user_id"):
            return True
        if uid in (doc.get("reviewer_ids") or []) and not doc.get("restricted_to"):
            return True
        if doc.get("restricted_to"):
            return False
        if uid == doc.get("user_id"):
            return True
        owner = await db.users.find_one({"user_id": doc.get("user_id")}, {"_id": 0, "account_id": 1, "user_id": 1})
        same = owner and (owner.get("account_id") or owner["user_id"]) == account_id_for(user)
        return bool(same and role_tier(user) >= 2)

    async def load(incident_id, user):
        doc = await db.incident_workflow.find_one({"incident_id": incident_id}, {"_id": 0})
        if not doc or not await can_view(doc, user):
            raise HTTPException(404, "Incident not found")
        return doc

    def stage_state(doc):
        v2 = doc.get("stages_v2") or {}
        done = {s for s, d in v2.items() if d.get("completed_at")}
        done.add("lodgement")
        needs_coding = (v2.get("close_out", {}).get("data") or {}).get("requires_coding") != "No"
        order = [s for s in STAGE_ORDER if s != "coding" or needs_coding]
        current = next((s for s in order if s not in done), None)
        return order, done, current

    def is_responder(user, doc):
        if doc.get("restricted_to") and user.user_id not in doc["restricted_to"] and user.user_id != doc.get("reporter_id") and user.user_id != (doc.get("investigator") or {}).get("user_id"):
            return False
        return role_tier(user) >= 2 or user.user_id in (doc.get("restricted_to") or []) or user.user_id == doc.get("user_id") or user.user_id == (doc.get("investigator") or {}).get("user_id") or user.user_id in (doc.get("reviewer_ids") or [])

    async def notify_investigator(doc, actor, title, body):
        inv = (doc.get("investigator") or {}).get("user_id")
        if inv and inv != actor.user_id:
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": inv, "tone": "task", "tag": "Incident", "type": "incident_investigation",
                                               "title": title, "body": body, "link": f"/dashboard/incidents/{doc['incident_id']}", "read": False, "created_at": now()})

    @api_router.put("/incident-workflow/{incident_id}/investigator")
    async def set_investigator(incident_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        doc = await load(incident_id, current_user)
        if role_tier(current_user) < 2:
            raise HTTPException(403, "Only a manager, supervisor, Admin or Owner can name the investigator")
        inv = body.get("investigator") or {}
        if not inv.get("user_id"):
            raise HTTPException(400, "Choose a person in your business as the investigator")
        u = await db.users.find_one({"user_id": inv["user_id"]}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "account_id": 1})
        if not u or (u.get("account_id") or u["user_id"]) != account_id_for(current_user):
            raise HTTPException(400, "The investigator must be a user in your business")
        val = {"user_id": u["user_id"], "display_name": u.get("name") or u.get("email"), "assigned_by": current_user.name, "assigned_at": now()}
        await db.incident_workflow.update_one({"incident_id": incident_id}, {"$set": {"investigator": val, "updated_at": now()},
                                                                             "$push": {"audit_log": {"at": now(), "user_id": current_user.user_id, "user_name": current_user.name, "field": "investigator", "value": val["display_name"]}}})
        await notify_investigator({**doc, "investigator": val}, current_user, f"You are investigating {doc.get('reference') or ''} {doc.get('title') or 'an incident'}".strip(),
                                  f"{current_user.name} named you as the investigator. The next steps are in the incident record.")
        return {"investigator": val}

    async def checks_state(doc):
        iid = doc["incident_id"]
        conf = await db.notifiable_determinations.find_one({"incident_id": iid, "confirmed_at": {"$ne": None}}, {"_id": 0, "confirmed_at": 1, "confirmed_by": 1, "outcome": 1})
        fails = await db.control_failures.count_documents({"incident_id": iid})
        return {"notifiable": {"done": bool(conf), "by": (conf or {}).get("confirmed_by"), "at": (conf or {}).get("confirmed_at")},
                "controls": {"done": bool(fails or doc.get("controls_reviewed_at")), "failures": fails, "none_failed": bool(doc.get("controls_reviewed_at")) and not fails,
                             "by": doc.get("controls_reviewed_by"), "at": doc.get("controls_reviewed_at")}}

    # Investigation checks sit between workflow stages so they cannot be skipped.
    CHECK_BEFORE = {"manager_response": ("notifiable", "Notifiable Check"), "whs_response": ("controls", "Failed Controls")}

    @api_router.post("/incident-workflow/{incident_id}/controls-reviewed")
    async def controls_reviewed(incident_id: str, current_user=Depends(get_current_user_dep)):
        doc = await load(incident_id, current_user)
        if not is_responder(current_user, doc):
            raise HTTPException(403, "Only the responder for this incident can confirm the controls check")
        await db.incident_workflow.update_one({"incident_id": incident_id}, {"$set": {"controls_reviewed_at": now(), "controls_reviewed_by": current_user.name},
                                                                             "$push": {"audit_log": {"at": now(), "user_id": current_user.user_id, "user_name": current_user.name, "field": "controls_reviewed_none_failed"}}})
        return {"ok": True}

    @api_router.get("/incident-forms/{key}")
    async def get_form(key: str, current_user=Depends(get_current_user_dep)):
        if key not in FORMS:
            raise HTTPException(404, "Unknown form")
        return await form(key, account_id_for(current_user))

    @api_router.get("/incident-workflow/{incident_id}/workspace")
    async def workspace(incident_id: str, current_user=Depends(get_current_user_dep)):
        doc = await load(incident_id, current_user)
        order, done, current = stage_state(doc)
        if doc.get("anonymous") and current_user.user_id != doc.get("reporter_id"):
            doc["created_by_name"] = "Anonymous"
            doc.pop("reporter_id", None)
        is_reporter = current_user.user_id == doc.get("reporter_id") or (current_user.user_id == doc.get("created_by") and not doc.get("restricted_to"))
        responder = is_responder(current_user, doc)
        return {"incident": doc, "stages": [{"key": s, "label": STAGE_LABEL[s], "done": s in done, "current": s == current} for s in order],
                "current": current, "forms": {s: await form(s, account_id_for(current_user)) for s in order if s != "lodgement"},
                "can_edit_lodgement": is_reporter and "triage" not in done, "can_respond": responder, "can_assign": role_tier(current_user) >= 2, "checks": await checks_state(doc)}

    @api_router.put("/incident-workflow/{incident_id}/stage/{stage}")
    async def save_stage(incident_id: str, stage: str, body: dict, current_user=Depends(get_current_user_dep)):
        doc = await load(incident_id, current_user)
        data = body.get("data") or {}
        order, done, current = stage_state(doc)
        if stage == "lodgement":
            if "triage" in done:
                raise HTTPException(409, "The lodgement is locked once triage is complete")
            await db.incident_workflow.update_one({"incident_id": incident_id}, {"$set": {"submission": {**(doc.get("submission") or {}), **data}, "updated_at": now()},
                                                                                     "$push": {"audit_log": {"at": now(), "user_id": current_user.user_id, "user_name": current_user.name, "field": "lodgement_edited"}}})
            return {"ok": True}
        if stage not in FORMS or stage not in order:
            raise HTTPException(400, "Unknown stage")
        if stage not in done and stage != current:
            raise HTTPException(409, f"Complete {STAGE_LABEL.get(current, current)} first. Stages are completed in order.")
        if not is_responder(current_user, doc):
            raise HTTPException(403, "Only the responder for this incident can complete this stage")
        upd = {f"stages_v2.{stage}.data": data, f"stages_v2.{stage}.saved_at": now(), f"stages_v2.{stage}.saved_by": current_user.name, "updated_at": now()}
        if body.get("complete"):
            miss = missing_required(await form(stage, account_id_for(current_user)), data)
            none_re = re.compile(r"^(none|none of these|not applicable|n/a)$", re.I)
            mixed = [k for k, v in data.items() if isinstance(v, list) and len(v) > 1 and any(isinstance(x, str) and none_re.match(x.strip()) for x in v)]
            if mixed:
                raise HTTPException(400, "\"None of these\" cannot be combined with other answers")
            gate = CHECK_BEFORE.get(stage)
            if gate and not (await checks_state(doc))[gate[0]]["done"]:
                raise HTTPException(409, f"Complete the {gate[1]} step first")
            if miss:
                raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
            upd[f"stages_v2.{stage}.completed_at"] = now()
            upd[f"stages_v2.{stage}.completed_by"] = current_user.name
            sev = data.get("severity")
            if sev:
                upd["severity_label"] = sev
                upd["severity"] = ["Insignificant", "Minor", "Moderate", "Major", "Catastrophic"].index(sev) + 1
            if stage == "triage" and data.get("restricted") == "Yes" and not doc.get("restricted_to"):
                upd["restricted_to"] = [current_user.user_id]
            nxt = order[order.index(stage) + 1] if order.index(stage) + 1 < len(order) else None
            if stage == "close_out" and data.get("requires_coding") == "No":
                nxt = None
            upd["stage"] = {"triage": "investigation", "manager_response": "investigation", "whs_response": "actions", "close_out": "closed" if not nxt else "actions", "coding": "closed"}.get(stage, doc.get("stage"))
            upd[f"stage_timestamps.{stage}"] = now()
        await db.incident_workflow.update_one({"incident_id": incident_id}, {"$set": upd, "$push": {"audit_log": {"at": now(), "user_id": current_user.user_id, "user_name": current_user.name,
                                                                                                                  "field": f"{stage}_{'completed' if body.get('complete') else 'saved'}"}}})
        if body.get("complete") and nxt:
            await notify_investigator(doc, current_user, f"Next step ready: {STAGE_LABEL.get(nxt, nxt)} for {doc.get('reference') or doc.get('title')}",
                                      f"{current_user.name} submitted {STAGE_LABEL.get(stage, stage)}.")
        return {"ok": True, "completed": bool(body.get("complete"))}

    @api_router.get("/incident-workflow-mine")
    async def my_reports(current_user=Depends(get_current_user_dep)):
        rows = await db.incident_workflow.find({"$or": [{"reporter_id": current_user.user_id}, {"created_by": current_user.user_id}]},
                                               {"_id": 0, "incident_id": 1, "reference": 1, "title": 1, "stage": 1, "created_at": 1, "stages_v2": 1}).sort("created_at", -1).to_list(200)
        out = []
        for r in rows:
            order, done, current = stage_state(r)
            out.append({**{k: r.get(k) for k in ("incident_id", "reference", "title", "stage", "created_at")}, "progress": round(len(done) * 100 / len(order)), "current": STAGE_LABEL.get(current, "Closed")})
        return {"incidents": out}

    # Public incidents
    async def responders(acct):
        rows = await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}], "role_variant": {"$in": ["safety", "safety_manager", "safety_lead", "whs_supervisor", "supervisor"]}},
                                   {"_id": 0, "user_id": 1, "email": 1, "name": 1}).to_list(50)
        return rows or await db.users.find({"user_id": acct}, {"_id": 0, "user_id": 1, "email": 1, "name": 1}).to_list(1)

    @api_router.get("/public-incidents/link")
    async def public_link(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "public_incident_token": 1})
        tok = (owner or {}).get("public_incident_token")
        if not tok:
            tok = secrets.token_urlsafe(12)
            await db.users.update_one({"user_id": acct}, {"$set": {"public_incident_token": tok}})
        return {"token": tok, "path": f"/report-incident/{tok}"}

    @api_router.get("/public/incident-form/{token}")
    async def public_form(token: str):
        owner = await db.users.find_one({"public_incident_token": token}, {"_id": 0, "user_id": 1, "business_name": 1, "company_name": 1})
        if not owner:
            raise HTTPException(404, "This incident reporting link is not valid")
        return {"organisation": owner.get("business_name") or owner.get("company_name") or "this organisation", "form": await form("public_incident", owner.get("user_id"))}

    @api_router.post("/public/incidents/{token}")
    async def public_submit(token: str, body: dict):
        owner = await db.users.find_one({"public_incident_token": token}, {"_id": 0, "user_id": 1, "business_name": 1})
        if not owner:
            raise HTTPException(404, "This incident reporting link is not valid")
        data = body.get("data") or {}
        miss = missing_required(await form("public_incident", owner["user_id"]), data)
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        n = await db.counters.find_one_and_update({"_id": f"pub_inc_{owner['user_id']}"}, {"$inc": {"n": 1}}, upsert=True, return_document=True)
        rec = {"public_id": f"pin_{uuid.uuid4().hex[:10]}", "number": f"PUB-{n['n']:04d}", "account_id": owner["user_id"], "data": data, "status": "pending", "created_at": now()}
        fids = [f for f in (body.get("file_ids") or []) if isinstance(f, str)][:10]
        if fids:
            await db.files.update_many({"file_id": {"$in": fids}, "account_id": owner["user_id"], "record_type": "public_incident_pending", "record_id": token},
                                       {"$set": {"record_type": "public_incident", "record_id": rec["public_id"]}})
            rec["data"]["files"] = fids
        await db.public_incidents.insert_one(dict(rec))
        from routes.email_util import send_email
        for r in await responders(owner["user_id"]):
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": r["user_id"], "tone": "task", "tag": "Public incident", "type": "public_incident",
                                               "title": f"Public incident {rec['number']} needs review", "body": (data.get("description") or "")[:160], "link": "/dashboard/public-incidents", "read": False, "created_at": now()})
            if r.get("email"):
                await send_email(to=r["email"], subject=f"Public incident {rec['number']} needs review",
                                 html=f"<p>A member of the public reported an incident on {data.get('date')} at {data.get('location')}.</p><p>{data.get('description', '')[:600]}</p><p>Review it in SafeBase under Public incidents.</p>")
        return {"ok": True, "number": rec["number"]}

    @api_router.get("/public-incidents")
    async def public_list(status: str = "", current_user=Depends(get_current_user_dep)):
        from policy import group_of
        if group_of(current_user) == "worker":
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Public incident reports are reviewed by supervisors and managers."})
        f = {"account_id": account_id_for(current_user)}
        if status:
            f["status"] = status
        return {"incidents": await db.public_incidents.find(f, {"_id": 0}).sort("created_at", -1).to_list(500)}

    @api_router.post("/public-incidents/{public_id}/review")
    async def public_review(public_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        if role_tier(current_user) < 1:
            raise HTTPException(403, "Only the safety manager or WHS supervisor can review public incidents")
        acct = account_id_for(current_user)
        rec = await db.public_incidents.find_one({"public_id": public_id, "account_id": acct}, {"_id": 0})
        if not rec or rec["status"] != "pending":
            raise HTTPException(404, "Pending public incident not found")
        decision = body.get("decision")
        if decision not in ("approve", "reject"):
            raise HTTPException(400, "Approve or reject the incident")
        if decision == "reject" and not (body.get("reason") or "").strip():
            raise HTTPException(400, "Give a reason for rejecting")
        upd = {"status": "approved" if decision == "approve" else "rejected", "reviewed_by": current_user.name, "reviewed_at": now(), "reason": body.get("reason")}
        if decision == "approve":
            d = rec["data"]
            year = datetime.now(timezone.utc).year
            c = await db.incident_counters.find_one_and_update({"user_id": acct, "year": year}, {"$inc": {"seq": 1}}, upsert=True, return_document=True)
            inc_id = f"inc_{uuid.uuid4().hex[:10]}"
            await db.incident_workflow.insert_one({
                "user_id": acct, "incident_id": inc_id, "reference": f"INC-{year}-{c['seq']:04d}", "title": (d.get("description") or "Public incident")[:80],
                "stage": "reported", "stages_done": [], "stage_timestamps": {"reported": now()}, "created_at": now(), "created_by": None,
                "created_by_name": f"{d.get('reporter_name')} (public)", "source": "public", "public_id": public_id, "site": d.get("location"),
                "submission": {"involved_type": "other", "description": d.get("description"), "date": d.get("date"), "time": d.get("time"), "site": d.get("location"),
                               "was_hurt": (d.get("was_hurt") or "").lower(), "treatments": d.get("treatment"), "witnesses": [{"name": d.get("witnesses")}] if d.get("witnesses") else [],
                               "involved_people": [{"name": d.get("reporter_name"), "email": d.get("reporter_email"), "phone": d.get("reporter_phone")}]},
                "audit_log": [{"at": now(), "user_id": current_user.user_id, "user_name": current_user.name, "field": "approved_from_public", "new": rec["number"]}]})
            if d.get("files"):
                for f in await db.files.find({"file_id": {"$in": d["files"]}, "account_id": acct}, {"_id": 0}).to_list(20):
                    await db.files.insert_one({**f, "file_id": f"fil_{uuid.uuid4().hex[:12]}", "record_type": "incident", "record_id": inc_id})
            upd["incident_id"] = inc_id
        await db.public_incidents.update_one({"public_id": public_id}, {"$set": upd})
        return {**rec, **upd}

    @api_router.get("/people-directory")
    async def people_directory(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        users = await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}], "is_training": {"$ne": True} if not getattr(current_user, "is_training", False) else True},
                                    {"_id": 0, "user_id": 1, "name": 1, "role_variant": 1, "role_title": 1, "email": 1}).to_list(1000)
        team = [u["user_id"] for u in users] or [acct]
        workers = await db.workers.find({"$or": [{"account_id": acct}, {"user_id": {"$in": team}}], "deleted_at": {"$in": [None]}},
                                        {"_id": 0, "worker_id": 1, "name": 1, "role": 1, "email": 1}).to_list(2000)
        emails = {(u.get("email") or "").lower() for u in users}
        out = [{"id": u["user_id"], "kind": "user", "name": u.get("name") or u.get("email"), "role": u.get("role_title") or (u.get("role_variant") or "").replace("_", " ").title()} for u in users]
        out += [{"id": w["worker_id"], "kind": "worker", "name": w.get("name"), "role": w.get("role")} for w in workers if (w.get("email") or "").lower() not in emails or not w.get("email")]
        return {"people": sorted(out, key=lambda x: (x["name"] or "").lower())}

    # Drafts for any form, with organisation reminder settings
    @api_router.post("/drafts")
    async def save_draft(body: dict, current_user=Depends(get_current_user_dep)):
        did = body.get("draft_id") or f"drf_{uuid.uuid4().hex[:10]}"
        await db.drafts.update_one({"draft_id": did, "user_id": current_user.user_id}, {"$set": {
            "draft_id": did, "user_id": current_user.user_id, "account_id": account_id_for(current_user), "form_key": body.get("form_key") or "form",
            "title": body.get("title") or "Draft", "link": body.get("link"), "data": body.get("data") or {}, "updated_at": now(), "reminded_at": None},
            "$setOnInsert": {"created_at": now()}}, upsert=True)
        return {"draft_id": did}

    @api_router.get("/drafts")
    async def list_drafts(current_user=Depends(get_current_user_dep)):
        return {"drafts": await db.drafts.find({"user_id": current_user.user_id, "deleted_at": None}, {"_id": 0, "data": 0}).sort("updated_at", -1).to_list(200)}

    @api_router.get("/drafts/{draft_id}")
    async def get_draft(draft_id: str, current_user=Depends(get_current_user_dep)):
        d = await db.drafts.find_one({"draft_id": draft_id, "user_id": current_user.user_id}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Draft not found")
        return d

    @api_router.delete("/drafts/{draft_id}")
    async def delete_draft(draft_id: str, current_user=Depends(get_current_user_dep)):
        await db.drafts.update_one({"draft_id": draft_id, "user_id": current_user.user_id}, {"$set": {"deleted_at": now()}})
        return {"ok": True}

    @api_router.get("/draft-settings")
    async def get_draft_settings(current_user=Depends(get_current_user_dep)):
        o = await db.users.find_one({"user_id": account_id_for(current_user)}, {"_id": 0, "draft_reminder_days": 1, "draft_reminder_enabled": 1})
        return {"enabled": (o or {}).get("draft_reminder_enabled", True), "days": (o or {}).get("draft_reminder_days", 3)}

    @api_router.put("/draft-settings")
    async def put_draft_settings(body: dict, current_user=Depends(get_current_user_dep)):
        if role_tier(current_user) < 2:
            raise HTTPException(403, "Only owners, admins and safety managers can change draft reminders")
        days = int(body.get("days") or 3)
        if days < 1 or days > 60:
            raise HTTPException(400, "Choose between 1 and 60 days")
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": {"draft_reminder_days": days, "draft_reminder_enabled": bool(body.get("enabled", True))}})
        return {"enabled": bool(body.get("enabled", True)), "days": days}

    async def run_draft_reminders():
        from datetime import timedelta
        sent = 0
        async for o in db.users.find({"draft_reminder_enabled": {"$ne": False}, "$or": [{"account_id": None}, {"account_id": {"$exists": False}}]}, {"_id": 0, "user_id": 1, "draft_reminder_days": 1}):
            cutoff = (datetime.now(timezone.utc) - timedelta(days=o.get("draft_reminder_days") or 3)).isoformat()
            async for d in db.drafts.find({"account_id": o["user_id"], "deleted_at": None, "updated_at": {"$lt": cutoff}, "$or": [{"reminded_at": None}, {"reminded_at": {"$lt": cutoff}}]}):
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": d["user_id"], "tone": "task", "tag": "Draft", "type": "draft_reminder",
                                                   "title": f"A gentle reminder: {d['title']} is still a draft", "body": "You started this a few days ago. Pick up where you left off and press Submit when it is ready.",
                                                   "link": f"{d.get('link') or '/dashboard'}{'&' if '?' in (d.get('link') or '') else '?'}resume_draft={d['draft_id']}",
                                                   "read": False, "created_at": now()})
                await db.drafts.update_one({"draft_id": d["draft_id"]}, {"$set": {"reminded_at": now()}})
                sent += 1
        return sent

    @api_router.post("/drafts/run-reminders")
    async def drafts_run(current_user=Depends(get_current_user_dep)):
        if role_tier(current_user) < 2:
            raise HTTPException(403, "Not allowed")
        return {"sent": await run_draft_reminders()}

    api_router.run_draft_reminders = run_draft_reminders

    @api_router.get("/inbox-count")
    async def inbox_count(current_user=Depends(get_current_user_dep)):
        unread = await db.notifications.count_documents({"user_id": current_user.user_id, "read": {"$ne": True}})
        drafts = await db.drafts.count_documents({"user_id": current_user.user_id, "deleted_at": None})
        return {"unread": unread, "drafts": drafts, "total": unread + drafts}

    # Form configuration: admins edit, stage, approve, see history and revert. Data is never deleted.
    def is_admin(u):
        return (getattr(u, "role_variant", None) or getattr(u, "role", "") or "").lower() in ("owner", "admin") or getattr(u, "is_super", False)

    def need_admin(u):
        if not is_admin(u):
            raise HTTPException(403, "Only admins can configure forms")

    @api_router.get("/form-config")
    async def form_list(current_user=Depends(get_current_user_dep)):
        need_admin(current_user)
        acct = account_id_for(current_user)
        out = []
        for k, f in FORMS.items():
            staged = await db.form_configs.count_documents({"form_key": k, "account_id": acct, "status": "staged"})
            out.append({"key": k, "label": f["label"], "staged": bool(staged)})
        return {"forms": out}

    @api_router.get("/form-config/{key}")
    async def form_detail(key: str, current_user=Depends(get_current_user_dep)):
        need_admin(current_user)
        if key not in FORMS:
            raise HTTPException(404, "Unknown form")
        acct = account_id_for(current_user)
        staged = await db.form_configs.find_one({"form_key": key, "account_id": acct, "status": "staged"}, {"_id": 0})
        hist = await db.form_configs.find({"form_key": key, "account_id": acct, "status": {"$in": ["live", "superseded"]}}, {"_id": 0, "form": 0}).sort("version", -1).to_list(100)
        return {"live": await form(key, acct), "staged": staged, "history": hist}

    @api_router.put("/form-config/{key}/stage")
    async def form_stage(key: str, body: dict, current_user=Depends(get_current_user_dep)):
        need_admin(current_user)
        acct = account_id_for(current_user)
        new = body.get("form") or {}
        live = await form(key, acct)
        keys = {f["key"] for s in new.get("sections", []) for f in s.get("fields", [])}
        dropped = [f for s in live["sections"] for f in s["fields"] if f["key"] not in keys]
        if dropped:
            new.setdefault("sections", []).append({"key": "retired", "label": "Retired fields", "fields": [{**f, "hidden": True, "required": False} for f in dropped]})
        for s in new.get("sections", []):
            if not s.get("label") or any(not f.get("key") or not f.get("label") for f in s.get("fields", [])):
                raise HTTPException(400, "Every section and field needs a name")
        await db.form_configs.update_one({"form_key": key, "account_id": acct, "status": "staged"},
                                         {"$set": {"form": new, "staged_by": current_user.name, "staged_at": now(), "note": body.get("note") or ""}}, upsert=True)
        return {"ok": True, "retired": [f["label"] for f in dropped]}

    @api_router.post("/form-config/{key}/approve")
    async def form_approve(key: str, current_user=Depends(get_current_user_dep)):
        need_admin(current_user)
        acct = account_id_for(current_user)
        st = await db.form_configs.find_one({"form_key": key, "account_id": acct, "status": "staged"})
        if not st:
            raise HTTPException(404, "No staged change to approve")
        last = await db.form_configs.find_one({"form_key": key, "account_id": acct, "status": "live"}, sort=[("version", -1)])
        await db.form_configs.update_many({"form_key": key, "account_id": acct, "status": "live"}, {"$set": {"status": "superseded"}})
        await db.form_configs.update_one({"_id": st["_id"]}, {"$set": {"status": "live", "version": ((last or {}).get("version") or 0) + 1, "approved_by": current_user.name, "approved_at": now()}})
        return {"ok": True, "version": ((last or {}).get("version") or 0) + 1}

    @api_router.delete("/form-config/{key}/stage")
    async def form_discard(key: str, current_user=Depends(get_current_user_dep)):
        need_admin(current_user)
        await db.form_configs.update_one({"form_key": key, "account_id": account_id_for(current_user), "status": "staged"}, {"$set": {"status": "discarded", "discarded_at": now()}})
        return {"ok": True}

    @api_router.post("/form-config/{key}/revert/{version}")
    async def form_revert(key: str, version: int, current_user=Depends(get_current_user_dep)):
        need_admin(current_user)
        acct = account_id_for(current_user)
        old = await db.form_configs.find_one({"form_key": key, "account_id": acct, "version": version}, {"_id": 0})
        if not old:
            raise HTTPException(404, "Version not found")
        await db.form_configs.update_one({"form_key": key, "account_id": acct, "status": "staged"},
                                         {"$set": {"form": old["form"], "staged_by": current_user.name, "staged_at": now(), "note": f"Revert to version {version}"}}, upsert=True)
        return {"ok": True, "staged": True}
