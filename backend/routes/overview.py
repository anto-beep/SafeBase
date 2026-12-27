"""Account-wide overview for every industry dashboard. Every figure is counted from records that exist."""
from collections import Counter
from datetime import datetime, timedelta, timezone

import re

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import site_scope

INDUSTRY_PANELS = {
    "trades": [("SWMS", "swms", {}, "/dashboard/swms"), ("Toolbox talks", "safety_toolbox_talks", {}, "/dashboard/toolbox-talks"), ("Plant items", "plant", {}, "/dashboard/plant"), ("Contractors", "contractors", {}, "/dashboard/contractors?tab=manager")],
    "hospitality": [("Temperature readings", "temperature_logs", {}, "/dashboard/food-safety"), ("Readings out of range", "temperature_logs", {"in_range": False}, "/dashboard/food-safety"), ("Cleaning tasks", "cleaning_tasks", {}, "/dashboard/food-safety"), ("Approved suppliers", "suppliers", {}, "/dashboard/food-safety")],
    "transport": [("Vehicles", "fleet_vehicles", {}, "/dashboard/cor"), ("Pre-trip checks", "pretrip_inspections", {}, "/dashboard/cor"), ("Vehicles not fit to drive", "pretrip_inspections", {"fit_to_drive": False}, "/dashboard/cor"), ("Fatigue records", "fatigue_logs", {}, "/dashboard/cor")],
    "healthcare": [("Reportable incidents", "sirs_incidents", {}, "/dashboard/care-quality"), ("Not yet submitted", "sirs_incidents", {"status": "pending"}, "/dashboard/care-quality"), ("Registrations tracked", "ahpra_register", {}, "/dashboard/care-quality"), ("Screening clearances", "worker_screening", {}, "/dashboard/care-quality")],
    "retail": [("Lone worker check-ins", "lone_worker_logs", {}, "/dashboard/inductions?tab=lone-worker"), ("Escalated check-ins", "lone_worker_logs", {"escalated": True}, "/dashboard/inductions?tab=lone-worker"), ("Quick inductions", "quick_inducts", {}, "/dashboard/inductions"), ("Customer incidents", "customer_incidents", {}, "/dashboard/incidents")],
}


def register_overview_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/overview/account")
    async def account_overview(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        team = [u["user_id"] for u in await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "user_id": 1}).to_list(500)] or [acct]
        sc = {"$or": [{"account_id": acct}, {"user_id": {"$in": team}}]}
        live = {**sc, "deleted_at": {"$in": [None]}}
        now = datetime.now(timezone.utc)
        today = now.date().isoformat()
        soon = (now + timedelta(days=30)).date().isoformat()
        industry = getattr(current_user, "industry", None) or "trades"

        workers = await db.workers.count_documents(live)
        lic = await db.licences.find(live, {"_id": 0, "expiry_date": 1}).to_list(5000)
        cred = {"current": 0, "expiring": 0, "expired": 0}
        for l in lic:
            e = (l.get("expiry_date") or "")[:10]
            if not e:
                continue
            cred["expired" if e < today else "expiring" if e <= soon else "current"] += 1

        inc = await db.incidents.find(live, {"_id": 0, "created_at": 1, "status": 1, "severity": 1}).to_list(5000)
        async for w in db.incident_workflow.find({**live, "restricted_to.0": {"$exists": False}}, {"_id": 0, "created_at": 1, "stage": 1, "severity": 1}):
            inc.append({"created_at": w.get("created_at"), "severity": w.get("severity"), "status": "closed" if w.get("stage") in ("closed", "close_out_done") else "open"})
        months = []
        for i in range(5, -1, -1):
            y, m = divmod(now.year * 12 + now.month - 1 - i, 12)
            months.append(f"{y}-{m + 1:02d}")
        per_month = Counter((x.get("created_at") or "")[:7] for x in inc)
        open_inc = sum(1 for x in inc if (x.get("status") or "") not in ("closed", "resolved"))

        acts = await db.capa_items.find(live, {"_id": 0, "status": 1, "priority": 1, "due_date": 1}).to_list(5000)
        open_acts = [a for a in acts if (a.get("status") or "open") not in ("closed", "verified", "cancelled")]
        overdue = sum(1 for a in open_acts if (a.get("due_date") or "9999") < today)
        by_pri = Counter((a.get("priority") or "medium").lower() for a in open_acts)

        risks = await db.risks.find(live, {"_id": 0, "residual_level": 1, "inherent_level": 1}).to_list(5000)
        by_level = Counter(((r.get("residual_level") or r.get("inherent_level") or "unrated")).lower() for r in risks)

        panels = []
        for label, coll, extra, path in INDUSTRY_PANELS.get(industry, []):
            panels.append({"label": label, "value": await db[coll].count_documents({**sc, **extra}), "path": path})

        sites = await db.sites.count_documents(live)
        return {
            "industry": industry,
            "sites": sites,
            "workers": workers,
            "credentials": {**cred, "total": sum(cred.values())},
            "credential_rate": round(cred["current"] * 100 / sum(cred.values())) if sum(cred.values()) else None,
            "incidents": {"total": len(inc), "open": open_inc, "by_month": [{"month": m, "count": per_month.get(m, 0)} for m in months]},
            "actions": {"open": len(open_acts), "overdue": overdue, "by_priority": {k: by_pri.get(k, 0) for k in ("critical", "high", "medium", "low")}},
            "risks": {"total": len(risks), "by_level": dict(by_level)},
            "inspections": await db.safety_inspections.count_documents(sc),
            "documents": await db.compliance_docs.count_documents(sc),
            "panels": panels,
        }

    @api_router.get("/sites-map")
    async def sites_map(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        flt = {"account_id": acct, "status": {"$ne": "archived"}}
        ids = site_scope(current_user)
        if ids is not None:
            flt["site_id"] = {"$in": ids}
        team = [u["user_id"] for u in await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "user_id": 1}).to_list(500)] or [acct]
        sc = {"$or": [{"account_id": acct}, {"user_id": {"$in": team}}]}
        out = []
        for st in await db.sites.find(flt, {"_id": 0, "site_id": 1, "name": 1, "address": 1, "lat": 1, "lng": 1, "state": 1}).to_list(500):
            ors = [{"site_id": st["site_id"]}] + ([{"site": re.compile(f"^{re.escape(st['name'])}$", re.I)}] if st.get("name") else [])
            rows = await db.incident_workflow.find({"$and": [sc, {"$or": ors}]}, {"_id": 0, "stage": 1}).to_list(500)
            out.append({**st, "incidents": len(rows), "open_incidents": sum(1 for r in rows if (r.get("stage") or "") not in ("closed", "resolved"))})
        return {"sites": out}

    @api_router.get("/sites/{site_id}/overview")
    async def site_overview(site_id: str, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        ids = site_scope(current_user)
        if ids is not None and site_id not in ids:
            raise HTTPException(403, "You do not have access to this location.")
        site = await db.sites.find_one({"site_id": site_id, "account_id": acct}, {"_id": 0})
        if not site:
            raise HTTPException(404, "Location not found.")
        team = [u["user_id"] for u in await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "user_id": 1}).to_list(500)] or [acct]
        sc = {"$or": [{"account_id": acct}, {"user_id": {"$in": team}}], "deleted_at": {"$in": [None]}}
        labels = [x for x in {site.get("name"), site.get("address")} if x]
        rx = [re.compile(f"^{re.escape(x)}$", re.I) for x in labels]

        def at_site(*fields):
            ors = [{"site_id": site_id}]
            for f in fields:
                ors += [{f: r} for r in rx]
            return {"$and": [sc, {"$or": ors}]}

        wf = await db.incident_workflow.find(at_site("site", "submission.site"), {"_id": 0, "incident_id": 1, "reference": 1, "title": 1, "stage": 1, "created_at": 1}).sort("created_at", -1).to_list(200)
        legacy = await db.incidents.find(at_site("site", "location"), {"_id": 0, "incident_id": 1, "title": 1, "status": 1, "created_at": 1}).sort("created_at", -1).to_list(200)
        incidents = [{"id": x["incident_id"], "number": x.get("reference"), "title": x.get("title"), "status": x.get("stage"), "date": x.get("created_at")} for x in wf]
        incidents += [{"id": x["incident_id"], "number": None, "title": x.get("title"), "status": x.get("status"), "date": x.get("created_at")} for x in legacy]
        inspections = await db.safety_inspections.find(at_site("site", "location"), {"_id": 0, "item_id": 1, "title": 1, "template_name": 1, "status": 1, "created_at": 1, "updated_at": 1}).sort("updated_at", -1).to_list(200)
        documents = await db.compliance_docs.find(at_site("site", "site_address"), {"_id": 0, "doc_id": 1, "reference": 1, "title": 1, "doc_type": 1, "status": 1, "updated_at": 1}).sort("updated_at", -1).to_list(200)
        workers = await db.workers.find({"$and": [sc, {"$or": [{"site_ids": site_id}, *[{"site": r} for r in rx]]}]}, {"_id": 0, "worker_id": 1, "name": 1, "role": 1, "email": 1}).sort("name", 1).to_list(500)
        from routes.sites import PROFILES, COMMON_REQUIRED
        _, _, _, pf = PROFILES.get(current_user.industry or "trades", PROFILES["trades"])
        d = site.get("details") or {}
        miss = [lbl for k, lbl in COMMON_REQUIRED if not str(site.get(k) or "").strip()] + [lbl for k, lbl, _, req, _ in pf if req and not str(d.get(k) or "").strip()]
        total = len(COMMON_REQUIRED) + sum(1 for f in pf if f[3])
        today = datetime.now(timezone.utc).date().isoformat()
        names = [w["name"] for w in workers]
        expired = {x.get("worker_name") for x in await db.licences.find({"$and": [sc, {"worker_name": {"$in": names}}, {"expiry_date": {"$lt": today}}]}, {"_id": 0, "worker_name": 1}).to_list(500)}
        open_inc = sum(1 for i in incidents if (i["status"] or "") not in ("closed", "resolved"))
        recent_insp = sum(1 for i in inspections if str(i.get("updated_at") or i.get("created_at") or "") >= (datetime.now(timezone.utc) - timedelta(days=90)).isoformat())
        parts = [
            {"key": "details", "label": "Location details complete", "weight": 40, "score": round((total - len(miss)) * 100 / total) if total else 100,
             "detail": f"Missing: {', '.join(miss)}" if miss else "Every required detail is filled in", "fix": "/dashboard/sites"},
            {"key": "incidents", "label": "Open incidents", "weight": 20, "score": max(0, 100 - open_inc * 25),
             "detail": f"{open_inc} open" if open_inc else "No open incidents", "fix": "/dashboard/incidents"},
            {"key": "credentials", "label": "Workers with current credentials", "weight": 20, "score": round((len(names) - len(expired)) * 100 / len(names)) if names else 100,
             "detail": f"{len(expired)} of {len(names)} have an expired credential" if expired else "No expired credentials", "fix": "/dashboard/licences"},
            {"key": "inspections", "label": "Inspected in the last 90 days", "weight": 10, "score": 100 if recent_insp else 0,
             "detail": f"{recent_insp} recent inspections" if recent_insp else "No inspection in the last 90 days", "fix": "/dashboard/inspections"},
            {"key": "documents", "label": "Documents on file", "weight": 10, "score": 100 if documents else 0,
             "detail": f"{len(documents)} documents" if documents else "No documents linked yet", "fix": "/dashboard/document-library"},
        ]
        real_inputs = len(incidents) + len(inspections) + len(documents) + len(workers)
        readiness = {"score": round(sum(p["score"] * p["weight"] for p in parts) / 100) if real_inputs >= 3 else None, "parts": parts,
                     "insufficient": real_inputs < 3}
        return {
            "site": site, "readiness": readiness,
            "counts": {"incidents": len(incidents), "open_incidents": sum(1 for i in incidents if (i["status"] or "") not in ("closed", "resolved")),
                       "inspections": len(inspections), "documents": len(documents), "workers": len(workers)},
            "incidents": incidents, "inspections": inspections, "documents": documents, "workers": workers,
        }
