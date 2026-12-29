"""Project details, pre-start project packs, and the worker's own credentials list."""
import json
import logging
import uuid
from datetime import date, datetime, timedelta, timezone

import httpx
from fastapi import Depends, HTTPException, Request, Response

from data_isolation import account_id_for
from policy import group_of, now_iso

logger = logging.getLogger(__name__)
MANAGERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")
ITEM_KINDS = ("induction", "swms", "credential", "document", "note")
PROJECT_FIELDS = ("project_name", "client_name", "client_abn", "manager_name", "manager_phone", "start_date", "end_date", "access_hours", "parking",
                  "ppe", "what_to_bring", "scope", "lat", "lng")


def scope(acct):
    return {"$or": [{"account_id": acct}, {"user_id": acct}]}


def map_embed(lat, lng):
    if lat is None or lng is None:
        return None
    d = 0.006
    return f"https://www.openstreetmap.org/export/embed.html?bbox={lng - d},{lat - d * 0.7},{lng + d},{lat + d * 0.7}&layer=mapnik&marker={lat},{lng}"


def project_card(s):
    p = s.get("project") or {}
    det = s.get("details") or {}
    lat, lng = p.get("lat"), p.get("lng")
    q = (s.get("address") or s.get("name") or "").replace(" ", "+")
    return {"project_status": p.get("status") or "active", "closed_at": p.get("closed_at"), "closed_by_name": p.get("closed_by_name"), "close_note": p.get("close_note"),
            "site_id": s["site_id"], "project_name": p.get("project_name") or s.get("name"), "client_name": p.get("client_name") or det.get("principal_contractor"),
            "client_abn": p.get("client_abn"), "address": s.get("address"), "manager_name": p.get("manager_name"), "manager_phone": p.get("manager_phone"),
            "start_date": p.get("start_date") or det.get("start_date"), "end_date": p.get("end_date") or det.get("end_date"), "access_hours": p.get("access_hours"),
            "parking": p.get("parking"), "ppe": p.get("ppe") or [], "what_to_bring": p.get("what_to_bring"), "scope": p.get("scope"), "lat": lat, "lng": lng,
            "map_url": map_embed(lat, lng), "navigate_url": f"https://www.google.com/maps/dir/?api=1&destination={f'{lat},{lng}' if lat is not None else q}"}


async def geocode(address):
    if not address:
        return None
    try:
        async with httpx.AsyncClient(timeout=6) as c:
            r = await c.get("https://nominatim.openstreetmap.org/search", params={"format": "json", "q": address, "countrycodes": "au", "limit": 1},
                            headers={"User-Agent": "SafeBase/1.0 (site maps)"})
            j = r.json()
            return (float(j[0]["lat"]), float(j[0]["lon"])) if j else None
    except Exception as exc:  # noqa: BLE001
        logger.warning("[geocode] %s", exc)
        return None


async def swms_signed(db, s, uid, worker_id):
    """Signed the version currently asking for signatures. Without a re-sign round, any signature counts."""
    ids = [x for x in (uid, worker_id) if x]
    ver = (s.get("signoff") or {}).get("version")
    if ver:
        return await db.swms_esigns.find_one({"swms_id": s["swms_id"], "version": ver, "$or": [{"user_id": {"$in": ids}}, {"worker_id": {"$in": ids}}]}, {"_id": 1}) is not None
    return any(x.get("user_id") in ids for x in s.get("signatures") or []) or any(w.get("worker_id") in ids and w.get("signed") for w in s.get("workers") or [])


async def item_done(db, acct, pack, item, worker, uid):
    wid = (worker or {}).get("worker_id")
    k = item["kind"]
    if k == "induction":
        v = await db.doc_versions.find_one({"account_id": acct, "doc_type": "induction", "doc_id": pack["site_id"]}, {"_id": 0}, sort=[("version", -1)])
        return await db.doc_acks.find_one({"account_id": acct, "user_id": {"$in": [uid, wid]}, "doc_type": "induction", "doc_id": pack["site_id"], "version": (v or {}).get("version", 1)}) is not None
    if k == "swms":
        s = await db.swms.find_one({"swms_id": item.get("ref_id")}, {"_id": 0, "swms_id": 1, "signoff": 1, "signatures": 1, "workers": 1})
        return bool(s) and await swms_signed(db, s, uid, wid)
    if k == "credential":
        want = str(item.get("label") or "").lower()
        today = date.today().isoformat()
        async for c in db.licences.find({"$and": [scope(acct), {"$or": [{"worker_id": {"$in": [wid, uid]}}, {"holder_user_id": uid or "-"}]}, {"archived": {"$ne": True}}]}, {"_id": 0}):
            if want and want in str(c.get("licence_type") or "").lower().replace("_", " ") and str(c.get("expiry_date") or "9999")[:10] >= today:
                return True
        return False
    return await db.pack_reads.find_one({"pack_id": pack["pack_id"], "item_id": item["item_id"], "person": {"$in": [uid, wid]}}) is not None


async def progress(db, acct, pack, worker, uid):
    items = []
    for it in pack.get("items") or []:
        items.append({**it, "done": await item_done(db, acct, pack, it, worker, uid)})
    req = [i for i in items if i.get("required", True)]
    return {"items": items, "done": sum(i["done"] for i in req), "total": len(req), "complete": all(i["done"] for i in req)}


async def pack_warning(db, acct, site_id, worker, uid):
    """Warn only: an unfinished pack never blocks sign-in."""
    keys = [x for x in (uid, (worker or {}).get("worker_id")) if x]
    d = await db.pack_deliveries.find_one({"account_id": acct, "site_id": site_id, "person": {"$in": keys}}, {"_id": 0}, sort=[("sent_at", -1)])
    if not d:
        return None
    pack = await db.project_packs.find_one({"pack_id": d["pack_id"], "deleted_at": None}, {"_id": 0})
    if not pack:
        return None
    pr = await progress(db, acct, pack, worker, uid)
    if pr["complete"]:
        return None
    return {"kind": "pack", "label": f"Project pack {pr['done']} of {pr['total']} done", "fix": "Finish the pack", "path": f"/dashboard/packs/{pack['pack_id']}"}


async def recipients(db, acct, pack):
    if (pack.get("audience") or {}).get("mode") == "selected":
        return await db.workers.find({**scope(acct), "worker_id": {"$in": pack["audience"].get("worker_ids") or []}, "deleted_at": None}, {"_id": 0}).to_list(500)
    ids = {a["worker_id"] async for a in db.assignments.find({"account_id": acct, "site_id": pack["site_id"], "status": {"$in": ["active", "pending"]}}, {"_id": 0, "worker_id": 1}) if a.get("worker_id")}
    return await db.workers.find({**scope(acct), "deleted_at": None, "archived_at": None,
                                  "$or": [{"site_ids": pack["site_id"]}, {"worker_id": {"$in": list(ids)}}]}, {"_id": 0}).to_list(500)


def pack_email(pack, card, name):
    rows = "".join(f"<tr><td style='padding:4px 12px 4px 0;color:#555'>{k}</td><td>{v}</td></tr>" for k, v in (
        ("Project", card["project_name"]), ("Client", f"{card['client_name'] or ''} {('(ABN ' + card['client_abn'] + ')') if card.get('client_abn') else ''}"),
        ("Address", card["address"]), ("Manager", f"{card['manager_name'] or ''} {card['manager_phone'] or ''}"), ("Starts", card["start_date"]),
        ("Site hours", card["access_hours"]), ("Parking", card["parking"]), ("PPE", ", ".join(card["ppe"]))) if v and str(v).strip())
    todo = "".join(f"<li>{i['label']}</li>" for i in pack.get("items") or [])
    return (f"<p>Hi {name},</p><p>{pack.get('message') or 'Here is everything you need before you start.'}</p><table>{rows}</table>"
            f"<p><b>Before day one</b></p><ul>{todo}</ul><p>Open SafeBase and go to My Work to finish each item.</p>")


async def deliver(db, pack, *, only_new=True):
    from routes.email_util import send_email
    acct = pack["account_id"]
    if await sync_approved_docs(db, pack):
        pack = await db.project_packs.find_one({"pack_id": pack["pack_id"]}, {"_id": 0})
    site = await db.sites.find_one({"site_id": pack["site_id"]}, {"_id": 0})
    if not site:
        return 0
    card = project_card(site)
    sent = 0
    for w in await recipients(db, acct, pack):
        person = w.get("linked_user_id") or w["worker_id"]
        if only_new and await db.pack_deliveries.find_one({"pack_id": pack["pack_id"], "person": {"$in": [person, w["worker_id"]]}}):
            continue
        uid = w.get("linked_user_id")
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "email": 1}) if uid else None
        email = (u or {}).get("email") or w.get("email")
        await db.pack_deliveries.insert_one({"delivery_id": f"pdl_{uuid.uuid4().hex[:10]}", "account_id": acct, "pack_id": pack["pack_id"], "site_id": pack["site_id"],
                                             "person": person, "worker_id": w["worker_id"], "user_id": uid, "name": w.get("name"), "email": email, "sent_at": now_iso(),
                                             "viewed_at": None, "rsvp": None, "reminded_at": None})
        if uid:
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": uid, "account_id": acct, "type": "project_pack", "tone": "task",
                                               "title": f"Project pack: {card['project_name']}", "body": f"Starts {card['start_date'] or 'soon'}. Finish the items before day one.",
                                               "link": f"/dashboard/packs/{pack['pack_id']}", "read": False, "created_at": now_iso()})
        if email:
            try:
                await send_email(to=email, subject=f"SafeBase project pack: {card['project_name']}", html=pack_email(pack, card, w.get("name") or "there"), account_id=acct, kind="project_pack")
            except Exception as exc:  # noqa: BLE001
                logger.warning("[pack] email failed: %s", exc)
        sent += 1
    await db.project_packs.update_one({"pack_id": pack["pack_id"]}, {"$set": {"status": "sent", "sent_at": pack.get("sent_at") or now_iso()}})
    return sent


async def sync_approved_docs(db, pack):
    """Approved (final) project documents join the site's pack; crew who already have the pack get an in-app and email notice."""
    from routes.email_util import send_email
    site = await db.sites.find_one({"site_id": pack["site_id"]}, {"_id": 0, "project": 1, "name": 1})
    have = {i.get("ref_id") for i in pack.get("items") or [] if i.get("kind") == "document"}
    new = []
    for d in ((site or {}).get("project") or {}).get("documents") or []:
        if d["job_id"] in have:
            continue
        rec = await db.compliance_docs.find_one({"doc_id": d["job_id"], "account_id": pack["account_id"], "status": "final"}, {"_id": 0, "label": 1, "reference": 1})
        if rec:
            new.append({"item_id": f"itm_{uuid.uuid4().hex[:8]}", "kind": "document", "ref_id": d["job_id"], "label": f"Read: {rec.get('label') or d['label']}",
                        "detail": f"Approved project document {rec.get('reference') or ''}".strip(), "url": None, "required": True, "auto_added": True})
    if not new:
        return 0
    await db.project_packs.update_one({"pack_id": pack["pack_id"]}, {"$push": {"items": {"$each": new}}, "$set": {"updated_at": now_iso()}})
    if pack.get("status") == "sent":
        names = ", ".join(i["label"][6:] for i in new)
        async for dl in db.pack_deliveries.find({"pack_id": pack["pack_id"]}, {"_id": 0}):
            if dl.get("user_id"):
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": dl["user_id"], "account_id": pack["account_id"], "type": "project_pack",
                                                   "tone": "task", "title": f"New in your project pack: {names}", "body": "Read it before your next shift.",
                                                   "link": f"/dashboard/packs/{pack['pack_id']}", "read": False, "created_at": now_iso()})
            if dl.get("email"):
                try:
                    await send_email(to=dl["email"], subject=f"New document in your project pack: {pack.get('title')}",
                                     html=f"<p>Hi {dl.get('name') or 'there'},</p><p>These approved documents were added to your project pack for {(site or {}).get('name') or 'your site'}: <b>{names}</b>.</p><p>Open SafeBase and go to My Work to read them before your next shift.</p>",
                                     account_id=pack["account_id"], kind="project_pack")
                except Exception as exc:  # noqa: BLE001
                    logger.warning("[pack] doc email failed: %s", exc)
    return len(new)


def md_html(text):
    import html
    import markdown
    return markdown.markdown(html.escape(str(text or ""), quote=False), extensions=["tables", "sane_lists"])


async def packs_sweep(db):
    """Scheduled sends, late assignees on sent site packs, and one day-before reminder for unfinished packs."""
    today = date.today().isoformat()
    async for p in db.project_packs.find({"deleted_at": None, "status": {"$in": ["scheduled", "sent", "draft"]}}, {"_id": 0}):
        await sync_approved_docs(db, p)
    async for p in db.project_packs.find({"deleted_at": None, "status": {"$in": ["scheduled", "sent"]}}, {"_id": 0}):
        if p["status"] == "scheduled" and (p.get("send") or {}).get("send_on", "9999") > today:
            continue
        if p["status"] == "sent" and (p.get("audience") or {}).get("mode") == "selected":
            continue
        await deliver(db, p)
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    async for p in db.project_packs.find({"deleted_at": None, "status": "sent", "start_date": tomorrow}, {"_id": 0}):
        async for d in db.pack_deliveries.find({"pack_id": p["pack_id"], "reminded_at": None, "user_id": {"$ne": None}}, {"_id": 0}):
            w = await db.workers.find_one({"worker_id": d["worker_id"]}, {"_id": 0})
            pr = await progress(db, p["account_id"], p, w, d["user_id"])
            if not pr["complete"]:
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": d["user_id"], "account_id": p["account_id"], "type": "project_pack",
                                                   "tone": "task", "title": f"You start tomorrow. Project pack {pr['done']} of {pr['total']} done", "link": f"/dashboard/packs/{p['pack_id']}",
                                                   "read": False, "created_at": now_iso()})
            await db.pack_deliveries.update_one({"delivery_id": d["delivery_id"]}, {"$set": {"reminded_at": now_iso()}})


def register_project_pack_routes(api_router, *, db, get_current_user_dep):
    def mgr(user):
        if group_of(user) not in MANAGERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "This is for supervisors and managers."})

    async def site_of(acct, sid):
        s = await db.sites.find_one({"site_id": sid, **scope(acct)}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Workplace not found")
        return s

    async def my_worker(user):
        return await db.workers.find_one({"linked_user_id": user.user_id, "deleted_at": None}, {"_id": 0}) or \
            await db.workers.find_one({**scope(account_id_for(user)), "email": user.email, "deleted_at": None}, {"_id": 0})

    async def pack_of(acct, pid):
        p = await db.project_packs.find_one({"pack_id": pid, "account_id": acct, "deleted_at": None}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Project pack not found")
        return p

    def clean_items(items):
        out = []
        for it in items or []:
            if it.get("kind") not in ITEM_KINDS or not str(it.get("label") or "").strip():
                raise HTTPException(422, "Each pack item needs a type and a label")
            out.append({"item_id": it.get("item_id") or f"itm_{uuid.uuid4().hex[:8]}", "kind": it["kind"], "ref_id": it.get("ref_id"), "label": str(it["label"]).strip()[:120],
                        "detail": str(it.get("detail") or "")[:1000], "url": it.get("url"), "required": it.get("required", True) is not False})
        return out

    def send_plan(body, start):
        mode = body.get("mode") or "days_before"
        if mode not in ("days_before", "now", "date"):
            raise HTTPException(422, "Choose when to send")
        days = max(0, min(60, int(body.get("days_before") or 7)))
        on = date.today().isoformat() if mode == "now" else str(body.get("send_on") or "")[:10] if mode == "date" else \
            ((date.fromisoformat(start) - timedelta(days=days)).isoformat() if start else date.today().isoformat())
        return {"mode": mode, "days_before": days, "send_on": on}

    # ---------- project details on the workplace ----------
    @api_router.put("/siteops/sites/{site_id}/project")
    async def put_project(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        p = {**(s.get("project") or {}), **{k: body[k] for k in PROJECT_FIELDS if k in body}}
        if isinstance(p.get("ppe"), str):
            p["ppe"] = [x.strip() for x in p["ppe"].split(",") if x.strip()]
        upd = {"project": p}
        if body.get("address") is not None:
            upd["address"] = str(body["address"]).strip()[:200]
        addr = upd.get("address", s.get("address"))
        if (body.get("lat") in (None, "") or body.get("lng") in (None, "")) and (addr != s.get("address") or p.get("lat") is None):
            g = await geocode(addr)
            p["lat"], p["lng"] = g if g else (None, None)
        else:
            p["lat"], p["lng"] = float(p["lat"]), float(p["lng"])
        await db.sites.update_one({"site_id": site_id}, {"$set": {**upd, "updated_at": now_iso()}})
        return project_card({**s, **upd})

    @api_router.get("/siteops/sites/{site_id}/project")
    async def get_project(site_id: str, current_user=Depends(get_current_user_dep)):
        return project_card(await site_of(account_id_for(current_user), site_id))

    # ---------- packs, manager side ----------
    # ---------- documents generated for a project ----------
    def doc_creator(user):
        from policy import require_cap
        require_cap(user, "manage_records", "Only the owner or someone they have given project rights can generate or approve project documents.")
        if group_of(user) == "supervisor":
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner or someone they have given project rights can generate or approve project documents."})

    @api_router.get("/projects/document-options")
    async def doc_options(current_user=Depends(get_current_user_dep)):
        from ai_docs_module import AI_DOC_REGISTRY
        ind = (getattr(current_user, "industry", None) or "trades").lower()
        return [{"doc_type": k, "label": v["label"], "category": v.get("category")} for k, v in (AI_DOC_REGISTRY.get(ind) or {}).items()]

    @api_router.get("/projects/{site_id}/documents")
    async def project_docs(site_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        out = []
        for d in (s.get("project") or {}).get("documents") or []:
            rec = await db.compliance_docs.find_one({"doc_id": d["job_id"]}, {"_id": 0, "status": 1, "reference": 1}) or {}
            out.append({**d, "status": rec.get("status") or "queued", "reference": rec.get("reference")})
        return out

    @api_router.post("/projects/{site_id}/documents")
    async def generate_project_docs(site_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        doc_creator(current_user)
        from ai_docs_module import AI_DOC_REGISTRY
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        ind = (getattr(current_user, "industry", None) or "trades").lower()
        reg = AI_DOC_REGISTRY.get(ind) or {}
        picks = [t for t in body.get("doc_types") or [] if t in reg]
        if not picks:
            raise HTTPException(422, "Choose at least one document to generate")
        route = next(r for r in api_router.routes if getattr(r, "path", "").endswith("/ai-docs/{industry}/{doc_type}/generate"))
        card = project_card(s)
        known = {"site_name": card["project_name"], "project_name": card["project_name"], "site_location": card["address"], "site_address": card["address"], "address": card["address"],
                 "client": card["client_name"], "principal_contractor": card["client_name"], "company_name": card["client_name"], "business_name": card["client_name"],
                 "work_activity": card["scope"], "scope": card["scope"], "task": card["scope"], "state": s.get("state"), "start_date": card["start_date"], "ppe": ", ".join(card["ppe"])}
        done = []
        for t in picks:
            spec = reg[t]
            fields = spec.get("inputs") or spec.get("fields") or []
            inputs = {}
            for f in fields if isinstance(fields, list) else []:
                v = known.get(f["key"]) or (body.get("inputs") or {}).get(f["key"])
                if not v and f.get("required"):
                    v = (f.get("options") or [None])[0] or card["scope"] or f"{card['project_name']} at {card['address'] or 'the site'}"
                if v:
                    inputs[f["key"]] = v
            res = await route.endpoint(industry=ind, doc_type=t, body={"inputs": inputs, "site_id": site_id}, request=request, current_user=current_user)
            job = json.loads(res.body)
            done.append({"doc_type": t, "label": spec["label"], "job_id": job["job_id"], "requested_by": current_user.name, "requested_at": now_iso()})
        await db.sites.update_one({"site_id": site_id}, {"$push": {"project.documents": {"$each": done}}})
        return {"queued": len(done), "documents": done}

    async def project_doc(acct, site_id, doc_id):
        s = await site_of(acct, site_id)
        if not any(d["job_id"] == doc_id for d in (s.get("project") or {}).get("documents") or []):
            raise HTTPException(404, "Document not found on this project")
        rec = await db.compliance_docs.find_one({"doc_id": doc_id, "account_id": acct}, {"_id": 0})
        if not rec:
            raise HTTPException(404, "Document not found")
        return rec

    @api_router.get("/projects/{site_id}/documents/{doc_id}")
    async def review_project_doc(site_id: str, doc_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        rec = await project_doc(account_id_for(current_user), site_id, doc_id)
        return {"doc_id": doc_id, "label": rec.get("label"), "reference": rec.get("reference"), "status": rec.get("status"), "html": md_html(rec.get("content")),
                "approved_by": rec.get("approved_by_name"), "approved_at": rec.get("approved_at")}

    @api_router.get("/projects/{site_id}/documents/{doc_id}/reads")
    async def doc_reads(site_id: str, doc_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        await project_doc(acct, site_id, doc_id)
        out = []
        async for p in db.project_packs.find({"account_id": acct, "site_id": site_id, "deleted_at": None, "status": "sent"}, {"_id": 0}):
            item = next((i for i in p.get("items") or [] if i.get("kind") == "document" and i.get("ref_id") == doc_id), None)
            if not item:
                continue
            async for d in db.pack_deliveries.find({"pack_id": p["pack_id"]}, {"_id": 0}):
                r = await db.pack_reads.find_one({"pack_id": p["pack_id"], "item_id": item["item_id"], "person": {"$in": [d.get("user_id"), d.get("worker_id")]}}, {"_id": 0})
                out.append({"pack_id": p["pack_id"], "item_id": item["item_id"], "worker_id": d.get("worker_id"), "user_id": d.get("user_id"), "name": d.get("name"),
                            "read": bool(r), "read_at": (r or {}).get("at") or (r or {}).get("created_at"), "nudged_at": (d.get("doc_nudges") or {}).get(doc_id)})
        return {"read": sum(x["read"] for x in out), "total": len(out), "people": out}

    @api_router.post("/projects/{site_id}/documents/{doc_id}/nudge")
    async def doc_nudge(site_id: str, doc_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        rec = await project_doc(acct, site_id, doc_id)
        from routes.email_util import send_email
        res = await doc_reads(site_id, doc_id, current_user)
        want = set(body.get("worker_ids") or [])
        sent = 0
        for x in res["people"]:
            if x["read"] or (want and x["worker_id"] not in want):
                continue
            dl = await db.pack_deliveries.find_one({"pack_id": x["pack_id"], "worker_id": x["worker_id"]}, {"_id": 0})
            if x["user_id"]:
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": x["user_id"], "account_id": acct, "type": "project_pack", "tone": "task",
                                                   "title": f"Please read: {rec.get('label')}", "body": f"{current_user.name} asked you to read it before your next shift.",
                                                   "link": f"/dashboard/packs/{x['pack_id']}", "read": False, "created_at": now_iso()})
            if (dl or {}).get("email"):
                try:
                    await send_email(to=dl["email"], subject=f"Please read: {rec.get('label')}", html=f"<p>Hi {x['name'] or 'there'},</p><p>{current_user.name} asked you to read <b>{rec.get('label')}</b> in your project pack before your next shift. Open SafeBase and go to My Work.</p>", account_id=acct, kind="project_pack")
                except Exception as exc:  # noqa: BLE001
                    logger.warning("[pack] nudge email failed: %s", exc)
            await db.pack_deliveries.update_one({"pack_id": x["pack_id"], "worker_id": x["worker_id"]}, {"$set": {f"doc_nudges.{doc_id}": now_iso()}})
            sent += 1
        return {"nudged": sent}

    @api_router.post("/projects/{site_id}/documents/{doc_id}/approve")
    async def approve_project_doc(site_id: str, doc_id: str, current_user=Depends(get_current_user_dep)):
        doc_creator(current_user)
        acct = account_id_for(current_user)
        rec = await project_doc(acct, site_id, doc_id)
        if rec.get("status") != "draft" or not rec.get("content"):
            raise HTTPException(422, "Only a finished draft can be approved")
        await db.compliance_docs.update_one({"doc_id": doc_id, "account_id": acct}, {"$set": {"status": "final", "approved_by": current_user.user_id, "approved_by_name": current_user.name,
                                                                                           "approved_at": now_iso(), "updated_at": now_iso()}})
        added = 0
        async for p in db.project_packs.find({"account_id": acct, "site_id": site_id, "deleted_at": None, "status": {"$in": ["draft", "scheduled", "sent"]}}, {"_id": 0}):
            added += await sync_approved_docs(db, p)
        return {"ok": True, "status": "final", "packs_updated": added}

    @api_router.get("/projects/{site_id}/documents-bundle")
    async def docs_bundle(site_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        card = project_card(s)
        recs = []
        for d in (s.get("project") or {}).get("documents") or []:
            rec = await db.compliance_docs.find_one({"doc_id": d["job_id"], "account_id": acct, "status": {"$in": ["draft", "final"]}}, {"_id": 0})
            if rec and rec.get("content"):
                recs.append(rec)
        if not recs:
            raise HTTPException(404, "No generated documents to bundle yet")
        from docs_pdf import _common_css, _esc
        toc = "".join(f"<li>{_esc(r.get('label'))} <span style='color:#555'>({_esc(r.get('reference') or '')}, {'Approved' if r.get('status') == 'final' else 'Draft, needs review'})</span></li>" for r in recs)
        body = "".join(f"<section style='page-break-before:always'><p style='color:#4338CA;font-weight:700'>{_esc(r.get('reference') or '')} · {'Approved' if r.get('status') == 'final' else 'Draft, needs review'}</p>{md_html(r['content'])}</section>" for r in recs)
        html = (f"<!doctype html><html><head><meta charset='utf-8'><style>{_common_css()} table{{border-collapse:collapse;width:100%}} td,th{{border:1px solid #ccc;padding:4px;font-size:10pt}}</style></head><body>"
                f"<h1>{_esc(card['project_name'])} Project Documents</h1><p>{_esc(card['address'] or '')}</p><p>Client: {_esc(card['client_name'] or 'Not set')} · Starts: {_esc(card['start_date'] or 'Not set')}</p>"
                f"<p>Bundled {datetime.now(timezone.utc).strftime('%d %b %Y')} by {_esc(current_user.name)}. AI generated documents must be reviewed by a qualified person before use.</p><h2>Contents</h2><ol>{toc}</ol>{body}</body></html>")
        import asyncio
        from weasyprint import HTML
        pdf = await asyncio.to_thread(lambda: HTML(string=html).write_pdf())
        fname = "".join(c if c.isalnum() else "-" for c in card["project_name"] or "project")[:60]
        return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}-documents.pdf"'})

    CLOSERS = ("owner", "administrator", "safety_manager", "site_manager")

    @api_router.post("/projects/{site_id}/close")
    async def close_project(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in CLOSERS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Owners, administrators, safety managers and site managers close projects."})
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        reopen = bool(body.get("reopen"))
        if not reopen:
            open_capa = await db.capa_items.count_documents({"account_id": acct, "site_id": site_id, "status": {"$nin": ["closed", "cancelled", "archived"]}})
            if open_capa and not body.get("confirm"):
                raise HTTPException(409, {"error": "OPEN_ITEMS", "message": f"{open_capa} open actions are still linked to this project. Confirm to close it anyway.", "open_actions": open_capa})
        upd = {"project.status": "active", "project.reopened_at": now_iso()} if reopen else {"project.status": "closed", "project.closed_at": now_iso(), "project.closed_by_name": current_user.name, "project.close_note": str(body.get("note") or "")[:500]}
        await db.sites.update_one({"site_id": site_id, **scope(acct)}, {"$set": upd})
        if not reopen:
            await db.project_packs.update_many({"account_id": acct, "site_id": site_id, "status": {"$in": ["draft", "scheduled"]}}, {"$set": {"status": "cancelled", "updated_at": now_iso()}})
        return project_card(await site_of(acct, site_id))

    @api_router.get("/projects/overview")
    async def projects_overview(current_user=Depends(get_current_user_dep)):
        """Every project (site) in one list with the numbers a supervisor tracks."""
        mgr(current_user)
        from policy import site_scope
        acct = account_id_for(current_user)
        ids = site_scope(current_user)
        q = {**scope(acct), "status": {"$ne": "archived"}, **({"site_id": {"$in": ids}} if ids is not None else {})}
        today = date.today().isoformat()
        out = []
        async for s in db.sites.find(q, {"_id": 0}).sort("name", 1).limit(300):
            sid = s["site_id"]
            card = project_card(s)
            crew = await db.workers.count_documents({**scope(acct), "deleted_at": None, "archived_at": None, "site_ids": sid})
            on = {}
            async for e in db.signin_events.find({"site_id": sid, "occurred_at": {"$gte": today}}, {"_id": 0, "person_key": 1, "direction": 1}).sort("occurred_at", 1):
                on[e["person_key"]] = e["direction"] == "in"
            packs = await db.project_packs.find({"account_id": acct, "site_id": sid, "deleted_at": None}, {"_id": 0, "pack_id": 1, "status": 1}).to_list(20)
            unsigned = 0
            async for w in db.swms.find({**scope(acct), "site_id": sid, "deleted_at": None, "status": {"$nin": ["archived", "draft"]}}, {"_id": 0}):
                from routes.swms_signoff import expected_signers, has_signed
                ver = (w.get("signoff") or {}).get("version") or w.get("version") or 1
                for r in await expected_signers(db, acct, w):
                    if not await has_signed(db, w, r, ver) and (w.get("signoff") or not any(x.get("signed") and x.get("name") == r["name"] for x in w.get("workers") or [])):
                        unsigned += 1
            start, end = card["start_date"], card["end_date"]
            status = "upcoming" if start and start > today else "finished" if end and end < today else "active"
            out.append({"site_id": sid, "name": card["project_name"], "project_status": card["project_status"], "client": card["client_name"], "address": s.get("address"), "start_date": start, "end_date": end,
                        "status": status, "crew": crew, "on_site_now": sum(on.values()), "packs": len(packs), "packs_sent": sum(p["status"] == "sent" for p in packs),
                        "swms_unsigned": unsigned, "mapped": bool(card["map_url"])})
        return out

    @api_router.get("/packs/options")
    async def options(site_id: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        s = await site_of(acct, site_id)
        swms = [{"kind": "swms", "ref_id": x["swms_id"], "label": f"Sign SWMS: {x.get('title') or x.get('work_activity') or x.get('reference')}"}
                async for x in db.swms.find({**scope(acct), "status": {"$nin": ["archived"]}, "deleted_at": None, "$or": [{"site_id": site_id}, {"site_id": None}, {"site_id": {"$exists": False}}]},
                                            {"_id": 0, "swms_id": 1, "title": 1, "work_activity": 1, "reference": 1}).limit(100)]
        types = sorted({str(x.get("licence_type") or "").replace("_", " ") async for x in db.licences.find(scope(acct), {"_id": 0, "licence_type": 1}).limit(500) if x.get("licence_type")})
        workers = [{"worker_id": w["worker_id"], "name": w.get("name"), "on_site": site_id in (w.get("site_ids") or [])}
                   async for w in db.workers.find({**scope(acct), "deleted_at": None}, {"_id": 0, "worker_id": 1, "name": 1, "site_ids": 1}).sort("name", 1).limit(1000)]
        return {"project": project_card(s), "items": [{"kind": "induction", "ref_id": site_id, "label": f"Complete the {s.get('name')} site induction"}] + swms,
                "credential_types": types or ["White Card", "First Aid", "Working at Heights", "EWP Licence", "Forklift Licence"], "workers": workers}

    @api_router.get("/packs")
    async def list_packs(site_id: str = "", current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        q = {"account_id": acct, "deleted_at": None, **({"site_id": site_id} if site_id else {})}
        out = []
        async for p in db.project_packs.find(q, {"_id": 0}).sort("created_at", -1).limit(100):
            p["recipients"] = await db.pack_deliveries.count_documents({"pack_id": p["pack_id"]})
            out.append(p)
        return out

    async def save(acct, user, body, existing=None):
        sid = body.get("site_id") or (existing or {}).get("site_id")
        s = await site_of(acct, sid)
        aud = body.get("audience") or (existing or {}).get("audience") or {"mode": "site"}
        if aud.get("mode") not in ("site", "selected"):
            raise HTTPException(422, "Choose who receives the pack")
        if aud["mode"] == "selected" and not aud.get("worker_ids"):
            raise HTTPException(422, "Select at least one worker")
        start = body.get("start_date") or (existing or {}).get("start_date") or (s.get("project") or {}).get("start_date")
        doc = {"site_id": sid, "site_name": s.get("name"), "title": str(body.get("title") or (existing or {}).get("title") or f"{s.get('name')} project pack")[:120],
               "message": str(body.get("message") if body.get("message") is not None else (existing or {}).get("message") or "")[:2000],
               "items": clean_items(body["items"]) if "items" in body else (existing or {}).get("items") or [], "audience": {"mode": aud["mode"], "worker_ids": aud.get("worker_ids") or []},
               "start_date": start, "send": send_plan(body.get("send") or (existing or {}).get("send") or {}, start), "updated_at": now_iso()}
        if not doc["items"]:
            raise HTTPException(422, "Add at least one item to the pack")
        if existing:
            await db.project_packs.update_one({"pack_id": existing["pack_id"]}, {"$set": doc})
            return {**existing, **doc}
        doc.update({"pack_id": f"pck_{uuid.uuid4().hex[:10]}", "account_id": acct, "status": "draft", "created_by": user.name, "created_at": now_iso(), "deleted_at": None, "sent_at": None})
        await db.project_packs.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.post("/packs")
    async def create_pack(body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        return await save(account_id_for(current_user), current_user, body)

    @api_router.put("/packs/{pid}")
    async def update_pack(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        return await save(acct, current_user, body, await pack_of(acct, pid))

    @api_router.delete("/packs/{pid}")
    async def delete_pack(pid: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        await pack_of(acct, pid)
        await db.project_packs.update_one({"pack_id": pid}, {"$set": {"deleted_at": now_iso(), "deleted_by": current_user.name}})
        return {"ok": True}

    @api_router.post("/packs/{pid}/send")
    async def send_pack(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        """now=true sends today; otherwise the pack is scheduled for its send date and goes out with the site-ops sweep."""
        mgr(current_user)
        acct = account_id_for(current_user)
        p = await pack_of(acct, pid)
        if body.get("now") or p["send"]["send_on"] <= date.today().isoformat():
            n = await deliver(db, p)
            return {"status": "sent", "sent": n}
        await db.project_packs.update_one({"pack_id": pid}, {"$set": {"status": "scheduled"}})
        return {"status": "scheduled", "send_on": p["send"]["send_on"], "sent": 0}

    @api_router.get("/packs/{pid}")
    async def pack_detail(pid: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        p = await pack_of(acct, pid)
        rows = []
        async for d in db.pack_deliveries.find({"pack_id": pid}, {"_id": 0}).sort("name", 1):
            w = await db.workers.find_one({"worker_id": d["worker_id"]}, {"_id": 0})
            pr = await progress(db, acct, p, w, d.get("user_id"))
            rows.append({**d, "done": pr["done"], "total": pr["total"], "complete": pr["complete"], "missing": [i["label"] for i in pr["items"] if not i["done"] and i.get("required", True)]})
        return {**p, "recipients": rows, "ready": sum(r["complete"] for r in rows), "can_attend": sum(r.get("rsvp") == "yes" for r in rows), "cannot_attend": sum(r.get("rsvp") == "no" for r in rows)}

    @api_router.post("/packs/{pid}/remind")
    async def remind_pack(pid: str, current_user=Depends(get_current_user_dep)):
        mgr(current_user)
        acct = account_id_for(current_user)
        p = await pack_of(acct, pid)
        from routes.email_util import send_email
        n = 0
        for r in (await pack_detail(pid, current_user))["recipients"]:
            if r["complete"]:
                continue
            if r.get("user_id"):
                await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": r["user_id"], "account_id": acct, "type": "project_pack", "tone": "task",
                                                   "title": f"Reminder from {current_user.name}: finish your {p['title']}", "body": "Still to do: " + ", ".join(r["missing"][:4]),
                                                   "link": f"/dashboard/packs/{pid}", "read": False, "created_at": now_iso()})
            if r.get("email"):
                try:
                    await send_email(to=r["email"], subject=f"Reminder: finish your {p['title']}", html=f"<p>Hi {r['name']},</p><p>Still to do before you start:</p><ul>{''.join(f'<li>{m}</li>' for m in r['missing'])}</ul><p>Open SafeBase, My Work.</p>",
                                     account_id=acct, kind="project_pack")
                except Exception as exc:  # noqa: BLE001
                    logger.warning("[pack] remind email failed: %s", exc)
            n += 1
        return {"reminded": n}

    # ---------- packs, worker side ----------
    async def my_delivery(user, pid):
        w = await my_worker(user)
        keys = [x for x in (user.user_id, (w or {}).get("worker_id")) if x]
        d = await db.pack_deliveries.find_one({"pack_id": pid, "account_id": account_id_for(user), "person": {"$in": keys}}, {"_id": 0}) or \
            await db.pack_deliveries.find_one({"pack_id": pid, "account_id": account_id_for(user), "worker_id": {"$in": keys}}, {"_id": 0})
        if not d:
            raise HTTPException(404, "This pack was not sent to you")
        return d, w

    async def worker_view(user, p, d, w):
        acct = account_id_for(user)
        s = await db.sites.find_one({"site_id": p["site_id"]}, {"_id": 0}) or {"site_id": p["site_id"], "name": p.get("site_name")}
        pr = await progress(db, acct, p, w, user.user_id)
        for i in pr["items"]:
            i["path"] = {"induction": "/dashboard/my-work/" + p["site_id"], "swms": f"/dashboard/swms-sign/{i.get('ref_id')}", "credential": "/dashboard/my-credentials"}.get(i["kind"])
        return {"pack_id": p["pack_id"], "title": p["title"], "message": p.get("message"), "site_id": p["site_id"], "start_date": p.get("start_date"), "sent_at": d["sent_at"],
                "rsvp": d.get("rsvp"), "project": project_card(s), **pr}

    @api_router.get("/packs/mine/list")
    async def my_packs(current_user=Depends(get_current_user_dep)):
        w = await my_worker(current_user)
        keys = [x for x in (current_user.user_id, (w or {}).get("worker_id")) if x]
        out = []
        async for d in db.pack_deliveries.find({"account_id": account_id_for(current_user), "$or": [{"person": {"$in": keys}}, {"worker_id": {"$in": keys}}]}, {"_id": 0}).sort("sent_at", -1).limit(30):
            p = await db.project_packs.find_one({"pack_id": d["pack_id"], "deleted_at": None}, {"_id": 0})
            if p:
                out.append(await worker_view(current_user, p, d, w))
        return out

    @api_router.get("/packs/mine/{pid}")
    async def my_pack(pid: str, current_user=Depends(get_current_user_dep)):
        d, w = await my_delivery(current_user, pid)
        if not d.get("viewed_at"):
            await db.pack_deliveries.update_one({"delivery_id": d["delivery_id"]}, {"$set": {"viewed_at": now_iso()}})
        return await worker_view(current_user, await pack_of(account_id_for(current_user), pid), d, w)

    @api_router.post("/packs/mine/{pid}/items/{item_id}/read")
    async def read_item(pid: str, item_id: str, current_user=Depends(get_current_user_dep)):
        d, w = await my_delivery(current_user, pid)
        p = await pack_of(account_id_for(current_user), pid)
        it = next((i for i in p["items"] if i["item_id"] == item_id), None)
        if not it or it["kind"] not in ("document", "note"):
            raise HTTPException(422, "Only documents and notes are marked as read here")
        await db.pack_reads.update_one({"pack_id": pid, "item_id": item_id, "person": current_user.user_id},
                                       {"$setOnInsert": {"pack_id": pid, "item_id": item_id, "person": current_user.user_id, "name": current_user.name, "at": now_iso()}}, upsert=True)
        return await worker_view(current_user, p, d, w)

    @api_router.get("/packs/mine/{pid}/documents/{doc_id}")
    async def my_pack_doc(pid: str, doc_id: str, current_user=Depends(get_current_user_dep)):
        await my_delivery(current_user, pid)
        p = await pack_of(account_id_for(current_user), pid)
        if not any(i.get("kind") == "document" and i.get("ref_id") == doc_id for i in p.get("items") or []):
            raise HTTPException(404, "This document is not in your pack")
        rec = await db.compliance_docs.find_one({"doc_id": doc_id, "account_id": account_id_for(current_user), "status": "final"}, {"_id": 0, "label": 1, "reference": 1, "content": 1})
        if not rec:
            raise HTTPException(404, "This document is no longer available")
        return {"label": rec.get("label"), "reference": rec.get("reference"), "content": rec.get("content") or "", "html": md_html(rec.get("content"))}

    @api_router.post("/packs/mine/{pid}/rsvp")
    async def rsvp(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        d, _ = await my_delivery(current_user, pid)
        if body.get("answer") not in ("yes", "no"):
            raise HTTPException(422, "Answer yes or no")
        await db.pack_deliveries.update_one({"delivery_id": d["delivery_id"]}, {"$set": {"rsvp": body["answer"], "rsvp_note": str(body.get("note") or "")[:300], "rsvp_at": now_iso()}})
        if body["answer"] == "no":
            p = await pack_of(account_id_for(current_user), pid)
            from routes.oversight import emit
            await emit(db, account_id_for(current_user), "material_change", f"{current_user.name} cannot make the start at {p.get('site_name')}", str(body.get("note") or ""),
                       f"/dashboard/site-ops?pack={pid}", site_id=p["site_id"], roles=["site_supervisor"], recipients=[])
        return {"ok": True, "rsvp": body["answer"]}

    # ---------- my credentials ----------
    @api_router.get("/me/credentials")
    async def my_credentials(current_user=Depends(get_current_user_dep)):
        from routes.site_ops import provenance
        acct = account_id_for(current_user)
        w = await my_worker(current_user)
        ids = [x for x in (current_user.user_id, (w or {}).get("worker_id")) if x]
        lics = await db.licences.find({"$and": [scope(acct), {"$or": [{"worker_id": {"$in": ids}}, {"holder_user_id": current_user.user_id}]},
                                                {"deleted_at": None}, {"archived": {"$ne": True}}]}, {"_id": 0}).to_list(300)
        subs = await db.credential_submissions.find({"account_id": acct, "user_id": current_user.user_id, "status": {"$in": ["pending", "rejected"]}}, {"_id": 0}).sort("created_at", -1).to_list(50)
        renewing = {s.get("renews_licence_id") for s in subs if s["status"] == "pending"}
        rows = []
        for c in lics:
            pv = provenance(c)
            rows.append({"licence_id": c["licence_id"], "type": str(c.get("licence_type") or "Credential").replace("_", " "), "number": c.get("licence_number"),
                         "issuer": c.get("issuing_authority"), "expiry_date": str(c.get("expiry_date") or "")[:10] or None, "status": pv["status"], "days_until_expiry": pv["days_until_expiry"],
                         "provenance": pv["label"], "file_id": c.get("evidence_file_id") or c.get("file_id"), "renewal_pending": c["licence_id"] in renewing,
                         "can_renew": pv["status"] in ("expired", "expiring") and c["licence_id"] not in renewing})
        order = {"expired": 0, "expiring": 1, "pending": 2, "current": 3}
        rows.sort(key=lambda r: (order.get(r["status"], 4), r["expiry_date"] or "9999"))
        return {"credentials": rows, "submissions": subs,
                "counts": {"total": len(rows), "expired": sum(r["status"] == "expired" for r in rows), "expiring": sum(r["status"] == "expiring" for r in rows),
                           "pending": sum(s["status"] == "pending" for s in subs)}}
