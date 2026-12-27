"""Ask SafeBase: a governed answer layer over a fixed catalogue of deterministic metrics.
No model computes a number. Every answer cites its records, states its interpretation and is logged."""
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from registers import REGISTERS, build_query, row_summary, scope

CLOSED = ["closed", "resolved", "complete", "completed", "done", "cancelled"]
T = lambda: datetime.now(timezone.utc).date().isoformat()  # noqa: E731
METRICS = [
    ("open_incidents", "Open incidents", "incidents", ("open incident", "incidents open", "unresolved incident", "outstanding incident"), lambda: {"status": {"$nin": CLOSED}}, "/dashboard/incidents"),
    ("serious_incidents", "Serious or critical incidents", "incidents", ("serious incident", "critical incident", "notifiable"), lambda: {"severity": {"$in": ["serious", "critical", "major"]}}, "/dashboard/incidents"),
    ("incidents", "Incidents recorded", "incidents", ("incident",), lambda: {}, "/dashboard/incidents"),
    ("overdue_actions", "Overdue corrective actions", "actions", ("overdue action", "late action", "overdue capa", "actions overdue"), lambda: {"status": {"$nin": CLOSED}, "due_date": {"$lt": T(), "$nin": [None, ""]}}, "/dashboard/capa"),
    ("open_actions", "Open corrective actions", "actions", ("open action", "open capa", "corrective action", "actions open"), lambda: {"status": {"$nin": CLOSED}}, "/dashboard/capa"),
    ("expired_credentials", "Expired credentials", "credentials", ("expired licen", "expired credential", "expired ticket", "lapsed licen"), lambda: {"expiry_date": {"$lt": T(), "$nin": [None, ""]}}, "/dashboard/licences"),
    ("expiring_credentials", "Credentials expiring in the next 30 days", "credentials", ("expiring", "expire soon", "due to expire", "renewal"), lambda: {"expiry_date": {"$gte": T(), "$lte": (datetime.now(timezone.utc).date() + timedelta(days=30)).isoformat()}}, "/dashboard/licences"),
    ("credentials", "Credentials on file", "credentials", ("licen", "credential", "ticket"), lambda: {}, "/dashboard/licences"),
    ("high_risks", "High or extreme residual risks", "risks", ("high risk", "extreme risk", "biggest risk", "top risk"), lambda: {"$or": [{"residual_rating": {"$in": ["high", "extreme", "High", "Extreme"]}}, {"residual_level": {"$in": ["high", "extreme", "High", "Extreme"]}}]}, "/dashboard/risk-register"),
    ("overdue_reviews", "Risks overdue for review", "risks", ("overdue review", "review overdue", "risk review"), lambda: {"next_review_date": {"$lt": T(), "$nin": [None, ""]}}, "/dashboard/risk-register"),
    ("risks", "Risks in the register", "risks", ("risk",), lambda: {}, "/dashboard/risk-register"),
    ("inspections", "Inspections", "inspections", ("inspection", "audit"), lambda: {}, "/dashboard/inspections"),
    ("workers", "Workers", "workers", ("worker", "staff", "people", "employee"), lambda: {}, "/dashboard/workers"),
    ("documents", "Documents", "documents", ("document", "policy", "procedure"), lambda: {}, "/dashboard/document-library"),
    ("swms", "SWMS", "swms", ("swms", "safe work method"), lambda: {}, "/dashboard/swms"),
    ("hazards", "Hazards", "risk_hazards", ("hazard",), lambda: {}, "/dashboard/risk-library/hazard"),
    ("controls", "Controls", "risk_controls", ("control",), lambda: {}, "/dashboard/risk-library/control"),
    ("toolbox", "Toolbox talks", "toolbox_talks", ("toolbox", "prestart", "pre-start talk"), lambda: {}, "/dashboard/toolbox-talks"),
]
INJECTION = re.compile(r"(ignore (all|previous|the above)|system prompt|you are now|disregard|act as)", re.I)


def _range(q):
    today = datetime.now(timezone.utc).date()
    ql = q.lower()
    m = re.search(r"last (\d{1,3}) days", ql)
    if m:
        return (today - timedelta(days=int(m.group(1)))).isoformat(), today.isoformat(), f"the last {m.group(1)} days"
    if "this month" in ql:
        return today.replace(day=1).isoformat(), today.isoformat(), "this month"
    if "last month" in ql:
        end = today.replace(day=1) - timedelta(days=1)
        return end.replace(day=1).isoformat(), end.isoformat(), "last month"
    if "this year" in ql:
        return today.replace(month=1, day=1).isoformat(), today.isoformat(), "this calendar year"
    if "last year" in ql:
        return f"{today.year - 1}-01-01", f"{today.year - 1}-12-31", f"calendar year {today.year - 1}"
    if "financial year" in ql or " fy" in ql:
        start = today.replace(month=7, day=1) if today.month >= 7 else today.replace(year=today.year - 1, month=7, day=1)
        return start.isoformat(), today.isoformat(), "this financial year"
    return None, None, "all time"


def register_ask_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/ask/catalogue")
    async def ask_catalogue(current_user=Depends(get_current_user_dep)):
        return [{"key": k, "label": l, "examples": [kw for kw in kws[:2]]} for k, l, _r, kws, _f, _p in METRICS]

    @api_router.post("/ask")
    async def ask(body: dict, current_user=Depends(get_current_user_dep)):
        q = str(body.get("question") or "").strip()[:300]
        if len(q) < 3:
            raise HTTPException(400, "Type a question, for example: How many open incidents at Parramatta this month?")
        acct = account_id_for(current_user)
        ql = q.lower()
        metric = next((m for m in METRICS if any(kw in ql for kw in m[3])), None)
        sites = [s["name"] for s in await db.sites.find({"$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0, "name": 1}).to_list(500) if s.get("name")]
        site = next((s for s in sites if s.lower() in ql), None)
        df, dt, period = _range(q)
        log = {"answer_id": f"ans_{uuid.uuid4().hex[:12]}", "account_id": acct, "user_id": current_user.user_id, "user": current_user.name, "question": q,
               "at": datetime.now(timezone.utc).isoformat(), "engine": "deterministic-catalogue-v1", "model_version": None, "injection_flag": bool(INJECTION.search(q))}
        if not metric:
            out = {"kind": "clarify", "message": "That question is not in the metrics catalogue, so no number was computed. Pick one of these, or search your records.",
                   "suggestions": [m[1] for m in METRICS[:8]]}
            await db.ask_log.insert_one({**log, **out})
            return {**out, "answer_id": log["answer_id"]}
        key, label, reg, _kws, flt, path = metric
        _l, coll, _idf, _t = REGISTERS[reg]
        sc = await scope(db, current_user)
        query = build_query(sc, "active", None, None, df, dt)
        extra = flt()
        parts = [query] + ([extra] if extra else [])
        if site:
            parts.append({"$or": [{"site": site}, {"site_name": site}, {"location": site}]})
        rows = await db[coll].find({"$and": parts}, {"_id": 0}).sort("created_at", -1).to_list(5000)
        recs = [row_summary(reg, r) for r in rows]
        interp = f"Counted {label.lower()} for {('site ' + site) if site else 'all sites you can see'}, {period}{f' ({df} to {dt})' if df else ''}. Deleted and archived records are excluded."
        if not rows and df:
            msg = f"I do not know of any {label.lower()} {period}. Either none were recorded, or they were recorded outside this period."
        else:
            msg = None
        out = {"kind": "metric", "metric": key, "label": label, "value": len(rows), "interpretation": interp, "site": site, "date_from": df, "date_to": dt,
               "records": recs[:200], "record_count": len(recs), "path": path, "empty_reason": msg}
        await db.ask_log.insert_one({**log, "kind": "metric", "metric": key, "filters": {"site": site, "date_from": df, "date_to": dt}, "value": len(rows), "record_ids": [r["id"] for r in recs]})
        return {**out, "answer_id": log["answer_id"]}

    @api_router.get("/ask/log")
    async def ask_history(current_user=Depends(get_current_user_dep)):
        return await db.ask_log.find({"account_id": account_id_for(current_user)}, {"_id": 0, "record_ids": 0}).sort("at", -1).to_list(100)
