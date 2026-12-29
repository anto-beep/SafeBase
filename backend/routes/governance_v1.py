"""v1 build prompt: psychosocial (5.3), evidence packs (5.4), legislative change tracking (5.6), board pack,
enterprise risk, environment and emissions, quality and non-conformance, visitor management, AI decision log."""
import asyncio
import hashlib
import hmac
import json
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.responses import Response
from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for
from policy import require_cap, has_cap, now_iso

PSY_HAZARDS = ["Job demands", "Low job control", "Poor support", "Low role clarity", "Poor organisational change management",
               "Inadequate reward and recognition", "Poor organisational justice", "Traumatic events", "Remote or isolated work",
               "Poor physical environment", "Violence and aggression", "Bullying", "Harassment including sexual harassment",
               "Conflict or poor workplace relationships"]
SUPPRESSION = 5  # fixed by the v1 prompt; not configurable by any role
TRAINING_ONLY = re.compile(r"\b(training|course|resilience|awareness|webinar|mindfulness|wellbeing app|eap)\b", re.I)

PACKS = {
    "builder": ("Builder or principal contractor pack", ["trades"], [("Workers and clearance", "workers"), ("Credentials", "licences"), ("SWMS", "swms"), ("Incidents", "incidents"), ("Toolbox talks", "safety_toolbox_talks"), ("Contractors", "contractors")]),
    "council": ("Council or environmental health officer pack", ["hospitality", "retail"], [("Temperature records", "temperature_logs"), ("Cleaning records", "cleaning_tasks"), ("Food safety supervisor register", "fss_register"), ("Supplier records", "suppliers"), ("Corrective actions", "capa_items")]),
    "hva": ("HVA General Safety Accreditation audit pack", ["transport"], [(f"{ol}: {el}", coll) for _o, ol, els in __import__("routes.hva_map", fromlist=["OUTCOMES"]).OUTCOMES for _e, el, coll, _p in els if coll != "doc_versions"]),
    "food": ("Food safety inspector pack", ["hospitality"], [(f"{ol}: {el}", coll) for _o, ol, els in __import__("routes.evidence_maps", fromlist=["FOOD"]).FOOD for _e, el, coll, _p, *_x in els]),
    "aged_standards": ("Strengthened Aged Care Quality Standards pack", ["healthcare"], [(f"{ol.split(':')[0]}: {el}", coll) for _o, ol, els in __import__("routes.evidence_maps", fromlist=["AGED"]).AGED for _e, el, coll, _p, *_x in els if not el.startswith("Evidence for")] + [("Standards evidence", "acqsc_evidence")]),
    "nhvr": ("NHVR audit pack", ["transport"], [("Drivers", "workers"), ("Vehicles", "fleet_vehicles"), ("Pre-start and defects", "pretrip_inspections"), ("Fatigue records", "fatigue_logs"), ("Chain of responsibility due diligence", "cor_due_diligence"), ("Corrective actions", "capa_items")]),
    "aged_care": ("Aged care quality standards pack", ["healthcare"], [("Registrations", "ahpra_register"), ("Worker screening", "worker_screening"), ("Reportable incidents", "sirs_incidents"), ("Standards evidence", "acqsc_evidence"), ("Corrective actions", "capa_items")]),
    "inspector": ("Inspector notice pack", None, [("Incidents", "incidents"), ("Investigations and corrective actions", "capa_items"), ("Risk register", "risks"), ("Inspections", "safety_inspections"), ("Consultation records", "consultation_records"), ("Toolbox talks", "safety_toolbox_talks"), ("Meetings", "meetings"), ("Credentials", "licences"), ("Training completions", "academy_completions"), ("Documents", "compliance_docs")]),
    "audit": ("Scheduled audit pack", None, [("Risk register", "risks"), ("Inspections", "safety_inspections"), ("Corrective actions", "capa_items"), ("Credentials", "licences"), ("Workers", "workers"), ("Documents", "compliance_docs"), ("SWMS", "swms"), ("Meetings", "meetings"), ("Consultation records", "consultation_records"), ("Plant and equipment", "safety_plant")]),
    "incident_bundle": ("Incident bundle", None, [("Incidents", "incidents"), ("Investigation actions", "capa_items"), ("Related risks", "risks"), ("Witness and site files", "files"), ("Credentials of people involved", "licences")]),
    "insurer": ("Insurer pack", None, [("Incidents", "incidents"), ("Injury cases", "injury_cases"), ("Risk register", "risks"), ("Corrective actions", "capa_items"), ("Credentials", "licences")]),
    "board": ("Board pack", None, [("Incidents", "incidents"), ("Corrective actions", "capa_items"), ("Regulator interactions", "regulator_cases"), ("Psychosocial consultation", "psy_consultations"), ("Enterprise risks", "enterprise_risks")]),
    "regulator": ("Regulator response pack", None, [("Incidents", "incidents"), ("Investigations and actions", "capa_items"), ("Risk register", "risks"), ("Meetings and consultation", "meetings"), ("Documents", "documents")]),
}

LAW_WATCH = {
    "psy_2025": r"psycho|bully|harass|stress|fatigue|violence|aggress|workload|remote|isolat",
    "vic_psych": r"psycho|bully|harass|stress|fatigue|violence|aggress|workload",
    "mental_notify": r"incident|notif|emergency|psycho",
    "silica_28": r"silica|engineered stone|benchtop|concrete cut|dust|respirat",
    "hearing": r"noise|hearing|grinder|jackhammer|loud",
    "wel": r"chemical|substance|fume|dust|vapour|exposure|silica|asbestos|solvent",
    "nsw_ai": r"\bai\b|automat|algorithm|digital|software|monitoring",
    "hva": r"fatigue|heavy vehicle|load restraint|mass|driver|chain of responsibility",
    "aged_care_act": r"clinical|consumer|resident|medication|restrictive|falls|wound|care plan|aged care",
    "sah_prices": r"price|fee|home care|support at home",
}
LAW_CHANGES = [
    ("psy_2025", "2025-12-01", "Psychosocial hazards enforceable in every jurisdiction", ["*"], ["*"], "Identify, assess and control psychosocial hazards, consult workers, and keep the evidence.", "Psychosocial survey, consultation record and controls register switched on."),
    ("vic_psych", "2025-12-01", "Victoria's psychological health regulations", ["VIC"], ["*"], "Victorian employers follow the separate OHS psychological health regulations, including prevention plans for some hazards.", "Victorian sites flagged to use the OHS psychological health rules."),
    ("nsw_26a", "2026-07-01", "NSW section 26A: approved codes become benchmarks", ["NSW"], ["*"], "Comply with the approved code of practice or manage the risk to an equal or higher standard, and record which route you took.", "Code of practice route field added to NSW risk records."),
    ("mental_notify", "2026-01-01", "Expanded incident notification covering events risking mental health", ["*"], ["*"], "Check whether an event that risks mental health is notifiable in your jurisdiction.", "Notifiability check now asks about psychological harm."),
    ("silica_28", "2026-01-01", "Silica worker registration within twenty-eight days", ["*"], ["trades"], "Register a worker doing high risk crystalline silica work within twenty-eight days of starting it.", "Twenty-eight day silica clock linked to respiratory monitoring."),
    ("hearing", "2026-01-01", "Compulsory hearing tests", ["*"], ["trades", "transport", "hospitality", "retail", "healthcare"], "A worker exposed to hazardous noise needs a test within three months of starting and every two years after.", "Hearing test credential type with a three-month onboarding clock."),
    ("wel", "2026-12-01", "Workplace exposure limits replace workplace exposure standards", ["*"], ["trades", "retail", "healthcare"], "Use the workplace exposure limits when assessing airborne contaminants.", "Hazardous substances register now refers to exposure limits."),
    ("nsw_unions", "2026-03-01", "Unions can initiate civil penalty proceedings in NSW", ["NSW"], ["*"], "Expect that a union may bring proceedings for a breach; keep the evidence current.", "Evidence packs available on demand for NSW sites."),
    ("manslaughter", "2025-01-01", "Industrial manslaughter active in most jurisdictions", ["*"], ["*"], "Officers carry personal exposure for a death caused by negligent conduct.", "Board pack includes officer due diligence measures."),
    ("nsw_ai", "2026-01-01", "NSW treats AI and digital work systems as a WHS duty", ["NSW"], ["*"], "Manage the risks that AI and digital work systems create for workers.", "Every AI assisted decision is logged and reviewable."),
    ("hva", "2026-08-01", "Heavy Vehicle Accreditation scheme", ["*"], ["transport"], "Gain General Safety Accreditation by an audit of your safety management system against the Safety Management System Standard 2026.", "Safety management system mapped to the five components with a gap view."),
    ("aged_care_act", "2025-11-01", "Aged Care Act 2024 and strengthened Quality Standards", ["*"], ["healthcare"], "Evidence the standards your registration category attracts.", "Standards evidence pack set to your registration category."),
    ("sah_prices", "2026-01-01", "Support at Home price publication", ["*"], ["healthcare"], "Publish prices on My Aged Care and your own website with the correct billable units.", "Price publication obligation added with a recurring clock."),
    ("sah_caps", "2026-07-01", "Support at Home price caps", ["*"], ["healthcare"], "Keep prices within the caps and give each participant a monthly statement.", "Monthly statement obligation added with a recurring clock."),
]

EMISSION_FACTORS = {  # approximate; customers can override each factor
    "diesel_l": ("Diesel (litres)", 1, 2.71), "petrol_l": ("Petrol (litres)", 1, 2.31), "lpg_l": ("LPG (litres)", 1, 1.56),
    "natural_gas_gj": ("Natural gas (GJ)", 1, 51.5),
    "electricity_kwh_NSW": ("Electricity NSW and ACT (kWh)", 2, 0.66), "electricity_kwh_VIC": ("Electricity VIC (kWh)", 2, 0.77),
    "electricity_kwh_QLD": ("Electricity QLD (kWh)", 2, 0.71), "electricity_kwh_SA": ("Electricity SA (kWh)", 2, 0.23),
    "electricity_kwh_WA": ("Electricity WA (kWh)", 2, 0.50), "electricity_kwh_TAS": ("Electricity TAS (kWh)", 2, 0.15),
    "electricity_kwh_NT": ("Electricity NT (kWh)", 2, 0.54),
}


def _id(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:10]}"


def _need(body, fields):
    miss = [label for key, label in fields if not str(body.get(key) or "").strip()]
    if miss:
        raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")


def register_governance_v1_routes(api_router, *, db, get_current_user_dep):
    def scope(u):
        a = account_id_for(u)
        return {"$or": [{"account_id": a}, {"user_id": a}]}

    async def ind(u):
        return getattr(u, "industry", None) or ""

    # ---------- generic simple registers ----------
    REGS = {
        "enterprise_risks": ("erisk", [("title", "Risk title"), ("executive_owner", "Executive owner"), ("appetite", "Risk appetite"), ("treatment", "Treatment plan")]),
        "env_aspects": ("env", [("aspect", "Aspect"), ("impact", "Impact"), ("site_name", "Site")]),
        "env_conditions": ("envc", [("condition", "Licence or consent condition"), ("expiry_date", "Expiry date")]),
        "env_waste": ("waste", [("waste_type", "Waste type"), ("quantity", "Quantity"), ("date", "Date")]),
        "quality_ncrs": ("ncr", [("title", "What went wrong"), ("category", "Category"), ("containment", "Containment")]),
        "psy_consultations": ("psyc", [("topic", "What was consulted on"), ("who", "Who was consulted"), ("date", "Date"), ("what_they_said", "What they said")]),
        "psy_controls": ("psyx", [("hazard", "Psychosocial hazard"), ("work_design_change", "Change to work design"), ("owner", "Control owner")]),
    }
    PATHS = {"enterprise-risks": "enterprise_risks", "env-aspects": "env_aspects", "env-conditions": "env_conditions", "env-waste": "env_waste",
             "quality-ncrs": "quality_ncrs", "psy-consultations": "psy_consultations", "psy-controls": "psy_controls"}

    def _coll(path):
        if path not in PATHS:
            raise HTTPException(404, "Unknown register")
        return PATHS[path]

    @api_router.get("/gov/reg/{path}")
    async def list_reg(path: str, current_user=Depends(get_current_user_dep)):
        c = _coll(path)
        rows = await db[c].find({**scope(current_user), "deleted_at": None}, {"_id": 0}).sort("created_at", -1).to_list(500)
        if c == "enterprise_risks":
            for r in rows:
                ids = r.get("linked_risk_ids") or []
                r["linked_count"] = await db.risks.count_documents({**scope(current_user), "risk_id": {"$in": ids}}) if ids else 0
                r["supported"] = r["linked_count"] > 0
        if c == "env_conditions":
            today = datetime.now(timezone.utc).date().isoformat()
            for r in rows:
                r["expired"] = bool(r.get("expiry_date")) and r["expiry_date"] < today
        return rows

    @api_router.post("/gov/reg/{path}")
    async def add_reg(path: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = _coll(path)
        if not (c == "quality_ncrs" and has_cap(current_user, "report")):
            require_cap(current_user, "manage_records")
        prefix, req = REGS[c]
        _need(body, req)
        if c == "psy_controls" and TRAINING_ONLY.search(body["work_design_change"]) and len(TRAINING_ONLY.sub("", body["work_design_change"]).split()) < 6:
            raise HTTPException(400, "Change to work design: name a change to how the work is designed, such as staffing, workload, rostering or supervision. Training on its own is not a control for a psychosocial hazard.")
        doc = {k: (v.strip()[:2000] if isinstance(v, str) else v) for k, v in body.items() if k not in ("_id", "account_id", "user_id")}
        doc.update({"id": _id(prefix), "account_id": account_id_for(current_user), "created_by": current_user.name, "created_by_id": current_user.user_id, "created_at": now_iso(), "deleted_at": None})
        if c == "quality_ncrs":
            doc["status"] = "open"
            cid = _id("capa")
            await db.capa_items.insert_one({"capa_id": cid, "account_id": doc["account_id"], "user_id": doc["account_id"], "title": f"Non-conformance: {doc['title']}", "status": "open", "priority": "medium",
                                            "owner_name": current_user.name, "due_date": (datetime.now(timezone.utc) + timedelta(days=14)).date().isoformat(), "source_type": "quality_ncr", "source_id": doc["id"], "created_at": now_iso()})
            doc["capa_id"] = cid
        await db[c].insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.patch("/gov/reg/{path}/{rid}")
    async def upd_reg(path: str, rid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = _coll(path)
        require_cap(current_user, "manage_records")
        cur = await db[c].find_one({**scope(current_user), "id": rid, "deleted_at": None}, {"_id": 0})
        if not cur:
            raise HTTPException(404, "Record not found")
        upd = {k: v for k, v in body.items() if k not in ("_id", "id", "account_id", "user_id", "created_at", "created_by", "created_by_id")}
        _need({**cur, **upd}, REGS[c][1])
        upd["updated_at"] = now_iso()
        await db[c].update_one({"id": rid}, {"$set": upd})
        return {**cur, **upd}

    # ---------- psychosocial survey ----------
    @api_router.get("/gov/psy/hazards")
    async def psy_hazards():
        return {"hazards": PSY_HAZARDS, "suppression_threshold": SUPPRESSION}

    @api_router.post("/gov/psy/surveys")
    async def psy_new(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        _need(body, [("title", "Survey title"), ("period", "Period"), ("close_date", "Close date")])
        if body["close_date"] < datetime.now(timezone.utc).date().isoformat():
            raise HTTPException(400, "Close date: choose today or a later date")
        groups = [g.strip() for g in (body.get("work_groups") or []) if str(g).strip()]
        if not groups:
            raise HTTPException(400, "Complete the required fields: Work groups")
        doc = {"survey_id": _id("psys"), "account_id": account_id_for(current_user), "title": body["title"].strip(), "period": body["period"].strip(), "work_groups": groups, "status": "open", "close_date": body["close_date"], "reminders": [], "created_at": now_iso(), "created_by": current_user.name}
        await db.psy_surveys.insert_one({**doc})
        asyncio.create_task(_remind(doc, "opened"))
        return doc

    @api_router.get("/gov/psy/surveys")
    async def psy_list(current_user=Depends(get_current_user_dep)):
        rows = await db.psy_surveys.find(scope(current_user), {"_id": 0}).sort("created_at", -1).to_list(100)
        for r in rows:
            r["responses"] = await db.psy_responses.count_documents({"survey_id": r["survey_id"]})
        return rows

    @api_router.post("/gov/psy/surveys/{sid}/respond")
    async def psy_respond(sid: str, body: dict, current_user=Depends(get_current_user_dep)):
        s = await db.psy_surveys.find_one({**scope(current_user), "survey_id": sid, "status": "open"}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Survey not found or closed")
        if body.get("work_group") not in s["work_groups"]:
            raise HTTPException(400, "Choose your work group")
        scores = body.get("scores") or {}
        if any(h not in scores for h in PSY_HAZARDS) or any(not isinstance(scores[h], int) or not 1 <= scores[h] <= 5 for h in PSY_HAZARDS):
            raise HTTPException(400, "Rate every hazard from 1 to 5")
        token = hashlib.sha256(f"{sid}:{current_user.user_id}".encode()).hexdigest()
        if await db.psy_response_tokens.find_one({"token": token}):
            raise HTTPException(409, "You have already answered this survey")
        await db.psy_response_tokens.insert_one({"token": token, "survey_id": sid})
        await db.psy_responses.insert_one({"survey_id": sid, "work_group": body["work_group"], "scores": {h: scores[h] for h in PSY_HAZARDS}})
        return {"ok": True}

    @api_router.get("/gov/psy/surveys/{sid}/results")
    async def psy_results(sid: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        s = await db.psy_surveys.find_one({**scope(current_user), "survey_id": sid}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Survey not found")
        out = []
        for g in s["work_groups"]:
            rs = await db.psy_responses.find({"survey_id": sid, "work_group": g}, {"_id": 0, "scores": 1}).to_list(5000)
            if len(rs) < SUPPRESSION:
                out.append({"work_group": g, "suppressed": True, "responses": None, "scores": None})
                continue
            out.append({"work_group": g, "suppressed": False, "responses": len(rs), "scores": {h: round(sum(r["scores"][h] for r in rs) / len(rs), 2) for h in PSY_HAZARDS}})
        return {"survey": s, "groups": out, "suppression_threshold": SUPPRESSION}

    @api_router.get("/gov/psy/trend")
    async def psy_trend(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        surveys = await db.psy_surveys.find(scope(current_user), {"_id": 0}).sort("created_at", 1).to_list(100)
        points = []
        for s in surveys:
            for g in s["work_groups"]:
                rs = await db.psy_responses.find({"survey_id": s["survey_id"], "work_group": g}, {"_id": 0, "scores": 1}).to_list(5000)
                if len(rs) >= SUPPRESSION:
                    points.append({"period": s["period"], "work_group": g, "exposure": round(sum(sum(r["scores"].values()) / len(PSY_HAZARDS) for r in rs) / len(rs), 2)})
        return points

    async def _recipients(account_id):
        users = await db.users.find({"$or": [{"user_id": account_id}, {"account_id": account_id}]}, {"_id": 0, "email": 1}).to_list(1000)
        workers = await db.workers.find({"$or": [{"user_id": account_id}, {"account_id": account_id}], "email": {"$nin": [None, ""]}, "archived_at": {"$exists": False}}, {"_id": 0, "email": 1}).to_list(5000)
        return sorted({(x.get("email") or "").strip().lower() for x in users + workers} - {""})

    async def _remind(survey, kind):
        from routes.email_util import send_email
        base = os.environ.get("FRONTEND_URL") or os.environ.get("APP_URL") or ""
        close = datetime.fromisoformat(survey["close_date"]).strftime("%d/%m/%Y")
        subject = f"{'New survey' if kind == 'opened' else 'Reminder'}: {survey['title']}"
        lead = "A psychosocial safety survey is open." if kind == "opened" else "The psychosocial safety survey closes soon."
        html = (f"<p>{lead}</p><p><strong>{survey['title']}</strong> ({survey['period']}) closes on {close}.</p>"
                "<p>It takes about five minutes. Your answers are stored without your name, and results for a work group with fewer than five responses are never shown.</p>"
                f"<p><a href=\"{base}/dashboard/governance/psychosocial\">Answer the survey</a></p>")
        sent = 0
        rcpts = await _recipients(survey["account_id"])
        for to in rcpts:
            try:
                r = await send_email(to=to, subject=subject, html=html)
                sent += 1 if (r or {}).get("sent", True) else 0
            except Exception:
                pass
        await db.psy_surveys.update_one({"survey_id": survey["survey_id"]}, {"$push": {"reminders": {"kind": kind, "at": now_iso(), "sent": sent, "attempted": len(rcpts)}}})

    async def _run_psy_reminders():
        today = datetime.now(timezone.utc).date()
        async for s in db.psy_surveys.find({"status": "open", "close_date": {"$exists": True}}, {"_id": 0}):
            close = datetime.fromisoformat(s["close_date"]).date()
            kinds = {r["kind"] for r in s.get("reminders") or []}
            if close < today:
                await db.psy_surveys.update_one({"survey_id": s["survey_id"]}, {"$set": {"status": "closed", "closed_at": now_iso()}})
            elif (close - today).days <= 2 and "closing" not in kinds:
                await _remind(s, "closing")

    @api_router.post("/cron/psy-reminders")
    async def cron_psy_reminders(request: Request):
        # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
        auth = request.headers.get("authorization", "")
        secret = os.environ.get("WEBHOOK_CRON_SECRET") or ""
        if not secret or not auth.lower().startswith("bearer ") or not hmac.compare_digest(auth.split(" ", 1)[1].strip(), secret):
            raise HTTPException(401, "Unauthorised")
        try:
            env = await request.json()
        except Exception:
            env = {}
        run_id = request.headers.get("x-webhook-id") or (env or {}).get("run_id") or now_iso()
        try:
            await db.cron_runs.insert_one({"_id": f"psy:{run_id}", "at": now_iso()})
        except Exception:
            return {"ok": True, "duplicate": True}
        asyncio.create_task(_run_psy_reminders())
        if hasattr(api_router, "run_compliance_automations"):
            asyncio.create_task(api_router.run_compliance_automations())
        if hasattr(api_router, "run_asset_service"):
            asyncio.create_task(api_router.run_asset_service())
        if hasattr(api_router, "run_draft_reminders"):
            asyncio.create_task(api_router.run_draft_reminders())
        from risk_module import run_review_approval_reminders
        asyncio.create_task(run_review_approval_reminders(db))
        from routes.trial_routes import run_trial_notices
        asyncio.create_task(run_trial_notices(db))
        if hasattr(api_router, "run_billing_jobs"):
            asyncio.create_task(api_router.run_billing_jobs())
        if hasattr(api_router, "run_weekly_crew_reports"):
            asyncio.create_task(api_router.run_weekly_crew_reports())
        from routes.oversight import daily_digest
        asyncio.create_task(daily_digest(db))
        return {"ok": True}

    @api_router.post("/cron/site-ops")
    async def cron_site_ops(request: Request):
        # Every 5 minutes: escalate unclaimed alerts, release held alerts, raise presence-unresolved tasks, missed lone check-ins.
        auth = request.headers.get("authorization", "")
        secret = os.environ.get("WEBHOOK_CRON_SECRET") or ""
        if not secret or not auth.lower().startswith("bearer ") or not hmac.compare_digest(auth.split(" ", 1)[1].strip(), secret):
            raise HTTPException(401, "Unauthorised")
        from routes.oversight import sweep
        from routes.site_ops import site_ops_sweep
        asyncio.create_task(sweep(db))
        asyncio.create_task(site_ops_sweep(db))
        from routes.project_packs import packs_sweep
        from routes.swms_signoff import swms_sweep
        asyncio.create_task(packs_sweep(db))
        from routes.inductions_v2 import inductions_sweep
        asyncio.create_task(inductions_sweep(db))
        from routes.people_access import invite_reminder_sweep
        asyncio.create_task(invite_reminder_sweep(db))
        asyncio.create_task(swms_sweep(db))
        return {"ok": True}

    @api_router.post("/gov/psy/surveys/{sid}/remind")
    async def psy_remind_now(sid: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        s = await db.psy_surveys.find_one({**scope(current_user), "survey_id": sid, "status": "open"}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Survey not found or closed")
        asyncio.create_task(_remind(s, "manual"))
        return {"ok": True}

    # ---------- evidence packs ----------
    @api_router.get("/gov/packs/definitions")
    async def pack_defs(current_user=Depends(get_current_user_dep)):
        i = await ind(current_user)
        return [{"key": k, "label": v[0], "sections": [s[0] for s in v[2]]} for k, v in PACKS.items() if not v[1] or i in v[1]]

    @api_router.post("/gov/packs")
    async def pack_make(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        _need(body, [("pack", "Pack"), ("date_from", "From date"), ("date_to", "To date"), ("audience", "Who it is for")])
        d = PACKS.get(body["pack"])
        i = await ind(current_user)
        if not d or (d[1] and i not in d[1]):
            raise HTTPException(400, "That pack is not available for your industry")
        from evidence_pack import collect
        sq = dict(scope(current_user))
        scope_label = "Whole account"
        if (body.get("site") or "").strip():
            site = body["site"].strip()
            sq = {"$and": [sq, {"$or": [{"site": site}, {"site_name": site}, {"location": site}, {"site_id": site}]}]}
            scope_label = f"Site: {site}"
        sections = await collect(db, sq, d[2], body["date_from"], body["date_to"])
        acct = await db.business_profiles.find_one({"user_id": account_id_for(current_user)}, {"_id": 0}) or {}
        u = await db.users.find_one({"user_id": account_id_for(current_user)}, {"_id": 0, "company_name": 1, "business_name": 1}) or {}
        acct = {"business_name": acct.get("company_name") or u.get("company_name") or u.get("business_name") or "", "logo_url": acct.get("logo_url") or ""}
        doc = {"pack_id": _id("pack"), "account_id": account_id_for(current_user), "pack": body["pack"], "label": d[0], "date_from": body["date_from"], "date_to": body["date_to"],
               "audience": body["audience"].strip(), "sent_to": (body.get("sent_to") or "").strip(), "sections": sections, "scope_label": scope_label, "site": (body.get("site") or "").strip(), "generated_by": current_user.name, "generated_at": now_iso(),
               "business_name": (acct or {}).get("business_name") or "", "logo_url": (acct or {}).get("logo_url") or ""}
        doc["seal"] = hashlib.sha256(json.dumps(doc, sort_keys=True).encode()).hexdigest()[:16]
        await db.evidence_packs.insert_one({**doc})
        return doc

    @api_router.get("/gov/packs")
    async def pack_list(current_user=Depends(get_current_user_dep)):
        return await db.evidence_packs.find(scope(current_user), {"_id": 0, "sections.items": 0}).sort("generated_at", -1).to_list(200)

    async def _pack(pid, user):
        p = await db.evidence_packs.find_one({**scope(user), "pack_id": pid}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Pack not found")
        await db.evidence_pack_log.insert_one({"pack_id": pid, "account_id": account_id_for(user), "user_id": user.user_id, "at": now_iso(), "seal": p.get("seal")})
        return p

    @api_router.get("/gov/packs/{pid}/pdf")
    async def pack_pdf(pid: str, current_user=Depends(get_current_user_dep)):
        from evidence_pack import render_pdf
        from branding import get_logo
        p = await _pack(pid, current_user)
        return Response(render_pdf(p, await get_logo(db, p["account_id"])), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{p["pack"]}-{p["date_from"]}-{p["date_to"]}.pdf"'})

    @api_router.post("/gov/packs/{pid}/email")
    async def pack_email(pid: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        import secrets as _s
        from routes.email_util import send_email
        to = str(body.get("to") or "").strip()
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", to):
            raise HTTPException(400, "Email: enter the inspector's email address")
        p = await _pack(pid, current_user)
        tok = _s.token_urlsafe(24)
        exp = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
        await db.pack_shares.insert_one({"token": tok, "pack_id": pid, "account_id": account_id_for(current_user), "to": to, "expires_at": exp,
                                         "created_by": current_user.name, "created_at": now_iso(), "downloads": 0})
        base = (os.environ.get("APP_PUBLIC_URL") or os.environ.get("FRONTEND_URL") or "").rstrip("/")
        if not base:
            raise HTTPException(500, "The public app address is not configured, so a download link cannot be emailed")
        link = f"{base}/api/public/packs/{tok}/pdf"
        note = str(body.get("message") or "").strip()[:1000]
        html = (f"<p>{current_user.name} has shared a sealed evidence pack with you: <strong>{p['label']}</strong> for {p['date_from']} to {p['date_to']}.</p>"
                + (f"<p>{note}</p>" if note else "") + f"<p><a href=\"{link}\">Download the indexed PDF</a>. The link works for 30 days.</p><p>Seal: {p.get('seal', '')}</p>")
        r = await send_email(to=to, subject=f"Evidence pack: {p['label']}", html=html, account_id=account_id_for(current_user), kind="evidence_pack")
        await db.evidence_packs.update_one({"pack_id": pid}, {"$push": {"shares": {"to": to, "at": now_iso(), "by": current_user.name, "expires_at": exp}}})
        return {"ok": True, "to": to, "link": link, "expires_at": exp, "email": r}

    @api_router.get("/public/packs/{token}/pdf")
    async def public_pack_pdf(token: str):
        from evidence_pack import render_pdf
        sh = await db.pack_shares.find_one({"token": token}, {"_id": 0})
        if not sh or sh["expires_at"] < now_iso():
            raise HTTPException(404, "This link has expired or is not valid. Ask the business to send it again.")
        p = await db.evidence_packs.find_one({"pack_id": sh["pack_id"], "account_id": sh["account_id"]}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Pack not found")
        await db.pack_shares.update_one({"token": token}, {"$inc": {"downloads": 1}, "$set": {"last_download_at": now_iso()}})
        from branding import get_logo
        return Response(render_pdf(p, await get_logo(db, p["account_id"])), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{p["pack"]}.pdf"'})

    @api_router.get("/gov/packs/{pid}/zip")
    async def pack_zip(pid: str, current_user=Depends(get_current_user_dep)):
        from evidence_pack import render_pdf, render_zip
        from branding import get_logo
        p = await _pack(pid, current_user)
        return Response(render_zip(p, render_pdf(p, await get_logo(db, p["account_id"]))), media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="{p["pack"]}-{p["date_from"]}-{p["date_to"]}.zip"'})

    # ---------- legislative change tracking ----------
    @api_router.get("/gov/law-changes")
    async def law_changes(current_user=Depends(get_current_user_dep)):
        i = await ind(current_user)
        states = {(s.get("state") or "").upper() for s in await db.sites.find(scope(current_user), {"_id": 0, "state": 1}).to_list(500)} - {""}
        acks = {a["change_id"]: a for a in await db.law_change_log.find(scope(current_user), {"_id": 0}).to_list(500)}
        flags = await law_flags(current_user)
        out = []
        for cid, eff, title, juris, inds, must, did in LAW_CHANGES:
            if "*" not in inds and i not in inds:
                continue
            applies = "*" in juris or bool(states & set(juris))
            out.append({"change_id": cid, "effective": eff, "title": title, "jurisdictions": juris, "applies_to_you": applies,
                        "impact": must if applies else f"Applies in {', '.join(juris)}. None of your sites are there yet.", "safebase_did": did,
                        "checked_on": "2026-12-07", "logged": acks.get(cid), "flagged": (flags.get(cid) or {}).get("flagged", [])})
        return sorted(out, key=lambda x: x["effective"], reverse=True)

    async def law_flags(u, applies_only=True):
        i = await ind(u)
        states = {(st.get("state") or "").upper() for st in await db.sites.find(scope(u), {"_id": 0, "state": 1}).to_list(500)} - {""}
        reviewed = {(r["change_id"], r["kind"], r["record_id"]) for r in await db.law_change_reviews.find({"account_id": account_id_for(u)}, {"_id": 0}).to_list(5000)}
        docs = await db.compliance_docs.find({**scope(u), "archived_at": {"$in": [None, ""]}}, {"_id": 0, "doc_id": 1, "reference": 1, "label": 1, "doc_type": 1, "task": 1, "updated_at": 1, "created_at": 1, "status": 1}).to_list(3000)
        risks = await db.risks.find(scope(u), {"_id": 0, "risk_id": 1, "title": 1, "primary_hazard": 1, "specific_hazard": 1, "hazard_description": 1, "updated_at": 1, "created_at": 1, "status": 1}).to_list(3000)
        out = {}
        for cid, eff, title, juris, inds, *_r in LAW_CHANGES:
            pat = LAW_WATCH.get(cid)
            if not pat or ("*" not in inds and i not in inds) or (applies_only and "*" not in juris and not (states & set(juris))):
                continue
            rx = re.compile(pat, re.I)
            rows = []
            for d in docs:
                text = " ".join(str(d.get(k) or "") for k in ("label", "doc_type", "task")).replace("_", " ")
                if rx.search(text) and (d.get("updated_at") or d.get("created_at") or "")[:10] < eff and (cid, "document", d["doc_id"]) not in reviewed:
                    rows.append({"kind": "document", "record_id": d["doc_id"], "label": f"{d.get('reference') or ''} {d.get('label') or d.get('doc_type', '').replace('_', ' ').title()}".strip(),
                                 "path": f"/dashboard/document-library/doc/{d['doc_id']}", "last_updated": d.get("updated_at") or d.get("created_at")})
            for r in risks:
                text = " ".join(str(r.get(k) or "") for k in ("title", "primary_hazard", "specific_hazard", "hazard_description")).replace("_", " ")
                if rx.search(text) and (r.get("updated_at") or r.get("created_at") or "")[:10] < eff and (cid, "risk", r["risk_id"]) not in reviewed:
                    rows.append({"kind": "risk", "record_id": r["risk_id"], "label": f"{r['risk_id']} {r.get('title') or ''}".strip(),
                                 "path": f"/dashboard/risk-register/{r['risk_id']}", "last_updated": r.get("updated_at") or r.get("created_at")})
            if rows:
                out[cid] = {"change_id": cid, "title": title, "effective": eff, "flagged": rows}
        return out

    @api_router.get("/gov/law-watch")
    async def law_watch(kind: str = "", current_user=Depends(get_current_user_dep)):
        flags = await law_flags(current_user)
        items = [{**f, "change_id": c["change_id"], "change_title": c["title"]} for c in flags.values() for f in c["flagged"] if not kind or f["kind"] == kind]
        return {"count": len(items), "records": len({(x["kind"], x["record_id"]) for x in items}), "items": items}

    @api_router.post("/gov/law-changes/{cid}/flags/{kind}/{rid}/review")
    async def law_flag_review(cid: str, kind: str, rid: str, body: dict, current_user=Depends(get_current_user_dep)):
        if kind not in ("document", "risk") or not any(c[0] == cid for c in LAW_CHANGES):
            raise HTTPException(404, "Change not found")
        coll, idk = ("compliance_docs", "doc_id") if kind == "document" else ("risks", "risk_id")
        if not await db[coll].find_one({**scope(current_user), idk: rid}, {"_id": 1}):
            raise HTTPException(404, "Record not found")
        note = str((body or {}).get("note") or "").strip()
        if len(note) < 3:
            raise HTTPException(400, "Outcome of the review: say what you checked or changed")
        doc = {"account_id": account_id_for(current_user), "change_id": cid, "kind": kind, "record_id": rid, "note": note[:1000], "by": current_user.name, "at": now_iso()}
        await db.law_change_reviews.update_one({k: doc[k] for k in ("account_id", "change_id", "kind", "record_id")}, {"$set": doc}, upsert=True)
        return doc

    @api_router.post("/gov/law-changes/{cid}/log")
    async def law_log(cid: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        c = next((x for x in LAW_CHANGES if x[0] == cid), None)
        if not c:
            raise HTTPException(404, "Change not found")
        doc = {"change_id": cid, "account_id": account_id_for(current_user), "title": c[2], "system_update": c[6], "reviewed_by": current_user.name, "reviewed_at": now_iso()}
        await db.law_change_log.update_one({"account_id": doc["account_id"], "change_id": cid}, {"$setOnInsert": doc}, upsert=True)
        return await db.law_change_log.find_one({"account_id": doc["account_id"], "change_id": cid}, {"_id": 0})

    # ---------- board pack ----------
    @api_router.get("/gov/board-pack")
    async def board(current_user=Depends(get_current_user_dep)):
        sc = scope(current_user)
        today = datetime.now(timezone.utc).date().isoformat()
        lic_total = await db.licences.count_documents(sc)
        lic_ok = await db.licences.count_documents({**sc, "expiry_date": {"$gte": today}})
        trend = await psy_trend(current_user) if has_cap(current_user, "manage_records") else []
        return {
            "notifiable_events": await db.incidents.count_documents({**sc, "$or": [{"notifiable": True}, {"is_notifiable": True}]}),
            "high_risk_actions_overdue": await db.capa_items.count_documents({**sc, "status": {"$nin": ["closed", "verified"]}, "priority": {"$in": ["high", "critical"]}, "due_date": {"$lt": today}}),
            "credential_compliance_rate": round(lic_ok * 100 / lic_total) if lic_total else None,
            "credentials_total": lic_total,
            "regulator_interactions": await db.regulator_cases.count_documents(sc),
            "enterprise_risks_unsupported": sum(1 for r in await list_reg("enterprise-risks", current_user) if not r["supported"]),
            "psychosocial_trend": trend,
            "generated_at": now_iso(),
        }

    # ---------- emissions ----------
    @api_router.get("/gov/emissions/factors")
    async def factors():
        return [{"key": k, "label": v[0], "scope": v[1], "kg_co2e_per_unit": v[2]} for k, v in EMISSION_FACTORS.items()]

    @api_router.post("/gov/emissions")
    async def add_emission(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        _need(body, [("activity", "Activity"), ("quantity", "Quantity"), ("period", "Period")])
        f = EMISSION_FACTORS.get(body["activity"])
        if not f:
            if not body.get("factor_override"):
                raise HTTPException(400, "Factor override, kg per unit: enter the emission factor for your own activity")
            sc = str(body.get("scope") or "1")
            if sc not in ("1", "2"):
                raise HTTPException(400, "Scope: choose scope one or two. Scope three is not calculated.")
            f = (str(body["activity"]).strip()[:80], int(sc), None)
        try:
            qty = float(body["quantity"])
            factor = float(body.get("factor_override") or f[2])
        except ValueError:
            raise HTTPException(400, "Quantity: enter a number")
        doc = {"id": _id("em"), "account_id": account_id_for(current_user), "activity": body["activity"], "label": f[0], "scope": f[1], "quantity": qty, "factor": factor,
               "factor_overridden": bool(body.get("factor_override")), "t_co2e": round(qty * factor / 1000, 3), "period": body["period"], "created_at": now_iso(), "created_by": current_user.name, "created_by_id": current_user.user_id, "deleted_at": None}
        await db.env_emissions.insert_one({**doc})
        return doc

    @api_router.get("/gov/emissions")
    async def list_emissions(current_user=Depends(get_current_user_dep)):
        rows = await db.env_emissions.find({**scope(current_user), "deleted_at": None}, {"_id": 0}).sort("created_at", -1).to_list(500)
        return {"rows": rows, "scope1_t": round(sum(r["t_co2e"] for r in rows if r["scope"] == 1), 3), "scope2_t": round(sum(r["t_co2e"] for r in rows if r["scope"] == 2), 3)}

    # ---------- visitors ----------
    @api_router.post("/gov/visitors/sign-in")
    async def visitor_in(body: dict, current_user=Depends(get_current_user_dep)):
        if body.get("visitor_type") == "contractor":
            raise HTTPException(400, "Contractors sign in through the contractor flow so their insurance and licences are checked. Open Contractor manager to add them.")
        _need(body, [("name", "Visitor name"), ("company", "Company"), ("host_name", "Host"), ("site_name", "Site"), ("phone", "Mobile number")])
        if not body.get("induction_ack"):
            raise HTTPException(400, "The visitor must read and accept the site induction before signing in")
        doc = {"id": _id("vis"), "account_id": account_id_for(current_user), **{k: str(body.get(k) or "").strip() for k in ("name", "company", "host_name", "site_name", "phone", "purpose")},
               "visitor_type": body.get("visitor_type") or "visitor", "signed_in_at": now_iso(), "signed_out_at": None,
               "created_at": now_iso(), "created_by": current_user.name, "created_by_id": current_user.user_id, "deleted_at": None}
        await db.visitors.insert_one({**doc})
        await db.notifications.insert_one({"notification_id": _id("ntf"), "user_id": account_id_for(current_user), "account_id": account_id_for(current_user), "title": f"Visitor for {doc['host_name']}",
                                           "body": f"{doc['name']} from {doc['company']} signed in at {doc['site_name']}.", "kind": "visitor", "read": False, "created_at": now_iso()})
        return doc

    @api_router.post("/gov/visitors/{vid}/sign-out")
    async def visitor_out(vid: str, current_user=Depends(get_current_user_dep)):
        r = await db.visitors.update_one({**scope(current_user), "id": vid, "signed_out_at": None}, {"$set": {"signed_out_at": now_iso()}})
        if not r.matched_count:
            raise HTTPException(404, "Visitor not signed in")
        return {"ok": True}

    @api_router.get("/gov/visitors")
    async def visitors(current_user=Depends(get_current_user_dep)):
        rows = await db.visitors.find(scope(current_user), {"_id": 0}).sort("signed_in_at", -1).to_list(500)
        return {"rows": rows, "on_site": [r for r in rows if not r["signed_out_at"]]}

    # ---------- AI decision log ----------
    @api_router.get("/gov/ai-log")
    async def ai_log(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        return await db.ai_decision_log.find(scope(current_user), {"_id": 0}).sort("created_at", -1).to_list(300)

    @api_router.post("/gov/ai-log/{lid}/review")
    async def ai_review(lid: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        if body.get("decision") not in ("accepted", "overridden"):
            raise HTTPException(400, "Choose accepted or overridden")
        if body["decision"] == "overridden" and len((body.get("reason") or "").split()) < 4:
            raise HTTPException(400, "Reason: say in a sentence why the AI output was overridden")
        r = await db.ai_decision_log.update_one({**scope(current_user), "log_id": lid}, {"$set": {"review": {"decision": body["decision"], "reason": body.get("reason") or "", "by": current_user.name, "at": now_iso()}}})
        if not r.matched_count:
            raise HTTPException(404, "Log entry not found")
        return {"ok": True}


async def log_ai_decision(db, account_id, feature, model, inputs, output, latency_s=None):
    await db.ai_decision_log.insert_one({"log_id": _id("ai"), "account_id": account_id, "feature": feature, "model": model, "inputs": str(inputs)[:4000],
                                         "output": str(output)[:4000], "latency_s": latency_s, "created_at": now_iso(), "review": None})
