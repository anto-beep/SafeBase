"""Deterministic notifiable incident triage, per jurisdiction. No AI in the decision path.
Each determination stores the questions, answers, rule version and timestamp and is never rewritten."""
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for

RULE_VERSION = "2026.12-1"

REGULATORS = {
    "NSW": ("SafeWork NSW", "13 10 50", "https://www.safework.nsw.gov.au/report-an-incident"),
    "VIC": ("WorkSafe Victoria", "13 23 60", "https://www.worksafe.vic.gov.au/report-incident"),
    "QLD": ("Workplace Health and Safety Queensland", "1300 362 128", "https://www.worksafe.qld.gov.au/notify"),
    "ACT": ("WorkSafe ACT", "13 22 81", "https://www.worksafe.act.gov.au/notify"),
    "SA": ("SafeWork SA", "1800 777 209", "https://www.safework.sa.gov.au/notify"),
    "WA": ("WorkSafe WA", "1800 678 198", "https://www.commerce.wa.gov.au/worksafe/notify"),
    "TAS": ("WorkSafe Tasmania", "1300 366 322", "https://worksafe.tas.gov.au/notify"),
    "NT": ("NT WorkSafe", "1800 019 115", "https://worksafe.nt.gov.au/notify"),
    "CTH": ("Comcare", "1300 366 979", "https://www.comcare.gov.au/notify"),
}

SERIOUS = ["Immediate treatment as an in-patient in a hospital", "Immediate treatment for an amputation", "Immediate treatment for a serious head injury",
           "Immediate treatment for a serious eye injury", "Immediate treatment for a serious burn", "Immediate treatment for the separation of skin from tissue (degloving or scalping)",
           "Immediate treatment for a spinal injury", "Immediate treatment for the loss of a bodily function", "Immediate treatment for serious lacerations",
           "Medical treatment within 48 hours of exposure to a substance", "A serious infection linked to work with micro-organisms or animals"]
DANGEROUS = ["Uncontrolled escape, spillage or leakage of a substance", "Uncontrolled implosion, explosion or fire", "Uncontrolled escape of gas, steam or a pressurised substance",
             "Electric shock", "Fall or release from height of any plant, substance or thing", "Collapse, overturning, failure or malfunction of, or damage to, plant that must be authorised",
             "Collapse or partial collapse of a structure", "Collapse or failure of an excavation or its shoring", "Inrush of water, mud or gas in an underground excavation or tunnel",
             "Interruption of the main ventilation system in an underground excavation or tunnel",
             "An event that exposed a person to a serious risk to their mental health (for example a violent assault, armed hold-up or traumatic event)"]
VIC_SERIOUS = ["Medical treatment by a registered medical practitioner", "Medical treatment within 48 hours of exposure to a substance", "Immediate treatment as an in-patient in a hospital",
               "Immediate treatment for an amputation, serious head injury, serious eye injury, degloving or scalping, electric shock, spinal injury, loss of bodily function or serious lacerations"]

QUESTIONS = [
    {"key": "death", "text": "Did anyone die as a result of the incident?", "type": "yesno"},
    {"key": "serious", "text": "Did anyone need any of the following?", "type": "multi", "options": SERIOUS, "vic_options": VIC_SERIOUS},
    {"key": "dangerous", "text": "Did any of the following happen, even if no one was hurt?", "type": "multi", "options": DANGEROUS},
    {"key": "exposed", "text": "Did it expose anyone to a serious risk to their health or safety from an immediate or imminent exposure?", "type": "yesno", "show_if": "dangerous"},
    {"key": "work_related", "text": "Did it arise out of the conduct of the business or undertaking?", "type": "yesno"},
]


def questions_for(state):
    vic = state == "VIC"
    return [{**q, "options": q.get("vic_options") if vic and q.get("vic_options") else q.get("options")} for q in QUESTIONS]


def decide(state, a):
    """Pure function: same state and answers always give the same outcome."""
    reg, phone, url = REGULATORS.get(state, REGULATORS["NSW"])
    vic = state == "VIC"
    act = "Occupational Health and Safety Act 2004 (Vic) ss 37-38" if vic else ("Safety, Rehabilitation and Compensation framework, WHS Act 2011 (Cth) ss 35-39" if state == "CTH" else "Work Health and Safety Act ss 35-39")
    reasons = []
    if not a.get("work_related"):
        return {"notifiable": False, "category": None, "reasons": ["The incident did not arise out of the conduct of the business, so it is not notifiable under the Act. Record it anyway."], "regulator": reg, "phone": phone, "url": url, "basis": act, "timing": None, "actions": []}
    if a.get("death"):
        reasons.append("A person died.")
    if a.get("serious"):
        reasons.append("A serious injury or illness: " + "; ".join(a["serious"]) + ".")
    if a.get("dangerous") and a.get("exposed", True):
        reasons.append("A dangerous incident" + (" (dangerous occurrence)" if vic else "") + ": " + "; ".join(a["dangerous"]) + ".")
    if not reasons:
        return {"notifiable": False, "category": None, "reasons": ["None of the notifiable criteria were met. Record and investigate it as a non-notifiable incident."], "regulator": reg, "phone": phone, "url": url, "basis": act, "timing": None, "actions": []}
    category = "death" if a.get("death") else "serious_injury" if a.get("serious") else "dangerous_incident"
    timing = (f"Notify {reg} immediately by phone on {phone}. Written notice within 48 hours." if vic
              else f"Notify {reg} immediately after becoming aware, by the fastest means (phone {phone} or online). Give written notice within 48 hours if the regulator asks for it.")
    actions = [
        {"title": f"Notify {reg} now", "detail": timing, "due_hours": 1},
        {"title": "Preserve the incident site", "detail": "Do not disturb the site until an inspector arrives or directs otherwise, except to help an injured person, remove a deceased person, make the site safe or help a police investigation.", "due_hours": 0},
        {"title": "Send written notification", "detail": "Lodge the written notification within 48 hours of the regulator's request (Victoria: within 48 hours in every case).", "due_hours": 48},
        {"title": "Keep the notification record for at least five years", "detail": "Keep a copy of the notification and determination for at least five years from the date of notification.", "due_hours": None},
    ]
    return {"notifiable": True, "category": category, "reasons": reasons, "regulator": reg, "phone": phone, "url": url, "basis": act, "timing": timing, "actions": actions}


def scheme_classification(sch, aware, st, sirs_priority, by):
    """Clocks for one reporting scheme, counted from when the business became aware."""
    from business_days import add_business_days
    clocks = {"WHS": [("Notify the regulator", aware + timedelta(hours=1)), ("Written notice if asked", aware + timedelta(hours=48))],
              "OVA": [("Record occupational violence and aggression review", aware + timedelta(days=7))],
              "SIRS": [("SIRS report to the Aged Care Commission", aware + timedelta(hours=24 if sirs_priority == 1 else 720))],
              "NDIS": [("Notify the NDIS Commission", aware + timedelta(hours=24)), ("Final report to the NDIS Commission", add_business_days(aware, 5, st))]}
    if sch not in clocks:
        return None
    return {"scheme": sch, "became_aware_at": aware.isoformat(), "state": st, "added_by": by,
            "clocks": [{"title": t, "due_at": d.isoformat(), "completed_at": None} for t, d in clocks[sch]]}


def register_notifiable_triage_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/rule-packs")
    async def get_rule_packs(current_user=Depends(get_current_user_dep)):
        org = await db.users.find_one({"user_id": account_id_for(current_user)}, {"_id": 0, "rule_packs": 1}) or {}
        rp = org.get("rule_packs") or {}
        return {"packs": [{"key": "violent_incident", "label": "Violent incident notification (2025 model WHS amendments)", "enabled": bool(rp.get("violent_incident")),
                           "note": "Switch on only where your state has adopted the amendments."}]}

    @api_router.put("/rule-packs")
    async def set_rule_packs(body: dict, current_user=Depends(get_current_user_dep)):
        from policy import group_of
        if group_of(current_user) not in ("owner", "administrator", "safety_manager"):
            raise HTTPException(403, "Owners, administrators and safety managers change rule packs")
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": {"rule_packs.violent_incident": bool(body.get("violent_incident"))}})
        return await get_rule_packs(current_user)

    @api_router.post("/incidents/{iid}/classify")
    async def classify(iid: str, body: dict, current_user=Depends(get_current_user_dep)):
        """One incident, several schemes (WHS, OVA, SIRS, NDIS), each with its own clock."""
        acct = account_id_for(current_user)
        inc = await db.incident_workflow.find_one({"incident_id": iid, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, "incident_id": 1})
        if not inc:
            raise HTTPException(404, "Incident not found")
        try:
            aware = datetime.fromisoformat(str(body.get("became_aware_at")).replace("Z", "+00:00"))
        except Exception:
            aware = datetime.now(timezone.utc)
        st = str(body.get("state") or "NSW").upper()
        out = [c for c in (scheme_classification(sch, aware, st, body.get("sirs_priority", 1), current_user.name) for sch in body.get("schemes") or []) if c]
        if not out:
            raise HTTPException(422, "Choose at least one scheme: WHS, OVA, SIRS or NDIS")
        await db.incident_workflow.update_one({"incident_id": iid}, {"$set": {f"classifications.{c['scheme']}": c for c in out}})
        doc = await db.incident_workflow.find_one({"incident_id": iid}, {"_id": 0, "classifications": 1})
        return {"incident_id": iid, "classifications": list((doc or {}).get("classifications", {}).values())}

    @api_router.get("/triage/questions")
    async def triage_questions(state: str = "NSW", current_user=Depends(get_current_user_dep)):
        st = state.upper() if state.upper() in REGULATORS else "NSW"
        return {"state": st, "rule_version": RULE_VERSION, "regulator": REGULATORS[st][0], "questions": questions_for(st), "states": list(REGULATORS)}

    @api_router.get("/incidents/{iid}/triage")
    async def triage_history(iid: str, current_user=Depends(get_current_user_dep)):
        return await db.notifiable_determinations.find({"account_id": account_id_for(current_user), "incident_id": iid}, {"_id": 0}).sort("created_at", -1).to_list(50)

    @api_router.post("/incidents/{iid}/triage")
    async def triage_run(iid: str, body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        found = False
        for coll in ("incident_workflow", "incidents"):
            if await db[coll].find_one({"incident_id": iid, "$or": [{"account_id": acct}, {"user_id": acct}, {"user_id": current_user.user_id}]}, {"_id": 1}):
                found = True
                break
        if not found:
            raise HTTPException(404, "Incident not found")
        st = str(body.get("state") or "").upper()
        if st not in REGULATORS:
            raise HTTPException(400, "State or territory: choose where the incident happened")
        a = body.get("answers") or {}
        for k in ("death", "work_related"):
            if not isinstance(a.get(k), bool):
                raise HTTPException(400, "Answer every question before the outcome is shown")
        a = {"death": a["death"], "work_related": a["work_related"], "serious": [x for x in (a.get("serious") or []) if isinstance(x, str)][:20],
             "dangerous": [x for x in (a.get("dangerous") or []) if isinstance(x, str)][:20], "exposed": bool(a.get("exposed", True))}
        out = decide(st, a)
        violent = bool((body.get("answers") or {}).get("violent"))
        if violent and not out.get("notifiable"):
            org = await db.users.find_one({"user_id": acct}, {"_id": 0, "rule_packs": 1}) or {}
            if not (org.get("rule_packs") or {}).get("violent_incident"):
                out = {**out, "clock_started": False, "rule_pack": "whs.notify.amendments",
                       "message": "Rule pack not enabled: violent incident notification is not switched on for your business, so no regulator clock has started.",
                       "reasons": out["reasons"] + ["Violent incidents without injury are only notifiable where the 2025 model WHS amendments are adopted. Your business has not switched that rule pack on."]}
            else:
                reg = out.get("regulator") or REGULATORS.get(st, REGULATORS["NSW"])[0]
                out = {**out, "notifiable": True, "category": "violent_incident", "clock_started": True,
                       "reasons": ["A violent incident at work (rule pack whs.notify.amendments is on)."],
                       "actions": [{"title": f"Notify {reg} now", "detail": "Notify the regulator immediately after becoming aware.", "due_hours": 1}]}
        a["violent"] = violent
        doc = {"determination_id": f"ntd_{uuid.uuid4().hex[:12]}", "account_id": account_id_for(current_user), "incident_id": iid, "state": st,
               "rule_version": RULE_VERSION, "questions": [q["text"] for q in questions_for(st)], "answers": a, "outcome": out,
               "status": "awaiting_confirmation", "created_by": current_user.name, "created_by_id": current_user.user_id,
               "created_at": datetime.now(timezone.utc).isoformat(), "confirmed_by": None, "confirmed_at": None}
        await db.notifiable_determinations.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.post("/incidents/{iid}/triage/{did}/confirm")
    async def triage_confirm(iid: str, did: str, body: dict, current_user=Depends(get_current_user_dep)):
        name = str(body.get("confirmed_name") or "").strip()
        if len(name) < 2:
            raise HTTPException(400, "Type your full name to confirm the determination")
        d = await db.notifiable_determinations.find_one({"account_id": account_id_for(current_user), "incident_id": iid, "determination_id": did}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Determination not found")
        now = datetime.now(timezone.utc).isoformat()
        res = await db.notifiable_determinations.update_one({"determination_id": did, "confirmed_at": None}, {"$set": {"status": "confirmed", "confirmed_by": name, "confirmed_by_id": current_user.user_id, "confirmed_at": now}})
        if d.get("confirmed_at") or res.modified_count == 0:
            raise HTTPException(409, "This determination is already confirmed and cannot be changed. Run a new one if facts change.")
        flags = {"notifiable": d["outcome"]["notifiable"], "notifiable_category": d["outcome"].get("category"), "notifiable_regulator": d["outcome"]["regulator"] if d["outcome"]["notifiable"] else None,
                 "notifiable_determination_id": did, "notifiable_confirmed_at": now}
        for coll in ("incident_workflow", "incidents"):
            await db[coll].update_one({"incident_id": iid, "$or": [{"account_id": account_id_for(current_user)}, {"user_id": account_id_for(current_user)}, {"user_id": current_user.user_id}]}, {"$set": flags})
        if d["outcome"]["notifiable"]:
            for a in d["outcome"]["actions"]:
                await db.capa_items.insert_one({"capa_id": f"capa_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id,
                                                "title": a["title"], "description": a["detail"], "source": "notifiable_triage", "incident_id": iid, "priority": "critical",
                                                "status": "open", "created_at": now, "determination_id": did})
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": account_id_for(current_user), "tone": "critical", "tag": "Notifiable incident",
                                               "title": f"Notify {d['outcome']['regulator']} now", "body": d["outcome"]["timing"], "link": f"/dashboard/incidents/{iid}", "read": False, "created_at": now})
        return {**d, "status": "confirmed", "confirmed_by": name, "confirmed_at": now}


FAIL_MODES = {"absent": "Absent, it was not in place", "inadequate": "Inadequate, it was in place but not good enough",
              "not_followed": "Not followed, people did not use it", "defeated": "Defeated, it was bypassed or overridden"}


def register_control_failure_routes(api_router, *, db, get_current_user_dep):
    import re as _re

    async def _incident(iid, user):
        acct = account_id_for(user)
        for coll in ("incident_workflow", "incidents"):
            d = await db[coll].find_one({"incident_id": iid, "$or": [{"account_id": acct}, {"user_id": acct}, {"user_id": user.user_id}]}, {"_id": 0})
            if d:
                return d
        raise HTTPException(404, "Incident not found")

    @api_router.get("/incidents/{iid}/controls")
    async def incident_controls(iid: str, current_user=Depends(get_current_user_dep)):
        """Controls that were supposed to be in place for the hazards behind this incident."""
        inc = await _incident(iid, current_user)
        acct = account_id_for(current_user)
        hay = " ".join(str(inc.get(k) or "") for k in ("title", "description", "incident_type", "type", "hazard", "mechanism", "toocs_mechanism", "agency", "what_happened")).lower()
        linked = set(inc.get("risk_ids") or ([inc["risk_id"]] if inc.get("risk_id") else []))
        risks = []
        async for r in db.risks.find({"$or": [{"account_id": acct}, {"user_id": acct}], "status": {"$nin": ["archived", "deleted"]}}, {"_id": 0}):
            words = [w for w in _re.split(r"[^a-z]+", f"{r.get('specific_hazard') or ''} {r.get('primary_hazard') or ''} {r.get('toocs_mechanism') or ''}".lower()) if len(w) > 4]
            if r.get("risk_id") in linked or (words and any(w in hay for w in words)):
                risks.append({"risk_id": r["risk_id"], "reference": r.get("reference") or r["risk_id"], "title": r.get("title"), "hazard": r.get("specific_hazard") or r.get("primary_hazard"),
                              "linked": r.get("risk_id") in linked,
                              "controls": [{"name": c.get("name"), "hierarchy_level": c.get("hierarchy_level"), "effectiveness": c.get("effectiveness")} for c in (r.get("controls") or []) if isinstance(c, dict) and c.get("name")]})
        fails = await db.control_failures.find({"account_id": acct, "incident_id": iid}, {"_id": 0}).sort("created_at", 1).to_list(200)
        return {"risks": sorted(risks, key=lambda x: not x["linked"])[:15], "failures": fails, "modes": FAIL_MODES}

    @api_router.post("/incidents/{iid}/control-failures")
    async def mark_failure(iid: str, body: dict, current_user=Depends(get_current_user_dep)):
        await _incident(iid, current_user)
        mode, why, ctrl = body.get("mode"), str(body.get("why") or "").strip(), str(body.get("control") or "").strip()
        miss = [l for ok, l in ((ctrl, "Control"), (mode in FAIL_MODES, "How it failed"), (why, "Why it failed"), (str(body.get("action") or "").strip(), "Corrective action")) if not ok]
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        now = datetime.now(timezone.utc).isoformat()
        acct = account_id_for(current_user)
        capa_id = f"capa_{uuid.uuid4().hex[:10]}"
        await db.capa_items.insert_one({"capa_id": capa_id, "account_id": acct, "user_id": current_user.user_id, "title": str(body["action"]).strip()[:200],
                                        "description": f"Fix the failed control '{ctrl}' ({FAIL_MODES[mode].split(',')[0]}). {why}", "source": "control_failure",
                                        "incident_id": iid, "risk_id": body.get("risk_id"), "control_name": ctrl, "priority": "high", "status": "open", "created_at": now})
        doc = {"failure_id": f"cf_{uuid.uuid4().hex[:10]}", "account_id": acct, "incident_id": iid, "risk_id": body.get("risk_id"), "control": ctrl, "mode": mode,
               "why": why[:1000], "capa_id": capa_id, "created_by": current_user.name, "created_at": now}
        await db.control_failures.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.get("/control-failures")
    async def failure_history(current_user=Depends(get_current_user_dep)):
        out = {}
        async for f in db.control_failures.find({"account_id": account_id_for(current_user)}, {"_id": 0}):
            out.setdefault(f["control"].strip().lower(), []).append(f)
        return out
