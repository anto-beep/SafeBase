"""Venue incident register: NSW Digital Incident Register controls and the Queensland signed register. Additions only, never edits."""
import csv
import io
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request, Response

from data_isolation import account_id_for, log_audit
from policy import group_of, now_iso

WRITERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor", "worker")
EDITORS = ("owner", "administrator", "safety_manager", "site_manager")
REQUIRED = {"incident_at": "Incident date and time", "location": "Location", "incident_type": "Incident type", "details": "What happened", "actions": "Actions or outcome"}
MANDATORY_TYPES = {"Violence", "Antisocial behaviour", "Refused entry", "Ejection", "Intoxication", "Minor on premises"}
FIELDS = ("location", "incident_type", "mandatory_details", "details", "actions", "witnesses", "persons_of_interest", "police_notified", "police_attended")


def flags(e):
    out = []
    late = datetime.fromisoformat(e["created_at"]) - datetime.fromisoformat(e["incident_at"])
    if late > timedelta(hours=24):
        out.append("late_over_24h")
    if e["incident_type"] in MANDATORY_TYPES and not (e.get("mandatory_details") or "").strip():
        out.append("incomplete_reportable")
    if e["state"] == "QLD" and set(e.get("staff_involved") or []) - {s["user_id"] for s in e.get("signatures") or []}:
        out.append("awaiting_signatures")
    return out


def view(e):
    if e.get("draft"):
        return {**e, "flags": [], "status": "draft"}
    f = flags(e)
    return {**e, "flags": f, "status": "incomplete" if ("awaiting_signatures" in f or "incomplete_reportable" in f) else "complete"}


def parse_at(v, draft=False):
    if not v and draft:
        return None
    try:
        return datetime.fromisoformat(str(v)).astimezone(timezone.utc).isoformat()
    except Exception:  # noqa: BLE001
        raise HTTPException(422, "Incident date and time are required")


def require(body):
    miss = [label for k, label in REQUIRED.items() if not str(body.get(k) or "").strip()]
    if body.get("incident_type") in MANDATORY_TYPES and not str(body.get("mandatory_details") or "").strip():
        miss.append("Extra details for reportable incidents")
    if miss:
        raise HTTPException(422, f"Complete the required fields: {', '.join(miss)}")


def register_venue_register_routes(api_router, *, db, get_current_user_dep):
    async def number(acct):
        c = await db.counters.find_one_and_update({"_id": f"venue_reg_{acct}"}, {"$inc": {"n": 1}}, upsert=True, return_document=True)
        return {"seq": c["n"], "number": f"IR-{c['n']:05d}"}

    def can(user):
        if group_of(user) not in WRITERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only approved venue users can open the incident register."})

    @api_router.post("/venue-register")
    async def create(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        can(current_user)
        acct = account_id_for(current_user)
        draft = bool(body.get("draft"))
        at = parse_at(body.get("incident_at"), draft)
        if not draft:
            require(body)
        e = {"entry_id": f"vr_{uuid.uuid4().hex[:10]}", "account_id": acct, "seq": None, "number": None, "state": "QLD" if body.get("state") == "QLD" else "NSW",
             "incident_at": at, "created_at": now_iso(), "created_by": current_user.user_id, "created_by_name": current_user.name, "draft": draft,
             **{k: body.get(k) for k in FIELDS}, "staff_involved": [str(x) for x in body.get("staff_involved") or []], "signatures": [], "additions": [], "history": []}
        if not draft:
            e.update(await number(acct))
        await db.venue_register.insert_one({**e})
        await log_audit(db, user=current_user, action="venue_register_create", record_type="venue_register", record_id=e["entry_id"], request=request)
        e.pop("_id", None)
        return view(e)

    @api_router.put("/venue-register/{eid}")
    async def edit(eid: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        """Edits keep every earlier value in history; the original is never lost."""
        acct = account_id_for(current_user)
        e = await one(acct, eid)
        mine = e["created_by"] == current_user.user_id
        if not (group_of(current_user) in EDITORS or (mine and e.get("draft"))):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only managers can edit a recorded entry. You can still add an addition."})
        submit = e.get("draft") and body.get("draft") is False
        new = {k: body[k] for k in FIELDS if k in body}
        if "incident_at" in body:
            new["incident_at"] = parse_at(body["incident_at"], e.get("draft") and not submit)
        if "staff_involved" in body:
            new["staff_involved"] = [str(x) for x in body["staff_involved"] or []]
        if "state" in body:
            new["state"] = "QLD" if body["state"] == "QLD" else "NSW"
        if not e.get("draft") or submit:
            require({**e, **new})
        changes = {k: {"old": e.get(k), "new": v} for k, v in new.items() if e.get(k) != v}
        upd = {"$set": {**new, "updated_at": now_iso()}}
        if submit:
            upd["$set"].update({"draft": False, "submitted_at": now_iso(), **await number(acct)})
        if changes and not e.get("draft"):
            upd["$push"] = {"history": {"version": len(e.get("history") or []) + len(e.get("additions") or []) + 2, "at": now_iso(), "by": current_user.user_id,
                                        "by_name": current_user.name, "reason": str(body.get("reason") or "")[:300], "changes": changes}}
        await db.venue_register.update_one({"entry_id": eid}, upd)
        await log_audit(db, user=current_user, action="venue_register_submit" if submit else "venue_register_edit", record_type="venue_register", record_id=eid, request=request)
        return view(await one(acct, eid))

    @api_router.delete("/venue-register/{eid}")
    async def refuse(eid: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        e = await one(acct, eid)
        if e.get("draft") and e["created_by"] == current_user.user_id:
            await db.venue_register.update_one({"entry_id": eid}, {"$set": {"deleted_at": now_iso()}})
            return {"ok": True}
        raise HTTPException(405, {"error": "UNALTERABLE", "message": "Recorded entries cannot be deleted. Edit it and the history is kept."})

    @api_router.get("/venue-register/stats")
    async def stats(current_user=Depends(get_current_user_dep)):
        can(current_user)
        rows = [view(e) for e in await db.venue_register.find({"account_id": account_id_for(current_user), "draft": {"$ne": True}, "deleted_at": None}, {"_id": 0}).to_list(5000)]
        by_type, by_month, by_day = {}, {}, {d: 0 for d in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")}
        for r in rows:
            dt = datetime.fromisoformat(r["incident_at"]) + timedelta(hours=10)
            by_type[r["incident_type"]] = by_type.get(r["incident_type"], 0) + 1
            by_month[dt.strftime("%Y-%m")] = by_month.get(dt.strftime("%Y-%m"), 0) + 1
            by_day[dt.strftime("%a")] += 1
        month_keys = sorted(by_month)[-6:]
        drafts = await db.venue_register.count_documents({"account_id": account_id_for(current_user), "draft": True, "deleted_at": None, "created_by": current_user.user_id})
        return {"total": len(rows), "incomplete": sum(r["status"] == "incomplete" for r in rows), "late": sum("late_over_24h" in r["flags"] for r in rows),
                "police": sum(bool(r.get("police_attended")) for r in rows), "my_drafts": drafts,
                "by_type": [{"name": k, "count": v} for k, v in sorted(by_type.items(), key=lambda x: -x[1])],
                "by_month": [{"name": datetime.strptime(k, "%Y-%m").strftime("%b"), "count": by_month[k]} for k in month_keys],
                "by_day": [{"name": k, "count": v} for k, v in by_day.items()]}

    @api_router.get("/venue-register/options")
    async def options(current_user=Depends(get_current_user_dep)):
        can(current_user)
        acct = account_id_for(current_user)
        sites = [x["name"] async for x in db.sites.find({"$or": [{"account_id": acct}, {"user_id": acct}], "deleted_at": None}, {"_id": 0, "name": 1}) if x.get("name")]
        used = await db.venue_register.distinct("location", {"account_id": acct})
        areas = ["Front entrance", "Main bar", "Gaming room", "Beer garden", "Dining room", "Car park", "Toilets", "Footpath outside"]
        people = [u.get("name") or u.get("email") async for u in db.users.find({"$or": [{"account_id": acct}, {"user_id": acct}], "suspended": {"$ne": True}}, {"_id": 0, "name": 1, "email": 1})]
        wit = await db.venue_register.distinct("witnesses", {"account_id": acct})
        return {"locations": sorted({*sites, *[f"{s}, {a}" for s in sites[:3] for a in areas[:4]], *areas, *[u for u in used if u]}),
                "witnesses": sorted({*people, *[w for w in wit if isinstance(w, str) and w]}), "types": sorted(MANDATORY_TYPES | {"Other"})}

    async def one(acct, eid):
        e = await db.venue_register.find_one({"entry_id": eid, "account_id": acct}, {"_id": 0})
        if not e:
            raise HTTPException(404, "Entry not found")
        return e

    @api_router.post("/venue-register/{eid}/addition")
    async def addition(eid: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        can(current_user)
        acct = account_id_for(current_user)
        await one(acct, eid)
        text = str(body.get("text") or "").strip()
        if len(text) < 3:
            raise HTTPException(422, "Write the addition")
        add = {"version": None, "at": now_iso(), "by": current_user.user_id, "by_name": current_user.name, "text": text[:4000],
               "mandatory_details": str(body.get("mandatory_details") or "").strip()[:2000] or None}
        e = await db.venue_register.find_one_and_update({"entry_id": eid}, {"$push": {"additions": add}}, return_document=True, projection={"_id": 0})
        n = len(e["additions"])
        await db.venue_register.update_one({"entry_id": eid}, {"$set": {f"additions.{n - 1}.version": n + 1, **({"mandatory_details": add["mandatory_details"]} if add["mandatory_details"] and not e.get("mandatory_details") else {})}})
        await log_audit(db, user=current_user, action="venue_register_addition", record_type="venue_register", record_id=eid, request=request)
        return view(await one(acct, eid))

    @api_router.post("/venue-register/{eid}/sign")
    async def sign(eid: str, request: Request, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        e = await one(acct, eid)
        if current_user.user_id not in (e.get("staff_involved") or []):
            raise HTTPException(403, "Only staff involved in this incident sign it")
        if any(s["user_id"] == current_user.user_id for s in e.get("signatures") or []):
            return view(e)
        await db.venue_register.update_one({"entry_id": eid}, {"$push": {"signatures": {"user_id": current_user.user_id, "name": current_user.name, "at": now_iso()}}})
        await log_audit(db, user=current_user, action="venue_register_sign", record_type="venue_register", record_id=eid, request=request)
        return view(await one(acct, eid))

    def query(acct, p):
        q = {"account_id": acct, "deleted_at": None}
        if p.get("start"):
            q.setdefault("incident_at", {})["$gte"] = p["start"]
        if p.get("end"):
            q.setdefault("incident_at", {})["$lte"] = p["end"] + "T23:59:59"
        if p.get("type"):
            q["incident_type"] = p["type"]
        if p.get("user"):
            q["created_by"] = p["user"]
        return q

    @api_router.get("/venue-register")
    async def listing(request: Request, current_user=Depends(get_current_user_dep)):
        can(current_user)
        p = dict(request.query_params)
        rows = [view(e) for e in await db.venue_register.find({**query(account_id_for(current_user), p), "$or": [{"draft": {"$ne": True}}, {"created_by": current_user.user_id}]}, {"_id": 0}).sort("created_at", -1).to_list(2000)]
        if p.get("weekday"):
            rows = [r for r in rows if datetime.fromisoformat(r["incident_at"]).strftime("%A") == p["weekday"]]
        if p.get("flagged") == "1":
            rows = [r for r in rows if r["flags"]]
        if p.get("reportable") == "1":
            rows = [r for r in rows if r["incident_type"] in MANDATORY_TYPES]
        return {"entries": rows, "types": sorted(MANDATORY_TYPES | {"Other"}), "mandatory_types": sorted(MANDATORY_TYPES)}

    @api_router.get("/venue-register/export")
    async def export(request: Request, fmt: str = "csv", current_user=Depends(get_current_user_dep)):
        can(current_user)
        rows = [view(e) for e in await db.venue_register.find({**query(account_id_for(current_user), dict(request.query_params)), "draft": {"$ne": True}}, {"_id": 0}).sort("seq", 1).to_list(5000)]
        head = ["Sequence", "Number", "State", "Incident date and time", "Recorded at", "Recorded by", "Location", "Type", "Mandatory details", "Details", "Actions or outcome",
                "Witnesses", "Persons of interest", "Police notified", "Police attended", "Additions", "Signatures", "Flags"]
        data = [[r["seq"], r["number"], r["state"], r["incident_at"], r["created_at"], r["created_by_name"], r.get("location"), r["incident_type"], r.get("mandatory_details"),
                 r.get("details"), r.get("actions"), ", ".join(r.get("witnesses") or []) if isinstance(r.get("witnesses"), list) else r.get("witnesses"),
                 ", ".join(r.get("persons_of_interest") or []) if isinstance(r.get("persons_of_interest"), list) else r.get("persons_of_interest"),
                 "Yes" if r.get("police_notified") else "No", "Yes" if r.get("police_attended") else "No",
                 " | ".join([f"v{a['version']} {a['at']} {a['by_name']}: {a['text']}" for a in r.get("additions") or []] + [f"v{h['version']} edit {h['at']} {h['by_name']}: " + "; ".join(f"{k} from '{c['old']}' to '{c['new']}'" for k, c in h['changes'].items()) for h in r.get("history") or []]),
                 ", ".join(s["name"] for s in r.get("signatures") or []), ", ".join(r["flags"])] for r in rows]
        if fmt == "xlsx":
            from openpyxl import Workbook
            wb = Workbook()
            ws = wb.active
            ws.append(head)
            for d in data:
                ws.append([str(x) if x is not None else "" for x in d])
            buf = io.BytesIO()
            wb.save(buf)
            return Response(buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": 'attachment; filename="incident-register.xlsx"'})
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(head)
        w.writerows(data)
        return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="incident-register.csv"'})

    @api_router.get("/venue-register/poi-bundle")
    async def wpo_bundle(name: str, current_user=Depends(get_current_user_dep)):
        """Evidence bundle for one person of interest. SafeBase does not file applications."""
        if group_of(current_user) not in ("owner", "administrator", "safety_manager", "site_manager"):
            raise HTTPException(403, "Managers prepare evidence bundles")
        key = name.strip().lower()
        rows = [view(e) async for e in db.venue_register.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("incident_at", 1)
                if key in str(e.get("persons_of_interest") or "").lower()]
        return {"person": name, "generated_at": now_iso(), "incidents": rows, "count": len(rows),
                "note": "Evidence bundle only. Check the authority to apply for an order in your state before filing."}

    @api_router.get("/venue-register/{eid}")
    async def get_one(eid: str, current_user=Depends(get_current_user_dep)):
        can(current_user)
        return view(await one(account_id_for(current_user), eid))
