"""Consultation records (WHS Act Part 5): built from a toolbox talk or meeting, reviewed and signed off by a named person,
then included in evidence packs."""
import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for

SOURCES = {"toolbox": ("safety_toolbox_talks", "item_id"), "meeting": ("meetings", "meeting_id")}


def _names(v):
    out = []
    for a in v or []:
        if isinstance(a, dict):
            out.append(a.get("name") or a.get("display_name") or a.get("worker_name") or a.get("worker_id") or "")
        elif isinstance(a, str):
            out += [x.strip() for x in a.replace("\n", ",").split(",")]
    return [x for x in out if x]


def register_consultation_routes(api_router, *, db, get_current_user_dep):
    def _scope(u):
        a = account_id_for(u)
        return {"$or": [{"account_id": a}, {"user_id": a}, {"user_id": u.user_id}]}

    @api_router.get("/consultations/sources")
    async def consult_sources(current_user=Depends(get_current_user_dep)):
        done = {(c["source"], c["source_id"]) for c in await db.consultation_records.find(_scope(current_user), {"_id": 0, "source": 1, "source_id": 1}).to_list(2000)}
        out = []
        for key, (coll, idf) in SOURCES.items():
            async for d in db[coll].find(_scope(current_user), {"_id": 0}).sort("created_at", -1).limit(100):
                out.append({"source": key, "source_id": d.get(idf), "title": d.get("topic") or d.get("title") or (d.get("meeting_type") or "Meeting").replace("_", " ").title(),
                            "date": d.get("date") or d.get("scheduled_at") or d.get("created_at"), "attendees": len(_names(d.get("attendees"))), "has_record": (key, d.get(idf)) in done})
        return sorted(out, key=lambda x: str(x["date"] or ""), reverse=True)

    @api_router.post("/consultations/from/{source}/{sid}")
    async def consult_from(source: str, sid: str, current_user=Depends(get_current_user_dep)):
        if source not in SOURCES:
            raise HTTPException(400, "Source must be a toolbox talk or a meeting")
        coll, idf = SOURCES[source]
        d = await db[coll].find_one({**_scope(current_user), idf: sid}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Record not found")
        now = datetime.now(timezone.utc).isoformat()
        rec = {"consultation_id": f"con_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id,
               "source": source, "source_id": sid, "title": d.get("topic") or d.get("title") or (d.get("meeting_type") or "Meeting").replace("_", " ").title(),
               "date": str(d.get("date") or d.get("scheduled_at") or d.get("created_at") or now)[:10], "site": d.get("site") or d.get("site_name") or d.get("site_id"),
               "attendees": _names(d.get("attendees")), "matters_discussed": d.get("key_points") or d.get("agenda") or d.get("topic") or "",
               "worker_views": d.get("discussion") or d.get("minutes") or "", "decisions": "", "actions": d.get("carried_actions") if isinstance(d.get("carried_actions"), list) else [],
               "follow_up": "", "status": "awaiting_signoff", "created_by": current_user.name, "created_at": now, "signed_off_by": None, "signed_off_at": None}
        await db.consultation_records.insert_one({**rec})
        rec.pop("_id", None)
        return rec

    @api_router.get("/consultations")
    async def consult_list(current_user=Depends(get_current_user_dep)):
        return await db.consultation_records.find(_scope(current_user), {"_id": 0}).sort("date", -1).to_list(500)

    @api_router.patch("/consultations/{cid}")
    async def consult_edit(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        c = await db.consultation_records.find_one({**_scope(current_user), "consultation_id": cid}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Consultation record not found")
        if c.get("signed_off_at"):
            raise HTTPException(409, "This record is signed off and locked")
        upd = {k: body[k] for k in ("title", "date", "site", "attendees", "matters_discussed", "worker_views", "decisions", "follow_up") if k in body}
        upd["updated_at"] = datetime.now(timezone.utc).isoformat()
        await db.consultation_records.update_one({"consultation_id": cid}, {"$set": upd})
        return {**c, **upd}

    @api_router.post("/consultations/{cid}/signoff")
    async def consult_signoff(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        name = str(body.get("name") or "").strip()
        c = await db.consultation_records.find_one({**_scope(current_user), "consultation_id": cid}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Consultation record not found")
        miss = [l for k, l in (("matters_discussed", "Matters discussed"), ("worker_views", "Views of workers"), ("decisions", "Decisions and how worker views were taken into account")) if not str(c.get(k) or "").strip()]
        if not c.get("attendees"):
            miss.append("Attendees")
        if len(name) < 2:
            miss.append("Your full name")
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        now = datetime.now(timezone.utc).isoformat()
        res = await db.consultation_records.update_one({"consultation_id": cid, "signed_off_at": None}, {"$set": {"status": "signed_off", "signed_off_by": name, "signed_off_by_id": current_user.user_id, "signed_off_at": now}})
        if not res.modified_count:
            raise HTTPException(409, "This record is already signed off")
        return {**c, "status": "signed_off", "signed_off_by": name, "signed_off_at": now}
