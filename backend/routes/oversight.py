"""Notification engine (five tiers, claim or escalate, quiet hours, three-level config, noise budget) and the officer due diligence pack with verification sampling."""
import random
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import group_of, now_iso

# key: (tier, label, default recipient roles, channels, escalate_after_minutes)
EVENTS = {
    "evacuation_started": (1, "Evacuation or roll-call started", ["onsite", "wardens", "site_manager"], ["push", "inbox", "email"], None),
    "duress": (1, "Duress, or a missed lone worker check-in", ["site_manager", "whs"], ["push", "inbox", "email"], 5),
    "serious_incident": (1, "Serious incident reported on site", ["site_manager", "whs"], ["push", "inbox", "email"], None),
    "signin_blocked": (2, "Sign-in blocked: not cleared", ["site_supervisor", "subcontractor_admin"], ["push", "inbox"], 15),
    "override_used": (2, "Override used to admit a blocked person", ["whs", "overrider_manager"], ["inbox"], None),
    "shutdown_signin": (2, "Sign-in during a shutdown or permit lockout", ["site_manager"], ["push", "inbox"], 10),
    "fatigue_limit": (2, "Hours or fatigue limit approaching or exceeded", ["worker", "site_supervisor"], ["push", "inbox"], None),
    "credential_expired_blocking": (2, "Credential expired today, now blocking", ["worker", "site_supervisor"], ["push", "inbox"], None),
    "material_change": (2, "Material change published to a safety document", ["site_supervisor", "worker"], ["push", "inbox"], None),
    "stale_snapshot_block": (2, "Offline sign-in should have been blocked", ["site_supervisor"], ["push", "inbox"], 15),
    "unusual_signin": (3, "Unusual sign-in: after hours, outside roster, weekend", ["site_supervisor"], ["digest"], None),
    "presence_unresolved": (3, "Failure to sign out, still on site after cutoff", ["site_supervisor"], ["digest", "inbox"], None),
    "first_signin": (4, "First sign-in of a worker to a workplace", ["site_supervisor"], ["inbox", "digest"], None),
    "visitor_arriving": (4, "Visitor or delivery arriving", ["host"], ["push", "inbox"], None),
    "credential_expiring": (4, "Credential expiring", ["worker"], ["push", "inbox", "email"], None),
    "crew_nudge": (4, "Reminder from your supervisor", ["worker"], ["push", "inbox"], None),
    "governance_pack": (5, "Monthly due diligence pack", ["officers"], ["email"], None),
}
TIER_NAMES = {1: "Life safety", 2: "Compliance exception", 3: "Hygiene", 4: "Informational", 5: "Governance"}
ADMIN = ("owner", "administrator", "safety_manager")


def _scope(acct):
    return {"$or": [{"account_id": acct}, {"user_id": acct}]}


async def tenant_tier(db, acct, key):
    pol = await db.notify_policy.find_one({"account_id": acct}, {"_id": 0}) or {}
    base = EVENTS[key][0]
    t = (pol.get("tiers") or {}).get(key, base)
    return 1 if base == 1 else int(t)


async def resolve(db, acct, roles, site_id=None, extra=()):
    """Subscribe by role, inherit by scope: a site manager gets every workplace they manage."""
    ids = set(extra)
    site = await db.sites.find_one({"site_id": site_id, **_scope(acct)}, {"_id": 0}) if site_id else None
    sf = site.get("safety") or {} if site else {}
    for r in roles:
        if r in ("whs", "officers", "overrider_manager"):
            groups = {"whs": ("owner", "safety_manager"), "officers": ("owner", "administrator"), "overrider_manager": ("owner", "administrator")}[r]
            async for u in db.users.find({"$or": [{"user_id": acct}, {"account_id": acct, "policy_group": {"$in": list(groups)}}], "suspended": {"$ne": True}}, {"_id": 0, "user_id": 1}):
                ids.add(u["user_id"])
        elif r in ("site_supervisor", "site_manager"):
            for k in ("supervisor_user_id", "manager_user_id") if r == "site_supervisor" else ("manager_user_id",):
                if sf.get(k):
                    ids.add(sf[k])
            g = ["supervisor", "site_manager"] if r == "site_supervisor" else ["site_manager"]
            q = {"account_id": acct, "policy_group": {"$in": g}, "suspended": {"$ne": True}}
            async for u in db.users.find(q, {"_id": 0, "user_id": 1, "scope_site_ids": 1, "site_ids": 1}):
                scoped = u.get("scope_site_ids") or u.get("site_ids") or []
                if not site_id or not scoped or site_id in scoped:
                    ids.add(u["user_id"])
            if not ids:
                ids.add(acct)
        elif r == "wardens":
            for w in sf.get("wardens") or []:
                if w.get("user_id"):
                    ids.add(w["user_id"])
    return [i for i in ids if i]


def _in_hours(site, now=None):
    sf = (site or {}).get("safety") or {}
    oh = sf.get("operating_hours") or {}
    if not oh.get("start") or not oh.get("end"):
        return True, None
    tz = ZoneInfo((site or {}).get("timezone") or "Australia/Sydney")
    local = (now or datetime.now(timezone.utc)).astimezone(tz)
    hm = local.strftime("%H:%M")
    if oh["start"] <= hm < oh["end"]:
        return True, None
    nxt = local.replace(hour=int(oh["start"][:2]), minute=int(oh["start"][3:5]), second=0, microsecond=0)
    if hm >= oh["end"]:
        nxt += timedelta(days=1)
    return False, nxt.astimezone(timezone.utc).isoformat()


async def _deliver(db, alert, uid):
    prefs = await db.notify_prefs.find_one({"user_id": uid}, {"_id": 0}) or {}
    tier, chans = alert["tier"], set(alert["channels"])
    lowered = (prefs.get("lowered") or {}).get(alert["event"])
    if tier >= 3 and lowered == "off":
        return
    if tier in (2, 3, 4) and lowered == "inbox":
        chans.discard("push")
    await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": uid, "account_id": alert["account_id"], "type": alert["event"],
                                       "title": alert["title"], "body": alert.get("body"), "link": alert.get("link"), "tier": tier, "alert_id": alert["alert_id"],
                                       "severity": "critical" if tier == 1 else "warning" if tier == 2 else "info", "read": False, "created_at": now_iso()})
    if "push" in chans:
        try:
            from routes.push_notifications import dispatch_to_devices
            await dispatch_to_devices(db, user_id=uid, title=alert["title"], body=alert.get("body") or "", data={"link": alert.get("link") or "", "tier": tier})
        except Exception:
            pass
    if "email" in chans and tier <= 2:
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "email": 1})
        if u and u.get("email"):
            try:
                from routes.email_util import send_email
                await send_email(to=u["email"], subject=f"SafeBase: {alert['title']}", html=f"<p>{alert['title']}</p><p>{alert.get('body') or ''}</p>", account_id=alert["account_id"], kind="alert")
            except Exception:
                pass


async def emit(db, acct, event, title, body="", link="", site_id=None, recipients=None, roles=None, exclude=(), dedupe_key=None, ref=None):
    """One call for every alert. Tier 1 cannot be muted; tiers 3 and 4 only reach the digest and inbox; routine sign-ins never call this."""
    tier = await tenant_tier(db, acct, event)
    now = datetime.now(timezone.utc)
    if dedupe_key:
        dup = await db.alerts.find_one({"account_id": acct, "dedupe_key": dedupe_key, "created_at": {"$gte": (now - timedelta(minutes=30)).isoformat()}}, {"_id": 0, "alert_id": 1})
        if dup:
            await db.alerts.update_one({"alert_id": dup["alert_id"]}, {"$inc": {"repeat_count": 1}})
            return dup["alert_id"]
    ids = set(recipients or []) | set(await resolve(db, acct, roles or EVENTS[event][2], site_id))
    ids -= set(exclude)
    site = await db.sites.find_one({"site_id": site_id}, {"_id": 0}) if site_id else None
    esc = EVENTS[event][4]
    alert = {"alert_id": f"alr_{uuid.uuid4().hex[:10]}", "account_id": acct, "event": event, "tier": tier, "tier_name": TIER_NAMES[tier], "title": title, "body": body,
             "link": link, "site_id": site_id, "recipients": sorted(ids), "excluded": list(exclude), "channels": EVENTS[event][3] if tier <= 2 else ["inbox", "digest"],
             "claimable": tier == 2, "claimed_by": None, "escalate_at": (now + timedelta(minutes=esc)).isoformat() if esc and tier <= 2 else None, "escalated": False,
             "dedupe_key": dedupe_key, "repeat_count": 0, "ref": ref, "acted": False, "held_until": None, "delivered": False, "created_at": now.isoformat()}
    if tier == 2 and site:
        ok, nxt = _in_hours(site, now)
        staffed = await db.signin_events.count_documents({"site_id": site_id, "direction": "in", "occurred_at": {"$gte": now.replace(hour=0, minute=0).isoformat()}}) > 0
        if not ok and not staffed:
            alert["held_until"] = nxt
    await db.alerts.insert_one({**alert})
    if not alert["held_until"]:
        for uid in ids:
            await _deliver(db, alert, uid)
        await db.alerts.update_one({"alert_id": alert["alert_id"]}, {"$set": {"delivered": True}})
    return alert["alert_id"]


async def sweep(db):
    """Release held alerts at the start of the shift, and escalate unclaimed tier 2 alerts on their timer."""
    now = now_iso()
    async for a in db.alerts.find({"held_until": {"$ne": None, "$lte": now}, "delivered": False}, {"_id": 0}):
        for uid in a["recipients"]:
            await _deliver(db, a, uid)
        await db.alerts.update_one({"alert_id": a["alert_id"]}, {"$set": {"delivered": True}})
    async for a in db.alerts.find({"claimable": True, "claimed_by": None, "escalated": False, "escalate_at": {"$ne": None, "$lte": now}, "delivered": True}, {"_id": 0}):
        mgr = [u for u in await resolve(db, a["account_id"], ["site_manager"], a.get("site_id")) if u not in a.get("excluded", [])]
        esc = {**a, "title": f"Unclaimed for {EVENTS[a['event']][4]} minutes: {a['title']}", "channels": ["push", "inbox", "email"]}
        for uid in mgr:
            await _deliver(db, esc, uid)
        await db.alerts.update_one({"alert_id": a["alert_id"]}, {"$set": {"escalated": True, "escalated_at": now, "escalated_to": mgr}})


async def daily_digest(db):
    since = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    by_user = {}
    async for a in db.alerts.find({"tier": {"$in": [3, 4]}, "created_at": {"$gte": since}}, {"_id": 0}):
        for uid in a["recipients"]:
            by_user.setdefault(uid, []).append(a)
    from routes.email_util import send_email
    for uid, items in by_user.items():
        prefs = await db.notify_prefs.find_one({"user_id": uid}, {"_id": 0}) or {}
        items = [a for a in items if (prefs.get("lowered") or {}).get(a["event"]) != "off"]
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "email": 1, "name": 1})
        if not items or not u or not u.get("email"):
            continue
        rows = "".join(f"<li>{a['title']}</li>" for a in items[:40])
        try:
            await send_email(to=u["email"], subject=f"SafeBase daily digest: {len(items)} items", html=f"<p>Hi {u.get('name') or ''},</p><ul>{rows}</ul>", account_id=items[0]["account_id"], kind="digest")
        except Exception:
            pass


def register_oversight_routes(api_router, *, db, get_current_user_dep):
    def admin(user):
        if group_of(user) not in ADMIN:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner, an administrator or the safety manager can change this."})

    @api_router.get("/notify/catalogue")
    async def catalogue(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        pol = await db.notify_policy.find_one({"account_id": acct}, {"_id": 0}) or {}
        prefs = await db.notify_prefs.find_one({"user_id": current_user.user_id}, {"_id": 0}) or {}
        out = []
        for k, (tier, label, roles, chans, esc) in EVENTS.items():
            t = 1 if tier == 1 else int((pol.get("tiers") or {}).get(k, tier))
            out.append({"key": k, "label": label, "default_tier": tier, "tier": t, "tier_name": TIER_NAMES[t], "recipients": roles, "channels": chans if t <= 2 else ["inbox", "digest"],
                        "escalate_after_minutes": esc, "mutable": t >= 3, "lowerable": t == 2, "locked": tier == 1, "my_setting": (prefs.get("lowered") or {}).get(k, "default")})
        return {"events": out, "tiers": TIER_NAMES, "policy": pol, "prefs": {k: prefs.get(k) for k in ("digest_time", "language")}}

    @api_router.put("/notify/policy")
    async def set_policy(body: dict, current_user=Depends(get_current_user_dep)):
        admin(current_user)
        tiers = {}
        for k, v in (body.get("tiers") or {}).items():
            if k not in EVENTS:
                raise HTTPException(422, f"Unknown event {k}")
            if EVENTS[k][0] == 1 and int(v) != 1:
                raise HTTPException(422, {"error": "TIER1_LOCKED", "message": f"{EVENTS[k][1]} is life safety and cannot be lowered at any level."})
            if int(v) not in (1, 2, 3, 4):
                raise HTTPException(422, "Tier must be 1 to 4")
            tiers[k] = int(v)
        await db.notify_policy.update_one({"account_id": account_id_for(current_user)}, {"$set": {"tiers": tiers, "override_roles": body.get("override_roles") or ["owner", "safety_manager"],
                                                                                                    "updated_by": current_user.user_id, "updated_at": now_iso()}}, upsert=True)
        return await catalogue(current_user)

    @api_router.put("/notify/prefs")
    async def set_prefs(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        lowered = {}
        for k, v in (body.get("lowered") or {}).items():
            if k not in EVENTS or v not in ("default", "inbox", "off"):
                raise HTTPException(422, "Choose default, inbox only or off")
            t = await tenant_tier(db, acct, k)
            if t == 1 and v != "default":
                raise HTTPException(422, {"error": "TIER1_LOCKED", "message": "Life safety alerts cannot be muted."})
            if t == 2 and v == "off":
                raise HTTPException(422, {"error": "TIER2_FLOOR", "message": "Compliance exceptions can be lowered to inbox only, not switched off."})
            lowered[k] = v
        upd = {"lowered": lowered, "digest_time": body.get("digest_time") or "07:00", "language": body.get("language") or "en"}
        await db.notify_prefs.update_one({"user_id": current_user.user_id}, {"$set": upd}, upsert=True)
        if body.get("language"):
            await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"language": body["language"]}})
        return await catalogue(current_user)

    @api_router.get("/siteops/alerts")
    async def list_alerts(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        q = {"account_id": acct} if group_of(current_user) in ADMIN else {"account_id": acct, "recipients": current_user.user_id}
        return {"alerts": await db.alerts.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)}

    @api_router.post("/alerts/{aid}/claim")
    async def claim(aid: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        a = await db.alerts.find_one({"alert_id": aid, "account_id": acct}, {"_id": 0})
        if not a:
            raise HTTPException(404, "Alert not found")
        if not a["claimable"]:
            raise HTTPException(409, "Only compliance exceptions are claimed")
        if a["claimed_by"]:
            raise HTTPException(409, f"Already claimed by {a.get('claimed_by_name')}")
        await db.alerts.update_one({"alert_id": aid}, {"$set": {"claimed_by": current_user.user_id, "claimed_by_name": current_user.name, "claimed_at": now_iso(), "acted": True}})
        for uid in a["recipients"]:
            if uid != current_user.user_id:
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": uid, "account_id": acct, "type": "alert_claimed", "tier": 4,
                                                   "title": f"{current_user.name} is handling: {a['title']}", "link": a.get("link"), "read": False, "created_at": now_iso()})
        return {**a, "claimed_by": current_user.user_id, "claimed_by_name": current_user.name}

    @api_router.get("/notify/noise-budget")
    async def noise(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        stats = {}
        async for a in db.alerts.find({"account_id": acct, "created_at": {"$gte": since}}, {"_id": 0, "alert_id": 1, "event": 1, "acted": 1, "tier": 1}):
            s = stats.setdefault(a["event"], {"event": a["event"], "label": EVENTS.get(a["event"], (0, a["event"]))[1], "tier": a["tier"], "sent": 0, "acted": 0})
            s["sent"] += 1
            read = a["acted"] or await db.notifications.count_documents({"alert_id": a["alert_id"], "read": True}) > 0
            s["acted"] += 1 if read else 0
        rows = sorted(stats.values(), key=lambda x: -x["sent"])
        for r in rows:
            r["actionable_pct"] = round(r["acted"] * 100 / r["sent"]) if r["sent"] else None
            r["suggestion"] = (f"Only {r['actionable_pct']}% acted on. Consider moving to tier {min(4, r['tier'] + 1)}."
                               if r["sent"] >= 5 and (r["actionable_pct"] or 0) < 50 and r["tier"] in (2, 3) else None)
        total, acted = sum(r["sent"] for r in rows), sum(r["acted"] for r in rows)
        return {"window_days": 30, "sent": total, "acted": acted, "actionable_pct": round(acted * 100 / total) if total else None, "target_pct": 80, "events": rows}

    # ---------- officer due diligence pack, s27(5)(a) to (f) ----------
    @api_router.get("/governance/officer-pack")
    async def officer_pack(current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ADMIN + ("billing_manager",):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "The officer pack is for officers and the safety manager."})
        acct = account_id_for(current_user)
        now = datetime.now(timezone.utc)
        since, today = (now - timedelta(days=30)).isoformat(), now.date().isoformat()
        signins = await db.signin_events.count_documents({"account_id": acct, "direction": "in", "occurred_at": {"$gte": since}})
        blocked = await db.signin_events.count_documents({"account_id": acct, "direction": "in", "gate_result": "blocked_recorded_present", "occurred_at": {"$gte": since}})
        overrides = await db.clearance_overrides.find({"account_id": acct, "created_at": {"$gte": since}}, {"_id": 0}).to_list(200)
        overdue = await db.capa_items.find({**_scope(acct), "status": {"$nin": ["closed", "verified", "cancelled"]}, "due_date": {"$lt": today, "$ne": None}}, {"_id": 0, "capa_id": 1, "title": 1, "due_date": 1}).to_list(200)
        closed = await db.capa_items.find({**_scope(acct), "status": {"$in": ["closed", "verified"]}, "closed_at": {"$gte": since}}, {"_id": 0, "created_at": 1, "closed_at": 1}).to_list(500)
        ages = [(datetime.fromisoformat(c["closed_at"][:19]) - datetime.fromisoformat(c["created_at"][:19])).days for c in closed if c.get("closed_at") and c.get("created_at")]
        incidents = await db.incident_workflow.count_documents({**_scope(acct), "created_at": {"$gte": since}})
        notifiable = await db.incident_workflow.count_documents({**_scope(acct), "created_at": {"$gte": since}, "notifiable": True})
        acks = await db.doc_acks.find({"account_id": acct, "lag_hours": {"$ne": None}, "at": {"$gte": since}}, {"_id": 0, "lag_hours": 1}).to_list(2000)
        samples = await db.verification_samples.find({"account_id": acct}, {"_id": 0}).sort("drawn_at", -1).to_list(12)
        nb = await noise(current_user)
        return {"period_days": 30, "generated_at": now_iso(),
                "elements": [
                    {"key": "a", "title": "Acquire and keep up to date WHS knowledge", "evidence": f"{len(samples)} verification samples on record, regulatory digest in the app"},
                    {"key": "b", "title": "Understand the operations and their hazards", "evidence": f"{signins} sign-ins across workplaces, {incidents} incidents in 30 days"},
                    {"key": "c", "title": "Appropriate resources and processes", "evidence": f"{len(overdue)} corrective actions overdue"},
                    {"key": "d", "title": "Receiving and responding to incident information", "evidence": f"{incidents} incidents, {notifiable} notifiable"},
                    {"key": "e", "title": "Processes for complying with duties", "evidence": f"{blocked} sign-ins blocked, {len(overrides)} overrides used"},
                    {"key": "f", "title": "Verify the provision and use of resources", "evidence": f"{sum(1 for s in samples if s.get('signed_at'))} of {len(samples)} samples reviewed and signed by an officer"}],
                "lead_indicators": {"block_rate_pct": round(blocked * 100 / signins) if signins else None, "override_rate_pct": round(len(overrides) * 100 / blocked) if blocked else None,
                                    "reack_lag_hours_avg": round(sum(a["lag_hours"] for a in acks) / len(acks), 1) if acks else None,
                                    "action_closeout_days_avg": round(sum(ages) / len(ages), 1) if ages else None, "alerts_actionable_pct": nb["actionable_pct"]},
                "overrides": [{"worker_name": o.get("worker_name"), "reason": o.get("reason"), "granted_by_name": o.get("granted_by_name"), "at": o.get("created_at")} for o in overrides],
                "overdue_actions": overdue[:20], "samples": samples}

    @api_router.post("/governance/sampling/draw")
    async def draw(current_user=Depends(get_current_user_dep)):
        admin(current_user)
        acct = account_id_for(current_user)
        month = datetime.now(timezone.utc).strftime("%Y-%m")
        if await db.verification_samples.find_one({"account_id": acct, "month": month}):
            raise HTTPException(409, "This month's sample has already been drawn")
        picks = []
        for kind, coll, idf, title, q in (("SWMS", "swms", "swms_id", "title", {"status": {"$nin": ["draft", "archived"]}}),
                                          ("Closed action", "capa_items", "capa_id", "title", {"status": {"$in": ["closed", "verified"]}}),
                                          ("Induction completion", "doc_acks", "ack_id", "doc_title", {"doc_type": "induction"})):
            rows = await db[coll].find({**_scope(acct), **q}, {"_id": 0, idf: 1, title: 1}).to_list(500)
            if rows:
                r = random.choice(rows)
                picks.append({"kind": kind, "record_id": r.get(idf), "title": r.get(title) or kind})
        doc = {"sample_id": f"smp_{uuid.uuid4().hex[:10]}", "account_id": acct, "month": month, "items": picks, "drawn_at": now_iso(), "drawn_by": current_user.name, "signed_at": None}
        await db.verification_samples.insert_one({**doc})
        return doc

    @api_router.post("/governance/sampling/{sid}/sign")
    async def sign(sid: str, body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "An officer reviews and signs the sample personally."})
        note = str(body.get("finding") or "").strip()
        if len(note) < 10:
            raise HTTPException(422, "Record what you checked and found, at least 10 characters")
        r = await db.verification_samples.update_one({"sample_id": sid, "account_id": account_id_for(current_user), "signed_at": None},
                                                     {"$set": {"signed_at": now_iso(), "signed_by": current_user.user_id, "signed_by_name": current_user.name, "finding": note[:1000]}})
        if not r.matched_count:
            raise HTTPException(409, "Sample not found or already signed")
        return await db.verification_samples.find_one({"sample_id": sid}, {"_id": 0})
