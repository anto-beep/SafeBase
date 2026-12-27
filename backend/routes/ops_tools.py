"""System logs, support tickets and the training environment."""
import csv
import io
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from data_isolation import account_id_for
from registers import team_ids

LOG_ROLES = {"owner", "admin", "safety", "safety_lead", "safety_manager", "manager"}
TICKET_CATEGORIES = ["Something is not working", "How do I", "Account and billing", "Data or records", "Feature request", "Access and permissions"]
TICKET_PRIORITIES = ["Low", "Normal", "High", "Urgent"]
TICKET_STATUSES = ["Open", "In progress", "Waiting on you", "Resolved", "Closed"]


def now():
    return datetime.now(timezone.utc).isoformat()


def strip_html(h):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h or "")).strip()


def register_ops_routes(api_router, *, db, get_current_user_dep, admin_deps, create_token):
    import routes.email_util as email_util

    async def log_email(*, to, subject, html, sender, result, account_id=None, kind="system"):
        u = None if account_id else await db.users.find_one({"email": (to or "").lower()}, {"_id": 0, "user_id": 1, "account_id": 1})
        await db.email_log.insert_one({"email_id": f"eml_{uuid.uuid4().hex[:12]}", "kind": kind, "account_id": account_id or (u or {}).get("account_id") or (u or {}).get("user_id"),
                                       "to": to, "from": sender, "subject": subject, "preview": strip_html(html)[:280],
                                       "status": "sent" if result.get("sent") else "failed", "provider_id": result.get("id"),
                                       "error": (result.get("error") or result.get("reason") or "")[:300], "created_at": now()})
    email_util.LOG_SINK["fn"] = log_email

    def require_log_role(user):
        role = (getattr(user, "role_variant", None) or getattr(user, "role", "") or "").lower()
        if role not in LOG_ROLES:
            raise HTTPException(403, "System logs are for owners, admins and safety owners")

    def rx(q):
        return re.compile(re.escape(q), re.I)

    async def tab_rows(user, tab, q, status, date_from, date_to, limit=500):
        acct, ids = await team_ids(db, user)
        rng = {}
        if date_from:
            rng["$gte"] = date_from
        if date_to:
            rng["$lte"] = date_to + "T23:59:59"
        if tab == "emails":
            emails = [u["email"] async for u in db.users.find({"user_id": {"$in": ids}}, {"_id": 0, "email": 1}) if u.get("email")]
            f = {"$or": [{"account_id": acct}, {"to": {"$in": emails}}]}
            fields, coll, tf = ("to", "subject", "preview"), "email_log", "created_at"
        elif tab == "notifications":
            f = {"user_id": {"$in": ids}}
            fields, coll, tf = ("title", "body", "tag", "type"), "notifications", "created_at"
        elif tab == "sms":
            f = {"account_id": acct}
            fields, coll, tf = ("to_name", "body", "to_number"), "sms_log", "created_at"
        else:
            f = {"$or": [{"account_id": acct}, {"user_id": {"$in": ids}}]}
            fields, coll, tf = ("action", "record_type", "record_id", "user_role"), "audit_log", "at"
        parts = [f]
        if q:
            parts.append({"$or": [{k: rx(q)} for k in fields]})
        if status:
            parts.append({"status": status} if tab != "notifications" else {"read": status == "read"})
        if rng:
            parts.append({tf: rng})
        docs = await db[coll].find({"$and": parts}, {"_id": 0}).sort(tf, -1).limit(limit).to_list(limit)
        names = {u["user_id"]: u.get("name") async for u in db.users.find({"user_id": {"$in": ids}}, {"_id": 0, "user_id": 1, "name": 1})}
        out = []
        for d in docs:
            if tab == "emails":
                out.append({"id": d["email_id"], "at": d["created_at"], "to": d["to"], "subject": d["subject"], "status": d["status"], "detail": d.get("error") or d.get("preview")})
            elif tab == "notifications":
                out.append({"id": d.get("notification_id"), "at": d.get("created_at"), "to": names.get(d.get("user_id")) or "Team member", "subject": d.get("title"),
                            "status": "read" if d.get("read") else "unread", "detail": d.get("body"), "channel": d.get("channel") or "in_app"})
            elif tab == "sms":
                out.append({"id": d["sms_id"], "at": d["created_at"], "to": d.get("to_name"), "subject": d.get("body"), "status": d["status"], "detail": d.get("reason")})
            else:
                det = d.get("detail") or {}
                out.append({"id": d.get("audit_id"), "at": d.get("at"), "to": names.get(d.get("user_id")) or d.get("user_id"), "subject": f"{(d.get('action') or '').replace('_', ' ')} {d.get('record_type') or ''}".strip(),
                            "status": d.get("action"), "detail": ", ".join(f"{k}: {v}" for k, v in det.items())[:200] if isinstance(det, dict) else str(det), "record_id": d.get("record_id")})
        return out

    @api_router.get("/system-logs")
    async def system_logs(tab: str = "emails", q: str = "", status: str = "", date_from: str = "", date_to: str = "", current_user=Depends(get_current_user_dep)):
        require_log_role(current_user)
        rows = await tab_rows(current_user, tab, q, status, date_from, date_to)
        statuses = sorted({r["status"] for r in rows if r.get("status")})
        return {"tab": tab, "rows": rows, "statuses": statuses, "total": len(rows),
                "note": "SMS sending is not switched on yet. Messages that would have been texted are listed here." if tab == "sms" else None}

    @api_router.get("/system-logs/export")
    async def export_logs(tab: str = "emails", q: str = "", status: str = "", date_from: str = "", date_to: str = "", current_user=Depends(get_current_user_dep)):
        require_log_role(current_user)
        rows = await tab_rows(current_user, tab, q, status, date_from, date_to, limit=20000)
        s = io.StringIO()
        w = csv.writer(s)
        w.writerow(["When", "Who", "What", "Status", "Detail"])
        for r in rows:
            w.writerow([r["at"], r["to"], r["subject"], r["status"], r["detail"]])
        return StreamingResponse(iter([s.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="system-logs-{tab}.csv"'})

    # Support tickets, answered by the SafeBase team in the internal admin console.
    async def ticket_number():
        r = await db.counters.find_one_and_update({"_id": "support_ticket"}, {"$inc": {"n": 1}}, upsert=True, return_document=True)
        return f"SUP-{r['n']:05d}"

    @api_router.get("/support/meta")
    async def support_meta(current_user=Depends(get_current_user_dep)):
        from plan_gates import plan_of, has
        return {"categories": TICKET_CATEGORIES, "priorities": TICKET_PRIORITIES, "statuses": TICKET_STATUSES,
                "priority_support": has(await plan_of(db, current_user), "priority_support")}

    @api_router.post("/support/tickets")
    async def create_ticket(body: dict, current_user=Depends(get_current_user_dep)):
        need = {"subject": "Subject", "category": "Category", "priority": "Priority", "area": "Where in SafeBase", "description": "What happened",
                "expected": "What you expected", "steps": "Steps to reproduce", "contact_phone": "Best phone number"}
        missing = [v for k, v in need.items() if not str(body.get(k) or "").strip()]
        if missing:
            raise HTTPException(400, f"Fill in every field: {', '.join(missing)}")
        if body["category"] not in TICKET_CATEGORIES or body["priority"] not in TICKET_PRIORITIES:
            raise HTTPException(400, "Choose a category and priority from the list")
        from plan_gates import plan_of, has
        acct = account_id_for(current_user)
        owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "business_name": 1, "company_name": 1})
        t = {"ticket_id": f"tkt_{uuid.uuid4().hex[:10]}", "number": await ticket_number(), "account_id": acct,
             "company": (owner or {}).get("business_name") or (owner or {}).get("company_name"),
             "raised_by": current_user.user_id, "raised_by_name": current_user.name, "raised_by_email": current_user.email,
             **{k: str(body[k]).strip() for k in need}, "attachments": body.get("attachments") or [], "status": "Open",
             "priority_support": has(await plan_of(db, current_user), "priority_support"),
             "messages": [], "created_at": now(), "updated_at": now()}
        await db.support_tickets.insert_one(t)
        if t["attachments"]:
            await db.files.update_many({"file_id": {"$in": t["attachments"]}, "account_id": acct}, {"$set": {"record_type": "support_ticket", "record_id": t["ticket_id"]}})
        t.pop("_id", None)
        return t

    @api_router.get("/support/tickets")
    async def my_tickets(status: str = "", q: str = "", current_user=Depends(get_current_user_dep)):
        f = {"account_id": account_id_for(current_user)}
        if status:
            f["status"] = status
        if q:
            f["$or"] = [{"subject": rx(q)}, {"number": rx(q)}, {"description": rx(q)}]
        return {"tickets": await db.support_tickets.find(f, {"_id": 0}).sort("updated_at", -1).to_list(300)}

    @api_router.get("/support/tickets/{ticket_id}")
    async def ticket(ticket_id: str, current_user=Depends(get_current_user_dep)):
        t = await db.support_tickets.find_one({"ticket_id": ticket_id, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not t:
            raise HTTPException(404, "Ticket not found")
        t["files"] = await db.files.find({"file_id": {"$in": t.get("attachments") or []}}, {"_id": 0, "file_id": 1, "filename": 1, "content_type": 1}).to_list(50)
        return t

    @api_router.post("/support/tickets/{ticket_id}/reply")
    async def reply(ticket_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        text = (body.get("text") or "").strip()
        if not text:
            raise HTTPException(400, "Write a reply first")
        msg = {"by": current_user.name, "from_team": False, "text": text, "attachments": body.get("attachments") or [], "at": now()}
        r = await db.support_tickets.update_one({"ticket_id": ticket_id, "account_id": account_id_for(current_user)},
                                                {"$push": {"messages": msg}, "$set": {"updated_at": now(), "status": "Open"}})
        if not r.matched_count:
            raise HTTPException(404, "Ticket not found")
        return msg

    get_admin = admin_deps["get_current_admin"]

    @api_router.get("/internal-admin/support/tickets")
    async def admin_tickets(status: str = "", admin=Depends(get_admin)):
        f = {"status": status} if status else {}
        return {"tickets": await db.support_tickets.find(f, {"_id": 0}).sort([("priority_support", -1), ("updated_at", -1)]).to_list(500), "statuses": TICKET_STATUSES}

    @api_router.post("/internal-admin/support/tickets/{ticket_id}")
    async def admin_update(ticket_id: str, body: dict, admin=Depends(get_admin)):
        upd = {"updated_at": now()}
        if body.get("status") in TICKET_STATUSES:
            upd["status"] = body["status"]
        op = {"$set": upd}
        if (body.get("text") or "").strip():
            op["$push"] = {"messages": {"by": "SafeBase support", "from_team": True, "text": body["text"].strip(), "at": now()}}
        t = await db.support_tickets.find_one_and_update({"ticket_id": ticket_id}, op, return_document=True, projection={"_id": 0})
        if not t:
            raise HTTPException(404, "Ticket not found")
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": t["raised_by"], "tone": "task", "tag": "Support",
                                           "title": f"{t['number']} is now {t['status']}", "body": (body.get("text") or "")[:200], "link": f"/dashboard/support?ticket={ticket_id}",
                                           "read": False, "created_at": now()})
        return t

    @api_router.get("/internal-admin/support/files/{file_id}")
    async def admin_file(file_id: str, admin=Depends(get_admin)):
        from routes.files_store import _get
        import asyncio
        from fastapi.responses import Response
        d = await db.files.find_one({"file_id": file_id, "record_type": "support_ticket"}, {"_id": 0})
        if not d:
            raise HTTPException(404, "File not found")
        return Response(content=await asyncio.to_thread(_get, d["storage_path"]), media_type=d["content_type"])

    # Training environment: a separate practice account per user, never mixed with live data.
    async def seed_training(tid, industry, name, training=True):
        from training_seed import SEED
        s = SEED.get(industry) or SEED["trades"]
        ts = datetime.now(timezone.utc)
        base = {"account_id": tid, "user_id": tid, "is_training": training, "is_seed": True}
        sites = []
        for i, (sname, addr, state) in enumerate(s["sites"]):
            sid = f"site_trn{uuid.uuid4().hex[:8]}"
            sites.append((sid, sname))
            await db.sites.insert_one({**base, "site_id": sid, "name": sname, "address": addr, "state": state, "status": "active", "site_type": s["site_type"],
                                       "created_at": (ts - timedelta(days=60 - i)).isoformat()})
        for i, (wname, role) in enumerate(s["workers"]):
            await db.workers.insert_one({**base, "worker_id": f"wk_trn{uuid.uuid4().hex[:8]}", "name": wname, "role": role, "email": f"{wname.split()[0].lower()}@practice.example",
                                         "phone": f"04000000{i:02d}", "site_ids": [sites[i % len(sites)][0]], "status": "active", "created_at": (ts - timedelta(days=50 - i)).isoformat()})
        for i, (title, sev, stage) in enumerate(s["incidents"]):
            await db.incident_workflow.insert_one({**base, "incident_id": f"inc_trn{uuid.uuid4().hex[:8]}", "reference": f"INC-TRN-{i + 1:03d}", "title": title, "severity": sev,
                                                   "stage": stage, "site": sites[i % len(sites)][1], "site_id": sites[i % len(sites)][0],
                                                   "created_at": (ts - timedelta(days=40 - i * 6)).isoformat(), "submission": {"description": title}})
        for i, (title, rating) in enumerate(s["risks"]):
            await db.risks.insert_one({**base, "risk_id": f"risk_trn{uuid.uuid4().hex[:8]}", "reference": f"RISK-TRN-{i + 1:03d}", "title": title, "hazard": title,
                                       "risk_rating": rating, "status": "open", "created_at": (ts - timedelta(days=30 - i * 3)).isoformat()})
        for i, (lt, days) in enumerate(s["credentials"]):
            await db.licences.insert_one({**base, "licence_id": f"lic_trn{uuid.uuid4().hex[:8]}", "licence_type": lt, "worker_name": s["workers"][i % len(s["workers"])][0],
                                          "expiry_date": (ts + timedelta(days=days)).date().isoformat(), "status": "active", "created_at": ts.isoformat()})
        for i, (title, rating) in enumerate(s["risks"]):
            lk = {"High": 4, "Extreme": 5, "Medium": 3, "Low": 2}.get(str(rating).title(), 3)
            await db.safety_risks.insert_one({**base, "item_id": f"rsk_trn{uuid.uuid4().hex[:8]}", "module": "risks", "title": title, "category": "Safety", "likelihood": lk, "consequence": 3,
                                              "status": "open", "created_at": (ts - timedelta(days=28 - i * 3)).isoformat(), "updated_at": ts.isoformat()})
        for i, (dtitle, dtype) in enumerate([("Site safety plan", "sssp"), ("Emergency plan", "emergency_plan"), ("Safe work procedure", "sop")]):
            await db.compliance_docs.insert_one({**base, "doc_id": f"doc_trn{uuid.uuid4().hex[:8]}", "reference": f"DOC-TRN-{i + 1:03d}", "doc_type": dtype, "label": dtitle, "title": dtitle,
                                                 "category": "safety", "status": "final" if i else "draft", "version": 1, "site_name": sites[0][1], "created_at": ts.isoformat(), "updated_at": ts.isoformat()})
        for i, (title, sev, stage) in enumerate(s["incidents"][:2]):
            await db.safety_inspections.insert_one({**base, "item_id": f"ins_trn{uuid.uuid4().hex[:8]}", "module": "inspections", "template_name": f"Monthly inspection, {sites[i % len(sites)][1]}",
                                                    "status": "completed", "site": sites[i % len(sites)][1], "created_at": (ts - timedelta(days=14 - i)).isoformat(), "updated_at": ts.isoformat()})
        for i, title in enumerate(s["actions"]):
            await db.capa_items.insert_one({**base, "capa_id": f"capa_trn{uuid.uuid4().hex[:8]}", "title": title, "status": "open" if i % 2 == 0 else "closed",
                                            "due_date": (ts + timedelta(days=7 * (i + 1))).date().isoformat(), "created_at": (ts - timedelta(days=20 - i)).isoformat()})

    import super_access
    super_access.SEED_HOOK["fn"] = seed_training

    TRAINING_COLLS = ("sites", "workers", "incident_workflow", "risks", "safety_risks", "licences", "capa_items", "incidents", "compliance_docs", "safety_inspections",
                      "notifications", "observations", "permits", "files", "custom_dashboards")

    async def training_user(current_user):
        real_id = getattr(current_user, "training_of", None) or current_user.user_id
        real = await db.users.find_one({"user_id": real_id}, {"_id": 0, "password_hash": 0})
        tid = f"trn_{real_id}"
        t = await db.users.find_one({"user_id": tid}, {"_id": 0})
        if not t:
            owner = await db.users.find_one({"user_id": real.get("account_id") or real_id}, {"_id": 0, "plan": 1, "business_name": 1, "company_name": 1})
            t = {"user_id": tid, "email": f"training+{real_id}@practice.safebase.invalid", "name": real.get("name"), "role": real.get("role") or "owner", "role_variant": real.get("role_variant") or "owner",
                 "industry": real.get("industry") or "trades", "business_name": f"{(owner or {}).get('business_name') or (owner or {}).get('company_name') or 'Your business'} (training)",
                 "company_name": "Practice business", "plan": (owner or {}).get("plan") or "enterprise", "is_training": True, "training_of": real_id,
                 "onboarding_complete": True, "subscription_tier": "enterprise", "subscription_status": "active", "created_at": now(),
                 "super_training": bool(real.get("is_super"))}
            await db.users.insert_one(dict(t))
            await seed_training(tid, t["industry"], t["name"])
        return t

    @api_router.post("/training/enter")
    async def enter_training(current_user=Depends(get_current_user_dep)):
        t = await training_user(current_user)
        if current_user.is_super:
            await db.users.update_one({"user_id": t["user_id"]}, {"$set": {"industry": current_user.industry, "super_training": True, "plan": "enterprise"}})
            t["industry"] = current_user.industry
        return {"token": create_token(t["user_id"]), "industry": t["industry"], "business_name": t["business_name"]}

    @api_router.post("/training/reset")
    async def reset_training(current_user=Depends(get_current_user_dep)):
        tid = current_user.user_id if getattr(current_user, "is_training", False) else f"trn_{current_user.user_id}"
        if not tid.startswith("trn_"):
            raise HTTPException(400, "Only the training environment can be reset")
        for c in TRAINING_COLLS:
            await db[c].delete_many({"$or": [{"account_id": tid}, {"user_id": tid}]})
        t = await db.users.find_one({"user_id": tid}, {"_id": 0})
        if t:
            await seed_training(tid, t.get("industry") or "trades", t.get("name"))
        return {"ok": True}

    @api_router.post("/training/users")
    async def add_training_user(body: dict, current_user=Depends(get_current_user_dep)):
        if not getattr(current_user, "is_training", False):
            raise HTTPException(400, "Switch to the training environment first")
        if not (body.get("name") or "").strip() or not (body.get("role") or "").strip():
            raise HTTPException(400, "Name and role are required")
        uid = f"trn_u_{uuid.uuid4().hex[:10]}"
        doc = {"user_id": uid, "account_id": current_user.user_id, "name": body["name"].strip(), "email": f"{uid}@practice.example.com", "role": body["role"],
               "role_variant": body["role"], "is_training": True, "industry": current_user.industry, "created_at": now()}
        await db.users.insert_one(dict(doc))
        return {k: doc[k] for k in ("user_id", "name", "role")}

    CHALLENGES = [
        ("first_incident", "Report an incident", "Lodge a practice incident from start to finish.", "/dashboard/incidents/new", "incident_workflow", {}),
        ("triage", "Triage an incident", "Open an incident and complete the triage stage.", "/dashboard/incidents", "incident_workflow", {"stages_v2.triage.completed_at": {"$exists": True}}),
        ("add_risk", "Add a risk", "Record a hazard and rate it in the risk register.", "/dashboard/risks", "risks", {}),
        ("add_worker", "Add a person", "Add a worker with their role and contact details.", "/dashboard/workers", "workers", {}),
        ("add_site", "Add a location", "Add a site or location with its address.", "/dashboard/sites", "sites", {}),
        ("attach_file", "Attach a photo or file", "Attach a photo or document to any record.", "/dashboard/incidents", "files", {}),
    ]
    BADGES = [("starter", "Getting started", 1), ("practitioner", "Practitioner", 3), ("champion", "Safety champion", len(CHALLENGES))]

    @api_router.get("/training/challenges")
    async def training_challenges(current_user=Depends(get_current_user_dep)):
        if not getattr(current_user, "is_training", False):
            raise HTTPException(400, "Switch to the training environment first")
        tid = current_user.user_id
        t = await db.users.find_one({"user_id": tid}, {"_id": 0, "training_done": 1, "training_badges": 1}) or {}
        done = dict(t.get("training_done") or {})
        out = []
        for key, title, desc, link, coll, extra in CHALLENGES:
            if key not in done:
                q = {"$or": [{"account_id": tid}, {"user_id": tid}], "is_seed": {"$ne": True}, **extra}
                idf = {"incident_workflow": ("incident_id", "^inc_trn"), "risks": ("risk_id", "^risk_trn"), "workers": ("worker_id", "^wk_trn"), "sites": ("site_id", "^site_trn")}.get(coll)
                if idf and key != "triage":
                    q[idf[0]] = {"$not": {"$regex": idf[1]}}
                if key == "triage":
                    q.pop("is_seed")
                if await db[coll].count_documents(q, limit=1):
                    done[key] = now()
            out.append({"key": key, "title": title, "description": desc, "link": link, "done": key in done, "done_at": done.get(key)})
        badges = dict(t.get("training_badges") or {})
        new = []
        for key, label, need in BADGES:
            if key not in badges and len(done) >= need:
                badges[key] = now(); new.append(label)
        await db.users.update_one({"user_id": tid}, {"$set": {"training_done": done, "training_badges": badges}})
        return {"challenges": out, "completed": len(done), "total": len(CHALLENGES), "new_badges": new,
                "badges": [{"key": k, "label": l, "need": n, "earned": k in badges, "earned_at": badges.get(k)} for k, l, n in BADGES]}

    @api_router.get("/training/status")
    async def training_status(request: Request, current_user=Depends(get_current_user_dep)):
        return {"in_training": bool(getattr(current_user, "is_training", False))}
