"""Safety observations (prompt 20), health monitoring (prompt 21), meetings and emergency drills (prompt 22)."""
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for, log_audit
from policy import require_cap, now_iso

OBS_TYPES = {"safe_behaviour": "Safe behaviour observed", "unsafe_behaviour": "Unsafe behaviour", "unsafe_condition": "Unsafe condition", "good_practice": "Good practice worth sharing", "suggestion": "Suggestion"}
POSITIVE = {"safe_behaviour", "good_practice"}
HM_TYPES = {
    "audiometric": {"label": "Audiometric testing", "triggers": ["noise"], "baseline": True, "interval_months": 24},
    "respiratory": {"label": "Respiratory function", "triggers": ["silica", "asbestos"], "baseline": True, "interval_months": 12},
    "chest_imaging": {"label": "Chest imaging", "triggers": ["silica", "asbestos"], "baseline": True, "interval_months": 36},
    "blood_lead": {"label": "Blood lead", "triggers": ["lead"], "baseline": True, "interval_months": 6},
    "biological": {"label": "Biological monitoring", "triggers": ["isocyanate", "organophosphate", "mercury"], "baseline": True, "interval_months": 12},
    "custom": {"label": "Custom monitoring", "triggers": [], "baseline": False, "interval_months": 12},
}
HM_RETENTION = [
    {"jurisdiction": "*", "exposure": "*", "years": 30, "effective": "2012-01-01", "source": "Model WHS Regulations r 378"},
    {"jurisdiction": "QLD", "exposure": "asbestos", "years": 40, "effective": "2011-01-01", "source": "Work Health and Safety Regulation 2011 (Qld) asbestos records"},
]
HM_REMINDERS = [180, 90, 60, 30, 14, 7, 1]
MEETING_TYPES = {"hs_committee": "Health and safety committee", "toolbox": "Toolbox talk", "prestart": "Pre-start", "management_review": "Management review", "custom": "Custom meeting"}
DRILL_TYPES = {"evacuation": "Evacuation", "fire": "Fire", "lockdown": "Lockdown or shelter in place", "chemical_spill": "Chemical spill", "confined_space_rescue": "Confined space rescue", "medical": "Medical emergency", "custom": "Custom drill"}


def retention_for(state, exposure):
    best = HM_RETENTION[0]
    for r in HM_RETENTION[1:]:
        if r["jurisdiction"] == (state or "").upper() and r["exposure"] in (exposure or "").lower():
            best = r
    return best


def _add_months(d, m):
    y, mo = divmod(d.month - 1 + m, 12)
    return date(d.year + y, mo + 1, min(d.day, 28))


def register_obs_health_meeting_routes(api_router, *, db, get_current_user_dep):
    def scope(u):
        a = account_id_for(u)
        return {"$or": [{"account_id": a}, {"user_id": a}]}

    async def raise_action(user, title, source):
        cid = f"capa_{uuid.uuid4().hex[:10]}"
        await db.capa_items.insert_one({"capa_id": cid, "account_id": account_id_for(user), "user_id": account_id_for(user), "title": title, "status": "open", "priority": "medium",
                                        "owner_name": user.name, "due_date": (datetime.now(timezone.utc) + timedelta(days=14)).date().isoformat(), **source, "created_at": now_iso()})
        return cid

    # =================== OBSERVATIONS ===================
    @api_router.post("/observations")
    async def add_obs(body: dict, current_user=Depends(get_current_user_dep)):
        other = str(body.get("obs_type_other") or "").strip()[:80]
        if body.get("obs_type") == "other" and not other:
            raise HTTPException(400, "Type the other observation type")
        if (body.get("obs_type") not in OBS_TYPES and body.get("obs_type") != "other") or not (body.get("what") or "").strip():
            raise HTTPException(400, "Choose a type and say what you saw")
        anon = bool(body.get("anonymous"))
        doc = {"observation_id": f"obs_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "obs_type": body["obs_type"], "obs_type_other": other if body["obs_type"] == "other" else None, "what": body["what"].strip()[:2000],
               "site_id": body.get("site_id"), "area": body.get("area") or "", "observed_at": body.get("observed_at") or now_iso(),
               "resolved_on_spot": bool(body.get("resolved_on_spot", True)), "action_taken": body.get("action_taken") or "", "anonymous": anon, "created_at": now_iso()}
        if not anon:
            doc.update({"observer_id": current_user.user_id, "observer_name": current_user.name})
        await db.observations.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.get("/observations")
    async def list_obs(current_user=Depends(get_current_user_dep)):
        return {"observations": await db.observations.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("observed_at", -1).to_list(1000), "types": OBS_TYPES}

    @api_router.post("/observations/{oid}/promote")
    async def promote(oid: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        o = await db.observations.find_one({"observation_id": oid, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not o:
            raise HTTPException(404, "Observation not found")
        if o.get("promoted_to"):
            raise HTTPException(409, "Already promoted. Promotion happens once.")
        acct = account_id_for(current_user)
        if body.get("to") == "hazard":
            rid = f"risk_{uuid.uuid4().hex[:10]}"
            await db.risk_register.insert_one({"risk_id": rid, "account_id": acct, "user_id": acct, "title": o["what"][:120], "hazard": o["what"], "status": "open", "likelihood": 3, "consequence": 3,
                                               "source_observation_id": oid, "created_at": now_iso()})
        elif body.get("to") == "incident":
            rid = f"inc_{uuid.uuid4().hex[:10]}"
            await db.incidents.insert_one({"incident_id": rid, "account_id": acct, "user_id": acct, "title": o["what"][:120], "description": o["what"], "severity": "near_miss", "incident_type": "near_miss",
                                           "status": "open", "site_id": o.get("site_id"), "source_observation_id": oid, "created_at": now_iso()})
        else:
            raise HTTPException(400, "Promote to hazard or incident")
        await db.observations.update_one({"observation_id": oid}, {"$set": {"promoted_to": {"kind": body["to"], "id": rid, "by": current_user.name, "at": now_iso()}}})
        await log_audit(db, user=current_user, action="promote_observation", record_type="observation", record_id=oid, request=request, detail={"to": body["to"], "id": rid})
        return {"ok": True, "kind": body["to"], "id": rid}

    @api_router.post("/observations/{oid}/action")
    async def obs_action(oid: str, body: dict, current_user=Depends(get_current_user_dep)):
        o = await db.observations.find_one({"observation_id": oid, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not o:
            raise HTTPException(404, "Observation not found")
        cid = await raise_action(current_user, body.get("title") or o["what"][:120], {"source_observation_id": oid, "site_id": o.get("site_id")})
        await db.observations.update_one({"observation_id": oid}, {"$push": {"action_ids": cid}})
        return {"capa_id": cid}

    @api_router.get("/observations/analytics")
    async def obs_analytics(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        obs = await db.observations.find({"account_id": acct}, {"_id": 0}).to_list(20000)
        workers = await db.workers.count_documents({"$or": [{"account_id": acct}, {"user_id": acct}], "archived_at": {"$exists": False}})
        named = [o for o in obs if not o["anonymous"]]
        month = datetime.now(timezone.utc).strftime("%Y-%m")
        filers = {o["observer_id"] for o in named if o["observed_at"][:7] == month}

        def cohort(key):
            g = {}
            for o in named:
                g.setdefault(key(o), 0)
                g[key(o)] += 1
            return [{"label": k, "count": v if v >= 5 else None, "suppressed": v < 5} for k, v in sorted(g.items())]
        incidents = await db.incidents.find({"$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, "created_at": 1}).to_list(20000)
        months = sorted({o["observed_at"][:7] for o in obs} | {str(i.get("created_at"))[:7] for i in incidents if i.get("created_at")})[-12:]
        pos, neg = sum(1 for o in obs if o["obs_type"] in POSITIVE), sum(1 for o in obs if o["obs_type"] in ("unsafe_behaviour", "unsafe_condition"))
        return {"total": len(obs), "this_month": sum(1 for o in obs if o["observed_at"][:7] == month),
                "per_worker_this_month": round(sum(1 for o in obs if o["observed_at"][:7] == month) / workers, 2) if workers else None,
                "participation_pct": round(len(filers) / workers * 100, 1) if workers else None,
                "positive_to_negative": f"{pos}:{neg}", "by_type": cohort(lambda o: OBS_TYPES.get(o["obs_type"]) or o.get("obs_type_other") or "Other"), "by_area": cohort(lambda o: o.get("area") or "No area"),
                "by_hour": cohort(lambda o: f"{o['observed_at'][11:13] or '00'}:00"),
                "trend": [{"month": m, "observations": sum(1 for o in obs if o["observed_at"][:7] == m), "incidents": sum(1 for i in incidents if str(i.get("created_at"))[:7] == m)} for m in months],
                "note": "Never ranked by person. Cohorts under five are hidden, and anonymous observations never appear in a breakdown."}

    # =================== HEALTH MONITORING ===================
    async def hm_group(acct):
        s = await db.health_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
        return s.get("group") or []

    @api_router.post("/health-monitoring/exposures")
    async def add_exposure(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        w = await db.workers.find_one({"worker_id": body.get("worker_id"), **scope(current_user)}, {"_id": 0})
        exp = (body.get("exposure") or "").strip().lower()
        if not w or not exp:
            raise HTTPException(400, "Worker and exposure are required")
        types = [k for k, t in HM_TYPES.items() if any(x in exp for x in t["triggers"])]
        created = []
        for t in types:
            if await db.health_requirements.find_one({"account_id": acct, "worker_id": w["worker_id"], "hm_type": t, "active": True}):
                continue
            req = {"requirement_id": f"hmr_{uuid.uuid4().hex[:10]}", "account_id": acct, "worker_id": w["worker_id"], "worker_name": w["name"], "hm_type": t, "type_label": HM_TYPES[t]["label"],
                   "exposure": exp, "trigger_source": body.get("source") or "task", "trigger_reference": body.get("reference") or "", "active": True,
                   "reason": f"Required because {w['name']} is exposed to {exp} through {body.get('source') or 'a task'} {body.get('reference') or ''}".strip(),
                   "next_due": date.today().isoformat(), "baseline_due": HM_TYPES[t]["baseline"], "created_at": now_iso()}
            await db.health_requirements.insert_one({**req})
            req.pop("_id", None)
            created.append(req)
        return {"created": created, "message": f"{len(created)} monitoring requirements created" if created else "No monitoring type is triggered by that exposure"}

    @api_router.post("/health-monitoring/exposures/{rid}/end")
    async def end_exposure(rid: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        await db.health_requirements.update_one({"requirement_id": rid, "account_id": account_id_for(current_user)}, {"$set": {"active": False, "ended_at": now_iso()}})
        return {"ok": True, "message": "Exposure ended. Monitoring already done is kept."}

    SAFE = ["record_id", "worker_id", "worker_name", "hm_type", "type_label", "exposure", "provider", "date_conducted", "next_due", "outcome", "conditions", "retention_until", "retention_source"]

    @api_router.get("/health-monitoring")
    async def hm_list(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        q = {"account_id": acct}
        from policy import has_cap
        if not has_cap(current_user, "manage_records") and current_user.user_id not in await hm_group(acct):
            own = [w["worker_id"] for w in await db.workers.find({**scope(current_user), "email": {"$regex": f"^{(current_user.email or '-').replace('.', '[.]')}$", "$options": "i"}}, {"_id": 0, "worker_id": 1}).to_list(10)]
            q["worker_id"] = {"$in": own}
        reqs = await db.health_requirements.find(q, {"_id": 0}).to_list(2000)
        recs = await db.health_records.find({**q, "deleted_at": {"$exists": False}}, {"_id": 0}).sort("date_conducted", -1).to_list(5000)
        today = date.today()
        for r in reqs:
            left = (date.fromisoformat(r["next_due"]) - today).days
            r["days_until_due"] = left
            r["reminder_stage"] = next((m for m in HM_REMINDERS if left <= m), None) if left >= 0 else "overdue"
        return {"requirements": reqs, "records": [{k: x.get(k) for k in SAFE} for x in recs], "types": HM_TYPES, "retention_rules": HM_RETENTION,
                "reminder_days": HM_REMINDERS, "in_health_group": current_user.user_id in await hm_group(acct)}

    @api_router.post("/health-monitoring/records")
    async def hm_add(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        req = await db.health_requirements.find_one({"requirement_id": body.get("requirement_id"), "account_id": acct}, {"_id": 0})
        if not req or not body.get("provider") or not body.get("date_conducted") or body.get("outcome") not in ("fit", "fit_with_conditions", "further_assessment"):
            raise HTTPException(400, "Requirement, provider, date conducted and outcome are required")
        w = await db.workers.find_one({"worker_id": req["worker_id"]}, {"_id": 0, "state_of_employment": 1})
        biz = await db.users.find_one({"user_id": acct}, {"_id": 0, "primary_state": 1}) or {}
        ret = retention_for((w or {}).get("state_of_employment") or biz.get("primary_state"), req["exposure"])
        done = date.fromisoformat(body["date_conducted"][:10])
        nxt = _add_months(done, HM_TYPES[req["hm_type"]]["interval_months"]).isoformat()
        rid = f"hm_{uuid.uuid4().hex[:10]}"
        rec = {"record_id": rid, "account_id": acct, "worker_id": req["worker_id"], "worker_name": req["worker_name"], "hm_type": req["hm_type"], "type_label": req["type_label"],
               "exposure": req["exposure"], "requirement_id": req["requirement_id"], "provider": body["provider"], "date_conducted": done.isoformat(), "next_due": nxt,
               "outcome": body["outcome"], "conditions": {k: v for k, v in (body.get("conditions") or {}).items() if v not in (None, "", False)},
               "retention_until": done.replace(year=done.year + ret["years"]).isoformat(), "retention_source": f"{ret['years']} years: {ret['source']}", "created_at": now_iso()}
        await db.health_records.insert_one({**rec})
        if body.get("clinical"):
            await db.health_clinical.insert_one({"record_id": rid, "account_id": acct, "worker_id": req["worker_id"], "clinical": body["clinical"], "created_at": now_iso()})
        await db.health_requirements.update_one({"requirement_id": req["requirement_id"]}, {"$set": {"next_due": nxt, "baseline_due": False}})
        rec.pop("_id", None)
        return {k: rec.get(k) for k in SAFE}

    async def clinical_ok(user, worker_id):
        acct = account_id_for(user)
        w = await db.workers.find_one({"worker_id": worker_id}, {"_id": 0, "email": 1})
        return user.user_id in await hm_group(acct) or (w and w.get("email") and w["email"].lower() == (user.email or "").lower())

    @api_router.get("/health-monitoring/records/{rid}/clinical")
    async def clinical(rid: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        rec = await db.health_records.find_one({"record_id": rid, "account_id": acct}, {"_id": 0})
        if not rec:
            raise HTTPException(404, "Record not found")
        if not await clinical_ok(current_user, rec["worker_id"]):
            raise HTTPException(403, "Clinical results are visible only to the worker and the health monitoring group.")
        await db.health_access_log.insert_one({"account_id": acct, "record_id": rid, "by": current_user.user_id, "by_name": current_user.name, "at": now_iso()})
        c = await db.health_clinical.find_one({"record_id": rid}, {"_id": 0}) or {}
        return {"record_id": rid, "clinical": c.get("clinical")}

    @api_router.get("/health-monitoring/access-log")
    async def hm_log(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "The access log is visible to officers.")
        return {"log": await db.health_access_log.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("at", -1).to_list(500)}

    @api_router.put("/health-settings")
    async def hm_group_put(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override")
        await db.health_settings.update_one({"account_id": account_id_for(current_user)}, {"$set": {"group": body.get("group") or []}}, upsert=True)
        return {"ok": True}

    @api_router.get("/health-monitoring/workers/{worker_id}/export")
    async def hm_export(worker_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        recs = await db.health_records.find({"account_id": acct, "worker_id": worker_id}, {"_id": 0}).to_list(1000)
        full = await clinical_ok(current_user, worker_id)
        out = []
        for r in recs:
            row = {k: r.get(k) for k in SAFE}
            if full:
                row["clinical"] = ((await db.health_clinical.find_one({"record_id": r["record_id"]}, {"_id": 0})) or {}).get("clinical")
            out.append(row)
        return {"worker_id": worker_id, "records": out, "includes_clinical": bool(full), "exported_at": now_iso()}

    # =================== MEETINGS AND DRILLS ===================
    @api_router.get("/meetings")
    async def list_meetings(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        rows = await db.meetings.find({"account_id": acct}, {"_id": 0}).sort("date", -1).to_list(500)
        for m in rows:
            m["actions"] = await db.capa_items.find({"meeting_id": m["meeting_id"]}, {"_id": 0, "capa_id": 1, "title": 1, "status": 1, "owner_name": 1, "due_date": 1}).to_list(100)
        return {"meetings": rows, "types": MEETING_TYPES}

    @api_router.get("/meetings/carry-over")
    async def carry(meeting_type: str, site_id: str = None, current_user=Depends(get_current_user_dep)):
        prev = await db.meetings.find_one({"account_id": account_id_for(current_user), "meeting_type": meeting_type, "site_id": site_id}, {"_id": 0}, sort=[("date", -1)])
        if not prev:
            return {"previous": None, "open_actions": []}
        acts = await db.capa_items.find({"meeting_id": prev["meeting_id"], "status": {"$nin": ["closed", "verified"]}}, {"_id": 0, "capa_id": 1, "title": 1, "owner_name": 1, "due_date": 1}).to_list(100)
        return {"previous": {"meeting_id": prev["meeting_id"], "date": prev["date"]}, "open_actions": acts}

    @api_router.post("/meetings")
    async def add_meeting(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        if body.get("meeting_type") not in MEETING_TYPES or not body.get("date") or not body.get("chair"):
            raise HTTPException(400, "Type, date and chair are required")
        acct = account_id_for(current_user)
        ids = body.get("attendee_ids") or []
        ws = {w["worker_id"]: w["name"] for w in await db.workers.find({"worker_id": {"$in": ids + (body.get("apology_ids") or [])}}, {"_id": 0, "worker_id": 1, "name": 1}).to_list(500)}
        co = await carry(body["meeting_type"], body.get("site_id"), current_user)
        m = {"meeting_id": f"mtg_{uuid.uuid4().hex[:10]}", "account_id": acct, "meeting_type": body["meeting_type"], "date": body["date"], "site_id": body.get("site_id"), "chair": body["chair"],
             "agenda": body.get("agenda") or "", "minutes": body.get("minutes") or "", "attendees": [{"worker_id": i, "name": ws.get(i, i), "hsr": i in (body.get("hsr_ids") or [])} for i in ids],
             "apologies": [{"worker_id": i, "name": ws.get(i, i)} for i in body.get("apology_ids") or []], "carried_actions": co["open_actions"], "published": False, "acknowledged": [], "created_at": now_iso()}
        await db.meetings.insert_one({**m})
        for a in body.get("actions") or []:
            if a.get("title"):
                await raise_action(current_user, a["title"], {"meeting_id": m["meeting_id"], "site_id": m["site_id"]})
        m.pop("_id", None)
        return m

    @api_router.post("/meetings/{mid}/actions")
    async def meeting_action(mid: str, body: dict, current_user=Depends(get_current_user_dep)):
        m = await db.meetings.find_one({"meeting_id": mid, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not m or not body.get("title"):
            raise HTTPException(400, "Meeting and action title are required")
        return {"capa_id": await raise_action(current_user, body["title"], {"meeting_id": mid, "site_id": m.get("site_id")})}

    @api_router.post("/meetings/{mid}/publish")
    async def publish(mid: str, current_user=Depends(get_current_user_dep)):
        await db.meetings.update_one({"meeting_id": mid, "account_id": account_id_for(current_user)}, {"$set": {"published": True, "published_at": now_iso()}})
        return {"ok": True}

    @api_router.post("/meetings/{mid}/acknowledge")
    async def ack(mid: str, body: dict, current_user=Depends(get_current_user_dep)):
        await db.meetings.update_one({"meeting_id": mid, "account_id": account_id_for(current_user), "published": True}, {"$addToSet": {"acknowledged": {"worker_id": body.get("worker_id"), "at": now_iso()[:10]}}})
        return {"ok": True}

    @api_router.get("/drills")
    async def list_drills(current_user=Depends(get_current_user_dep)):
        return {"drills": await db.drills.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("date", -1).to_list(500), "types": DRILL_TYPES}

    @api_router.post("/drills")
    async def add_drill(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        if body.get("drill_type") not in DRILL_TYPES or not body.get("date") or not body.get("site_id") or not body.get("run_by"):
            raise HTTPException(400, "Drill type, date, site and who ran it are required")
        defs = [d for d in body.get("deficiencies") or [] if (d.get("text") or "").strip()]
        if not defs and len((body.get("no_deficiency_reason") or "").strip()) < 10:
            raise HTTPException(400, "Record what the drill found. If it truly found nothing, explain why in at least ten characters.")
        d = {"drill_id": f"drl_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), **{k: body.get(k) for k in ("drill_type", "date", "site_id", "run_by", "scenario", "start_time", "duration_minutes", "headcount_expected", "headcount_actual", "wardens_filled", "no_deficiency_reason")},
             "participant_ids": body.get("participant_ids") or [], "deficiencies": [{"text": x["text"].strip(), "capa_id": None} for x in defs], "created_at": now_iso()}
        d["headcount_reconciled"] = d.get("headcount_expected") is not None and d.get("headcount_expected") == d.get("headcount_actual")
        await db.drills.insert_one({**d})
        d.pop("_id", None)
        return d

    @api_router.post("/drills/{did}/deficiencies/{idx}/action")
    async def drill_action(did: str, idx: int, current_user=Depends(get_current_user_dep)):
        d = await db.drills.find_one({"drill_id": did, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not d or idx >= len(d["deficiencies"]):
            raise HTTPException(404, "Deficiency not found")
        cid = await raise_action(current_user, d["deficiencies"][idx]["text"], {"drill_id": did, "site_id": d["site_id"]})
        await db.drills.update_one({"drill_id": did}, {"$set": {f"deficiencies.{idx}.capa_id": cid}})
        return {"capa_id": cid}

    @api_router.put("/preparedness/schedule")
    async def put_schedule(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        kind, t = body.get("kind"), body.get("type")
        if kind not in ("meeting", "drill") or t not in (MEETING_TYPES if kind == "meeting" else DRILL_TYPES) or not body.get("site_id") or int(body.get("interval_days") or 0) < 1:
            raise HTTPException(400, "Site, kind, type and an interval in days are required")
        await db.prep_schedules.update_one({"account_id": account_id_for(current_user), "site_id": body["site_id"], "kind": kind, "type": t}, {"$set": {"interval_days": int(body["interval_days"]), "updated_at": now_iso()}}, upsert=True)
        return {"ok": True}

    @api_router.get("/preparedness/gaps")
    async def gaps(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        sites = {s["site_id"]: s["name"] for s in await db.sites.find({"account_id": acct, "status": {"$ne": "archived"}}, {"_id": 0, "site_id": 1, "name": 1}).to_list(500)}
        out, today = [], date.today()
        for s in await db.prep_schedules.find({"account_id": acct}, {"_id": 0}).to_list(500):
            coll, key = (db.meetings, "meeting_type") if s["kind"] == "meeting" else (db.drills, "drill_type")
            last = await coll.find_one({"account_id": acct, "site_id": s["site_id"], key: s["type"]}, {"_id": 0, "date": 1}, sort=[("date", -1)])
            due = (date.fromisoformat(last["date"][:10]) + timedelta(days=s["interval_days"])) if last else today
            label = (MEETING_TYPES if s["kind"] == "meeting" else DRILL_TYPES)[s["type"]]
            out.append({"site_id": s["site_id"], "site": sites.get(s["site_id"], "Unknown site"), "kind": s["kind"], "type": s["type"], "label": label, "interval_days": s["interval_days"],
                        "last": last["date"] if last else None, "due": due.isoformat(), "overdue": due < today or not last,
                        "message": f"{label} at {sites.get(s['site_id'], 'site')} {'has never been held' if not last else 'is overdue since ' + due.isoformat() if due < today else 'next due ' + due.isoformat()}"})
        return {"schedule": out, "gaps": [g for g in out if g["overdue"]]}

    @api_router.get("/emergency-plans")
    async def plans(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        docs = await db.documents.find({"$or": [{"account_id": acct}, {"user_id": acct}], "deleted_at": {"$exists": False}, "$and": [{"$or": [{"title": {"$regex": "emergency", "$options": "i"}}, {"doc_type": {"$regex": "emergency", "$options": "i"}}]}]}, {"_id": 0, "document_id": 1, "title": 1, "site_id": 1, "created_at": 1}).to_list(100)
        drills = await db.drills.find({"account_id": acct}, {"_id": 0}).sort("date", -1).to_list(500)
        return {"plans": [{**p, "drills": [d for d in drills if not p.get("site_id") or d["site_id"] == p["site_id"]], "last_tested": next((d["date"] for d in drills if not p.get("site_id") or d["site_id"] == p["site_id"]), None)} for p in docs],
                "all_drills": drills}
