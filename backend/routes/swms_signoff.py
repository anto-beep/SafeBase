"""SWMS re-sign rounds: material change -> notify every signer -> electronic signature (typed name, tick, drawn) -> tracker -> reminders every 24 hours."""
import hashlib
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for
from policy import group_of, now_iso

logger = logging.getLogger(__name__)
MANAGERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")
STATEMENT = "I have read and understood this SWMS, including the changes, and I will follow it. I agree this is my electronic signature."


def scope(acct):
    return {"$or": [{"account_id": acct}, {"user_id": acct}]}


def content_hash(s):
    keep = {k: s.get(k) for k in ("rows", "hrcw_codes", "ppe", "training", "plant", "work_activity", "version")}
    return hashlib.sha256(json.dumps(keep, sort_keys=True, default=str).encode()).hexdigest()


async def expected_signers(db, acct, s):
    """Everyone on the SWMS roster, anyone who signed before, and workers assigned to its site."""
    out = {}
    for w in s.get("workers") or []:
        key = w.get("worker_id") or f"name:{(w.get('name') or '').strip().lower()}"
        out[key] = {"worker_id": w.get("worker_id"), "name": w.get("name") or "Worker", "user_id": None}
    for x in s.get("signatures") or []:
        key = x.get("worker_id") or x.get("user_id")
        if key:
            out.setdefault(key, {"worker_id": x.get("worker_id"), "name": x.get("name"), "user_id": x.get("user_id")})
    if s.get("site_id"):
        async for w in db.workers.find({**scope(acct), "deleted_at": None, "site_ids": s["site_id"]}, {"_id": 0, "worker_id": 1, "name": 1, "linked_user_id": 1}):
            out.setdefault(w["worker_id"], {"worker_id": w["worker_id"], "name": w.get("name"), "user_id": w.get("linked_user_id")})
    rows = []
    for key, r in out.items():
        w = None
        if r.get("worker_id"):
            w = await db.workers.find_one({"worker_id": r["worker_id"]}, {"_id": 0})
        elif key.startswith("name:"):
            w = await db.workers.find_one({**scope(acct), "name": {"$regex": f"^{key[5:]}$", "$options": "i"}, "deleted_at": None}, {"_id": 0})
        uid = r.get("user_id") or (w or {}).get("linked_user_id")
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "email": 1}) if uid else None
        rows.append({"key": (w or {}).get("worker_id") or key, "worker_id": (w or {}).get("worker_id") or r.get("worker_id"), "user_id": uid, "name": (w or {}).get("name") or r["name"],
                     "email": (u or {}).get("email") or (w or {}).get("email")})
    return rows


async def notify_signer(db, acct, s, r, title, body):
    from routes.email_util import send_email
    link = f"/dashboard/swms-sign/{s['swms_id']}"
    if r.get("user_id"):
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": r["user_id"], "account_id": acct, "type": "swms_resign", "tone": "critical",
                                           "title": title, "body": body, "link": link, "swms_id": s["swms_id"], "read": False, "created_at": now_iso()})
    if r.get("email"):
        try:
            await send_email(to=r["email"], subject=f"SafeBase: {title}", account_id=acct, kind="swms_resign",
                             html=f"<p>Hi {r['name']},</p><p>{title}.</p><p>{body}</p><p>Open SafeBase and go to My Work to read the change and sign.</p>")
        except Exception as exc:  # noqa: BLE001
            logger.warning("[swms] email failed: %s", exc)
    await db.swms_reminders.insert_one({"account_id": acct, "swms_id": s["swms_id"], "version": (s.get("signoff") or {}).get("version"), "key": r["key"], "name": r["name"],
                                        "channels": [c for c, ok in (("in_app", r.get("user_id")), ("email", r.get("email"))) if ok], "at": now_iso()})


async def has_signed(db, s, r, ver):
    ids = [x for x in (r.get("user_id"), r.get("worker_id"), r.get("key")) if x]
    return await db.swms_esigns.find_one({"swms_id": s["swms_id"], "version": ver, "$or": [{"user_id": {"$in": ids}}, {"worker_id": {"$in": ids}}]}, {"_id": 0})


async def open_round(db, acct, s, *, classification, summary, by_name):
    """Material: everyone re-signs this version. Minor: in-app note only."""
    from routes.site_ops import end_of_shift
    now = datetime.now(timezone.utc)
    ver = int(s.get("version") or 1)
    if (s.get("signoff") or {}).get("version") == ver and classification == "material":
        ver += 1
        await db.swms.update_one({"swms_id": s["swms_id"]}, {"$set": {"version": ver}, "$push": {"revisions": {"version": ver, "at": now.isoformat(), "by": by_name, "nature": summary or "Material change"}}})
        s = {**s, "version": ver}
    site = await db.sites.find_one({"site_id": s.get("site_id")}, {"_id": 0}) if s.get("site_id") else None
    grace = end_of_shift(site, now) if classification == "material" else None
    signers = await expected_signers(db, acct, s)
    title = s.get("title") or s.get("work_activity") or s.get("reference") or "SWMS"
    if classification == "material":
        round_ = {"version": ver, "classification": "material", "summary": summary, "opened_at": now.isoformat(), "opened_by": by_name, "grace_until": grace,
                  "next_reminder_at": (now + timedelta(hours=24)).isoformat(), "supervisor_alerted": False, "expected": len(signers)}
        await db.swms.update_one({"swms_id": s["swms_id"]}, {"$set": {"signoff": round_, "status": "awaiting_signatures", "updated_at": now.isoformat()},
                                                             "$push": {"audit_log": {"at": now.isoformat(), "user_name": by_name, "event": "resign_requested", "detail": f"Version {ver}: {summary}"}}})
        if not await db.doc_versions.find_one({"account_id": acct, "doc_type": "swms", "doc_id": s["swms_id"], "version": ver}):
            await db.doc_versions.insert_one({"account_id": acct, "doc_type": "swms", "doc_id": s["swms_id"], "doc_title": title, "version": ver, "classification": "material",
                                              "published_at": now.isoformat(), "published_by": by_name, "grace_until": grace})
        s = {**s, "signoff": round_}
        for r in signers:
            await notify_signer(db, acct, s, r, f"Sign the changed SWMS: {title} (version {ver})", f"What changed: {summary or 'see the SWMS'}. Sign before the end of your shift.")
        return {"version": ver, "classification": "material", "notified": len(signers), "grace_until": grace}
    for r in signers:
        if r.get("user_id"):
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": r["user_id"], "account_id": acct, "type": "minor_change", "tier": 4,
                                               "title": f"{title} updated (minor, no new signature needed)", "body": summary, "read": False, "created_at": now.isoformat()})
    return {"version": ver, "classification": "minor", "notified": len(signers)}


async def swms_sweep(db):
    """Reminders every 24 hours to anyone unsigned; one alert to supervisors once the end-of-shift grace passes."""
    now = datetime.now(timezone.utc)
    async for s in db.swms.find({"signoff.classification": "material", "deleted_at": None, "status": {"$nin": ["archived"]}}, {"_id": 0}):
        so = s["signoff"]
        acct = s.get("account_id") or s.get("user_id")
        acct = (await db.users.find_one({"user_id": acct}, {"_id": 0, "account_id": 1}) or {}).get("account_id") or acct
        due_rem = so.get("next_reminder_at") and so["next_reminder_at"] <= now.isoformat()
        due_sup = so.get("grace_until") and so["grace_until"] <= now.isoformat() and not so.get("supervisor_alerted")
        if not (due_rem or due_sup):
            continue
        unsigned = [r for r in await expected_signers(db, acct, s) if not await has_signed(db, s, r, so["version"])]
        title = s.get("title") or s.get("work_activity") or s.get("reference") or "SWMS"
        if due_rem:
            for r in unsigned:
                await notify_signer(db, acct, s, r, f"Reminder: sign the changed SWMS: {title} (version {so['version']})", f"What changed: {so.get('summary') or 'see the SWMS'}.")
            await db.swms.update_one({"swms_id": s["swms_id"]}, {"$set": {"signoff.next_reminder_at": (now + timedelta(hours=24)).isoformat() if unsigned else None}})
        if due_sup:
            await db.swms.update_one({"swms_id": s["swms_id"]}, {"$set": {"signoff.supervisor_alerted": True}})
            if unsigned:
                from routes.oversight import emit
                await emit(db, acct, "material_change", f"{len(unsigned)} still to sign {title} version {so['version']}", ", ".join(r["name"] for r in unsigned[:8]),
                           "/dashboard/site-ops?tab=signoff", site_id=s.get("site_id"), roles=["site_supervisor"], recipients=[])


def register_swms_signoff_routes(api_router, *, db, get_current_user_dep):
    def mgr(user):
        if group_of(user) not in MANAGERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "This is for supervisors and managers."})

    async def account_ids(acct):
        return [acct] + [u["user_id"] async for u in db.users.find({"account_id": acct}, {"_id": 0, "user_id": 1})]

    async def swms_of(acct, sid):
        s = await db.swms.find_one({"swms_id": sid, "deleted_at": None, "$or": [{"account_id": acct}, {"user_id": {"$in": await account_ids(acct)}}]}, {"_id": 0})
        if not s:
            raise HTTPException(404, "SWMS not found")
        return s

    async def me_as_signer(user, s):
        acct = account_id_for(user)
        w = await db.workers.find_one({"linked_user_id": user.user_id, "deleted_at": None}, {"_id": 0}) or \
            await db.workers.find_one({**scope(acct), "email": user.email, "deleted_at": None}, {"_id": 0})
        for r in await expected_signers(db, acct, s):
            if r.get("user_id") == user.user_id or (w and r.get("worker_id") == w["worker_id"]):
                return {**r, "user_id": user.user_id}, w
        return None, w

    async def tracker(acct, s):
        so = s.get("signoff") or {}
        ver = so.get("version") or s.get("version") or 1
        rows = []
        for r in await expected_signers(db, acct, s):
            sig = await has_signed(db, s, r, ver)
            older = await db.swms_esigns.find_one({"swms_id": s["swms_id"], "version": {"$lt": ver}, "$or": [{"user_id": r.get("user_id") or "-"}, {"worker_id": r.get("worker_id") or "-"}]},
                                                  {"_id": 0, "version": 1}, sort=[("version", -1)])
            legacy = next((w for w in s.get("workers") or [] if w.get("signed") and (w.get("worker_id") == r.get("worker_id") or w.get("name") == r["name"])), None)
            rems = await db.swms_reminders.find({"swms_id": s["swms_id"], "version": so.get("version"), "key": r["key"]}, {"_id": 0, "at": 1}).sort("at", -1).to_list(50)
            rows.append({"key": r["key"], "name": r["name"], "worker_id": r.get("worker_id"), "has_login": bool(r.get("user_id")), "has_email": bool(r.get("email")),
                         "status": "signed" if sig or (not so and legacy) else "previous_version" if older or (so and legacy) else "unsigned",
                         "signed_at": (sig or {}).get("at") or (legacy or {}).get("signed_at") if (sig or (not so and legacy)) else None,
                         "method": (sig or {}).get("method") or ((legacy or {}).get("signed_via") if not so and legacy else None),
                         "previous_version": (older or {}).get("version"), "esign_id": (sig or {}).get("esign_id"), "reminders": len(rems), "last_reminded_at": rems[0]["at"] if rems else None})
        rows.sort(key=lambda x: (x["status"] == "signed", x["name"] or ""))
        signed = sum(r["status"] == "signed" for r in rows)
        return {"swms_id": s["swms_id"], "title": s.get("title") or s.get("work_activity"), "reference": s.get("reference"), "version": ver, "round": so or None,
                "signed": signed, "total": len(rows), "outstanding": len(rows) - signed, "rows": rows,
                "overdue": bool(so.get("grace_until") and so["grace_until"] < now_iso() and signed < len(rows))}

    @api_router.get("/swms-signoff/list")
    async def signoff_list(current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        out = []
        async for s in db.swms.find({"deleted_at": None, "status": {"$nin": ["archived", "draft"]}, "$or": [{"account_id": acct}, {"user_id": {"$in": await account_ids(acct)}}]}, {"_id": 0}).limit(200):
            t = await tracker(acct, s)
            out.append({k: t[k] for k in ("swms_id", "title", "reference", "version", "signed", "total", "outstanding", "overdue")})
        out.sort(key=lambda x: (-x["outstanding"], x["title"] or ""))
        return out

    @api_router.get("/swms/{swms_id}/signoff")
    async def get_tracker(swms_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        return await tracker(acct, await swms_of(acct, swms_id))

    @api_router.post("/swms/{swms_id}/request-resign")
    async def request_resign(swms_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        if body.get("classification") not in ("material", "minor"):
            raise HTTPException(422, {"error": "CLASSIFICATION_REQUIRED", "message": "Choose material or minor. A publish cannot proceed without it."})
        summary = str(body.get("summary") or "").strip()[:500]
        if body["classification"] == "material" and not summary:
            raise HTTPException(422, "Say what changed so workers know what they are signing")
        acct = account_id_for(current_user)
        s = await swms_of(acct, swms_id)
        res = await open_round(db, acct, s, classification=body["classification"], summary=summary, by_name=current_user.name)
        return {**res, "tracker": await tracker(acct, await swms_of(acct, swms_id))}

    @api_router.post("/swms/{swms_id}/remind-unsigned")
    async def remind_unsigned(swms_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await swms_of(acct, swms_id)
        ver = (s.get("signoff") or {}).get("version") or s.get("version") or 1
        title = s.get("title") or s.get("work_activity") or "SWMS"
        n = 0
        for r in await expected_signers(db, acct, s):
            if not await has_signed(db, s, r, ver):
                await notify_signer(db, acct, s, r, f"Reminder from {current_user.name}: sign {title} (version {ver})", (s.get("signoff") or {}).get("summary") or "Read it and sign in SafeBase.")
                n += 1
        return {"reminded": n}

    @api_router.get("/swms-sign/mine")
    async def my_pending(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        out = []
        async for s in db.swms.find({"deleted_at": None, "status": {"$nin": ["archived", "draft"]}, "$or": [{"account_id": acct}, {"user_id": {"$in": await account_ids(acct)}}]}, {"_id": 0}).limit(300):
            me, _ = await me_as_signer(current_user, s)
            if not me:
                continue
            ver = (s.get("signoff") or {}).get("version") or s.get("version") or 1
            done = await has_signed(db, s, me, ver) or (not s.get("signoff") and any(w.get("signed") and (w.get("worker_id") == me.get("worker_id")) for w in s.get("workers") or []))
            out.append({"swms_id": s["swms_id"], "title": s.get("title") or s.get("work_activity"), "reference": s.get("reference"), "version": ver, "signed": bool(done),
                        "changed": bool(s.get("signoff")), "summary": (s.get("signoff") or {}).get("summary"), "grace_until": (s.get("signoff") or {}).get("grace_until")})
        out.sort(key=lambda x: x["signed"])
        return out

    @api_router.get("/swms-sign/{swms_id}")
    async def view_for_signing(swms_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        s = await swms_of(acct, swms_id)
        me, _ = await me_as_signer(current_user, s)
        if not me and group_of(current_user) == "worker":
            raise HTTPException(403, {"error": "NOT_A_SIGNER", "message": "You are not on this SWMS. Ask your supervisor to add you."})
        ver = (s.get("signoff") or {}).get("version") or s.get("version") or 1
        mine = await has_signed(db, s, me, ver) if me else None
        return {"swms_id": swms_id, "title": s.get("title") or s.get("work_activity"), "reference": s.get("reference"), "version": ver, "company": s.get("company_name"),
                "site": s.get("site_location"), "work_activity": s.get("work_activity"), "change": s.get("signoff"), "ppe": s.get("ppe") or [],
                "rows": [{"step": r.get("step") or r.get("task") or r.get("activity"), "hazards": r.get("hazards"), "controls": r.get("controls"), "risk": r.get("risk_before") or r.get("risk")}
                         for r in s.get("rows") or []],
                "statement": STATEMENT, "expected_name": (me or {}).get("name") or current_user.name, "signed": bool(mine), "signed_at": (mine or {}).get("at")}

    @api_router.post("/swms-sign/{swms_id}")
    async def esign(swms_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        s = await swms_of(acct, swms_id)
        me, w = await me_as_signer(current_user, s)
        if not me:
            raise HTTPException(403, {"error": "NOT_A_SIGNER", "message": "You are not on this SWMS. Ask your supervisor to add you."})
        typed = " ".join(str(body.get("typed_name") or "").split())
        if not body.get("confirm"):
            raise HTTPException(422, "Tick the box to confirm you have read and understood it")
        if len(typed) < 3 or typed.lower() != " ".join(str(me["name"] or "").split()).lower():
            raise HTTPException(422, f"Type your full name exactly as {me['name']}")
        draw = body.get("signature_svg") or {}
        paths = [p for p in draw.get("paths") or [] if isinstance(p, str) and p.startswith("M")]
        if not paths or sum(len(p) for p in paths) < 20:
            raise HTTPException(422, "Draw your signature with your finger or mouse")
        if sum(len(p) for p in paths) > 60000:
            raise HTTPException(422, "Signature is too large. Clear it and sign again")
        ver = (s.get("signoff") or {}).get("version") or s.get("version") or 1
        if await has_signed(db, s, me, ver):
            return {"ok": True, "already": True, "version": ver}
        now = now_iso()
        rec = {"esign_id": f"esg_{uuid.uuid4().hex[:10]}", "account_id": acct, "swms_id": swms_id, "version": ver, "user_id": current_user.user_id, "worker_id": (w or {}).get("worker_id"),
               "name": me["name"], "typed_name": typed, "statement": STATEMENT, "signature_svg": {"paths": paths, "width": draw.get("width"), "height": draw.get("height")},
               "method": "typed_name_tick_and_drawn", "content_hash": content_hash(s), "ip": request.client.host if request.client else None,
               "user_agent": request.headers.get("user-agent", "")[:200], "client": str(body.get("client") or "web")[:10], "at": now}
        await db.swms_esigns.insert_one({**rec})
        workers = s.get("workers") or []
        hit = next((x for x in workers if (w and x.get("worker_id") == w["worker_id"]) or x.get("name", "").lower() == me["name"].lower()), None)
        if hit:
            hit.update({"signed": True, "signed_at": now, "signed_via": "electronic", "signature_data": typed, "worker_id": hit.get("worker_id") or (w or {}).get("worker_id")})
        else:
            workers.append({"worker_id": (w or {}).get("worker_id"), "name": me["name"], "signed": True, "signed_at": now, "signed_via": "electronic", "signature_data": typed})
        await db.swms.update_one({"swms_id": swms_id}, {"$set": {"workers": workers, "updated_at": now},
                                                        "$push": {"signatures": {"user_id": current_user.user_id, "worker_id": (w or {}).get("worker_id"), "name": me["name"], "version": ver, "at": now},
                                                                  "audit_log": {"at": now, "user_id": current_user.user_id, "user_name": current_user.name, "event": "signed",
                                                                                "detail": f"Electronic signature, version {ver}"}}})
        if not await db.doc_acks.find_one({"account_id": acct, "user_id": current_user.user_id, "doc_type": "swms", "doc_id": swms_id, "version": ver}):
            await db.doc_acks.insert_one({"ack_id": f"ack_{uuid.uuid4().hex[:10]}", "account_id": acct, "user_id": current_user.user_id, "name": current_user.name, "doc_type": "swms",
                                          "doc_id": swms_id, "doc_title": s.get("title"), "version": ver, "at": now, "via": "esign"})
        t = await tracker(acct, await swms_of(acct, swms_id))
        if t["outstanding"] == 0:
            await db.swms.update_one({"swms_id": swms_id}, {"$set": {"status": "signed", "signoff.next_reminder_at": None}})
        rec.pop("_id", None)
        return {"ok": True, "version": ver, "signed_at": now, "receipt": {k: rec[k] for k in ("esign_id", "name", "typed_name", "version", "content_hash", "at")}}

    @api_router.get("/swms/{swms_id}/esigns/{esign_id}")
    async def get_esign(swms_id: str, esign_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        e = await db.swms_esigns.find_one({"esign_id": esign_id, "swms_id": swms_id, "account_id": acct}, {"_id": 0})
        if not e or (group_of(current_user) not in MANAGERS and e["user_id"] != current_user.user_id):
            raise HTTPException(404, "Signature not found")
        return e
