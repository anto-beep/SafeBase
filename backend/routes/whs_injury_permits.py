"""Injury management and return to work (prompt 18) and permits to work (prompt 19)."""
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for, log_audit
from policy import has_cap, require_cap, group_of, now_iso

# Jurisdiction configuration: each rule carries an effective date and a source reference.
RTW_RULES = {
    "NSW": {"scheme": "icare workers insurance", "certificate": "Certificate of capacity", "notify_insurer_hours": 48, "rtw_coordinator_threshold": "Wages over $1.5m (Category 1)", "step_down": [[13, 0.95], [52, 0.80], [130, 0.80]], "retention_years": 5, "effective": "2024-07-01", "source": "Workers Compensation Act 1987 (NSW); SIRA Guidelines"},
    "VIC": {"scheme": "WorkSafe Victoria WorkCover", "certificate": "Certificate of capacity", "notify_insurer_hours": 72, "rtw_coordinator_threshold": "All employers, appointment required", "step_down": [[13, 0.95], [130, 0.80]], "retention_years": 5, "effective": "2024-07-01", "source": "Workplace Injury Rehabilitation and Compensation Act 2013 (Vic)"},
    "QLD": {"scheme": "WorkCover Queensland", "certificate": "Work capacity certificate", "notify_insurer_hours": 192, "rtw_coordinator_threshold": "Wages over $1.5m or high risk industry", "step_down": [[26, 0.85], [104, 0.75]], "retention_years": 5, "effective": "2024-07-01", "source": "Workers' Compensation and Rehabilitation Act 2003 (Qld)"},
    "WA": {"scheme": "WorkCover WA", "certificate": "Certificate of capacity", "notify_insurer_hours": 120, "rtw_coordinator_threshold": "Employer nominates", "step_down": [[13, 1.0], [130, 0.85]], "retention_years": 7, "effective": "2024-07-01", "source": "Workers Compensation and Injury Management Act 2023 (WA)"},
    "SA": {"scheme": "ReturnToWorkSA", "certificate": "Work capacity certificate", "notify_insurer_hours": 120, "rtw_coordinator_threshold": "Over 30 workers", "step_down": [[52, 1.0], [104, 0.80]], "retention_years": 5, "effective": "2024-07-01", "source": "Return to Work Act 2014 (SA)"},
    "TAS": {"scheme": "WorkSafe Tasmania", "certificate": "Workers compensation medical certificate", "notify_insurer_hours": 72, "rtw_coordinator_threshold": "Wages over $2m", "step_down": [[13, 1.0], [78, 0.90], [130, 0.80]], "retention_years": 5, "effective": "2024-07-01", "source": "Workers Rehabilitation and Compensation Act 1988 (Tas)"},
    "ACT": {"scheme": "WorkSafe ACT private scheme", "certificate": "Workers compensation certificate of capacity", "notify_insurer_hours": 48, "rtw_coordinator_threshold": "Over 20 workers", "step_down": [[26, 1.0], [130, 0.65]], "retention_years": 5, "effective": "2024-07-01", "source": "Workers Compensation Act 1951 (ACT)"},
    "NT": {"scheme": "NT WorkSafe", "certificate": "Workers compensation medical certificate", "notify_insurer_hours": 72, "rtw_coordinator_threshold": "Employer nominates", "step_down": [[26, 1.0], [104, 0.75]], "retention_years": 5, "effective": "2024-07-01", "source": "Return to Work Act 1986 (NT)"},
}
CASE_STATUSES = ["open", "claim_lodged", "in_treatment", "suitable_duties", "returned_full_duties", "closed", "disputed"]
RESTRICTION_KEYS = {"max_lift_kg": "Maximum lifting weight", "no_heights": "No work at heights", "no_confined_space": "No confined space entry", "no_driving": "No driving",
                    "no_mobile_plant": "No operating powered mobile plant", "no_substance": "No exposure to a named substance", "max_hours_day": "Maximum hours per day",
                    "max_consecutive_days": "Maximum consecutive days", "other": "Other restriction"}
TASK_TAGS = {"work_at_heights": "no_heights", "confined_space": "no_confined_space", "driving": "no_driving", "mobile_plant": "no_mobile_plant"}

PERMIT_STATES = ["draft", "requested", "approved", "active", "suspended", "closed", "expired", "cancelled"]
TRANSITIONS = {"draft": ["requested", "cancelled"], "requested": ["approved", "cancelled"], "approved": ["active", "cancelled"],
               "active": ["suspended", "closed", "extend"], "suspended": ["active", "closed"]}
PERMIT_TYPES = {
    "hot_work": {"label": "Hot work", "competency": ["hot work", "white card"], "pre": ["Fire watch assigned", "Combustibles removed or covered within 10 m", "Extinguisher at the work point", "Gas test where flammables may be present"]},
    "confined_space": {"label": "Confined space entry", "competency": ["confined space"], "pre": ["Space isolated", "Ventilation in place", "Standby person assigned", "Rescue plan and equipment ready"], "atmospheric": True},
    "heights": {"label": "Working at heights", "competency": ["working at heights", "white card"], "pre": ["Fall protection inspected", "Exclusion zone below", "Rescue plan for suspension"], "task": "work_at_heights"},
    "electrical": {"label": "Electrical isolation and live work", "competency": ["electrical licence", "electrical"], "pre": ["Isolation points identified", "Test before touch completed", "Safety observer for live work"]},
    "excavation": {"label": "Excavation and ground disturbance", "competency": ["white card", "excavation"], "pre": ["Dial before you dig plans on site", "Services located and marked", "Shoring or benching for depth over 1.5 m"]},
    "roof_access": {"label": "Roof access", "competency": ["working at heights", "white card"], "pre": ["Edge protection or anchors checked", "Fragile roof areas marked", "Weather checked"], "task": "work_at_heights"},
    "custom": {"label": "Custom permit", "competency": [], "pre": ["Hazards identified and controlled"]},
}
DEFAULT_CONFLICTS = [["hot_work", "confined_space"], ["hot_work", "excavation"], ["electrical", "excavation"]]


def _today():
    return datetime.now(timezone.utc).date().isoformat()


async def restriction_blockers(db, worker_id, acct, tasks):
    """Structured medical and health monitoring restrictions, applied at the data layer. Never names a diagnosis."""
    out = []
    certs = await db.medical_certificates.find({"worker_id": worker_id, "account_id": acct, "superseded": False, "period_to": {"$gte": _today()}, "period_from": {"$lte": _today()}}, {"_id": 0}).to_list(20)
    hm = await db.health_records.find({"worker_id": worker_id, "account_id": acct, "outcome": "fit_with_conditions"}, {"_id": 0}).to_list(50)
    sources = [(c.get("restrictions") or {}, f"medical certificate issued {c['issue_date']} by {c.get('practitioner') or 'the treating practitioner'}") for c in certs]
    sources += [(h.get("conditions") or {}, f"health monitoring outcome of {h['date_conducted']}") for h in hm]
    for task in tasks or []:
        key = TASK_TAGS.get(task)
        for r, src in sources:
            if key and r.get(key):
                out.append({"kind": "restriction", "label": f"{RESTRICTION_KEYS[key]}", "detail": f"Restricted by the {src}. Reassign to work the restriction allows."})
            if task.startswith("lifting:") and r.get("max_lift_kg") and float(task.split(":")[1]) > float(r["max_lift_kg"]):
                out.append({"kind": "restriction", "label": f"Lifting limited to {r['max_lift_kg']} kg", "detail": f"Restricted by the {src}."})
            if task.startswith("substance:") and r.get("no_substance") and r["no_substance"].lower() in task.lower():
                out.append({"kind": "restriction", "label": f"No exposure to {r['no_substance']}", "detail": f"Restricted by the {src}."})
    return out


def register_injury_permit_routes(api_router, *, db, get_current_user_dep):
    # =================== INJURY MANAGEMENT ===================
    async def injury_group(acct):
        s = await db.injury_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
        return s.get("group") or [acct]

    async def can_see_medical(user, case):
        return user.user_id == case.get("case_owner_id") or user.user_id in await injury_group(account_id_for(user))

    async def case_view(user, c, request=None):
        acct = account_id_for(user)
        full = await can_see_medical(user, c)
        if not full and not (has_cap(user, "manage_records") or has_cap(user, "report") and group_of(user) == "supervisor"):
            raise HTTPException(403, "Injury case files are restricted to the case owner and the injury management group.")
        await db.case_access_log.insert_one({"account_id": acct, "case_id": c["case_id"], "by": user.user_id, "by_name": user.name, "view": "full" if full else "restrictions only", "at": now_iso()})
        certs = await db.medical_certificates.find({"case_id": c["case_id"]}, {"_id": 0}).sort("issue_date", -1).to_list(100)
        plans = await db.rtw_plans.find({"case_id": c["case_id"]}, {"_id": 0}).sort("version", -1).to_list(50)
        if not full:
            keep = ["case_id", "worker_id", "worker_name", "status", "injury_date", "jurisdiction", "case_owner_name", "rtw_coordinator"]
            return {**{k: c.get(k) for k in keep}, "restricted_view": True,
                    "certificates": [{k: x.get(k) for k in ("certificate_id", "issue_date", "period_from", "period_to", "capacity", "restrictions", "superseded")} for x in certs],
                    "rtw_plans": [{k: p.get(k) for k in ("version", "duties", "hours_by_week", "review_dates", "signatures")} for p in plans]}
        return {**c, "restricted_view": False, "certificates": certs, "rtw_plans": plans, "rules": RTW_RULES.get(c.get("jurisdiction"))}

    async def get_case(user, cid):
        c = await db.injury_cases.find_one({"case_id": cid, "account_id": account_id_for(user)}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Case not found")
        return c

    @api_router.get("/injury-rules")
    async def rules(current_user=Depends(get_current_user_dep)):
        return {"rules": RTW_RULES, "statuses": CASE_STATUSES, "restrictions": RESTRICTION_KEYS}

    def body_location_of(parts):
        def zone(p):
            p = p.lower()
            if any(k in p for k in ("head", "face", "eye", "ear", "nose", "mouth", "jaw", "scalp")): return "Head"
            if "neck" in p: return "Neck"
            if any(k in p for k in ("arm", "elbow", "wrist", "hand", "finger", "thumb", "shoulder")): return "Upper limbs"
            if any(k in p for k in ("leg", "thigh", "knee", "ankle", "foot", "toe", "hip", "shin", "calf")): return "Lower limbs"
            return "Trunk"
        zones = {zone(p) for p in parts}
        return "" if not zones else zones.pop() if len(zones) == 1 else "Multiple locations"

    @api_router.get("/injury-cases")
    async def list_cases(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        rows = await db.injury_cases.find({"account_id": acct, "archived_at": {"$exists": False}}, {"_id": 0}).sort("created_at", -1).to_list(500)
        grp = await injury_group(acct)
        out = []
        for c in rows:
            full = current_user.user_id == c.get("case_owner_id") or current_user.user_id in grp
            if not full and not has_cap(current_user, "manage_records"):
                continue
            out.append({k: c.get(k) for k in ("case_id", "worker_name", "status", "injury_date", "jurisdiction", "case_owner_name")} | ({"mechanism": c.get("mechanism"), "body_location": c.get("body_location")} if full else {}))
        await reminders(acct)
        return {"cases": out, "in_injury_group": current_user.user_id in grp}

    @api_router.post("/injury-cases")
    async def create_case(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        scope_q = {"$or": [{"account_id": acct}, {"user_id": acct}]}
        w = await db.workers.find_one({**scope_q, "worker_id": body.get("worker_id")}, {"_id": 0}) if body.get("worker_id") else None
        name = str(body.get("worker_name") or "").strip()[:150]
        if not w and name:
            import re as _re
            w = await db.workers.find_one({**scope_q, "deleted_at": None, "name": {"$regex": f"^{_re.escape(name)}$", "$options": "i"}}, {"_id": 0})
            if not w:
                w = {"worker_id": f"wkr_{uuid.uuid4().hex[:10]}", "user_id": acct, "account_id": acct, "name": name, "role": "Worker", "status": "active",
                     "state_of_employment": (body.get("jurisdiction") or "").upper(), "created_at": now_iso(), "created_from": "injury_case"}
                await db.workers.insert_one({**w})
        if not w or not body.get("injury_date") or not body.get("mechanism"):
            raise HTTPException(400, "Injured worker, date of injury and mechanism are required")
        juris = (body.get("jurisdiction") or w.get("state_of_employment") or "").upper()
        if juris not in RTW_RULES:
            raise HTTPException(400, "Choose the worker's state of employment")
        owner = await db.users.find_one({"user_id": body.get("case_owner_id") or current_user.user_id}, {"_id": 0, "user_id": 1, "name": 1})
        c = {"case_id": f"inj_{uuid.uuid4().hex[:10]}", "account_id": acct, "worker_id": w["worker_id"], "worker_name": w["name"], "incident_id": body.get("incident_id"),
             "injury_date": body["injury_date"], "mechanism": body["mechanism"], "body_location": body.get("body_location") or "", "work_related": bool(body.get("work_related", True)),
             "diagnosis": body.get("diagnosis") or "", "clinical_notes": body.get("clinical_notes") or "", "claim_status": body.get("claim_status") or "not lodged",
             "insurer": body.get("insurer") or "", "claim_number": body.get("claim_number") or "", "treating_doctor": body.get("treating_doctor") or "",
             "rtw_coordinator": body.get("rtw_coordinator") or "", "case_owner_id": owner["user_id"], "case_owner_name": owner["name"], "jurisdiction": juris,
             "status": "open", "status_history": [{"status": "open", "by": current_user.name, "at": now_iso()}], "needs_assessment": None, "created_at": now_iso()}
        await db.injury_cases.insert_one({**c})
        await log_audit(db, user=current_user, action="create", record_type="injury_case", record_id=c["case_id"], request=request)
        return await case_view(current_user, c)

    @api_router.get("/injury-cases/incident-options")
    async def injury_incident_options(current_user=Depends(get_current_user_dep)):
        from incident_forms import TOOCS
        acct = account_id_for(current_user)
        members = [u["user_id"] async for u in db.users.find({"$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, "user_id": 1})]
        rows = await db.incident_workflow.find({"$or": [{"account_id": acct}, {"user_id": {"$in": members}}], "deleted_at": None},
                                               {"_id": 0, "incident_id": 1, "reference": 1, "title": 1, "created_at": 1, "submission": 1, "stages_v2.coding.data": 1, "state": 1}).sort("created_at", -1).to_list(300)
        out = []
        for r in rows:
            sub = r.get("submission") or {}
            coding = ((r.get("stages_v2") or {}).get("coding") or {}).get("data") or {}
            people = [p.get("name") for p in (sub.get("involved_people") or []) if p.get("name")]
            out.append({"incident_id": r["incident_id"], "reference": r.get("reference"), "title": r.get("title"), "date": sub.get("date") or (r.get("created_at") or "")[:10],
                        "state": sub.get("state") or r.get("state"), "people": people, "mechanism": coding.get("mechanism") or "",
                        "body_location": coding.get("bodily_location") or body_location_of(sub.get("body_parts") or []),
                        "nature": coding.get("nature") or ", ".join(sub.get("injury_natures") or []), "body_parts": sub.get("body_parts") or []})
        return {"incidents": out, "mechanisms": TOOCS["mechanism"], "body_locations": TOOCS["bodily_location"]}

    @api_router.get("/injury-cases/{cid}")
    async def one_case(cid: str, current_user=Depends(get_current_user_dep)):
        return await case_view(current_user, await get_case(current_user, cid))

    @api_router.post("/injury-cases/{cid}/status")
    async def set_status(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = await get_case(current_user, cid)
        if not await can_see_medical(current_user, c):
            raise HTTPException(403, "Only the case owner or injury management group changes the case status")
        if body.get("status") not in CASE_STATUSES:
            raise HTTPException(400, "Unknown status")
        await db.injury_cases.update_one({"case_id": cid}, {"$set": {"status": body["status"]}, "$push": {"status_history": {"status": body["status"], "by": current_user.name, "at": now_iso()}}})
        return await case_view(current_user, await get_case(current_user, cid))

    @api_router.post("/injury-cases/{cid}/certificates")
    async def add_cert(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = await get_case(current_user, cid)
        if not await can_see_medical(current_user, c):
            raise HTTPException(403, "Only the case owner or injury management group records certificates")
        if not (body.get("practitioner") and body.get("issue_date") and body.get("period_from") and body.get("period_to")) or body.get("capacity") not in ("none", "partial", "full"):
            raise HTTPException(400, "Practitioner, issue date, period and capacity are required")
        r = {k: v for k, v in (body.get("restrictions") or {}).items() if k in RESTRICTION_KEYS and v not in (None, "", False)}
        await db.medical_certificates.update_many({"case_id": cid, "superseded": False}, {"$set": {"superseded": True, "superseded_at": now_iso()}})
        doc = {"certificate_id": f"mc_{uuid.uuid4().hex[:10]}", "case_id": cid, "account_id": c["account_id"], "worker_id": c["worker_id"], "practitioner": body["practitioner"],
               "issue_date": body["issue_date"], "period_from": body["period_from"], "period_to": body["period_to"], "capacity": body["capacity"], "restrictions": r,
               "superseded": False, "reminders_sent": [], "created_at": now_iso()}
        await db.medical_certificates.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.post("/injury-cases/{cid}/needs-assessment")
    async def needs(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = await get_case(current_user, cid)
        if not await can_see_medical(current_user, c):
            raise HTTPException(403, "Only the case owner or injury management group completes the assessment")
        keys = ["likely_time_off", "suitable_duties_available", "modifications_needed", "rehab_provider_required", "communication_plan", "barriers"]
        await db.injury_cases.update_one({"case_id": cid}, {"$set": {"needs_assessment": {**{k: body.get(k) for k in keys}, "by": current_user.name, "at": now_iso()}}})
        return {"ok": True}

    def conflicts(duties, r):
        bad = []
        for d in duties:
            t = d.get("tags") or []
            for tag, key in TASK_TAGS.items():
                if tag in t and r.get(key):
                    bad.append(f"{d.get('duty')}: {RESTRICTION_KEYS[key].lower()}")
            if r.get("max_lift_kg") and float(d.get("lift_kg") or 0) > float(r["max_lift_kg"]):
                bad.append(f"{d.get('duty')}: lifts {d['lift_kg']} kg, limit {r['max_lift_kg']} kg")
        return bad

    @api_router.post("/injury-cases/{cid}/rtw-plans")
    async def add_plan(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = await get_case(current_user, cid)
        if not await can_see_medical(current_user, c):
            raise HTTPException(403, "Only the case owner or injury management group writes the plan")
        cert = await db.medical_certificates.find_one({"case_id": cid, "superseded": False}, {"_id": 0})
        duties = body.get("duties") or []
        if not duties:
            raise HTTPException(400, "Describe at least one suitable duty")
        r = (cert or {}).get("restrictions") or {}
        bad = conflicts(duties, r)
        hrs = [float(h) for h in body.get("hours_by_week") or []]
        if r.get("max_hours_day") and any(h / 5 > float(r["max_hours_day"]) for h in hrs):
            bad.append(f"Weekly hours exceed {r['max_hours_day']} hours a day")
        if bad:
            raise HTTPException(409, {"error": "plan_conflicts_certificate", "message": "This plan contains duties the current certificate forbids.", "conflicts": bad})
        v = await db.rtw_plans.count_documents({"case_id": cid}) + 1
        doc = {"plan_id": f"rtw_{uuid.uuid4().hex[:10]}", "case_id": cid, "account_id": c["account_id"], "version": v, "certificate_id": (cert or {}).get("certificate_id"),
               "duties": duties, "hours_by_week": hrs, "review_dates": body.get("review_dates") or [], "signatures": {}, "created_by": current_user.name, "created_at": now_iso()}
        await db.rtw_plans.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.post("/rtw-plans/{plan_id}/sign")
    async def sign(plan_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        role, name = body.get("role"), (body.get("name") or "").strip()
        if role not in ("worker", "supervisor", "case_owner") or not name:
            raise HTTPException(400, "Each of the worker, supervisor and case owner signs separately with their own name")
        p = await db.rtw_plans.find_one({"plan_id": plan_id, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Plan not found")
        if role in p["signatures"]:
            raise HTTPException(409, "This signature is already captured")
        await db.rtw_plans.update_one({"plan_id": plan_id}, {"$set": {f"signatures.{role}": {"name": name, "by_user": current_user.user_id, "at": now_iso()}}})
        return {"ok": True}

    @api_router.post("/injury-cases/{cid}/estimate")
    async def estimate(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = await get_case(current_user, cid)
        if not await can_see_medical(current_user, c):
            raise HTTPException(403, "Restricted to the case owner and injury management group")
        weekly, weeks, medical = float(body.get("pre_injury_weekly_earnings") or 0), int(body.get("weeks_off") or 0), float(body.get("medical_costs") or 0)
        rule = RTW_RULES[c["jurisdiction"]]
        lines, total, prev = [], 0.0, 0
        for upto, rate in rule["step_down"]:
            n = max(0, min(weeks, upto) - prev)
            if n:
                amt = round(n * weekly * rate, 2)
                lines.append({"weeks": f"{prev + 1} to {prev + n}", "rate": f"{int(rate * 100)}%", "amount": amt})
                total += amt
            prev = upto
        return {"label": "Internal estimate only. It does not determine entitlement and does not replace the insurer's determination.",
                "inputs": {"pre_injury_weekly_earnings": weekly, "weeks_off": weeks, "medical_costs": medical, "days_lost": weeks * 5},
                "step_down_source": rule["source"], "lines": lines, "weekly_compensation_total": round(total, 2), "estimated_total": round(total + medical, 2)}

    @api_router.get("/injury-cases/{cid}/access-log")
    async def case_log(cid: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "The access log is visible to officers.")
        return {"log": await db.case_access_log.find({"case_id": cid, "account_id": account_id_for(current_user)}, {"_id": 0}).sort("at", -1).to_list(500)}

    @api_router.put("/injury-settings")
    async def put_group(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override")
        await db.injury_settings.update_one({"account_id": account_id_for(current_user)}, {"$set": {"group": body.get("group") or []}}, upsert=True)
        return {"ok": True}

    async def reminders(acct):
        today = datetime.now(timezone.utc).date()
        for cert in await db.medical_certificates.find({"account_id": acct, "superseded": False, "period_to": {"$gte": today.isoformat()}}, {"_id": 0}).to_list(500):
            left = (date.fromisoformat(cert["period_to"][:10]) - today).days
            for mark in (7, 3, 1):
                if left <= mark and mark not in cert["reminders_sent"]:
                    case = await db.injury_cases.find_one({"case_id": cert["case_id"]}, {"_id": 0, "case_owner_id": 1, "worker_name": 1})
                    await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": case["case_owner_id"], "tone": "task", "tag": "Return to work",
                                                       "title": f"Certificate for {case['worker_name']} ends in {left} days", "body": "An expired certificate stops a lawful return to work.",
                                                       "link": "/dashboard/injury-cases", "read": False, "created_at": now_iso()})
                    await db.medical_certificates.update_one({"certificate_id": cert["certificate_id"]}, {"$push": {"reminders_sent": mark}})
                    break

    # =================== PERMITS TO WORK ===================
    async def sweep(acct):
        now = now_iso()
        for p in await db.permits.find({"account_id": acct, "state": {"$in": ["active", "suspended"]}, "end": {"$lt": now}}, {"_id": 0, "permit_id": 1}).to_list(500):
            await db.permits.update_one({"permit_id": p["permit_id"]}, {"$set": {"state": "expired"}, "$push": {"history": {"from": "active", "to": "expired", "by": "SafeBase", "why": "End time passed. Work is no longer authorised.", "at": now}}})

    async def get_permit(user, pid):
        await sweep(account_id_for(user))
        p = await db.permits.find_one({"permit_id": pid, "account_id": account_id_for(user)}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Permit not found")
        return p

    async def holds_competency(user, ptype):
        need = PERMIT_TYPES[ptype]["competency"]
        if not need:
            return True
        acct = account_id_for(user)
        ws = [w["worker_id"] for w in await db.workers.find({"email": user.email, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, "worker_id": 1}).to_list(5)]
        lics = await db.licences.find({"worker_id": {"$in": ws}, "expiry_date": {"$gte": _today()}, "deleted_at": {"$exists": False}}, {"_id": 0, "licence_type": 1}).to_list(50)
        return any(any(n in str(lc["licence_type"]).lower().replace("_", " ") for n in need) for lc in lics)

    @api_router.get("/permits")
    async def list_permits(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        await sweep(acct)
        rows = await db.permits.find({"account_id": acct}, {"_id": 0}).sort("created_at", -1).to_list(500)
        cfg = await db.permit_settings.find_one({"account_id": acct}, {"_id": 0}) or {}
        return {"permits": rows, "types": PERMIT_TYPES, "conflicts": cfg.get("conflicts") or DEFAULT_CONFLICTS}

    @api_router.post("/permits")
    async def create_permit(body: dict, current_user=Depends(get_current_user_dep)):
        t = body.get("permit_type")
        if t not in PERMIT_TYPES or not body.get("title") or not body.get("start") or not body.get("end"):
            raise HTTPException(400, "Permit type, title, start and end are required")
        if body["end"] <= body["start"]:
            raise HTTPException(400, "The end must be after the start")
        pre = [{"key": f"p{i}", "label": x, "mandatory": True, "verified_by": None, "verified_at": None} for i, x in enumerate(PERMIT_TYPES[t]["pre"] + (body.get("extra_preconditions") or []))]
        p = {"permit_id": f"ptw_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "permit_type": t, "title": body["title"], "site_id": body.get("site_id"),
             "area": body.get("area") or "", "conditions": body.get("conditions") or "", "start": body["start"], "end": body["end"], "performer_user_id": body.get("performer_user_id"),
             "state": "draft", "preconditions": pre, "atmospheric_tests": [], "retest_minutes": int(body.get("retest_minutes") or 60), "signed_on": [], "isolations": [],
             "created_by": current_user.user_id, "created_by_name": current_user.name, "qr_token": secrets.token_urlsafe(12),
             "history": [{"from": None, "to": "draft", "by": current_user.name, "why": "Created", "at": now_iso()}], "created_at": now_iso()}
        await db.permits.insert_one({**p})
        p.pop("_id", None)
        return p

    @api_router.post("/permits/{pid}/preconditions/{key}/verify")
    async def verify_pre(pid: str, key: str, current_user=Depends(get_current_user_dep)):
        p = await get_permit(current_user, pid)
        if p["state"] not in ("draft", "requested", "approved"):
            raise HTTPException(400, "Pre-conditions are verified before the permit is issued")
        res = await db.permits.update_one({"permit_id": pid, "preconditions.key": key}, {"$set": {"preconditions.$.verified_by": current_user.name, "preconditions.$.verified_at": now_iso()}})
        if not res.matched_count:
            raise HTTPException(404, "Pre-condition not found")
        return await get_permit(current_user, pid)

    @api_router.post("/permits/{pid}/atmospheric")
    async def atmo(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        p = await get_permit(current_user, pid)
        if not PERMIT_TYPES[p["permit_type"]].get("atmospheric"):
            raise HTTPException(400, "Only confined space permits record atmospheric tests")
        need = ["oxygen_pct", "lel_pct", "instrument", "calibration_date"]
        if any(body.get(k) in (None, "") for k in need):
            raise HTTPException(400, "Oxygen, LEL, the instrument and its last calibration date are required")
        o2, lel = float(body["oxygen_pct"]), float(body["lel_pct"])
        t = {"oxygen_pct": o2, "lel_pct": lel, "h2s_ppm": body.get("h2s_ppm"), "co_ppm": body.get("co_ppm"), "instrument": body["instrument"], "calibration_date": body["calibration_date"],
             "tested_at": now_iso(), "by": current_user.name, "safe": 19.5 <= o2 <= 23.5 and lel < 5}
        await db.permits.update_one({"permit_id": pid}, {"$push": {"atmospheric_tests": t}})
        return t

    @api_router.post("/permits/{pid}/transition")
    async def transition(pid: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        p = await get_permit(current_user, pid)
        to, why = body.get("to"), (body.get("reason") or "").strip()
        if to not in TRANSITIONS.get(p["state"], []):
            raise HTTPException(409, f"A {p['state']} permit cannot move to {to}. Permits cannot skip a state.")
        upd = {}
        if to == "requested":
            upd["requested_by"] = current_user.user_id
        if to == "approved":
            if current_user.user_id == p.get("requested_by"):
                raise HTTPException(403, "The person who requested a permit cannot approve it.")
            others = await db.permits.find({"account_id": p["account_id"], "state": {"$in": ["approved", "active"]}, "site_id": p.get("site_id"), "permit_id": {"$ne": pid}}, {"_id": 0}).to_list(100)
            cfg = await db.permit_settings.find_one({"account_id": p["account_id"]}, {"_id": 0}) or {}
            pairs = cfg.get("conflicts") or DEFAULT_CONFLICTS
            clash = [o for o in others if (o.get("area") or "") == (p.get("area") or "") and o["start"] < p["end"] and p["start"] < o["end"]
                     and any(set(pr) == {o["permit_type"], p["permit_type"]} for pr in pairs)]
            if clash and not body.get("conflict_ack_reason"):
                raise HTTPException(409, {"error": "permit_conflict", "message": f"Overlaps {', '.join(o['title'] for o in clash)} in the same area. Acknowledge with a reason to proceed.", "conflicts": [o["permit_id"] for o in clash]})
            upd.update({"approved_by": current_user.user_id, "approved_by_name": current_user.name, "conflict_ack": body.get("conflict_ack_reason")})
        if to == "active" and p["state"] == "approved":
            if current_user.user_id == p.get("performer_user_id"):
                raise HTTPException(403, "The person performing the work cannot issue the permit.")
            pending = [x["label"] for x in p["preconditions"] if x["mandatory"] and not x["verified_by"]]
            if pending:
                raise HTTPException(409, {"error": "preconditions_unverified", "message": "Verify every mandatory pre-condition before issuing.", "pending": pending})
            if PERMIT_TYPES[p["permit_type"]].get("atmospheric") and not (p["atmospheric_tests"] and p["atmospheric_tests"][-1]["safe"]):
                raise HTTPException(409, "Record a safe atmospheric test before issuing a confined space permit.")
            if not await holds_competency(current_user, p["permit_type"]):
                raise HTTPException(403, f"The issuer must hold a current {' or '.join(PERMIT_TYPES[p['permit_type']]['competency'])} credential in the credential register.")
            upd.update({"issued_by": current_user.user_id, "issued_by_name": current_user.name, "issued_at": now_iso()})
        if to == "extend":
            if current_user.user_id != p.get("issued_by"):
                raise HTTPException(403, "Only the issuer extends a permit")
            if not body.get("new_end") or body["new_end"] <= p["end"] or not why:
                raise HTTPException(400, "A later end time and a reason are required")
            await db.permits.update_one({"permit_id": pid}, {"$set": {"end": body["new_end"]}, "$push": {"history": {"from": "active", "to": "active", "by": current_user.name, "why": f"Extended to {body['new_end']}: {why}", "at": now_iso()}}})
            return await get_permit(current_user, pid)
        if to == "closed":
            if p["signed_on"]:
                raise HTTPException(409, f"{len(p['signed_on'])} people are still signed on. Everyone signs off before closure.")
            if any(not i.get("removed_at") for i in p["isolations"]):
                raise HTTPException(409, "Every lock must be removed before the permit closes.")
            if not (body.get("work_complete") and body.get("area_safe")):
                raise HTTPException(400, "Confirm the work is complete and the area is safe")
            upd.update({"closed_by": current_user.name, "closed_at": now_iso()})
        if to in ("cancelled", "suspended") and not why:
            raise HTTPException(400, "Give a reason")
        await db.permits.update_one({"permit_id": pid}, {"$set": {"state": to, **upd}, "$push": {"history": {"from": p["state"], "to": to, "by": current_user.name, "why": why or to, "at": now_iso()}}})
        await log_audit(db, user=current_user, action=f"permit_{to}", record_type="permit", record_id=pid, request=request)
        return await get_permit(current_user, pid)

    @api_router.post("/permits/{pid}/sign-on")
    async def sign_on(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        p = await get_permit(current_user, pid)
        if p["state"] != "active":
            raise HTTPException(409, "Only an active permit can be signed on to")
        w = await db.workers.find_one({"worker_id": body.get("worker_id"), "$or": [{"account_id": p["account_id"]}, {"user_id": p["account_id"]}]}, {"_id": 0})
        if not w or not body.get("read_conditions"):
            raise HTTPException(400, "Choose the worker and confirm they have read the conditions")
        lapsed = await db.licences.count_documents({"worker_id": w["worker_id"], "expiry_date": {"$lt": _today()}, "deleted_at": {"$exists": False}})
        if lapsed:
            raise HTTPException(409, f"{w['name']} has a lapsed credential and cannot sign on.")
        blocks = await restriction_blockers(db, w["worker_id"], p["account_id"], [PERMIT_TYPES[p["permit_type"]].get("task") or ("confined_space" if p["permit_type"] == "confined_space" else "")])
        if blocks:
            raise HTTPException(409, f"{w['name']} cannot sign on: {blocks[0]['label']}. {blocks[0]['detail']}")
        if any(s["worker_id"] == w["worker_id"] for s in p["signed_on"]):
            raise HTTPException(409, "Already signed on")
        await db.permits.update_one({"permit_id": pid}, {"$push": {"signed_on": {"worker_id": w["worker_id"], "name": w["name"], "at": now_iso()}}})
        return await get_permit(current_user, pid)

    @api_router.post("/permits/{pid}/sign-off")
    async def sign_off(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        await get_permit(current_user, pid)
        await db.permits.update_one({"permit_id": pid}, {"$pull": {"signed_on": {"worker_id": body.get("worker_id")}}})
        return await get_permit(current_user, pid)

    @api_router.post("/permits/{pid}/isolations")
    async def add_iso(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        await get_permit(current_user, pid)
        if not body.get("point") or not body.get("lock"):
            raise HTTPException(400, "Isolation point and lock number are required")
        iso = {"iso_id": uuid.uuid4().hex[:8], "point": body["point"], "lock": body["lock"], "applied_by": body.get("applied_by") or current_user.name, "applied_at": now_iso(), "removed_at": None}
        await db.permits.update_one({"permit_id": pid}, {"$push": {"isolations": iso}})
        return await get_permit(current_user, pid)

    @api_router.post("/permits/{pid}/isolations/{iso_id}/remove")
    async def rm_iso(pid: str, iso_id: str, current_user=Depends(get_current_user_dep)):
        await get_permit(current_user, pid)
        await db.permits.update_one({"permit_id": pid, "isolations.iso_id": iso_id}, {"$set": {"isolations.$.removed_at": now_iso(), "isolations.$.removed_by": current_user.name}})
        return await get_permit(current_user, pid)

    @api_router.put("/permits-conflicts")
    async def put_conflicts(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override")
        pairs = [p for p in body.get("conflicts") or [] if len(p) == 2 and all(x in PERMIT_TYPES for x in p)]
        await db.permit_settings.update_one({"account_id": account_id_for(current_user)}, {"$set": {"conflicts": pairs}}, upsert=True)
        return {"conflicts": pairs}

    @api_router.get("/public/permits/{token}")
    async def public_permit(token: str):
        p = await db.permits.find_one({"qr_token": token}, {"_id": 0, "account_id": 0, "created_by": 0})
        if not p:
            raise HTTPException(404, "Permit not found")
        await sweep_one(p)
        p = await db.permits.find_one({"qr_token": token}, {"_id": 0, "account_id": 0, "created_by": 0})
        return {k: p.get(k) for k in ("title", "permit_type", "state", "area", "conditions", "start", "end", "signed_on", "issued_by_name", "isolations", "preconditions")} | {"type_label": PERMIT_TYPES[p["permit_type"]]["label"]}

    async def sweep_one(p):
        if p["state"] in ("active", "suspended") and p["end"] < now_iso():
            await db.permits.update_one({"qr_token": p["qr_token"]}, {"$set": {"state": "expired"}, "$push": {"history": {"from": p["state"], "to": "expired", "by": "SafeBase", "why": "End time passed", "at": now_iso()}}})

    async def active_permit_for(acct, site_id, task):
        await sweep(acct)
        types = [k for k, v in PERMIT_TYPES.items() if v.get("task") == task] or ([task] if task in PERMIT_TYPES else [])
        return await db.permits.find_one({"account_id": acct, "site_id": site_id, "state": "active", "permit_type": {"$in": types}}, {"_id": 0})

    return active_permit_for
