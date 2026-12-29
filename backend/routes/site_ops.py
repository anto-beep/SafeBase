"""Site operations: vocabulary packs, assignments with computed clearance, sign-in with presence separated from authorisation,
roll-call, visitors, site devices with per-person PIN, requirement profiles, change impact, passport and the surveillance notice gate."""
import hashlib
import re
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone

import bcrypt
from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import group_of, now_iso
from routes.oversight import emit

VOCAB = {
    "trades": {"engagement": "Project", "workplace": "Site", "workplaces": "Sites", "zone": "Level or area", "work_item": "Job", "shift_window": "Shift", "sign_in": "Sign in to site",
               "sign_out": "Sign out", "client_person": "Client", "method_statement": "SWMS", "briefing": "Toolbox talk"},
    "hospitality": {"engagement": "Venue group", "workplace": "Venue", "workplaces": "Venues", "zone": "Section", "work_item": "Shift duty", "shift_window": "Shift", "sign_in": "Clock on",
                    "sign_out": "Clock off", "client_person": "Licensee", "method_statement": "Safe work procedure", "briefing": "Pre-shift brief"},
    "transport": {"engagement": "Contract", "workplace": "Depot or vehicle", "workplaces": "Depots and vehicles", "zone": "Yard or bay", "work_item": "Run", "shift_window": "Trip",
                  "sign_in": "Start pre-start", "sign_out": "Finish trip", "client_person": "Consignor", "method_statement": "Load and journey plan", "briefing": "Toolbox talk"},
    "healthcare": {"engagement": "Service agreement", "workplace": "Client home or facility", "workplaces": "Homes and facilities", "zone": "Room or wing", "work_item": "Visit",
                   "shift_window": "Visit", "sign_in": "Start visit", "sign_out": "End visit", "client_person": "Participant", "method_statement": "Care plan safety notes", "briefing": "Handover"},
    "retail": {"engagement": "Network", "workplace": "Store", "workplaces": "Stores", "zone": "Department", "work_item": "Task", "shift_window": "Shift", "sign_in": "Clock on",
               "sign_out": "Clock off", "client_person": "Store manager", "method_statement": "Safe work procedure", "briefing": "Team brief"},
}
RANK = {"unverified": 0, "photo_sighted": 1, "issuer_attested": 2, "register_checked": 3, "cryptographic": 4}
MANAGERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")
NOTICE_STATES = ("NSW", "ACT")
LOCKED = ("state", "timezone", "site_type")


def _days(exp):
    try:
        return (date.fromisoformat(str(exp)[:10]) - datetime.now(timezone.utc).date()).days
    except ValueError:
        return None


def provenance(lic):
    p = lic.get("provenance") or {}
    m = p.get("method")
    if not m:
        m = "photo_sighted" if lic.get("verification_status") in ("verified", "approved") else "unverified"
    when = str(p.get("verified_at") or lic.get("verified_at") or lic.get("updated_at") or lic.get("created_at") or "")[:10]
    who = p.get("verified_by_name") or lic.get("verified_by_name") or "a supervisor"
    label = {"unverified": "Uploaded, not yet checked", "photo_sighted": f"Sighted by {who}, {when}", "issuer_attested": f"Issued by {lic.get('issuing_authority') or p.get('source_reference') or 'the issuer'}",
             "register_checked": f"Register checked: {p.get('source_reference') or 'the register'}, {when}", "cryptographic": "Verified"}[m]
    d = _days(lic.get("expiry_date"))
    status = "pending" if m == "unverified" and lic.get("source") == "worker_upload" else "expired" if d is not None and d < 0 else "expiring" if d is not None and d <= 30 else "current"
    return {"method": m, "label": label, "status": status, "days_until_expiry": d}


def end_of_shift(site, now):
    oh = ((site or {}).get("safety") or {}).get("operating_hours") or {}
    if oh.get("end"):
        try:
            from zoneinfo import ZoneInfo
            tz = ZoneInfo(site.get("timezone") or "Australia/Sydney")
            loc = now.astimezone(tz)
            e = loc.replace(hour=int(oh["end"][:2]), minute=int(oh["end"][3:5]), second=0, microsecond=0)
            if e > loc:
                return e.astimezone(timezone.utc).isoformat()
        except Exception:
            pass
    return now.replace(hour=23, minute=59, second=0, microsecond=0).isoformat()


def _hhmm(iso):
    from datetime import timedelta as _td
    try:
        return (datetime.fromisoformat(iso).astimezone(timezone.utc) + _td(hours=10)).strftime("%H:%M")
    except Exception:  # noqa: BLE001
        return "unknown"


def register_site_ops_routes(api_router, *, db, get_current_user_dep):
    def scope(acct):
        return {"$or": [{"account_id": acct}, {"user_id": acct}]}

    def mgr(user):
        if group_of(user) not in MANAGERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "This is for supervisors and managers."})

    async def industry(acct):
        return ((await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1})) or {}).get("industry") or "trades"

    async def vocab(acct):
        own = (await db.users.find_one({"user_id": acct}, {"_id": 0, "vocabulary_overrides": 1}) or {}).get("vocabulary_overrides") or {}
        return {**VOCAB.get(await industry(acct), VOCAB["trades"]), **own}

    async def my_worker(user):
        return await db.workers.find_one({"linked_user_id": user.user_id, "deleted_at": None}, {"_id": 0}) or \
            await db.workers.find_one({**scope(account_id_for(user)), "email": user.email, "deleted_at": None}, {"_id": 0})

    async def site_of(acct, sid):
        s = await db.sites.find_one({"site_id": sid, **scope(acct)}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Workplace not found")
        return s

    async def creds_of(acct, worker, uid=None):
        ids = [x for x in ((worker or {}).get("worker_id"), uid) if x]
        return await db.licences.find({"$and": [scope(acct), {"$or": [{"worker_id": {"$in": ids}}, {"holder_user_id": uid or "-"}]}, {"deleted_at": None}, {"archived": {"$ne": True}}]}, {"_id": 0}).to_list(300)

    async def profile_in_force(acct, site, at):
        pid = site.get("requirement_profile_id")
        if not pid:
            return None
        return await db.requirement_profiles.find_one({"account_id": acct, "profile_id": pid, "status": "published", "effective_from": {"$lte": at}}, {"_id": 0}, sort=[("version", -1)])

    async def current_version(acct, doc_type, doc_id):
        return await db.doc_versions.find_one({"account_id": acct, "doc_type": doc_type, "doc_id": doc_id}, {"_id": 0}, sort=[("version", -1)])

    async def acked(acct, uid, doc_type, doc_id, version):
        return await db.doc_acks.find_one({"account_id": acct, "user_id": uid, "doc_type": doc_type, "doc_id": doc_id, "version": version}, {"_id": 0, "ack_id": 1}) is not None

    async def evaluate(acct, worker, site, uid, at=None):
        """clearance_state is computed, never set by hand. Every unmet requirement comes with a plain reason and a fix."""
        now = datetime.now(timezone.utc)
        at = at or now.isoformat()
        reasons, conditions, holds = [], [], []
        ind = await industry(acct)
        prof = await profile_in_force(acct, site, at)
        creds = await creds_of(acct, worker, uid)
        role = (worker or {}).get("role") or ""
        rules = [r for r in (prof or {}).get("rules") or [] if all(not v or v == {"workplace_type": site.get("site_type"), "role_id": role}.get(k, v) for k, v in (r.get("applies_to") or {}).items())]
        needs = [q for r in rules for q in r.get("requires") or []]
        for q in needs:
            if q.get("kind") in ("credential", "screening"):
                want = str(q.get("value") or "").lower()
                std = RANK.get(q.get("evidence_standard") or "photo_sighted", 1)
                ok = [c for c in creds if want and want in str(c.get("licence_type") or "").lower().replace("_", " ")]
                good = [c for c in ok if provenance(c)["status"] in ("current", "expiring") and RANK[provenance(c)["method"]] >= std]
                if not good:
                    why = "is pending approval" if any(provenance(c)["status"] == "pending" for c in ok) else "has expired" if ok else "is not on file"
                    if ok and any(RANK[provenance(c)["method"]] < std and provenance(c)["status"] != "expired" for c in ok):
                        why = f"needs a {q.get('evidence_standard', '').replace('_', ' ')}"
                    reasons.append({"kind": q["kind"], "label": f"{q.get('value')} {why}", "fix": "Add a licence or ticket", "path": "/dashboard/passport"})
            elif q.get("kind") == "declaration":
                pass
        if not prof:
            for c in creds:
                if provenance(c)["status"] == "expired":
                    reasons.append({"kind": "credential", "label": f"{str(c.get('licence_type') or 'Credential').replace('_', ' ')} expired {str(c.get('expiry_date'))[:10]}", "fix": "Upload the renewed card", "path": "/dashboard/passport"})
        sf = site.get("safety") or {}
        if sf.get("induction_required") or any(q.get("kind") == "induction" for q in needs):
            v = await current_version(acct, "induction", site["site_id"])
            ver = (v or {}).get("version", 1)
            if not await acked(acct, uid, "induction", site["site_id"], ver):
                (conditions if v and (v.get("grace_until") or "") > at and v.get("version", 1) > 1 else reasons).append(
                    {"kind": "induction", "label": f"Site induction {'version ' + str(ver) + ' ' if ver > 1 else ''}not done", "fix": "Do it now", "action": {"type": "ack", "doc_type": "induction", "doc_id": site["site_id"]}})
        if ind == "trades":
            async for s in db.swms.find({**scope(acct), "site_id": site["site_id"], "status": {"$nin": ["archived", "draft"]}, "deleted_at": None}, {"_id": 0, "swms_id": 1, "title": 1, "signatures": 1}):
                if not any(x.get("user_id") == uid for x in s.get("signatures") or []):
                    reasons.append({"kind": "swms", "label": f"SWMS for {s.get('title') or 'this work'} unsigned", "fix": "Sign now", "path": f"/dashboard/swms-sign/{s['swms_id']}"})
                    continue
                v = await current_version(acct, "swms", s["swms_id"])
                if v and v.get("classification") == "material" and not await acked(acct, uid, "swms", s["swms_id"], v["version"]):
                    item = {"kind": "reack", "label": f"SWMS for {s.get('title')} changed, re-acknowledge version {v['version']}", "fix": "Read and acknowledge",
                            "action": {"type": "ack", "doc_type": "swms", "doc_id": s["swms_id"]}}
                    (conditions if (v.get("grace_until") or "") > at else holds).append(item)
        async for n in db.site_notices.find({"account_id": acct, "site_id": site["site_id"], "requires_ack": True, "active": True}, {"_id": 0}):
            if not await db.notice_reads.find_one({"notice_id": n["notice_id"], "user_id": uid, "acknowledged": True}):
                reasons.append({"kind": "need_to_know", "label": f"Read and acknowledge: {n['title']}", "fix": "Acknowledge", "action": {"type": "notice", "notice_id": n["notice_id"]}})
        if ind in ("transport", "healthcare") or any(q.get("kind") == "declaration" for q in needs):
            d = await db.declarations.find_one({"account_id": acct, "user_id": uid, "date": now.date().isoformat()}, {"_id": 0}, sort=[("at", -1)])
            if not d:
                reasons.append({"kind": "declaration", "label": "Today's fitness for duty declaration not done", "fix": "Answer now", "action": {"type": "declaration"}})
            elif d["outcome"] == "not_fit":
                reasons.append({"kind": "declaration", "label": "Declared not fit for duty today", "fix": "Call your supervisor"})
            elif d["outcome"] == "fit_with_restrictions":
                conditions.append({"kind": "restriction", "label": f"Restriction: {d.get('restriction') or 'as declared'}"})
        from routes.project_packs import pack_warning
        pw = await pack_warning(db, acct, site["site_id"], worker, uid)
        if pw:
            conditions.append(pw)
        ovr = await db.clearance_overrides.find_one({"account_id": acct, "worker_id": (worker or {}).get("worker_id") or uid, "expires_at": {"$gt": at}}, {"_id": 0})
        state = "blocked" if reasons else "on_hold" if holds else "cleared_with_conditions" if conditions else "cleared"
        if ovr and state in ("blocked", "on_hold"):
            conditions.append({"kind": "override", "label": f"Admitted under override by {ovr.get('by_name')} until the end of the shift"})
            state = "cleared_with_conditions"
        return {"state": state, "reasons": reasons + holds, "conditions": conditions, "profile_version": (prof or {}).get("version"), "evaluated_at": at,
                "label": {"cleared": "Cleared", "cleared_with_conditions": "Cleared with conditions", "on_hold": "On hold", "blocked": "Not cleared"}[state]}

    async def last_event(uid_or_worker, site_id=None):
        q = {"person_key": uid_or_worker}
        if site_id:
            q["site_id"] = site_id
        return await db.signin_events.find_one(q, {"_id": 0}, sort=[("occurred_at", -1)])

    async def workplaces_for(acct, worker, uid):
        now = datetime.now(timezone.utc).isoformat()
        rows = await db.assignments.find({"account_id": acct, "person_key": (worker or {}).get("worker_id") or uid, "status": {"$in": ["active", "pending"]}}, {"_id": 0}).to_list(200)
        seen = {r["site_id"] for r in rows}
        for sid in (worker or {}).get("site_ids") or []:
            if sid not in seen:
                rows.append({"assignment_id": None, "site_id": sid, "window": {}, "source": "direct", "status": "active"})
        out = []
        for r in rows:
            s = await db.sites.find_one({"site_id": r["site_id"], **scope(acct), "status": {"$ne": "archived"}}, {"_id": 0})
            if not s:
                continue
            w = r.get("window") or {}
            group = "upcoming" if (w.get("starts_at") or "") > now[:10] + "T23:59" else "recent" if w.get("ends_at") and w["ends_at"] < now else "today"
            out.append((r, s, group))
        return out

    # ---------- vocabulary and the capability extension ----------
    @api_router.get("/siteops/vocabulary")
    async def get_vocab(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        return {"industry": await industry(acct), "terms": await vocab(acct), "packs": VOCAB}

    @api_router.put("/siteops/vocabulary")
    async def put_vocab(body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner or an administrator can rename terms."})
        terms = {k: str(v).strip()[:40] for k, v in (body.get("terms") or {}).items() if k in VOCAB["trades"] and str(v).strip()}
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": {"vocabulary_overrides": terms}})
        return await get_vocab(current_user)

    # ---------- Today, My work and workplace detail ----------
    @api_router.get("/siteops/today")
    async def today(site_id: str = "", current_user=Depends(get_current_user_dep)):
        from routes.project_packs import project_card
        acct, uid = account_id_for(current_user), current_user.user_id
        worker = await my_worker(current_user)
        v = await vocab(acct)
        every = [p for p in await workplaces_for(acct, worker, uid) if p[2] != "recent"]
        places = [p for p in every if p[1]["site_id"] == site_id] or [p for p in every if p[2] == "today"]
        projects = [{"site_id": s["site_id"], "name": (s.get("project") or {}).get("project_name") or s.get("name"), "group": g} for _, s, g in every]
        ctx, clr, signed = None, None, None
        if places:
            r, s, _ = places[0]
            clr = await evaluate(acct, worker, s, uid)
            ev = await last_event((worker or {}).get("worker_id") or uid)
            signed = ev if ev and ev["direction"] == "in" and ev["occurred_at"][:10] == datetime.now(timezone.utc).date().isoformat() else None
            win = r.get("window") or {}
            ctx = {"site_id": s["site_id"], "name": s.get("name"), "address": s.get("address"), "suburb": (s.get("address") or "").split(",")[1].strip() if "," in (s.get("address") or "") else "",
                   "client": (s.get("details") or {}).get("principal_contractor") or (s.get("safety") or {}).get("client"), "window": win, "activity": ", ".join(r.get("activity_ids") or []),
                   "zone": r.get("zone"), "project": project_card(s)}
        creds = await creds_of(acct, worker, uid)
        attention = [{**c, "provenance": provenance(c)} for c in creds if provenance(c)["status"] in ("expired", "expiring", "pending")]
        notices = []
        if places:
            async for n in db.site_notices.find({"account_id": acct, "site_id": places[0][1]["site_id"], "active": True}, {"_id": 0}).sort("created_at", -1).limit(10):
                n["read"] = bool(await db.notice_reads.find_one({"notice_id": n["notice_id"], "user_id": uid}))
                notices.append(n)
        notices.sort(key=lambda n: n["read"])
        action = None
        if ctx:
            action = {"key": "sign_out", "label": v["sign_out"]} if signed else {"key": "sign_in", "label": v["sign_in"]}
        return {"vocabulary": v, "context": ctx, "clearance": clr, "projects": projects, "signed_in": signed, "primary_action": action,
                "before_you_start": (clr or {}).get("reasons", []), "credentials": attention, "notices": notices,
                "nothing_scheduled": None if ctx else f"Nothing is scheduled for you today. Your credentials and training are below."}

    @api_router.get("/siteops/my-work")
    async def my_work(current_user=Depends(get_current_user_dep)):
        acct, uid = account_id_for(current_user), current_user.user_id
        worker = await my_worker(current_user)
        groups = {"today": [], "upcoming": [], "recent": []}
        for r, s, g in await workplaces_for(acct, worker, uid):
            c = await evaluate(acct, worker, s, uid)
            groups[g].append({"assignment_id": r.get("assignment_id"), "site_id": s["site_id"], "name": s.get("name"), "client": (s.get("details") or {}).get("principal_contractor"),
                              "address": s.get("address"), "window": r.get("window") or {}, "state": c["state"], "state_label": c["label"], "status": r.get("status")})
        return {"vocabulary": await vocab(acct), "groups": groups}

    @api_router.get("/siteops/workplaces/{site_id}")
    async def workplace(site_id: str, current_user=Depends(get_current_user_dep)):
        from routes.project_packs import project_card, swms_signed
        acct, uid = account_id_for(current_user), current_user.user_id
        s = await site_of(acct, site_id)
        worker = await my_worker(current_user)
        sf = s.get("safety") or {}
        c = await evaluate(acct, worker, s, uid)
        swms = [{"swms_id": x["swms_id"], "title": x.get("title") or x.get("work_activity"), "signed": await swms_signed(db, x, uid, (worker or {}).get("worker_id"))}
                async for x in db.swms.find({**scope(acct), "site_id": site_id, "status": {"$nin": ["archived", "draft"]}, "deleted_at": None},
                                            {"_id": 0, "swms_id": 1, "title": 1, "work_activity": 1, "signatures": 1, "signoff": 1, "workers": 1})]
        notices = await db.site_notices.find({"account_id": acct, "site_id": site_id, "active": True}, {"_id": 0}).sort("created_at", -1).to_list(30)
        for n in notices:
            n["read"] = bool(await db.notice_reads.find_one({"notice_id": n["notice_id"], "user_id": uid}))
        notices.sort(key=lambda n: n["read"])
        mine = await db.signin_events.find({"site_id": site_id, "person_key": (worker or {}).get("worker_id") or uid}, {"_id": 0}).sort("occurred_at", -1).to_list(30)
        hazards = await db.hazards.find({**scope(acct), "site_id": site_id, "status": {"$ne": "closed"}}, {"_id": 0, "title": 1, "controls": 1, "hazard_id": 1}).to_list(20)
        out = {"site_id": site_id, "name": s.get("name"), "client": (s.get("details") or {}).get("principal_contractor"), "address": s.get("address"), "status": s.get("status"),
               "navigate_url": f"https://www.google.com/maps/search/?api=1&query={(s.get('address') or s.get('name') or '').replace(' ', '+')}",
               "clearance": c, "vocabulary": await vocab(acct),
               "safety": {"emergency_number": sf.get("emergency_number") or "000", "muster_point": sf.get("muster_point") or (s.get("details") or {}).get("assembly_point"),
                          "first_aiders": sf.get("first_aiders") or [], "wardens": sf.get("wardens") or [], "evacuation_map_file_id": sf.get("evacuation_map_file_id")},
               "people": sf.get("people") or [], "todo": {"induction_required": bool(sf.get("induction_required")), "swms": swms},
               "rules": sf.get("site_rules") or "", "hazards": hazards, "notices": notices, "my_shifts": mine,
               "dates": {"start": (s.get("details") or {}).get("start_date"), "end": (s.get("details") or {}).get("end_date")}, "project": project_card(s)}
        if group_of(current_user) in MANAGERS:
            out["manager"] = {"details": s.get("details"), "safety": sf, "requirement_profile_id": s.get("requirement_profile_id"), "published": bool(s.get("published_at")),
                              "signin_code": s.get("signin_code"), "visitor_token": s.get("visitor_token"), "location_features": s.get("location_features") or {}}
        return out

    @api_router.put("/siteops/sites/{site_id}/safety")
    async def put_safety(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        keep = ("emergency_number", "muster_point", "first_aiders", "wardens", "people", "site_rules", "operating_hours", "cutoff", "lone_work", "induction_required",
                "supervisor_user_id", "manager_user_id", "evacuation_map_file_id", "client", "critical_events", "extra_recipients")
        sf = {**(s.get("safety") or {}), **{k: body[k] for k in keep if k in body}}
        upd = {"safety": sf, "updated_at": now_iso()}
        if "requirement_profile_id" in body:
            upd["requirement_profile_id"] = body["requirement_profile_id"] or None
        if body.get("timezone") and not (s.get("published_at") and s.get("timezone")):
            upd["timezone"] = body["timezone"]
        await db.sites.update_one({"site_id": site_id}, {"$set": upd})
        return await workplace(site_id, current_user)

    @api_router.post("/siteops/sites/{site_id}/publish")
    async def publish_site(site_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        sf = s.get("safety") or {}
        miss = [l for k, l in (("emergency_number", "Emergency number"), ("muster_point", "Muster point"), ("supervisor_user_id", "Site supervisor")) if not sf.get(k)]
        miss += [l for k, l in (("state", "Jurisdiction"), ("site_type", "Workplace type"), ("address", "Address")) if not s.get(k)]
        if miss:
            raise HTTPException(422, {"error": "PUBLISH_INCOMPLETE", "message": f"Complete before publishing: {', '.join(miss)}", "missing": miss})
        upd = {"published_at": s.get("published_at") or now_iso(), "timezone": s.get("timezone") or "Australia/Sydney", "locked_fields": list(LOCKED),
               "signin_code": s.get("signin_code") or f"sb-{secrets.token_urlsafe(9)}", "visitor_token": s.get("visitor_token") or secrets.token_urlsafe(12)}
        await db.sites.update_one({"site_id": site_id}, {"$set": upd})
        return {**upd, "site_id": site_id}

    @api_router.post("/siteops/sites/{site_id}/clone")
    async def clone_site(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        name = str(body.get("name") or "").strip()
        if not name or not str(body.get("address") or "").strip():
            raise HTTPException(422, "Give the new workplace a name and an address")
        from plan_gates import assert_site_room
        await assert_site_room(db, current_user)
        new = {k: v for k, v in s.items() if k not in ("site_id", "published_at", "signin_code", "visitor_token", "locked_fields", "created_at", "updated_at")}
        new.update({"site_id": f"site_{uuid.uuid4().hex[:10]}", "name": name, "address": body["address"], "state": (body.get("state") or s.get("state") or "").upper(),
                    "cloned_from": site_id, "status": "active", "created_at": now_iso(), "updated_at": now_iso(), "created_by_name": current_user.name})
        new["details"] = {k: v for k, v in (s.get("details") or {}).items() if k != "project_value"}
        await db.sites.insert_one({**new})
        new.pop("_id", None)
        return new

    @api_router.put("/siteops/sites/{site_id}/location-features")
    async def location_features(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        on = bool(body.get("geofence_prompt"))
        if on and s.get("state") in NOTICE_STATES:
            n = await db.surveillance_notices.find_one({"account_id": acct, "site_id": site_id}, {"_id": 0})
            if not n:
                raise HTTPException(409, {"error": "SURVEILLANCE_NOTICE_REQUIRED", "message": f"{s['state']} requires written notice at least 14 days before location capture. Issue the notice first."})
        await db.sites.update_one({"site_id": site_id}, {"$set": {"location_features": {"geofence_prompt": on}}})
        return {"site_id": site_id, "geofence_prompt": on}

    async def location_gate(acct, site, uid):
        if not (site.get("location_features") or {}).get("geofence_prompt"):
            return {"allowed": False, "reason": "feature_off"}
        if site.get("state") not in NOTICE_STATES:
            return {"allowed": True, "reason": None}
        n = await db.surveillance_notices.find_one({"account_id": acct, "site_id": site["site_id"]}, {"_id": 0})
        r = next((x for x in (n or {}).get("receipts") or [] if x["user_id"] == uid), None)
        if not r:
            return {"allowed": False, "reason": "surveillance_notice_pending"}
        ok = r.get("agreed_shorter_at") or r["notified_at"] <= (datetime.now(timezone.utc) - timedelta(days=14)).isoformat()
        return {"allowed": bool(ok), "reason": None if ok else "surveillance_notice_pending", "clears_at": (datetime.fromisoformat(r["notified_at"]) + timedelta(days=14)).isoformat()}

    @api_router.post("/siteops/sites/{site_id}/surveillance-notice")
    async def issue_notice(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        kinds = body.get("kinds") or ["tracking"]
        text = (f"Notice of workplace surveillance at {s.get('name')}. Kind: {', '.join(kinds)} (location capture when you sign in or near the {s.get('name')} boundary). "
                f"How and when: {body.get('how') or 'only when you open SafeBase and accept a near-site prompt, during your rostered hours'}. "
                f"{'Continuous' if body.get('continuous') else 'Intermittent'}. Starts no earlier than 14 days from this notice unless you agree to a shorter period."
                + (" You may consult us about how the surveillance is conducted." if s.get("state") == "ACT" else ""))
        receipts = []
        people = await db.workers.find({**scope(acct), "site_ids": site_id, "deleted_at": None, "linked_user_id": {"$ne": None}}, {"_id": 0, "linked_user_id": 1, "name": 1}).to_list(2000)
        for p in people:
            receipts.append({"user_id": p["linked_user_id"], "name": p["name"], "notified_at": now_iso(), "agreed_shorter_at": None})
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": p["linked_user_id"], "account_id": acct, "type": "surveillance_notice", "tier": 4,
                                               "title": f"Surveillance notice for {s.get('name')}", "body": text, "link": "/dashboard/my-work", "read": False, "created_at": now_iso()})
        doc = {"notice_id": f"svn_{uuid.uuid4().hex[:10]}", "account_id": acct, "site_id": site_id, "site_name": s.get("name"), "state": s.get("state"), "text": text, "kinds": kinds,
               "issued_by": current_user.name, "issued_at": now_iso(), "receipts": receipts}
        await db.surveillance_notices.update_one({"account_id": acct, "site_id": site_id}, {"$set": doc}, upsert=True)
        return doc

    @api_router.get("/siteops/surveillance")
    async def list_notices(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        q = {"account_id": acct} if group_of(current_user) in MANAGERS else {"account_id": acct, "receipts.user_id": current_user.user_id}
        return await db.surveillance_notices.find(q, {"_id": 0}).to_list(200)

    @api_router.post("/siteops/surveillance/{nid}/agree")
    async def agree(nid: str, current_user=Depends(get_current_user_dep)):
        r = await db.surveillance_notices.update_one({"notice_id": nid, "account_id": account_id_for(current_user), "receipts.user_id": current_user.user_id},
                                                     {"$set": {"receipts.$.agreed_shorter_at": now_iso()}})
        if not r.matched_count:
            raise HTTPException(404, "Notice not found")
        return {"ok": True}

    # ---------- sign-in: presence first, then the gate ----------
    async def record(acct, person_key, name, site, direction, method, user_id=None, worker=None, body=None):
        body = body or {}
        cid = body.get("client_event_id")
        if cid:
            dup = await db.signin_events.find_one({"account_id": acct, "client_event_id": cid}, {"_id": 0})
            if dup:
                return dup
        now = now_iso()
        occurred = str(body.get("occurred_at") or now)[:32]
        clr = await evaluate(acct, worker, site, user_id or person_key, occurred) if direction == "in" else None
        res = None if not clr else "cleared" if clr["state"] == "cleared" else "cleared_with_conditions" if clr["state"] == "cleared_with_conditions" else "blocked_recorded_present"
        offline = bool(body.get("captured_offline"))
        loc = None
        if body.get("location") and (await location_gate(acct, site, user_id or "-"))["allowed"]:
            loc = {k: body["location"].get(k) for k in ("lat", "lng", "accuracy")}
        ev = {"event_id": f"sie_{uuid.uuid4().hex[:12]}", "account_id": acct, "person_key": person_key, "person_name": name, "user_id": user_id, "worker_id": (worker or {}).get("worker_id"),
              "site_id": site["site_id"], "site_name": site.get("name"), "assignment_id": body.get("assignment_id"), "direction": direction, "method": method,
              "occurred_at": occurred, "recorded_at": now, "captured_offline": offline, "snapshot_age_seconds": body.get("snapshot_age_seconds"), "provisional": offline,
              "gate_result": res, "gate_failures": (clr or {}).get("reasons", []), "conditions": (clr or {}).get("conditions", []), "reason": str(body.get("reason") or "")[:300] or None,
              "signed_out_location": str(body.get("signed_out_location") or "")[:120] or None, "location": loc, "client_event_id": cid}
        await db.signin_events.insert_one({**ev})
        ev.pop("_id", None)
        if direction == "in":
            from plan_gates import has
            owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "plan": 1, "tier": 1}) or {}
            from plan_gates import norm
            enforced = has(norm(owner.get("tier") or owner.get("plan")), "assignment_blocking")
            ev["enforced"] = enforced
            if res == "blocked_recorded_present":
                await emit(db, acct, "signin_blocked", f"{name} is on site at {site.get('name')} but not cleared to start", "; ".join(r["label"] for r in clr["reasons"][:3]),
                           f"/dashboard/site-ops?site={site['site_id']}", site_id=site["site_id"], dedupe_key=f"blk:{person_key}:{site['site_id']}", ref=ev["event_id"])
            if offline and body.get("snapshot_result") == "cleared" and res == "blocked_recorded_present":
                await emit(db, acct, "stale_snapshot_block", f"{name} signed in offline at {site.get('name')} and should have been blocked", "The phone's saved requirements were out of date. Presence is kept.",
                           f"/dashboard/site-ops?site={site['site_id']}", site_id=site["site_id"], ref=ev["event_id"])
            if await db.signin_events.count_documents({"person_key": person_key, "site_id": site["site_id"], "direction": "in"}) == 1:
                await emit(db, acct, "first_signin", f"First sign-in: {name} at {site.get('name')}", site_id=site["site_id"], ref=ev["event_id"])
            if res != "blocked_recorded_present" and user_id:
                await db.shift_checkins.update_one({"user_id": user_id, "date": occurred[:10]}, {"$set": {"user_id": user_id, "name": name, "account_id": acct, "date": occurred[:10], "at": occurred,
                                                                                                         "site_id": site["site_id"], "via": "sign_in", "items": []}}, upsert=True)
        return ev

    @api_router.post("/siteops/signin")
    async def signin(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        if body.get("code"):
            s = await db.sites.find_one({"signin_code": body["code"], **scope(acct)}, {"_id": 0})
            if not s:
                raise HTTPException(404, "This QR code is not for one of your workplaces")
        else:
            s = await site_of(acct, body.get("site_id"))
        method = body.get("method") or ("qr_worker_scans" if body.get("code") else "manual_with_reason")
        if method == "manual_with_reason" and len(str(body.get("reason") or "").strip()) < 5 and body.get("direction", "in") == "in":
            raise HTTPException(422, "Say why you are signing in by hand, for example: QR code damaged")
        if method not in ("qr_worker_scans", "manual_with_reason", "geofence_prompt", "tap_today"):
            raise HTTPException(422, "Unknown sign-in method")
        worker = await my_worker(current_user)
        ev = await record(acct, (worker or {}).get("worker_id") or current_user.user_id, current_user.name, s, "out" if body.get("direction") == "out" else "in", method, current_user.user_id, worker, body)
        return {"event": ev, "result": ev.get("gate_result"), "clearance": await evaluate(acct, worker, s, current_user.user_id) if ev["direction"] == "in" else None}

    @api_router.get("/siteops/sites/{site_id}/onsite")
    async def onsite(site_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0).isoformat()
        latest = {}
        async for e in db.signin_events.find({"account_id": acct, "site_id": site_id, "occurred_at": {"$gte": start}}, {"_id": 0}).sort("occurred_at", 1):
            latest[e["person_key"]] = e
        async for v in db.visitor_events.find({"account_id": acct, "site_id": site_id, "in_at": {"$gte": start}, "out_at": None}, {"_id": 0}):
            latest[v["visit_id"]] = {"person_key": v["visit_id"], "person_name": f"{v['name']} ({v['type']})", "direction": "in", "occurred_at": v["in_at"], "gate_result": "visitor", "method": "visitor_qr"}
        on = [e for e in latest.values() if e["direction"] == "in"]
        is_mgr = group_of(current_user) in MANAGERS
        return {"site_id": site_id, "name": s.get("name"), "count": len(on), "blocked": sum(1 for e in on if e.get("gate_result") == "blocked_recorded_present"),
                "people": [{"person_key": e["person_key"], "name": e["person_name"], "since": e["occurred_at"], "gate_result": e.get("gate_result") if is_mgr else None,
                            "note": f"No sign-out recorded since {_hhmm(e['occurred_at'])}",
                            "provisional": e.get("provisional"), "method": e.get("method")} for e in on]}

    @api_router.get("/siteops/attendance")
    async def attendance(site_id: str = "", days: int = 7, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        q = {"account_id": acct, "occurred_at": {"$gte": (datetime.now(timezone.utc) - timedelta(days=min(days, 90))).isoformat()}}
        if site_id:
            q["site_id"] = site_id
        ev = await db.signin_events.find(q, {"_id": 0}).sort("occurred_at", -1).to_list(1000)
        unresolved = await db.presence_unresolved.find({"account_id": acct, "resolved_at": None}, {"_id": 0}).to_list(200)
        return {"events": ev, "unresolved": unresolved}

    @api_router.post("/siteops/presence/{pid}/resolve")
    async def resolve_presence(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        note = str(body.get("note") or "").strip()
        if len(note) < 5:
            raise HTTPException(422, "Say what you confirmed, for example: called the worker, left at 4pm")
        r = await db.presence_unresolved.update_one({"presence_id": pid, "account_id": account_id_for(current_user), "resolved_at": None},
                                                    {"$set": {"resolved_at": now_iso(), "resolved_by": current_user.name, "note": note[:300]}})
        if not r.matched_count:
            raise HTTPException(404, "Not found or already resolved")
        return {"ok": True}

    # ---------- emergency roll-call ----------
    async def warden_or_mgr(user, site):
        if group_of(user) in MANAGERS:
            return
        sf = site.get("safety") or {}
        if any(x.get("user_id") == user.user_id or (x.get("name") or "").lower() == (user.name or "").lower() for x in (sf.get("wardens") or []) + (sf.get("first_aiders") or [])):
            return
        raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Roll-call is run by wardens, supervisors and managers."})

    @api_router.get("/siteops/sites/{site_id}/rollcall/active")
    async def active_rollcall(site_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        rc = await db.rollcalls.find_one({"account_id": acct, "site_id": site_id, "ended_at": None}, {"_id": 0}, sort=[("started_at", -1)])
        sf = s.get("safety") or {}
        can = group_of(current_user) in MANAGERS or any(x.get("user_id") == current_user.user_id or (x.get("name") or "").lower() == (current_user.name or "").lower()
                                                         for x in (sf.get("wardens") or []) + (sf.get("first_aiders") or []))
        return {"rollcall": await get_rollcall(rc["rollcall_id"], current_user) if rc else None, "can_run": can, "muster_point": sf.get("muster_point"), "site_name": s.get("name")}

    @api_router.post("/siteops/sites/{site_id}/evacuation")
    async def evacuate(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        await warden_or_mgr(current_user, s)
        reg = await onsite(site_id, current_user)
        rc = {"rollcall_id": f"rcl_{uuid.uuid4().hex[:10]}", "account_id": acct, "site_id": site_id, "site_name": s.get("name"), "drill": bool(body.get("drill")), "started_at": now_iso(),
              "started_by": current_user.name, "ended_at": None, "people": [{**p, "accounted_at": None, "accounted_by": None} for p in reg["people"]]}
        await db.rollcalls.insert_one({**rc})
        rc.pop("_id", None)
        uids = [e["user_id"] async for e in db.signin_events.find({"site_id": site_id, "person_key": {"$in": [p["person_key"] for p in reg["people"]]}, "user_id": {"$ne": None}}, {"_id": 0, "user_id": 1})]
        await emit(db, acct, "evacuation_started", f"{'Drill: ' if rc['drill'] else ''}Evacuate {s.get('name')} now", f"Go to {(s.get('safety') or {}).get('muster_point') or 'the muster point'}.",
                   f"/dashboard/site-ops?rollcall={rc['rollcall_id']}", site_id=site_id, recipients=uids, ref=rc["rollcall_id"])
        return rc

    @api_router.get("/siteops/rollcalls/{rid}")
    async def get_rollcall(rid: str, current_user=Depends(get_current_user_dep)):
        rc = await db.rollcalls.find_one({"rollcall_id": rid, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not rc:
            raise HTTPException(404, "Roll-call not found")
        rc["unaccounted"] = [p for p in rc["people"] if not p["accounted_at"]]
        rc["counts"] = {"total": len(rc["people"]), "safe": sum(p.get("status", "safe" if p["accounted_at"] else None) == "safe" for p in rc["people"]),
                        "missing": sum(p.get("status") == "missing" for p in rc["people"]), "off_site": sum(p.get("status") == "off_site" for p in rc["people"])}
        return rc

    @api_router.post("/siteops/rollcalls/{rid}/account")
    async def account_person(rid: str, body: dict, current_user=Depends(get_current_user_dep)):
        rc0 = await db.rollcalls.find_one({"rollcall_id": rid, "account_id": account_id_for(current_user)}, {"_id": 0, "site_id": 1})
        if not rc0:
            raise HTTPException(404, "Roll-call not found")
        await warden_or_mgr(current_user, await site_of(account_id_for(current_user), rc0["site_id"]))
        st = body.get("status") or "safe"
        if st not in ("safe", "missing", "off_site", "undo"):
            raise HTTPException(422, "Status is safe, missing or off site")
        missing = st in ("missing", "undo")
        r = await db.rollcalls.update_one({"rollcall_id": rid, "account_id": account_id_for(current_user), "ended_at": None, "people.person_key": body.get("person_key")},
                                          {"$set": {"people.$.accounted_at": None if missing else now_iso(), "people.$.accounted_by": current_user.name,
                                                    "people.$.status": None if st == "undo" else st, "people.$.marked_at": now_iso()}})
        if st == "missing":
            p = next((x for x in (await db.rollcalls.find_one({"rollcall_id": rid}, {"_id": 0, "people": 1}))["people"] if x["person_key"] == body.get("person_key")), {})
            await emit(db, account_id_for(current_user), "duress", f"Missing at roll-call: {p.get('name')}", f"Marked missing by {current_user.name}. Tell the emergency services.",
                       f"/dashboard/site-ops?rollcall={rid}", site_id=rc0["site_id"])
        if not r.matched_count:
            raise HTTPException(404, "Person not on this roll-call, or it has ended")
        return await get_rollcall(rid, current_user)

    @api_router.post("/siteops/rollcalls/{rid}/end")
    async def end_rollcall(rid: str, current_user=Depends(get_current_user_dep)):
        rc = await get_rollcall(rid, current_user)
        await warden_or_mgr(current_user, await site_of(account_id_for(current_user), rc["site_id"]))
        secs = (datetime.now(timezone.utc) - datetime.fromisoformat(rc["started_at"])).total_seconds()
        rep = {"ended_at": now_iso(), "ended_by": current_user.name, "report": {"people": len(rc["people"]), "accounted": len(rc["people"]) - len(rc["unaccounted"]),
                                                                                 "unaccounted": [p["name"] for p in rc["unaccounted"]], "minutes": round(secs / 60, 1)}}
        await db.rollcalls.update_one({"rollcall_id": rid}, {"$set": rep})
        return {**rc, **rep}

    @api_router.get("/siteops/rollcalls")
    async def rollcalls(current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        return await db.rollcalls.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("started_at", -1).to_list(50)

    # ---------- duress and lone work ----------
    @api_router.post("/siteops/duress")
    async def duress(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        s = await site_of(acct, body.get("site_id")) if body.get("site_id") else None
        aid = await emit(db, acct, "duress", f"Duress: {current_user.name} needs help{' at ' + s['name'] if s else ''}", "Call them now. Claim this alert so others know you are responding.",
                         "/dashboard/site-ops", site_id=(s or {}).get("site_id"))
        return {"ok": True, "alert_id": aid}

    @api_router.post("/siteops/lone/start")
    async def lone_start(body: dict, current_user=Depends(get_current_user_dep)):
        mins = int(body.get("interval_minutes") or 60)
        doc = {"lone_id": f"lone_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id, "name": current_user.name, "site_id": body.get("site_id"),
               "interval_minutes": max(15, min(mins, 240)), "next_due": (datetime.now(timezone.utc) + timedelta(minutes=max(15, min(mins, 240)))).isoformat(), "ended_at": None, "missed": False}
        await db.lone_sessions.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.post("/siteops/lone/{lid}/checkin")
    async def lone_checkin(lid: str, body: dict, current_user=Depends(get_current_user_dep)):
        s = await db.lone_sessions.find_one({"lone_id": lid, "user_id": current_user.user_id}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Lone work session not found")
        upd = {"ended_at": now_iso()} if body.get("end") else {"next_due": (datetime.now(timezone.utc) + timedelta(minutes=s["interval_minutes"])).isoformat(), "missed": False}
        await db.lone_sessions.update_one({"lone_id": lid}, {"$set": upd})
        return {**s, **upd}

    # ---------- declarations, notices and acknowledgements ----------
    @api_router.post("/siteops/declarations")
    async def declare(body: dict, current_user=Depends(get_current_user_dep)):
        if body.get("outcome") not in ("fit", "fit_with_restrictions", "not_fit"):
            raise HTTPException(422, "Choose fit, fit with restrictions or not fit")
        restriction = str(body.get("restriction") or "").strip()[:120]
        if body["outcome"] == "fit_with_restrictions" and not restriction:
            raise HTTPException(422, "Say the restriction in work terms, for example: no work at height. Do not give a medical reason.")
        doc = {"declaration_id": f"dcl_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id, "name": current_user.name,
               "site_id": body.get("site_id"), "date": datetime.now(timezone.utc).date().isoformat(), "outcome": body["outcome"], "restriction": restriction or None, "at": now_iso()}
        await db.declarations.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.post("/siteops/sites/{site_id}/notices")
    async def add_notice(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        await site_of(acct, site_id)
        if not str(body.get("title") or "").strip():
            raise HTTPException(422, "Add a title")
        doc = {"notice_id": f"snt_{uuid.uuid4().hex[:10]}", "account_id": acct, "site_id": site_id, "title": str(body["title"]).strip()[:120], "body": str(body.get("body") or "")[:4000],
               "kind": body.get("kind") if body.get("kind") in ("bulletin", "briefing", "need_to_know") else "bulletin", "requires_ack": bool(body.get("requires_ack")) or body.get("kind") == "need_to_know",
               "active": True, "created_by": current_user.name, "created_at": now_iso()}
        await db.site_notices.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.get("/siteops/sites/{site_id}/notices")
    async def notices(site_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        rows = await db.site_notices.find({"account_id": acct, "site_id": site_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
        for n in rows:
            n["receipts"] = await db.notice_reads.find({"notice_id": n["notice_id"]}, {"_id": 0}).to_list(500) if group_of(current_user) in MANAGERS else []
        return rows

    @api_router.post("/siteops/notices/{nid}/read")
    async def read_notice(nid: str, body: dict, current_user=Depends(get_current_user_dep)):
        n = await db.site_notices.find_one({"notice_id": nid, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not n:
            raise HTTPException(404, "Notice not found")
        await db.notice_reads.update_one({"notice_id": nid, "user_id": current_user.user_id}, {"$setOnInsert": {"notice_id": nid, "user_id": current_user.user_id, "name": current_user.name, "read_at": now_iso()},
                                                                                                "$set": {"acknowledged": bool(body.get("acknowledge")) or not n["requires_ack"]}}, upsert=True)
        return {"ok": True}

    @api_router.post("/siteops/ack")
    async def ack(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        dt, did = body.get("doc_type"), body.get("doc_id")
        if dt not in ("swms", "induction", "procedure"):
            raise HTTPException(422, "Unknown document type")
        v = await current_version(acct, dt, did)
        ver = (v or {}).get("version", 1)
        if await acked(acct, current_user.user_id, dt, did, ver):
            return {"ok": True, "version": ver, "already": True}
        lag = round((datetime.now(timezone.utc) - datetime.fromisoformat(v["published_at"])).total_seconds() / 3600, 1) if v else None
        title = (v or {}).get("doc_title") or (await db.sites.find_one({"site_id": did}, {"_id": 0, "name": 1}) or {}).get("name", "")
        await db.doc_acks.insert_one({"ack_id": f"ack_{uuid.uuid4().hex[:10]}", "account_id": acct, "user_id": current_user.user_id, "name": current_user.name, "doc_type": dt, "doc_id": did,
                                      "doc_title": title, "version": ver, "at": now_iso(), "lag_hours": lag})
        return {"ok": True, "version": ver}

    # ---------- requirement profiles, versioned ----------
    @api_router.get("/siteops/requirement-profiles")
    async def profiles(current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        return await db.requirement_profiles.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort([("name", 1), ("version", -1)]).to_list(500)

    @api_router.post("/siteops/requirement-profiles")
    async def new_profile_version(body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator", "safety_manager"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Requirement profiles are edited by the owner, an administrator or the safety manager."})
        acct = account_id_for(current_user)
        rules = body.get("rules") or []
        for r in rules:
            for q in r.get("requires") or []:
                if q.get("kind") not in ("credential", "screening", "induction", "permit", "declaration") or (q.get("evidence_standard") and q["evidence_standard"] not in RANK):
                    raise HTTPException(422, "Each requirement needs a kind and a valid evidence standard")
        pid = body.get("profile_id") or f"rqp_{uuid.uuid4().hex[:10]}"
        last = await db.requirement_profiles.find_one({"account_id": acct, "profile_id": pid}, {"_id": 0}, sort=[("version", -1)])
        doc = {"profile_id": pid, "account_id": acct, "name": str(body.get("name") or (last or {}).get("name") or "Requirement profile")[:80], "version": ((last or {}).get("version") or 0) + 1,
               "rules": rules, "status": "draft", "effective_from": body.get("effective_from") or now_iso(), "author_id": current_user.user_id, "author_name": current_user.name, "created_at": now_iso()}
        await db.requirement_profiles.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    # ---------- change requests, impact preview, material or minor ----------
    async def affected(acct, doc_type, doc_id):
        if doc_type == "swms":
            d = await db.swms.find_one({"swms_id": doc_id, **scope(acct)}, {"_id": 0, "site_id": 1, "title": 1, "signatures": 1, "created_by": 1, "user_id": 1, "updated_by": 1})
            if not d:
                raise HTTPException(404, "SWMS not found")
            sites = [d["site_id"]] if d.get("site_id") else [s["site_id"] async for s in db.sites.find({**scope(acct), "status": {"$ne": "archived"}}, {"_id": 0, "site_id": 1})]
            users = {x.get("user_id") for x in d.get("signatures") or [] if x.get("user_id")}
            return d.get("title"), sites, users, d.get("updated_by") or d.get("created_by") or d.get("user_id")
        if doc_type == "induction":
            s = await site_of(acct, doc_id)
            users = {a["user_id"] async for a in db.doc_acks.find({"account_id": acct, "doc_type": "induction", "doc_id": doc_id}, {"_id": 0, "user_id": 1})}
            return f"{s.get('name')} induction", [doc_id], users, None
        p = await db.requirement_profiles.find_one({"account_id": acct, "profile_id": doc_id}, {"_id": 0}, sort=[("version", -1)])
        if not p:
            raise HTTPException(404, "Profile not found")
        sites = [s["site_id"] async for s in db.sites.find({**scope(acct), "requirement_profile_id": doc_id}, {"_id": 0, "site_id": 1})]
        users = {w["linked_user_id"] async for w in db.workers.find({**scope(acct), "site_ids": {"$in": sites}, "linked_user_id": {"$ne": None}}, {"_id": 0, "linked_user_id": 1})}
        return p["name"], sites, users, p.get("author_id")

    @api_router.get("/siteops/impact")
    async def impact(doc_type: str, doc_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        title, sites, users, _ = await affected(acct, doc_type, doc_id)
        start = datetime.now(timezone.utc).replace(hour=0, minute=0).isoformat()
        on = set()
        async for e in db.signin_events.find({"account_id": acct, "site_id": {"$in": sites}, "occurred_at": {"$gte": start}}, {"_id": 0}).sort("occurred_at", 1):
            (on.add if e["direction"] == "in" else on.discard)(e.get("user_id"))
        asg = await db.assignments.count_documents({"account_id": acct, "site_id": {"$in": sites}, "status": "active", "user_id": {"$in": list(users)}})
        sup = []
        for sid in sites:
            s = await db.sites.find_one({"site_id": sid}, {"_id": 0, "safety": 1})
            u = ((s or {}).get("safety") or {}).get("supervisor_user_id")
            if u:
                sup.append(((await db.users.find_one({"user_id": u}, {"_id": 0, "name": 1})) or {}).get("name"))
        return {"doc_title": title, "must_reacknowledge": len(users), "workplaces": len(sites), "on_site_now": len(on & users), "assignments_to_hold_at_grace": asg,
                "supervisors_notified": sorted({x for x in sup if x}), "grace": "End of the current shift"}

    @api_router.post("/siteops/changes")
    async def request_change(body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        if body.get("classification") not in ("material", "minor"):
            raise HTTPException(422, {"error": "CLASSIFICATION_REQUIRED", "message": "Choose material or minor. A publish cannot proceed without it."})
        if body.get("doc_type") not in ("swms", "induction", "requirement_profile"):
            raise HTTPException(422, "Unknown document type")
        title, *_ = await affected(acct, body["doc_type"], body.get("doc_id"))
        doc = {"change_id": f"chg_{uuid.uuid4().hex[:10]}", "account_id": acct, "doc_type": body["doc_type"], "doc_id": body["doc_id"], "doc_title": title, "classification": body["classification"],
               "summary": str(body.get("summary") or "")[:500], "requested_by": current_user.user_id, "requested_by_name": current_user.name, "status": "pending", "created_at": now_iso(),
               "impact": await impact(body["doc_type"], body["doc_id"], current_user)}
        await db.change_requests.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.get("/siteops/changes")
    async def changes(current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        return await db.change_requests.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("created_at", -1).to_list(100)

    @api_router.post("/siteops/changes/{cid}/approve")
    async def approve_change(cid: str, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator", "safety_manager", "site_manager"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "A manager approves publishing."})
        acct = account_id_for(current_user)
        c = await db.change_requests.find_one({"change_id": cid, "account_id": acct, "status": "pending"}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Change not found or already decided")
        title, sites, users, author = await affected(acct, c["doc_type"], c["doc_id"])
        if current_user.user_id in (c["requested_by"], author):
            raise HTTPException(403, {"error": "SEPARATION_OF_DUTIES", "message": "The author or requester of a change cannot approve it. Ask another manager."})
        now = datetime.now(timezone.utc)
        if c["doc_type"] == "requirement_profile":
            p = await db.requirement_profiles.find_one({"account_id": acct, "profile_id": c["doc_id"], "status": "draft"}, {"_id": 0}, sort=[("version", -1)])
            if not p:
                raise HTTPException(409, "There is no draft version to publish")
            await db.requirement_profiles.update_one({"profile_id": p["profile_id"], "version": p["version"]}, {"$set": {"status": "published", "published_by": c["requested_by_name"],
                                                                                                                         "approved_by": current_user.name, "published_at": now.isoformat(), "classification": c["classification"]}})
        if c["doc_type"] == "swms":
            from routes.swms_signoff import open_round
            sw = await db.swms.find_one({"swms_id": c["doc_id"]}, {"_id": 0})
            res = await open_round(db, acct, sw, classification=c["classification"], summary=c["summary"], by_name=c["requested_by_name"])
            await db.change_requests.update_one({"change_id": cid}, {"$set": {"status": "approved", "approved_by": current_user.name, "approved_at": now.isoformat(), "version": res["version"]}})
            return {"ok": True, "version": res}
        last = await current_version(acct, c["doc_type"], c["doc_id"])
        site = await db.sites.find_one({"site_id": sites[0]}, {"_id": 0}) if sites else None
        ver = {"account_id": acct, "doc_type": c["doc_type"], "doc_id": c["doc_id"], "doc_title": title, "version": ((last or {}).get("version") or 1) + 1, "classification": c["classification"],
               "published_at": now.isoformat(), "published_by": c["requested_by_name"], "approved_by": current_user.name, "grace_until": end_of_shift(site, now) if c["classification"] == "material" else None}
        await db.doc_versions.insert_one({**ver})
        await db.change_requests.update_one({"change_id": cid}, {"$set": {"status": "approved", "approved_by": current_user.name, "approved_at": now.isoformat(), "version": ver["version"]}})
        if c["classification"] == "material":
            await emit(db, acct, "material_change", f"{title} changed. Re-acknowledge version {ver['version']} before the end of your shift", c["summary"], "/dashboard",
                       recipients=list(users), roles=["site_supervisor"], site_id=sites[0] if len(sites) == 1 else None)
        else:
            for u in users:
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": u, "account_id": acct, "type": "minor_change", "tier": 4,
                                                   "title": f"{title} updated (minor, no re-acknowledgement needed)", "read": False, "created_at": now.isoformat()})
        ver.pop("_id", None)
        return {"ok": True, "version": ver}

    # ---------- assignments ----------
    async def make_assignment(acct, user, worker, site, body, source, dry=False):
        clr = await evaluate(acct, worker, site, worker.get("linked_user_id") or worker["worker_id"])
        from plan_gates import plan_of, has
        enforce = has(await plan_of(db, user), "assignment_blocking")
        if clr["state"] == "blocked" and enforce and source != "self_requested":
            return {"created": False, "blocked": True, "worker_name": worker["name"], "reasons": clr["reasons"]}
        if dry:
            return {"created": True, "blocked": False, "worker_name": worker["name"], "warning": clr["reasons"] if clr["state"] == "blocked" else []}
        doc = {"assignment_id": f"asg_{uuid.uuid4().hex[:10]}", "account_id": acct, "person_key": worker["worker_id"], "worker_id": worker["worker_id"], "user_id": worker.get("linked_user_id"),
               "worker_name": worker["name"], "site_id": site["site_id"], "role_id": body.get("role_id") or worker.get("role"), "activity_ids": body.get("activity_ids") or [], "zone": body.get("zone"),
               "window": {"starts_at": body.get("starts_at"), "ends_at": body.get("ends_at")}, "source": source, "requested_by": user.user_id, "approved_by": None if source == "self_requested" else user.user_id,
               "status": "pending" if source == "self_requested" else "active", "clearance_state": clr["state"], "clearance_reasons": clr["reasons"], "clearance_evaluated_at": clr["evaluated_at"], "created_at": now_iso()}
        await db.assignments.insert_one({**doc})
        if doc["status"] == "active":
            await db.workers.update_one({"worker_id": worker["worker_id"]}, {"$addToSet": {"site_ids": site["site_id"]}})
        doc.pop("_id", None)
        return {"created": True, "blocked": False, "assignment": doc, "worker_name": worker["name"], "warning": clr["reasons"] if clr["state"] == "blocked" else []}

    @api_router.get("/siteops/assignments")
    async def list_assignments(site_id: str = "", current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        q = {"account_id": account_id_for(current_user), "status": {"$in": ["active", "pending"]}}
        if site_id:
            q["site_id"] = site_id
        rows = await db.assignments.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
        for r in rows:
            w = await db.workers.find_one({"worker_id": r["worker_id"]}, {"_id": 0})
            s = await db.sites.find_one({"site_id": r["site_id"]}, {"_id": 0})
            if w and s:
                c = await evaluate(r["account_id"], w, s, w.get("linked_user_id") or w["worker_id"])
                r.update({"clearance_state": c["state"], "clearance_label": c["label"], "clearance_reasons": c["reasons"], "site_name": s.get("name")})
        return rows

    @api_router.post("/siteops/assignments")
    async def assign(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        site = await site_of(acct, body.get("site_id"))
        if body.get("source") == "self_requested" or group_of(current_user) == "worker":
            worker = await my_worker(current_user)
            if not worker:
                raise HTTPException(409, "Your worker record is not set up yet. Ask your supervisor.")
            return await make_assignment(acct, current_user, worker, site, body, "self_requested")
        mgr(current_user)
        worker = await db.workers.find_one({**scope(acct), "worker_id": body.get("worker_id"), "deleted_at": None}, {"_id": 0})
        if not worker:
            raise HTTPException(404, "Worker not found")
        res = await make_assignment(acct, current_user, worker, site, body, "direct")
        if res.get("blocked"):
            raise HTTPException(409, {"error": "assignment_blocked", "message": f"{worker['name']} is not cleared for {site.get('name')}.", "blockers": res["reasons"]})
        return res

    @api_router.post("/siteops/assignments/bulk")
    async def bulk(body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        site = await site_of(acct, body.get("site_id"))
        q = {**scope(acct), "deleted_at": None, "status": {"$nin": ["archived", "offboarded", "inactive"]}}
        if body.get("worker_ids"):
            q["worker_id"] = {"$in": body["worker_ids"]}
        elif body.get("role"):
            q["role"] = body["role"]
        elif body.get("crew_site_id"):
            q["site_ids"] = body["crew_site_id"]
        else:
            raise HTTPException(422, "Choose people, a role or a crew")
        source = "via_crew" if body.get("crew_site_id") else "direct"
        dry = body.get("dry_run", True)
        out = [await make_assignment(acct, current_user, w, site, body, source, dry) async for w in db.workers.find(q, {"_id": 0})]
        return {"dry_run": dry, "will_create" if dry else "created": sum(1 for o in out if o["created"]), "blocked": sum(1 for o in out if o["blocked"]),
                "rows": [{"worker_name": o["worker_name"], "created": o["created"], "reasons": o.get("reasons") or o.get("warning") or []} for o in out]}

    @api_router.post("/siteops/assignments/{aid}/approve")
    async def approve_assignment(aid: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        a = await db.assignments.find_one({"assignment_id": aid, "account_id": account_id_for(current_user), "status": "pending"}, {"_id": 0})
        if not a:
            raise HTTPException(404, "Request not found")
        if a["requested_by"] == current_user.user_id:
            raise HTTPException(403, {"error": "SEPARATION_OF_DUTIES", "message": "Someone else approves your own request."})
        await db.assignments.update_one({"assignment_id": aid}, {"$set": {"status": "active", "approved_by": current_user.user_id}})
        await db.workers.update_one({"worker_id": a["worker_id"]}, {"$addToSet": {"site_ids": a["site_id"]}})
        return {"ok": True}

    # ---------- passport, PIN, worker QR and register checks ----------
    async def qr_for(worker):
        if worker and not worker.get("qr_code"):
            worker["qr_code"] = f"sbw-{secrets.token_urlsafe(10)}"
            await db.workers.update_one({"worker_id": worker["worker_id"]}, {"$set": {"qr_code": worker["qr_code"]}})
        return (worker or {}).get("qr_code")

    @api_router.get("/siteops/passport")
    async def passport(worker_id: str = "", current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        if worker_id:
            mgr(current_user)
            worker = await db.workers.find_one({**scope(acct), "worker_id": worker_id}, {"_id": 0})
            uid = (worker or {}).get("linked_user_id")
        else:
            worker, uid = await my_worker(current_user), current_user.user_id
        creds = sorted(await creds_of(acct, worker, uid), key=lambda c: str(c.get("expiry_date") or "9999"))
        biz = await db.users.find_one({"user_id": acct}, {"_id": 0, "company_name": 1, "business_name": 1}) or {}
        pin = await db.person_pins.find_one({"account_id": acct, "person_key": (worker or {}).get("worker_id") or uid}, {"_id": 0, "set_at": 1})
        return {"name": (worker or {}).get("name") or current_user.name, "preferred_name": (worker or {}).get("preferred_name"), "photo_file_id": (worker or {}).get("photo_file_id"),
                "employer": biz.get("business_name") or biz.get("company_name"), "job_title": (worker or {}).get("role"), "employment_type": (worker or {}).get("employment_type") or "employee",
                "worker_id": (worker or {}).get("worker_id"), "qr_code": await qr_for(worker), "pin_set": bool(pin),
                "credentials": [{"licence_id": c["licence_id"], "type": c.get("licence_type"), "number": c.get("licence_number"), "expiry_date": c.get("expiry_date"), "provenance": provenance(c)} for c in creds]}

    def pin_ok(pin, dob=None):
        if not re.fullmatch(r"\d{4,6}", pin or ""):
            raise HTTPException(422, "Use 4 to 6 digits")
        if len(set(pin)) == 1 or pin in "0123456789" or pin in "9876543210":
            raise HTTPException(422, "Choose a PIN that is harder to guess")
        if len(pin) == 6 and (re.fullmatch(r"(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])\d\d", pin) or (dob and pin in (dob.replace("-", "")[2:], dob.replace("-", "")[-6:]))):
            raise HTTPException(422, {"error": "PIN_LOOKS_LIKE_DATE", "message": "A PIN cannot be a date of birth or any date."})
        if len(pin) == 4 and re.fullmatch(r"(19|20)\d\d", pin):
            raise HTTPException(422, {"error": "PIN_LOOKS_LIKE_DATE", "message": "A PIN cannot be a year."})

    async def save_pin(acct, person_key, pin):
        await db.person_pins.update_one({"account_id": acct, "person_key": person_key}, {"$set": {"pin_hash": bcrypt.hashpw(pin.encode(), bcrypt.gensalt()).decode(), "set_at": now_iso(), "fails": 0}}, upsert=True)

    @api_router.post("/siteops/pin")
    async def set_pin(body: dict, current_user=Depends(get_current_user_dep)):
        worker = await my_worker(current_user)
        if not worker:
            raise HTTPException(409, "Your worker record is not set up yet. Ask your supervisor.")
        pin_ok(str(body.get("pin") or ""), worker.get("date_of_birth"))
        await save_pin(account_id_for(current_user), worker["worker_id"], str(body["pin"]))
        return {"ok": True}

    @api_router.post("/siteops/enrolment")
    async def enrolment(body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        w = await db.workers.find_one({**scope(acct), "worker_id": body.get("worker_id"), "deleted_at": None}, {"_id": 0, "worker_id": 1, "name": 1})
        if not w:
            raise HTTPException(404, "Worker not found")
        code = f"{secrets.randbelow(10**8):08d}"
        await db.pin_enrolments.insert_one({"code_hash": hashlib.sha256(code.encode()).hexdigest(), "account_id": acct, "worker_id": w["worker_id"], "issued_by": current_user.name,
                                            "expires_at": (datetime.now(timezone.utc) + timedelta(days=14)).isoformat(), "used_at": None})
        return {"code": code, "worker_name": w["name"], "expires_in_days": 14, "note": "Give this code to the worker in person. They set their own PIN on the site device."}

    @api_router.post("/public/enrol")
    async def public_enrol(body: dict):
        e = await db.pin_enrolments.find_one({"code_hash": hashlib.sha256(str(body.get("code") or "").encode()).hexdigest(), "used_at": None, "expires_at": {"$gt": now_iso()}}, {"_id": 0})
        if not e:
            raise HTTPException(404, "This enrolment code is not valid or has expired")
        w = await db.workers.find_one({"worker_id": e["worker_id"]}, {"_id": 0, "date_of_birth": 1})
        pin_ok(str(body.get("pin") or ""), (w or {}).get("date_of_birth"))
        await save_pin(e["account_id"], e["worker_id"], str(body["pin"]))
        await db.pin_enrolments.update_one({"code_hash": e["code_hash"]}, {"$set": {"used_at": now_iso()}})
        return {"ok": True}

    @api_router.post("/siteops/credentials/{licence_id}/register-check")
    async def register_check(licence_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        lic = await db.licences.find_one({"licence_id": licence_id, **scope(acct)}, {"_id": 0})
        if not lic:
            raise HTTPException(404, "Credential not found")
        if lic.get("holder_user_id") == current_user.user_id:
            raise HTTPException(403, {"error": "SEPARATION_OF_DUTIES", "message": "Someone else must check your own credential."})
        reg = str(body.get("register") or "").strip()
        if len(reg) < 3:
            raise HTTPException(422, "Name the register you checked, for example: SafeWork NSW public register")
        prov = {"method": "register_checked", "verified_by": current_user.user_id, "verified_by_name": current_user.name, "verified_at": now_iso(),
                "source_reference": f"{reg}{' ref ' + str(body.get('reference')).strip() if body.get('reference') else ''}"[:160]}
        await db.licences.update_one({"licence_id": licence_id}, {"$set": {"provenance": prov}})
        await db.credential_amendments.insert_one({"amendment_id": f"amd_{uuid.uuid4().hex[:10]}", "account_id": acct, "licence_id": licence_id, "field": "provenance",
                                                   "previous": lic.get("provenance") or {"method": provenance(lic)["method"]}, "new": prov, "by": current_user.name, "at": now_iso()})
        return {**lic, "provenance": prov, "provenance_view": provenance({**lic, "provenance": prov})}

    @api_router.get("/siteops/verification/adapters")
    async def adapters(current_user=Depends(get_current_user_dep)):
        return {"adapters": [{"key": "nsw_register", "label": "NSW high risk work and white card register", "status": "not_connected",
                              "note": "Built behind an adapter interface. It stays off until the API NSW terms and rate limits are confirmed. Use a recorded human register check meanwhile."},
                             {"key": "mdl_iso18013", "label": "Mobile driver licence at the site device", "status": "not_connected", "note": "Planned for driver licences only. Needs a site device build."}]}

    # ---------- visitors and site devices (public, per-site tokens) ----------
    async def site_by(field, token):
        s = await db.sites.find_one({field: token, "status": {"$ne": "archived"}}, {"_id": 0}) if token else None
        if not s:
            raise HTTPException(404, "This code is not active")
        return s

    @api_router.get("/public/visit/{token}")
    async def visit_info(token: str):
        s = await site_by("visitor_token", token)
        sf = s.get("safety") or {}
        return {"site_name": s.get("name"), "briefing": sf.get("visitor_briefing") or f"Stay with your host. In an emergency go to {sf.get('muster_point') or 'the muster point'} and call {sf.get('emergency_number') or '000'}.",
                "rules": sf.get("site_rules") or "", "hosts": [p.get("name") for p in sf.get("people") or [] if p.get("name")]}

    @api_router.post("/public/visit/{token}/in")
    async def visit_in(token: str, body: dict):
        s = await site_by("visitor_token", token)
        name = str(body.get("name") or "").strip()
        if not name or not body.get("briefing_ack"):
            raise HTTPException(422, "Enter your name and confirm you have read the briefing")
        v = {"visit_id": f"vis_{uuid.uuid4().hex[:10]}", "account_id": s.get("account_id") or s["user_id"], "site_id": s["site_id"], "name": name[:80], "company": str(body.get("company") or "")[:80],
             "host": str(body.get("host") or "")[:80], "type": "delivery" if body.get("type") == "delivery" else "visitor", "vehicle": str(body.get("vehicle") or "")[:40],
             "consignment": str(body.get("consignment") or "")[:80], "in_at": now_iso(), "out_at": None}
        await db.visitor_events.insert_one({**v})
        host = next((p for p in (s.get("safety") or {}).get("people") or [] if p.get("name") == v["host"] and p.get("user_id")), None)
        await emit(db, v["account_id"], "visitor_arriving", f"{v['name']} ({v['type']}) has arrived at {s.get('name')}", v["company"], "/dashboard/site-ops", site_id=s["site_id"],
                   recipients=[host["user_id"]] if host else None, roles=[] if host else ["site_supervisor"])
        v.pop("_id", None)
        return v

    @api_router.post("/public/visit/{token}/out")
    async def visit_out(token: str, body: dict):
        s = await site_by("visitor_token", token)
        r = await db.visitor_events.update_one({"visit_id": body.get("visit_id"), "site_id": s["site_id"], "out_at": None}, {"$set": {"out_at": now_iso()}})
        if not r.matched_count:
            raise HTTPException(404, "Visit not found or already signed out")
        return {"ok": True}

    @api_router.post("/siteops/sites/{site_id}/devices")
    async def register_device(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        await site_of(acct, site_id)
        tok = secrets.token_urlsafe(18)
        d = {"device_id": f"dev_{uuid.uuid4().hex[:8]}", "account_id": acct, "site_id": site_id, "label": str(body.get("label") or "Site device")[:60], "token_hash": hashlib.sha256(tok.encode()).hexdigest(),
             "registered_by": current_user.name, "registered_at": now_iso(), "revoked_at": None}
        await db.site_devices.insert_one({**d})
        d.pop("_id", None)
        d.pop("token_hash")
        return {**d, "device_url_token": tok}

    @api_router.get("/siteops/sites/{site_id}/devices")
    async def list_devices(site_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        return await db.site_devices.find({"account_id": account_id_for(current_user), "site_id": site_id}, {"_id": 0, "token_hash": 0}).to_list(50)

    @api_router.post("/siteops/devices/{device_id}/revoke")
    async def revoke_device(device_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        await db.site_devices.update_one({"device_id": device_id, "account_id": account_id_for(current_user)}, {"$set": {"revoked_at": now_iso()}})
        return {"ok": True}

    async def device(token):
        d = await db.site_devices.find_one({"token_hash": hashlib.sha256(token.encode()).hexdigest(), "revoked_at": None}, {"_id": 0})
        if not d:
            raise HTTPException(404, "This device is not registered")
        return d, await db.sites.find_one({"site_id": d["site_id"]}, {"_id": 0})

    @api_router.get("/public/device/{token}")
    async def device_info(token: str):
        d, s = await device(token)
        people = await db.workers.find({"$or": [{"account_id": d["account_id"]}, {"user_id": d["account_id"]}], "site_ids": d["site_id"], "deleted_at": None}, {"_id": 0, "worker_id": 1, "name": 1}).to_list(2000)
        pins = {p["person_key"] async for p in db.person_pins.find({"account_id": d["account_id"]}, {"_id": 0, "person_key": 1})}
        v = await vocab(d["account_id"])
        return {"site_name": s.get("name"), "device_label": d["label"], "vocabulary": v,
                "people": [{"worker_id": p["worker_id"], "label": f"{p['name'].split(' ')[0]} {p['name'].split(' ')[-1][:1]}." if " " in p["name"] else p["name"], "has_pin": p["worker_id"] in pins} for p in people]}

    async def device_record(d, s, w, direction, method):
        ev = await record(d["account_id"], w["worker_id"], w["name"], s, direction, method, w.get("linked_user_id"), w, {})
        return {"name": w["name"], "direction": direction, "result": ev.get("gate_result"), "failures": [r["label"] for r in ev.get("gate_failures") or []], "conditions": [c["label"] for c in ev.get("conditions") or []]}

    @api_router.post("/public/device/{token}/pin-signin")
    async def device_pin(token: str, body: dict):
        d, s = await device(token)
        w = await db.workers.find_one({"worker_id": body.get("worker_id"), "site_ids": d["site_id"], "deleted_at": None}, {"_id": 0})
        p = await db.person_pins.find_one({"account_id": d["account_id"], "person_key": (w or {}).get("worker_id")}, {"_id": 0}) if w else None
        if not p:
            raise HTTPException(404, "No PIN is set for this person. Ask your supervisor for an enrolment code.")
        if (p.get("fails") or 0) >= 5:
            raise HTTPException(429, "Too many wrong PINs. Ask your supervisor to reset it.")
        if not bcrypt.checkpw(str(body.get("pin") or "").encode(), p["pin_hash"].encode()):
            await db.person_pins.update_one({"person_key": p["person_key"], "account_id": d["account_id"]}, {"$inc": {"fails": 1}})
            raise HTTPException(401, "That PIN is not right")
        await db.person_pins.update_one({"person_key": p["person_key"], "account_id": d["account_id"]}, {"$set": {"fails": 0}})
        return await device_record(d, s, w, "out" if body.get("direction") == "out" else "in", "site_device_pin")

    @api_router.post("/public/device/{token}/scan")
    async def device_scan(token: str, body: dict):
        d, s = await device(token)
        w = await db.workers.find_one({"qr_code": str(body.get("qr_code") or "-"), "$or": [{"account_id": d["account_id"]}, {"user_id": d["account_id"]}], "deleted_at": None}, {"_id": 0})
        if not w:
            raise HTTPException(404, "This card is not recognised for this business")
        return await device_record(d, s, w, "out" if body.get("direction") == "out" else "in", "qr_scanned_by_kiosk")

    api_router.site_ops_evaluate = evaluate


async def site_ops_sweep(db):
    """Cutoff: never write a sign-out the worker did not perform. Write PresenceUnresolved and raise a task instead. Also missed lone worker check-ins."""
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=2)).isoformat()
    latest = {}
    async for e in db.signin_events.find({"occurred_at": {"$gte": start}}, {"_id": 0}).sort("occurred_at", 1):
        latest[(e["person_key"], e["site_id"])] = e
    for (pk, sid), e in latest.items():
        if e["direction"] != "in" or e["occurred_at"][:10] >= now.date().isoformat():
            continue
        if await db.presence_unresolved.find_one({"event_id": e["event_id"]}):
            continue
        await db.presence_unresolved.insert_one({"presence_id": f"pru_{uuid.uuid4().hex[:10]}", "account_id": e["account_id"], "event_id": e["event_id"], "person_key": pk, "person_name": e["person_name"],
                                                 "site_id": sid, "site_name": e.get("site_name"), "signed_in_at": e["occurred_at"], "raised_at": now.isoformat(), "resolved_at": None})
        site = await db.sites.find_one({"site_id": sid}, {"_id": 0, "safety": 1})
        lone = bool(((site or {}).get("safety") or {}).get("lone_work"))
        await emit(db, e["account_id"], "presence_unresolved", f"{e['person_name']} has not signed out of {e.get('site_name')}", "Presence unresolved. Do a welfare check and record what you find.",
                   "/dashboard/site-ops?tab=attendance", site_id=sid, roles=["site_supervisor"] + (["site_manager"] if lone else []))
    async for s in db.lone_sessions.find({"ended_at": None, "missed": False, "next_due": {"$lte": now.isoformat()}}, {"_id": 0}):
        await db.lone_sessions.update_one({"lone_id": s["lone_id"]}, {"$set": {"missed": True}})
        await emit(db, s["account_id"], "duress", f"Missed lone worker check-in: {s['name']}", "Call them now. Claim this alert so others know you are responding.", "/dashboard/site-ops", site_id=s.get("site_id"))
