import re
"""Assets: plant, vehicles and equipment with pre-start checks, defects and a do-not-operate lockout
that only a named person can clear."""
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for, role_tier

TYPES = ["Vehicle", "Trailer", "Mobile plant", "Fixed plant", "Lifting equipment", "Electrical equipment", "Pressure equipment", "Tool", "Other"]
CARE_TYPES = ["Patient lifter or hoist", "Standing or sit-to-stand lifter", "Slide sheet or transfer board", "Hospital or care bed", "Pressure care mattress",
              "Wheelchair", "Shower or commode chair", "Walking frame or mobility aid", "Bath or shower trolley", "Bed or chair sensor alarm", "Nurse call system",
              "Oxygen concentrator or cylinder", "Suction unit", "Defibrillator (AED)", "Vital signs monitor", "Blood glucose meter", "Infusion or feeding pump",
              "Medication trolley or locked cabinet", "Scales (chair or bed)", "Sterilising or autoclave equipment", "Clinical waste or sharps container",
              "Commercial kitchen equipment", "Laundry equipment", "Client transport vehicle", "Wheelchair-accessible vehicle", "Electrical equipment", "Other"]
INDUSTRY_TYPES = {"healthcare": CARE_TYPES, "agedcare": CARE_TYPES, "aged_care": CARE_TYPES, "ndis": CARE_TYPES, "allied": CARE_TYPES}


def register_asset_routes(api_router, *, db, get_current_user_dep):
    def sc(u):
        a = account_id_for(u)
        return {"$or": [{"account_id": a}, {"user_id": a}]}

    async def get(aid, u):
        d = await db.assets.find_one({**sc(u), "asset_id": aid}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Asset not found")
        return d

    async def run_asset_service(acct=None):
        """Remind 14 days before a service is due; tag Do Not Operate once it is overdue. Safe to run repeatedly."""
        from routes.email_util import send_email
        today = datetime.now(timezone.utc).date()
        q = {"next_service_date": {"$nin": [None, ""]}}
        if acct:
            q["$or"] = [{"account_id": acct}, {"user_id": acct}]
        out = {"reminded": 0, "locked": 0}
        async for a in db.assets.find(q, {"_id": 0}):
            try:
                due = date.fromisoformat(a["next_service_date"][:10])
            except ValueError:
                continue
            owner = a.get("account_id") or a.get("user_id")
            now = datetime.now(timezone.utc).isoformat()
            label = f"{a['name']} ({a.get('asset_number', '')})"
            due_txt = due.strftime("%d/%m/%Y")
            if due < today and a.get("service_locked_for") != a["next_service_date"]:
                reason = f"Service overdue since {due_txt}"
                d = {"defect_id": f"def_{uuid.uuid4().hex[:8]}", "description": reason, "severity": "major", "reported_by": "SafeBase service check",
                     "reported_at": now, "status": "open", "locks": True, "kind": "service"}
                await db.assets.update_one({"asset_id": a["asset_id"]}, {"$push": {"defects": d}, "$set": {"locked": True, "status": "do_not_operate", "locked_at": now,
                                           "locked_reason": reason, "lock_kind": "service", "service_locked_for": a["next_service_date"], "updated_at": now}})
                title, body, tone = f"DO NOT OPERATE: {label}", f"{reason}. Service it and record the new service date to clear the tag.", "critical"
                out["locked"] += 1
            elif today <= due <= today + timedelta(days=14) and a.get("service_reminded_for") != a["next_service_date"]:
                await db.assets.update_one({"asset_id": a["asset_id"]}, {"$set": {"service_reminded_for": a["next_service_date"]}})
                title, body, tone = f"Service due: {label}", f"Service is due on {due_txt}. If it is not serviced by then it will be tagged Do Not Operate.", "task"
                out["reminded"] += 1
            else:
                continue
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": owner, "tone": tone, "tag": "Asset service",
                                               "title": title, "body": body, "link": "/dashboard/assets", "read": False, "created_at": now})
            u = await db.users.find_one({"user_id": owner}, {"_id": 0, "email": 1})
            if u and u.get("email"):
                try:
                    await send_email(to=u["email"], subject=title, html=f"<p>{body}</p>", account_id=owner, kind="asset_service")
                except Exception:
                    pass
        return out

    api_router.run_asset_service = run_asset_service

    @api_router.post("/assets/service-check")
    async def service_check(current_user=Depends(get_current_user_dep)):
        return await run_asset_service(account_id_for(current_user))

    @api_router.get("/assets")
    async def list_assets(current_user=Depends(get_current_user_dep)):
        rows = await db.assets.find(sc(current_user), {"_id": 0}).sort("name", 1).to_list(1000)
        today = datetime.now(timezone.utc).date().isoformat()
        for r in rows:
            r["service_overdue"] = bool(r.get("next_service_date") and r["next_service_date"] < today)
            try:
                r["service_days_left"] = (date.fromisoformat(r["next_service_date"][:10]) - date.fromisoformat(today)).days
            except (KeyError, TypeError, ValueError):
                r["service_days_left"] = None
        return {"assets": rows, "types": INDUSTRY_TYPES.get((getattr(current_user, "industry", None) or "").lower(), TYPES)}

    @api_router.post("/assets")
    async def create_asset(body: dict, current_user=Depends(get_current_user_dep)):
        miss = [l for k, l in (("name", "Name"), ("asset_type", "Type"), ("asset_number", "Asset number"), ("site", "Site"), ("next_service_date", "Next service date")) if not str(body.get(k) or "").strip()]
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        now = datetime.now(timezone.utc).isoformat()
        doc = {"asset_id": f"ast_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id,
               **{k: str(body.get(k) or "").strip()[:200] for k in ("name", "asset_type", "asset_number", "site", "serial", "make_model", "next_service_date", "registration", "notes")},
               "status": "in_service", "locked": False, "defects": [], "prestarts": [], "created_at": now, "updated_at": now, "created_by": current_user.name}
        await db.assets.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.patch("/assets/{aid}")
    async def edit_asset(aid: str, body: dict, current_user=Depends(get_current_user_dep)):
        await get(aid, current_user)
        upd = {k: str(body[k]).strip()[:200] for k in ("name", "asset_type", "asset_number", "site", "serial", "make_model", "next_service_date", "registration", "notes") if k in body}
        upd["updated_at"] = datetime.now(timezone.utc).isoformat()
        await db.assets.update_one({"asset_id": aid}, {"$set": upd})
        return await get(aid, current_user)

    @api_router.post("/assets/{aid}/defects")
    async def report_defect(aid: str, body: dict, current_user=Depends(get_current_user_dep)):
        a = await get(aid, current_user)
        desc, sev = str(body.get("description") or "").strip(), body.get("severity")
        if not desc or sev not in ("minor", "major", "critical"):
            raise HTTPException(400, "Complete the required fields: Defect description, Severity")
        now = datetime.now(timezone.utc).isoformat()
        lock = sev in ("major", "critical") or bool(body.get("do_not_operate"))
        d = {"defect_id": f"def_{uuid.uuid4().hex[:8]}", "description": desc[:1000], "severity": sev, "reported_by": current_user.name, "reported_at": now, "status": "open", "locks": lock, "photos": [p for p in (body.get("photos") or []) if isinstance(p, str) and p.startswith("data:image/")][:10]}
        upd = {"$push": {"defects": d}, "$set": {"updated_at": now}}
        if lock:
            upd["$set"].update({"locked": True, "status": "do_not_operate", "locked_at": now, "locked_reason": desc[:200]})
        await db.assets.update_one({"asset_id": aid}, upd)
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": account_id_for(current_user), "tone": "critical" if lock else "task", "tag": "Asset defect",
                                           "title": f"{'DO NOT OPERATE: ' if lock else ''}{a['name']} ({a['asset_number']})", "body": desc[:200], "link": "/dashboard/assets", "read": False, "created_at": now})
        return await get(aid, current_user)

    @api_router.post("/assets/{aid}/prestart")
    async def prestart(aid: str, body: dict, current_user=Depends(get_current_user_dep)):
        a = await get(aid, current_user)
        items = body.get("items") or {}
        if not items or any(v not in ("pass", "fail") for v in items.values()):
            raise HTTPException(400, "Answer every check as pass or fail")
        failed = [k for k, v in items.items() if v == "fail"]
        now = datetime.now(timezone.utc).isoformat()
        if a.get("locked") and not failed:
            raise HTTPException(409, "This asset is tagged Do Not Operate. A named person must clear the defect before it is used.")
        photos = {}
        for k, v in (body.get("photos") or {}).items():
            if k not in failed or not v:
                continue
            if not isinstance(v, str) or not re.match(r"^data:image/(jpeg|png|webp);base64,", v):
                raise HTTPException(400, "Pre-start photos must be JPG, PNG or WebP images")
            if len(v) * 3 / 4 > 4 * 1024 * 1024:
                raise HTTPException(400, "Each pre-start photo must be 4 MB or smaller")
            import base64
            import safe_upload
            try:
                safe_upload.check(base64.b64decode(v.split(",", 1)[1]), f"photo of {k}", {"image/jpeg", "image/png", "image/webp"})
            except (safe_upload.MalwareFound, ValueError):
                raise HTTPException(400, f"The photo for '{k}' is not a real image. Retake it and try again.")
            photos[k] = v
        await db.assets.update_one({"asset_id": aid}, {"$push": {"prestarts": {"at": now, "by": current_user.name, "by_id": current_user.user_id, "items": items, "photos": photos, "result": "fail" if failed else "pass"}}})
        if failed:
            return await report_defect(aid, {"description": f"Pre-start failed: {', '.join(failed)}. {body.get('notes') or ''}".strip(), "severity": "major", "photos": list(photos.values())}, current_user)
        return await get(aid, current_user)

    @api_router.post("/assets/{aid}/clear")
    async def clear(aid: str, body: dict, current_user=Depends(get_current_user_dep)):
        a = await get(aid, current_user)
        name, how = str(body.get("name") or "").strip(), str(body.get("repair") or "").strip()
        if role_tier(current_user) < 1:
            raise HTTPException(403, "Only a supervisor or above can clear a Do Not Operate tag")
        if len(name) < 2 or len(how) < 5:
            raise HTTPException(400, "Complete the required fields: Your full name, What was repaired or checked")
        svc = str(body.get("next_service_date") or "").strip()[:10]
        today = datetime.now(timezone.utc).date().isoformat()
        if svc and svc <= today:
            raise HTTPException(400, "Next service date: choose a date after today")
        if a.get("lock_kind") == "service" and (not svc or svc <= today):
            raise HTTPException(400, "Next service date: this asset was tagged for an overdue service. Record the next service date after today to clear it")
        now = datetime.now(timezone.utc).isoformat()
        defects = [{**d, "status": "cleared", "cleared_by": name, "cleared_at": now, "repair": how} if d.get("status") == "open" else d for d in a.get("defects") or []]
        await db.assets.update_one({"asset_id": aid}, {"$set": {"defects": defects, "locked": False, "status": "in_service", "cleared_by": name, "cleared_at": now, "updated_at": now, "lock_kind": None,
                                                                 **({"next_service_date": svc, "last_service_date": today} if svc else {})}})
        return await get(aid, current_user)


REG_TAGS = ["WHS Reg r 34-38, managing risks", "WHS Reg r 39, information, training and instruction", "WHS Reg r 40-41, facilities", "WHS Reg r 42, first aid",
            "WHS Reg r 43, emergency plans", "WHS Reg r 44-47, PPE", "WHS Reg r 62-77, confined spaces", "WHS Reg r 78-80, falls", "WHS Reg r 144-166, electrical",
            "WHS Reg r 203-226, plant", "WHS Reg r 225, scaffolds", "WHS Reg r 291-317, construction and SWMS", "WHS Reg r 351-357, hazardous chemicals",
            "WHS Reg r 419-449, asbestos", "WHS Reg r 55A-55D, psychosocial risks", "HVNL s 26C, primary duty", "Food Standards Code 3.2.2"]


def register_inspection_template_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/inspection-templates")
    async def list_tpl(current_user=Depends(get_current_user_dep)):
        rows = await db.inspection_templates.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("name", 1).to_list(200)
        return {"templates": rows, "regulation_tags": REG_TAGS}

    @api_router.post("/inspection-templates")
    async def create_tpl(body: dict, current_user=Depends(get_current_user_dep)):
        name = str(body.get("name") or "").strip()
        qs = [q for q in (body.get("questions") or []) if str(q.get("text") or "").strip()]
        if not name or not qs:
            raise HTTPException(400, "Complete the required fields: Template name, At least one question")
        bad = [i + 1 for i, q in enumerate(qs) if not str(q.get("regulation") or "").strip()]
        if bad:
            raise HTTPException(400, f"Regulation: tag questions {', '.join(map(str, bad))} with the regulation they check")
        doc = {"template_id": f"itp_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "name": name[:120],
               "questions": [{"qid": f"q{i + 1}", "text": str(q["text"]).strip()[:300], "regulation": str(q["regulation"]).strip()[:120], "photo_on_fail": bool(q.get("photo_on_fail"))} for i, q in enumerate(qs)],
               "created_by": current_user.name, "created_at": datetime.now(timezone.utc).isoformat()}
        await db.inspection_templates.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.delete("/inspection-templates/{tid}")
    async def del_tpl(tid: str, current_user=Depends(get_current_user_dep)):
        await db.inspection_templates.update_one({"account_id": account_id_for(current_user), "template_id": tid}, {"$set": {"deleted_at": datetime.now(timezone.utc).isoformat()}})
        return {"ok": True}
