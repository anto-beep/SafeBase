"""Trial lifecycle: handover view, owner access extensions, export, and the day 7 / 48 hour / 24 hour / cutoff notices."""
import io
import json
import uuid
import zipfile
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from data_isolation import account_id_for
from entitlements import _dt, resolve_state
from policy import group_of

EXPORT_COLLECTIONS = ["workers", "sites", "licences", "incident_workflow", "capa_items", "compliance_docs", "risks", "risk_reviews", "safety_inspections", "assets", "injury_cases"]
STRIP = {"password_hash", "mfa_secret", "mfa_backup_codes", "session_token", "token", "api_key"}
MILESTONES = [("day7", timedelta(days=7), ("owner",), "Your SafeBase trial is half way", "Seven days left. Check what you have set up, who is using it and how to export your records."),
              ("h48", timedelta(hours=-48), ("owner", "administrator", "safety_manager", "site_manager"), "48 hours left in your SafeBase trial",
               "Open the handover list, check who still needs access and name a fallback contact for urgent reporting."),
              ("h24", timedelta(hours=-24), None, "24 hours left in the SafeBase trial", "After the cutoff SafeBase becomes read only. Sync any drafts on your phone now and use your workplace escalation procedure for urgent reports."),
              ("cutoff", timedelta(0), None, "SafeBase is now read only", "The trial has ended. Records stay visible and exportable. Nothing has been deleted.")]


async def handover_items(db, acct):
    q = {"$or": [{"account_id": acct}, {"user_id": acct}], "deleted_at": None}
    now = datetime.now(timezone.utc)
    items = []
    async for d in db.incident_workflow.find({**q, "stage": {"$ne": "closed"}}, {"_id": 0, "incident_id": 1, "reference": 1, "title": 1, "stage": 1, "investigator": 1, "site": 1, "created_at": 1}):
        items.append({"type": "Open incident", "id": d.get("reference") or d["incident_id"], "title": d.get("title"), "status": d.get("stage"), "location": d.get("site"),
                      "responsible": (d.get("investigator") or {}).get("display_name"), "due": None, "link": f"/dashboard/incidents/{d['incident_id']}"})
    async for d in db.capa_items.find({**q, "status": {"$nin": ["closed", "verified"]}}, {"_id": 0}):
        due = d.get("due_date")
        items.append({"type": "Corrective action", "id": d.get("reference") or d.get("capa_id"), "title": d.get("title") or d.get("description"), "status": "Overdue" if due and due < now.date().isoformat() else d.get("status"),
                      "location": d.get("site"), "responsible": (d.get("owner") or {}).get("display_name") if isinstance(d.get("owner"), dict) else d.get("owner"), "due": due, "link": "/dashboard/actions"})
    soon = (now + timedelta(days=30)).date().isoformat()
    async for d in db.licences.find({**q, "expiry_date": {"$lte": soon}}, {"_id": 0}):
        items.append({"type": "Expiring credential", "id": d.get("licence_id"), "title": f"{d.get('licence_type') or 'Licence'} for {d.get('worker_name') or 'a worker'}", "status": "Expires",
                      "location": None, "responsible": d.get("worker_name"), "due": d.get("expiry_date"), "link": "/dashboard/licences"})
    for i in items:
        i["unassigned"] = not i.get("responsible")
    return items


async def run_trial_notices(db):
    """Idempotent: each milestone is sent once per organisation, trial and recipient."""
    now = datetime.now(timezone.utc)
    sent = 0
    async for o in db.users.find({"subscription_status": "trial", "trial_ends_at": {"$ne": None}, "account_id": {"$in": [None]}}, {"_id": 0, "password_hash": 0}):
        ends = _dt(o["trial_ends_at"])
        started = _dt(o.get("trial_started_at")) or ends - timedelta(days=14)
        for key, delta, groups, title, body in MILESTONES:
            at = started + delta if key == "day7" else ends + delta
            if now < at or now - at > timedelta(days=2):
                continue
            members = [o] + [u async for u in db.users.find({"account_id": o["user_id"]}, {"_id": 0, "user_id": 1, "policy_group": 1, "role_variant": 1})]
            for m in members:
                g = m.get("policy_group") or ("owner" if m["user_id"] == o["user_id"] else "worker")
                if groups and g not in groups:
                    continue
                k = {"account_id": o["user_id"], "trial_ends_at": o["trial_ends_at"], "milestone": key, "user_id": m["user_id"]}
                if await db.trial_notices.find_one(k):
                    continue
                await db.trial_notices.insert_one({**k, "sent_at": now.isoformat()})
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": m["user_id"], "tone": "warning", "tag": "Trial", "type": f"trial_{key}",
                                                   "title": title, "body": body, "link": "/dashboard/settings?tab=billing", "read": False, "created_at": now.isoformat()})
                sent += 1
    return sent


def register_trial_routes(api_router: APIRouter, *, db, get_current_user_dep):
    @api_router.get("/trial/handover")
    async def handover(current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator", "safety_manager", "site_manager"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "The handover list is for owners, administrators and managers"})
        acct = account_id_for(current_user)
        owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "password_hash": 0}) or {}
        return {"state": resolve_state(owner), "items": await handover_items(db, acct), "fallback_reporting_route": owner.get("fallback_reporting_route")}

    @api_router.put("/trial/fallback-route")
    async def set_fallback(body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner or an administrator can set this"})
        route = {"label": (body.get("label") or "").strip()[:300], "contact": (body.get("contact") or "").strip()[:200]}
        if not route["label"] or not route["contact"]:
            raise HTTPException(422, "Describe the reporting route and name the role contact")
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": {"fallback_reporting_route": route}})
        return route

    @api_router.post("/trial/extend-access")
    async def extend_access(body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) != "owner":
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner can extend access"})
        acct = account_id_for(current_user)
        uid = body.get("user_id")
        if not await db.users.find_one({"user_id": uid, "account_id": acct}):
            raise HTTPException(404, "Not found")
        op = "$addToSet" if body.get("extend", True) else "$pull"
        await db.users.update_one({"user_id": acct}, {op: {"extended_access": uid}, "$inc": {"access_revision": 1}})
        return {"ok": True}

    @api_router.post("/exports")
    async def export_records(current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in ("owner", "administrator"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner or an administrator can export the whole business"})
        acct = account_id_for(current_user)
        q = {"$or": [{"account_id": acct}, {"user_id": acct}]}
        buf = io.BytesIO()
        manifest = {"organisation": acct, "exported_at": datetime.now(timezone.utc).isoformat(), "exported_by": current_user.name, "collections": {}}
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for c in EXPORT_COLLECTIONS:
                rows = [{k: v for k, v in r.items() if k not in STRIP} for r in await db[c].find(q, {"_id": 0}).to_list(20000)]
                manifest["collections"][c] = len(rows)
                z.writestr(f"{c}.json", json.dumps(rows, default=str, indent=1))
            z.writestr("manifest.json", json.dumps(manifest, indent=1))
        await db.audit_logs.insert_one({"account_id": acct, "user_id": current_user.user_id, "action": "export", "record_type": "organisation", "at": manifest["exported_at"], "detail": manifest["collections"]})
        buf.seek(0)
        return StreamingResponse(buf, media_type="application/zip", headers={"Content-Disposition": 'attachment; filename="safebase-export.zip"', "Cache-Control": "no-store"})
