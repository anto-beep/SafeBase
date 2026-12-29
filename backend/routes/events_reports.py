"""Events and anonymous reporting (launch spec prompt 17).

Anonymous reports live in their own collection with no user id, session, IP, device or push token,
and no foreign key to a person. The claim code is stored only as a hash.
"""
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for, log_audit
from policy import require_cap, has_cap, now_iso

EVENT_TYPES = ["weather", "equipment or plant failure", "outbreak or illness", "utility failure", "security", "external or third party", "process failure", "other"]
REPORT_TYPES = ["Hazard", "Incident", "Near miss", "Bullying or harassment", "Sexual harassment", "Unsafe behaviour", "Food safety", "Vehicle or driving", "Care or wellbeing", "Other"]
ATTACH = {"incident": ("incidents", "incident_id"), "corrective_action": ("capa_items", "capa_id"), "hazard": ("risk_register", "risk_id")}


def _hash(code):
    return hashlib.sha256(code.strip().upper().encode()).hexdigest()


def _shift(hour):
    return "morning shift" if 5 <= hour < 13 else "afternoon shift" if 13 <= hour < 21 else "night shift"


def register_events_reports_routes(api_router, *, db, get_current_user_dep):
    # ---------------- events ----------------
    async def next_ref(acct):
        n = await db.events.count_documents({"account_id": acct}) + 1
        return f"EVT-{n:04d}"

    async def event_view(ev):
        recs = []
        totals = {"incidents": 0, "days_lost": 0, "cost": 0.0, "people_affected": 0, "sites": set()}
        for kind, (coll, key) in ATTACH.items():
            for r in await db[coll].find({"event_id": ev["event_id"]}, {"_id": 0}).to_list(500):
                recs.append({"kind": kind, "id": r[key], "title": r.get("title") or r.get("description") or r[key], "status": r.get("status") or r.get("stage"),
                             "site": r.get("site") or r.get("site_id"), "notify_regulator": bool(r.get("notify_regulator")), "created_at": r.get("created_at"),
                             "regulator_clock": "Running on its own clock from its own first awareness" if r.get("notify_regulator") else None})
                if kind == "incident":
                    totals["incidents"] += 1
                    totals["days_lost"] += int(r.get("days_lost") or 0)
                    totals["cost"] += float(r.get("cost") or 0)
                    totals["people_affected"] += len(r.get("workers_involved") or [])
                if r.get("site") or r.get("site_id"):
                    totals["sites"].add(r.get("site") or r.get("site_id"))
        totals["sites_affected"] = len(totals.pop("sites"))
        totals["notifiable"] = sum(1 for r in recs if r["notify_regulator"])
        if ev.get("closed_at") and ev.get("start"):
            totals["days_to_resolve"] = (datetime.fromisoformat(ev["closed_at"][:19]) - datetime.fromisoformat(ev["start"][:19])).days
        return {**ev, "records": recs, "totals": totals}

    @api_router.get("/events")
    async def list_events(current_user=Depends(get_current_user_dep)):
        rows = await db.events.find({"account_id": account_id_for(current_user), "archived_at": {"$exists": False}}, {"_id": 0}).sort("created_at", -1).to_list(300)
        return {"events": [await event_view(e) for e in rows], "types": EVENT_TYPES}

    @api_router.post("/events")
    async def create_event(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        name, etype = (body.get("name") or "").strip(), body.get("event_type")
        if not name or etype not in EVENT_TYPES or not body.get("start"):
            raise HTTPException(400, "Name, event type and start are required")
        acct = account_id_for(current_user)
        ev = {"event_id": f"evt_{uuid.uuid4().hex[:10]}", "reference": await next_ref(acct), "account_id": acct, "name": name, "event_type": etype,
              "start": body["start"], "end": body.get("end"), "location_scope": body.get("location_scope") or "whole business", "site_ids": body.get("site_ids") or [],
              "owner_user_id": body.get("owner_user_id") or current_user.user_id, "owner_name": body.get("owner_name") or current_user.name,
              "narrative": body.get("narrative") or "", "root_cause": "", "contributing_factors": [], "status": "open", "created_at": now_iso()}
        await db.events.insert_one({**ev})
        ev.pop("_id", None)
        for rid in body.get("incident_ids") or []:
            await attach(ev["event_id"], {"kind": "incident", "id": rid}, request, current_user)
        await log_audit(db, user=current_user, action="create", record_type="event", record_id=ev["event_id"], request=request)
        return await event_view(ev)

    @api_router.patch("/events/{event_id}")
    async def update_event(event_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        upd = {k: body[k] for k in ("name", "narrative", "root_cause", "contributing_factors", "end", "status") if k in body}
        if upd.get("status") == "closed":
            upd["closed_at"] = now_iso()
        res = await db.events.update_one({"event_id": event_id, "account_id": account_id_for(current_user)}, {"$set": upd})
        if not res.matched_count:
            raise HTTPException(404, "Event not found")
        return await event_view(await db.events.find_one({"event_id": event_id}, {"_id": 0}))

    @api_router.post("/events/{event_id}/attach")
    async def attach(event_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        if not await db.events.find_one({"event_id": event_id, "account_id": acct}):
            raise HTTPException(404, "Event not found")
        coll, key = ATTACH.get(body.get("kind"), (None, None))
        if not coll:
            raise HTTPException(400, "This record type cannot be attached")
        rec = await db[coll].find_one({key: body.get("id"), "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, key: 1, "event_id": 1})
        if not rec:
            raise HTTPException(404, "Record not found")
        if rec.get("event_id") and rec["event_id"] != event_id:
            other = await db.events.find_one({"event_id": rec["event_id"]}, {"_id": 0, "reference": 1})
            raise HTTPException(409, f"This record already belongs to {(other or {}).get('reference', 'another event')}. A record belongs to at most one event; cross reference it instead.")
        await db[coll].update_one({key: body["id"]}, {"$set": {"event_id": event_id}})
        await log_audit(db, user=current_user, action="attach_event", record_type=body["kind"], record_id=body["id"], request=request, detail={"event_id": event_id})
        return {"ok": True}

    @api_router.post("/events/{event_id}/detach")
    async def detach(event_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        coll, key = ATTACH.get(body.get("kind"), (None, None))
        if not coll:
            raise HTTPException(400, "Unknown record type")
        await db[coll].update_one({key: body.get("id"), "event_id": event_id, "$or": [{"account_id": account_id_for(current_user)}, {"user_id": account_id_for(current_user)}]}, {"$unset": {"event_id": ""}})
        return {"ok": True}

    @api_router.get("/events-suggestions")
    async def suggestions(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        dismissed = {d["key"] for d in await db.event_suggestion_dismissals.find({"account_id": acct}, {"_id": 0, "key": 1}).to_list(1000)}
        incs = await db.incidents.find({"$or": [{"account_id": acct}, {"user_id": acct}], "event_id": {"$exists": False}}, {"_id": 0}).to_list(2000)
        groups = {}
        for i in incs:
            dt = (i.get("occurred_at") or i.get("created_at") or "")[:10]
            if not dt:
                continue
            loc = i.get("site_id") or i.get("site") or i.get("location") or "No site"
            groups.setdefault((loc, i.get("incident_type")), []).append((dt, i))
        out = []
        for (loc, itype), items in groups.items():
            items.sort(key=lambda x: x[0])
            cluster = [items[0]]
            for it in items[1:] + [None]:
                if it and (datetime.fromisoformat(it[0]) - datetime.fromisoformat(cluster[-1][0])).days <= 3:
                    cluster.append(it)
                    continue
                if len(cluster) >= 2:
                    key = "|".join(sorted(c[1]["incident_id"] for c in cluster))
                    if key not in dismissed:
                        out.append({"key": key, "location": loc, "incident_type": itype, "from": cluster[0][0], "to": cluster[-1][0],
                                    "incidents": [{"incident_id": c[1]["incident_id"], "title": c[1].get("title")} for c in cluster],
                                    "reason": f"{len(cluster)} {str(itype or 'incident').replace('_', ' ')} records at {loc} within three days"})
                if it:
                    cluster = [it]
        return {"suggestions": out[:20]}

    @api_router.post("/events-suggestions/dismiss")
    async def dismiss(body: dict, current_user=Depends(get_current_user_dep)):
        await db.event_suggestion_dismissals.insert_one({"account_id": account_id_for(current_user), "key": body.get("key"), "by": current_user.user_id, "at": now_iso()})
        return {"ok": True}

    # ---------------- anonymous and confidential reporting ----------------
    async def report_link(acct):
        doc = await db.report_links.find_one({"account_id": acct, "active": True}, {"_id": 0})
        if not doc:
            doc = {"token": secrets.token_urlsafe(16), "account_id": acct, "active": True, "created_at": now_iso()}
            await db.report_links.insert_one({**doc})
            doc.pop("_id", None)
        return doc

    @api_router.get("/speak-up/link")
    async def speak_up_link(current_user=Depends(get_current_user_dep)):
        # Any member of the account can open the anonymous form; the link is the account's public reporting link.
        return {"token": (await report_link(account_id_for(current_user)))["token"]}

    @api_router.get("/speak-up/settings")
    async def speak_up_settings(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "review_confidential")
        acct = account_id_for(current_user)
        link = await report_link(acct)
        s = await db.speak_up_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
        users = await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "user_id": 1, "name": 1}).to_list(500)
        return {"token": link["token"], "reviewers": s.get("reviewers") or [acct], "alternates": s.get("alternates") or [], "users": users}

    @api_router.put("/speak-up/settings")
    async def put_speak_up(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "Only an owner or safety manager sets the reviewer group.")
        rv, alt = body.get("reviewers") or [], body.get("alternates") or []
        if not rv or not alt:
            raise HTTPException(400, "Name at least one reviewer and one alternate")
        if set(rv) & set(alt):
            raise HTTPException(400, "A person cannot be both a reviewer and an alternate")
        await db.speak_up_settings.update_one({"account_id": account_id_for(current_user)}, {"$set": {"reviewers": rv, "alternates": alt}}, upsert=True)
        return {"ok": True}

    @api_router.get("/public/speak-up/{token}")
    async def public_form(token: str):
        link = await db.report_links.find_one({"token": token, "active": True}, {"_id": 0})
        if not link:
            raise HTTPException(404, "This reporting link is no longer active")
        owner = await db.users.find_one({"user_id": link["account_id"]}, {"_id": 0, "company_name": 1}) or {}
        return {"business_name": owner.get("company_name") or "Your workplace", "report_types": REPORT_TYPES}

    @api_router.post("/public/speak-up/{token}")
    async def public_submit(token: str, body: dict):
        link = await db.report_links.find_one({"token": token, "active": True}, {"_id": 0})
        if not link:
            raise HTTPException(404, "This reporting link is no longer active")
        level = body.get("level")
        if level not in ("named", "confidential", "anonymous"):
            raise HTTPException(400, "Choose named, confidential or anonymous")
        if body.get("report_type") not in REPORT_TYPES or not (body.get("what_happened") or "").strip():
            raise HTTPException(400, "Choose a report type and say what happened")
        if not body.get("acknowledged_regulator_notice") or not body.get("acknowledged_reread"):
            raise HTTPException(400, "Confirm you have read the notices before you submit")
        if level != "anonymous" and not (body.get("reporter_name") or "").strip():
            raise HTTPException(400, "Named and confidential reports need your name")
        now = datetime.now(timezone.utc)
        code = "-".join(secrets.token_hex(2).upper() for _ in range(4))
        doc = {"report_id": f"spk_{secrets.token_hex(6)}", "account_id": link["account_id"], "level": level, "report_type": body["report_type"],
               "what_happened": body["what_happened"].strip()[:5000], "where": (body.get("where") or "").strip()[:300],
               "received_day": now.date().isoformat(), "received_shift": _shift(now.hour), "status": "new",
               "claim_hash": _hash(code), "thread": []}
        if level != "anonymous":
            doc["reporter"] = {"name": body["reporter_name"].strip()[:120], "contact": (body.get("reporter_contact") or "").strip()[:160]}
        await db.anonymous_reports.insert_one({**doc})
        if doc["report_type"] == "Sexual harassment":
            org = await db.users.find_one({"user_id": link["account_id"]}, {"_id": 0, "state": 1, "signup_profile": 1}) or {}
            if (org.get("state") or (org.get("signup_profile") or {}).get("state") or "").upper() in ("QLD", "QUEENSLAND"):
                await db.capa_items.insert_one({"capa_id": f"capa_{secrets.token_hex(5)}", "account_id": link["account_id"], "user_id": link["account_id"],
                                                "description": "Review the sexual harassment prevention plan after a new report", "status": "open", "priority": "high",
                                                "source": "speak_up", "source_id": doc["report_id"], "kind": "plan_review",
                                                "due_date": (now + timedelta(days=14)).date().isoformat(), "created_at": now.isoformat(),
                                                "notes": "Queensland requires the prevention plan to be reviewed when sexual harassment is reported. No report details are copied here."})
        return {"ok": True, "claim_code": code, "level": level,
                "message": "Keep this code. It is the only way back to your report. It is shown once and never emailed. If you lose it the thread closes for good."}

    async def by_code(code):
        r = await db.anonymous_reports.find_one({"claim_hash": _hash(code or "")}, {"_id": 0})
        if not r:
            raise HTTPException(404, "No report matches that code")
        return r

    @api_router.post("/public/speak-up-thread")
    async def public_thread(body: dict):
        r = await by_code(body.get("claim_code"))
        return {"report_type": r["report_type"], "received_day": r["received_day"], "status": r["status"],
                "thread": [{"from": m["from"], "text": m["text"], "day": m["day"]} for m in r["thread"]]}

    @api_router.post("/public/speak-up-thread/reply")
    async def public_reply(body: dict):
        r = await by_code(body.get("claim_code"))
        text = (body.get("text") or "").strip()
        if not text:
            raise HTTPException(400, "Write something to add")
        await db.anonymous_reports.update_one({"report_id": r["report_id"]}, {"$push": {"thread": {"from": "Reporter", "text": text[:3000], "day": datetime.now(timezone.utc).date().isoformat()}}})
        return {"ok": True}

    async def reviewer_ctx(user):
        if not has_cap(user, "review_confidential"):
            raise HTTPException(403, "Confidential reports are visible only to the reviewer group.")
        acct = account_id_for(user)
        s = await db.speak_up_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
        reviewers, alternates = s.get("reviewers") or [acct], s.get("alternates") or []
        if user.user_id not in reviewers + alternates:
            raise HTTPException(403, "You are not in the reviewer group for confidential reports.")
        return acct, reviewers, alternates

    def visible_to(r, user, reviewers, alternates, names):
        if user.user_id in (r.get("respondent_ids") or []):
            return False
        mine = names.get(user.user_id, "").lower()
        named_in = bool(mine) and mine in (r.get("what_happened") or "").lower()
        if user.user_id in reviewers:
            return not named_in
        reviewer_named = any(names.get(u, "").lower() and names[u].lower() in (r.get("what_happened") or "").lower() for u in reviewers)
        return reviewer_named and not named_in

    @api_router.get("/speak-up/reports")
    async def reviewer_list(request: Request, current_user=Depends(get_current_user_dep)):
        acct, rv, alt = await reviewer_ctx(current_user)
        names = {u["user_id"]: u.get("name") or "" for u in await db.users.find({"user_id": {"$in": rv + alt}}, {"_id": 0, "user_id": 1, "name": 1}).to_list(100)}
        rows = [r for r in await db.anonymous_reports.find({"account_id": acct}, {"_id": 0, "claim_hash": 0}).sort("received_day", -1).to_list(1000)
                if visible_to(r, current_user, rv, alt, names)]
        await db.speak_up_access_log.insert_one({"account_id": acct, "action": "list", "by": current_user.user_id, "by_name": current_user.name, "at": now_iso()})
        return {"reports": rows}

    @api_router.post("/speak-up/reports/{report_id}/respondent")
    async def mark_respondent(report_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        acct, rv, alt = await reviewer_ctx(current_user)
        uid = str(body.get("user_id") or "")
        if uid == current_user.user_id:
            raise HTTPException(422, "Ask another reviewer to record you as a respondent")
        r = await db.anonymous_reports.update_one({"report_id": report_id, "account_id": acct}, {"$addToSet": {"respondent_ids": uid}})
        if not r.matched_count:
            raise HTTPException(404, "Report not found")
        await db.speak_up_access_log.insert_one({"account_id": acct, "action": "respondent_locked_out", "report_id": report_id, "by": current_user.user_id, "by_name": current_user.name, "at": now_iso()})
        return {"ok": True}

    @api_router.post("/speak-up/reports/{report_id}/reply")
    async def reviewer_reply(report_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        acct, rv, alt = await reviewer_ctx(current_user)
        text = (body.get("text") or "").strip()
        if not text:
            raise HTTPException(400, "Write a reply")
        upd = {"$push": {"thread": {"from": "Reviewer", "text": text[:3000], "day": datetime.now(timezone.utc).date().isoformat()}}}
        if body.get("status") in ("new", "reviewing", "actioned", "closed"):
            upd["$set"] = {"status": body["status"]}
        res = await db.anonymous_reports.update_one({"report_id": report_id, "account_id": acct}, upd)
        if not res.matched_count:
            raise HTTPException(404, "Report not found")
        await db.speak_up_access_log.insert_one({"account_id": acct, "action": "reply", "report_id": report_id, "by": current_user.user_id, "by_name": current_user.name, "at": now_iso()})
        return {"ok": True}

    @api_router.get("/speak-up/access-log")
    async def access_log(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "The access log is visible to officers.")
        rows = await db.speak_up_access_log.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("at", -1).to_list(500)
        return {"log": rows}

    @api_router.get("/speak-up/summary")
    async def summary(current_user=Depends(get_current_user_dep)):
        if not has_cap(current_user, "review_confidential"):
            return {"visible": False}
        n = await db.anonymous_reports.count_documents({"account_id": account_id_for(current_user)})
        return {"visible": True, "total": n if n >= 5 else None, "suppressed": n < 5}
