"""Policy groups, location overlay, notification routing and escalation (launch spec prompt 13)."""
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for, log_audit
from policy import caps_of, GROUPS, CAP_LABEL, GROUP_TO_ROLE, group_of, require_cap, has_cap, site_scope, account_users, assert_separation, now_iso

CHANNELS = ["in_app", "push", "sms", "email", "daily_digest", "weekly_digest"]
EVENTS = {
    "credential_expiry": {"label": "Credential expiring or expired", "legal": False, "tier_start": "worker", "interval_h": 24},
    "incident_reported": {"label": "Incident reported", "legal": False, "tier_start": "supervisor", "interval_h": 4},
    "notifiable_incident": {"label": "Notifiable incident", "legal": True, "tier_start": "site_manager", "interval_h": 4},
    "regulator_clock": {"label": "Regulator clock running", "legal": True, "tier_start": "safety_manager", "interval_h": 4},
    "missed_checkin": {"label": "Missed lone worker check-in", "legal": True, "tier_start": "supervisor", "interval_h": 0.5},
    "score_drop": {"label": "Compliance score fell more than ten points in seven days", "legal": False, "tier_start": "owner", "interval_h": 24},
    "action_overdue": {"label": "Corrective action overdue", "legal": False, "tier_start": "supervisor", "interval_h": 24},
}
_all = list(EVENTS)
DEFAULT_ROUTING = {
    "worker": {e: ["push", "sms"] for e in ("credential_expiry", "missed_checkin")},
    "supervisor": {e: ["in_app", "push", "daily_digest"] for e in _all if e != "score_drop"},
    "site_manager": {e: ["in_app", "email", "push", "daily_digest"] for e in _all if e != "score_drop"},
    "safety_manager": {**{e: ["in_app", "email", "daily_digest"] for e in _all}, "regulator_clock": ["in_app", "email", "sms"], "notifiable_incident": ["in_app", "email", "sms"]},
    "owner": {**{e: ["weekly_digest"] for e in _all}, "regulator_clock": ["weekly_digest", "sms"], "score_drop": ["weekly_digest", "sms"], "notifiable_incident": ["weekly_digest", "sms"]},
    "external": {},
}
TIERS = ["worker", "supervisor", "site_manager", "safety_manager", "owner"]


def register_policy_group_routes(api_router, *, db, get_current_user_dep):
    async def routing_for(acct):
        doc = await db.notification_policies.find_one({"account_id": acct}, {"_id": 0}) or {}
        return {g: {**DEFAULT_ROUTING.get(g, {}), **(doc.get("routing", {}).get(g) or {})} for g in GROUPS}

    async def escalation_for(acct):
        doc = await db.notification_policies.find_one({"account_id": acct}, {"_id": 0}) or {}
        return {e: (doc.get("escalation") or {}).get(e, m["interval_h"]) for e, m in EVENTS.items()}

    @api_router.get("/policy/me")
    async def me(current_user=Depends(get_current_user_dep)):
        g = group_of(current_user)
        return {"policy_group": g, "label": GROUPS[g]["label"], "caps": caps_of(current_user), "site_ids": site_scope(current_user),
                "can_edit": has_cap(current_user, "manage_records"), "access_expires_at": getattr(current_user, "access_expires_at", None)}

    @api_router.get("/policy/groups")
    async def groups(current_user=Depends(get_current_user_dep)):
        users = await account_users(db, current_user)
        ov = ((await db.policy_overrides.find_one({"account_id": account_id_for(current_user)}, {"_id": 0})) or {}).get("caps") or {}
        out = []
        for k, g in GROUPS.items():
            members = [{"user_id": u["user_id"], "name": u.get("name"), "email": u.get("email")} for u in users if group_of(type("U", (), u)) == k]
            caps = g["caps"] if k == "owner" else ov.get(k, g["caps"])
            out.append({"key": k, **g, "caps": caps, "default_caps": g["caps"], "customised": k in ov and k != "owner",
                        "permissions": [CAP_LABEL[c] for c in caps],
                        "not_allowed": [CAP_LABEL[c] for c in CAP_LABEL if c not in caps], "audience": members})
        return {"groups": out, "all_caps": CAP_LABEL, "can_edit": group_of(current_user) in ("owner", "safety_manager", "administrator"), "separation_of_duties": [
            "The person who completes a corrective action cannot approve it.",
            "The person who closes an incident cannot approve the closure.",
            "The scheduler who allocates a run cannot clear a fatigue breach.",
            "The notifier who drafts a regulator submission cannot submit it."],
            "one_person_business": len(users) <= 1}

    @api_router.put("/policy/groups/{key}")
    async def set_group_caps(key: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "safety_manager", "administrator"):
            raise HTTPException(403, "Only the owner or an admin can change policy group permissions.")
        if key not in GROUPS or key == "owner":
            raise HTTPException(400, "The owner group always keeps every permission.")
        acct = account_id_for(current_user)
        if body.get("reset"):
            await db.policy_overrides.update_one({"account_id": acct}, {"$unset": {f"caps.{key}": ""}}, upsert=True)
            caps = GROUPS[key]["caps"]
        else:
            caps = [c for c in (body.get("caps") or []) if c in CAP_LABEL]
            if key == "external" and "billing" in caps:
                raise HTTPException(400, "External people cannot get billing access.")
            await db.policy_overrides.update_one({"account_id": acct}, {"$set": {f"caps.{key}": caps, "updated_by": current_user.name, "updated_at": now_iso()}}, upsert=True)
        await log_audit(db, user=current_user, action="set_group_permissions", record_type="policy_group", record_id=key, request=request, detail={"caps": caps})
        return {"key": key, "caps": caps}

    @api_router.get("/policy/users")
    async def users(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        rows = await account_users(db, current_user)
        return {"users": [{"user_id": u["user_id"], "name": u.get("name"), "email": u.get("email"), "policy_group": group_of(type("U", (), u)),
                           "site_ids": u.get("site_ids") or [], "access_expires_at": u.get("access_expires_at"), "role_profiles": u.get("role_profiles") or []} for u in rows]}

    @api_router.get("/policy/my-profiles")
    async def my_profiles(current_user=Depends(get_current_user_dep)):
        u = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "role_profiles": 1})
        cur = group_of(current_user)
        keys = (u or {}).get("role_profiles") or [cur]
        return {"current": cur, "profiles": [{"key": k, "label": GROUPS[k]["label"].split(",")[0], "summary": GROUPS[k]["summary"]} for k in keys if k in GROUPS]}

    @api_router.post("/policy/switch-profile")
    async def switch_profile(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        g = body.get("policy_group")
        u = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "role_profiles": 1})
        if g not in ((u or {}).get("role_profiles") or []):
            raise HTTPException(403, "That profile has not been given to you")
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"policy_group": g, "role_variant": GROUP_TO_ROLE[g]}})
        await log_audit(db, user=current_user, action="switch_profile", record_type="user", record_id=current_user.user_id, request=request, detail={"group": g})
        return {"current": g}

    @api_router.put("/policy/users/{user_id}")
    async def set_user_group(user_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        target = await db.users.find_one({"user_id": user_id, "$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0})
        if not target:
            raise HTTPException(404, "Person not found")
        if user_id == acct:
            raise HTTPException(400, "The account owner always stays in the owner group")
        g = body.get("policy_group")
        if g not in GROUPS or g == "owner":
            raise HTTPException(400, "Choose one of the policy groups below owner")
        if group_of(current_user) != "owner" and GROUPS[g]["tier"] >= GROUPS[group_of(current_user)]["tier"]:
            raise HTTPException(403, "You can only place people in a group below your own")
        if g == "external" and not body.get("access_expires_at"):
            raise HTTPException(400, "External access needs an end date")
        extra = [x for x in (body.get("extra_groups") or []) if x in GROUPS and x not in ("owner", "external", g)]
        for x in extra:
            if group_of(current_user) != "owner" and GROUPS[x]["tier"] >= GROUPS[group_of(current_user)]["tier"]:
                raise HTTPException(403, "You can only give people profiles below your own")
        upd = {"policy_group": g, "role_variant": GROUP_TO_ROLE[g], "site_ids": body.get("site_ids") or [], "access_expires_at": body.get("access_expires_at"),
               "role_profiles": sorted({g, *extra}, key=lambda k: -GROUPS[k]["tier"]) if extra else []}
        await db.users.update_one({"user_id": user_id}, {"$set": upd})
        await log_audit(db, user=current_user, action="set_policy_group", record_type="user", record_id=user_id, request=request, detail={"group": g, "sites": upd["site_ids"]})
        return {"user_id": user_id, **upd}

    @api_router.get("/policy/routing")
    async def get_routing(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        return {"events": EVENTS, "channels": CHANNELS, "routing": await routing_for(acct), "escalation_hours": await escalation_for(acct), "tiers": TIERS}

    @api_router.put("/policy/routing")
    async def put_routing(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "Only an owner or safety manager can change notification routing.")
        routing = body.get("routing") or {}
        for g, evs in routing.items():
            for e, chans in evs.items():
                if EVENTS.get(e, {}).get("legal") and g in ("site_manager", "safety_manager", "owner") and not chans:
                    raise HTTPException(400, f"{EVENTS[e]['label']} is a legal obligation. {GROUPS[g]['label']} needs at least one channel.")
        esc = {e: float(v) for e, v in (body.get("escalation_hours") or {}).items() if e in EVENTS and float(v) > 0}
        await db.notification_policies.update_one({"account_id": account_id_for(current_user)},
                                                  {"$set": {"routing": routing, "escalation": esc, "updated_at": now_iso(), "updated_by": current_user.user_id}}, upsert=True)
        return await get_routing(current_user)

    @api_router.get("/policy/my-channels")
    async def my_channels(current_user=Depends(get_current_user_dep)):
        routing = (await routing_for(account_id_for(current_user)))[group_of(current_user)]
        u = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "channel_prefs": 1}) or {}
        prefs = u.get("channel_prefs") or {}
        return {"events": [{"key": e, **m, "channels": prefs.get(e, routing.get(e, []))} for e, m in EVENTS.items() if routing.get(e) or prefs.get(e)], "all_channels": CHANNELS}

    @api_router.put("/policy/my-channels")
    async def put_my_channels(body: dict, current_user=Depends(get_current_user_dep)):
        prefs = body.get("channels") or {}
        for e, chans in prefs.items():
            if EVENTS.get(e, {}).get("legal") and not chans:
                raise HTTPException(400, f"{EVENTS[e]['label']} is a legal obligation. Move it to another channel, but it cannot be switched off.")
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"channel_prefs": prefs}})
        return await my_channels(current_user)

    # ---------- alert routing, scoped to location, with escalation ----------
    async def recipients(acct, tier, site_id, event):
        routing = await routing_for(acct)
        users = await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "password_hash": 0}).to_list(500)
        out = []
        for u in users:
            g = group_of(type("U", (), u))
            if g != tier or not routing[g].get(event):
                continue
            if not GROUPS[g]["all_sites"] and site_id and site_id not in (u.get("site_ids") or []):
                continue
            out.append({"user_id": u["user_id"], "name": u.get("name"), "channels": (u.get("channel_prefs") or {}).get(event) or routing[g][event]})
        return out

    async def deliver(alert, tier):
        rs = await recipients(alert["account_id"], tier, alert.get("site_id"), alert["event_type"])
        for r in rs:
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": r["user_id"], "tone": "critical" if EVENTS[alert["event_type"]]["legal"] else "task",
                                               "tag": EVENTS[alert["event_type"]]["label"], "title": alert["title"], "body": f"Tier {TIERS.index(tier) + 1} of 5. Acknowledge to stop escalation.",
                                               "link": "/dashboard/policy-groups?tab=alerts", "alert_id": alert["alert_id"], "read": False, "created_at": now_iso()})
        routing = await routing_for(alert["account_id"])
        wants_sms = "sms" in str({g: (v or {}).get(alert["event_type"]) for g, v in routing.items()} if isinstance(routing, dict) else "")
        for r in rs if wants_sms else []:
            await db.sms_log.insert_one({"sms_id": f"sms_{uuid.uuid4().hex[:12]}", "account_id": alert["account_id"], "to_name": r["name"], "to_user_id": r["user_id"],
                                         "to_number": r.get("phone"), "body": f"SafeBase: {alert['title']}. Acknowledge in the app.", "event_type": alert["event_type"],
                                         "status": "not_sent", "reason": "SMS sending is not switched on for this account yet", "created_at": now_iso()})
        return rs

    @api_router.post("/alerts/raise")
    async def raise_alert(body: dict, current_user=Depends(get_current_user_dep)):
        e = body.get("event_type")
        if e not in EVENTS:
            raise HTTPException(400, "Unknown event type")
        acct = account_id_for(current_user)
        now = datetime.now(timezone.utc)
        alert = {"alert_id": f"alr_{uuid.uuid4().hex[:10]}", "account_id": acct, "event_type": e, "title": body.get("title") or EVENTS[e]["label"],
                 "site_id": body.get("site_id"), "record_id": body.get("record_id"), "tier": EVENTS[e]["tier_start"], "status": "open",
                 "created_at": now.isoformat(), "history": []}
        tier_i = TIERS.index(alert["tier"])
        rs = []
        while tier_i < len(TIERS):
            alert["tier"] = TIERS[tier_i]
            rs = await deliver(alert, alert["tier"])
            alert["history"].append({"tier": alert["tier"], "at": now_iso(), "recipients": [r["name"] for r in rs]})
            if rs:
                break
            tier_i += 1
        alert["next_escalation_at"] = (now + timedelta(hours=(await escalation_for(acct))[e])).isoformat()
        await db.routed_alerts.insert_one({**alert})
        alert.pop("_id", None)
        return {**alert, "recipients": rs}

    @api_router.post("/alerts/{alert_id}/ack")
    async def ack(alert_id: str, current_user=Depends(get_current_user_dep)):
        res = await db.routed_alerts.update_one({"alert_id": alert_id, "account_id": account_id_for(current_user), "status": "open"},
                                                {"$set": {"status": "acknowledged", "acknowledged_by": current_user.name, "acknowledged_at": now_iso()}})
        if not res.matched_count:
            raise HTTPException(404, "Open alert not found")
        return {"ok": True}

    @api_router.post("/alerts/escalate")
    async def escalate(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        esc = await escalation_for(acct)
        moved = 0
        for a in await db.routed_alerts.find({"account_id": acct, "status": "open", "next_escalation_at": {"$lte": now_iso()}}, {"_id": 0}).to_list(500):
            i = TIERS.index(a["tier"])
            if i + 1 >= len(TIERS):
                continue
            nxt = TIERS[i + 1]
            rs = await deliver(a, nxt)
            await db.routed_alerts.update_one({"alert_id": a["alert_id"]}, {"$set": {"tier": nxt, "next_escalation_at": (datetime.now(timezone.utc) + timedelta(hours=esc[a["event_type"]])).isoformat()},
                                                                         "$push": {"history": {"tier": nxt, "at": now_iso(), "recipients": [r["name"] for r in rs]}}})
            moved += 1
        return {"escalated": moved}

    @api_router.get("/alerts")
    async def list_alerts(current_user=Depends(get_current_user_dep)):
        q = {"account_id": account_id_for(current_user)}
        scope = site_scope(current_user)
        if scope is not None:
            q["$or"] = [{"site_id": {"$in": scope}}, {"site_id": None}]
        rows = await db.routed_alerts.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
        return {"alerts": rows, "events": EVENTS}

    # ---------- separation of duties ----------
    @api_router.post("/capa/{capa_id}/approve-closure")
    async def approve_capa(capa_id: str, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "approve")
        acct = account_id_for(current_user)
        c = await db.capa_items.find_one({"capa_id": capa_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Action not found")
        if c.get("status") != "closed":
            raise HTTPException(400, "Close the action before approving it")
        sod = await assert_separation(db, current_user, (c.get("closed_by") or {}).get("user_id"), "completed this action")
        upd = {"closure_approved_by": {"user_id": current_user.user_id, "name": current_user.name}, "closure_approved_at": now_iso(), "self_approved": sod["self_approved"]}
        await db.capa_items.update_one({"capa_id": capa_id}, {"$set": upd})
        await log_audit(db, user=current_user, action="approve_closure", record_type="capa", record_id=capa_id, request=request)
        return {**upd, "note": sod.get("note")}

    @api_router.post("/incident-workflow/{incident_id}/approve-closure")
    async def approve_incident(incident_id: str, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "approve")
        acct = account_id_for(current_user)
        w = await db.incident_workflow.find_one({"incident_id": incident_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
        if not w or w.get("stage") != "closed":
            raise HTTPException(400, "Close the incident before approving the closure")
        sod = await assert_separation(db, current_user, (w.get("close_out") or {}).get("closed_by_user_id"), "closed this incident")
        upd = {"closure_approved_by": {"user_id": current_user.user_id, "name": current_user.name}, "closure_approved_at": now_iso(), "self_approved": sod["self_approved"]}
        await db.incident_workflow.update_one({"incident_id": incident_id}, {"$set": upd})
        await log_audit(db, user=current_user, action="approve_closure", record_type="incident", record_id=incident_id, request=request)
        return {**upd, "note": sod.get("note")}

    @api_router.post("/transport/fatigue-logs/{log_id}/clear-breach")
    async def clear_breach(log_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "approve")
        acct = account_id_for(current_user)
        log = await db.fatigue_logs.find_one({"$or": [{"id": log_id}, {"log_id": log_id}], "account_id": acct}, {"_id": 0})
        if not log:
            raise HTTPException(404, "Fatigue record not found")
        if not (body.get("reason") or "").strip():
            raise HTTPException(400, "Say why the breach is cleared")
        sod = await assert_separation(db, current_user, log.get("scheduled_by") or log.get("created_by_user_id"), "allocated this run")
        upd = {"breach_cleared_by": {"user_id": current_user.user_id, "name": current_user.name}, "breach_cleared_at": now_iso(),
               "breach_clear_reason": body["reason"].strip(), "self_approved": sod["self_approved"]}
        await db.fatigue_logs.update_one({"$or": [{"id": log_id}, {"log_id": log_id}], "account_id": acct}, {"$set": upd})
        await log_audit(db, user=current_user, action="clear_fatigue_breach", record_type="fatigue_log", record_id=log_id, request=request)
        return upd

    @api_router.get("/separation-check")
    async def separation_check(current_user=Depends(get_current_user_dep)):
        return {"one_person_business": len(await account_users(db, current_user)) <= 1}
