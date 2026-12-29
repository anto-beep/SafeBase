"""End-of-day supervisor handover notes. Seen by the next supervisor on that site, owners and safety managers."""
import uuid

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import group_of, now_iso, site_scope

WRITERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")
OVERSIGHT = ("owner", "safety_manager", "administrator")


def register_handover_routes(api_router, *, db, get_current_user_dep):
    def can_write(user):
        if group_of(user) not in WRITERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Handover notes are for supervisors and managers."})

    def in_scope(user, site_id):
        sc = site_scope(user)
        return sc is None or site_id in sc

    @api_router.post("/handovers")
    async def create_handover(body: dict, current_user=Depends(get_current_user_dep)):
        can_write(current_user)
        acct = account_id_for(current_user)
        sid = body.get("site_id")
        site = await db.sites.find_one({"site_id": sid, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, "name": 1}) if sid else None
        if not site or not in_scope(current_user, sid):
            raise HTTPException(404, "Choose one of your sites")
        note = str(body.get("note") or "").strip()
        if len(note) < 5:
            raise HTTPException(422, "Write what the next supervisor needs to know")
        photos = [str(x) for x in (body.get("photo_ids") or [])][:6]
        doc = {"photo_ids": photos, "handover_id": f"hnd_{uuid.uuid4().hex[:10]}", "account_id": acct, "site_id": sid, "site_name": site.get("name"),
               "note": note[:3000], "open_issues": str(body.get("open_issues") or "").strip()[:2000], "crew_notes": str(body.get("crew_notes") or "").strip()[:1000],
               "author_id": current_user.user_id, "author_name": current_user.name, "created_at": now_iso(), "seen_by": [], "deleted_at": None}
        await db.shift_handovers.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    def visible_q(user):
        q = {"account_id": account_id_for(user), "deleted_at": None}
        if group_of(user) not in OVERSIGHT:
            sc = site_scope(user)
            if sc is not None:
                q["site_id"] = {"$in": sc}
        return q

    @api_router.get("/handovers/latest")
    async def latest_handovers(current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in WRITERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Handover notes are for supervisors and managers."})
        rows = await db.shift_handovers.find({**visible_q(current_user), "author_id": {"$ne": current_user.user_id},
                                              "seen_by": {"$ne": current_user.user_id}}, {"_id": 0}).sort("created_at", -1).to_list(20)
        latest = {}
        for r in rows:
            latest.setdefault(r["site_id"], r)
        return list(latest.values())

    @api_router.get("/handovers")
    async def list_handovers(site_id: str = "", current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in WRITERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Handover notes are for supervisors and managers."})
        q = visible_q(current_user)
        if site_id:
            q["site_id"] = site_id if in_scope(current_user, site_id) or group_of(current_user) in OVERSIGHT else "-"
        return await db.shift_handovers.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)

    @api_router.post("/handovers/{hid}/seen")
    async def seen_handover(hid: str, current_user=Depends(get_current_user_dep)):
        r = await db.shift_handovers.update_one({"handover_id": hid, **visible_q(current_user)}, {"$addToSet": {"seen_by": current_user.user_id}})
        if not r.matched_count:
            raise HTTPException(404, "Handover not found")
        return {"ok": True}
