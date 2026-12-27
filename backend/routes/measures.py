"""Measure library (launch spec prompts 15 and 16): central definitions, slicing, period comparison, drill-down, dashboards.

Scope is enforced here on the server using the viewer's policy group and location overlay.
"""
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import site_scope, now_iso

D = lambda name, desc, formula, num, den, grain, basis, excl, dims, industry=None, kind="rate", unit="%": {  # noqa: E731
    "name": name, "description": desc, "formula": formula, "numerator": num, "denominator": den, "grain": grain, "date_basis": basis,
    "excludes": excl, "dimensions": dims, "industry": industry, "kind": kind, "unit": unit, "owner": "SafeBase measure library", "version": 2}
CRED_DIMS = ["site", "credential_type", "role", "employment_type", "verification"]
INC_DIMS = ["site", "severity", "incident_type", "status", "month", "day_of_week"]
MEASURES = {
    "credential_currency": D("Credential currency", "Share of credentials that are current and verified.", "credentials current and verified / credentials held",
                             "Credentials unexpired at the period end and verified", "Credentials held", "Credential", "As at the period end", "Archived workers, deleted credentials", CRED_DIMS),
    "expiry_exposure": D("Expiry exposure", "Credentials lapsing in the next 30, 60 and 90 days.", "count of credentials with expiry inside the window",
                         "Credentials expiring in the next 30 days", "None (count)", "Credential", "Forward looking from today", "Already expired", CRED_DIMS, kind="count", unit="credentials"),
    "overdue_actions": D("Overdue actions", "Open corrective actions past their due date.", "actions past due / actions open", "Open actions due before today",
                         "Open actions", "Corrective action", "Due date", "Closed and archived actions", ["site", "status", "month"]),
    "time_to_close": D("Time to close", "Median and 90th percentile days from an incident being raised to its closure.", "median(closed - raised) in days",
                       "Closed incidents", "None (median)", "Incident", "Date raised", "Open incidents", INC_DIMS, kind="median", unit="days"),
    "open_incidents": D("Open incidents", "Incidents not yet closed.", "count of incidents not closed", "Open incidents", "None (count)", "Incident",
                        "Date raised", "Closed and resolved", INC_DIMS, kind="count", unit="incidents"),
    "incident_frequency": D("Incident frequency", "Incidents per 100 workers in the period.", "incidents / headcount x 100", "Incidents raised in the period",
                            "Active workers (headcount)", "Incident", "Date of occurrence", "Near misses are counted, archived workers are not", INC_DIMS, kind="per100", unit="per 100 workers"),
    "clearance_rate": D("Clearance rate", "Workers cleared for assignment: every credential present, verified and unexpired.", "workers cleared / active workers",
                        "Workers with no clearance blocker", "Active workers", "Worker", "As at today", "Archived workers", ["site", "role", "employment_type"]),
    "prestart_completion": D("Pre-start completion", "Pre-start checks done for each scheduled vehicle shift.", "pre-start checks / scheduled shifts", "Pre-trip inspections",
                             "Scheduled shifts", "Vehicle shift", "Date scheduled", "Cancelled shifts", ["month"], industry="transport"),
    "missed_checkins": D("Missed check-ins", "Lone worker check-ins missed against those expected.", "missed check-ins / expected check-ins", "Missed check-ins",
                         "Expected check-ins", "Check-in", "Date expected", "None", ["month"], industry="retail"),
    "supervisor_cover": D("Supervisor cover", "Shifts with a supervisor rostered.", "shifts with a supervisor / shifts", "Shifts with a supervisor or manager",
                          "Shifts", "Shift", "Date scheduled", "Cancelled shifts", ["month"], industry="hospitality"),
    "time_to_review": D("Time to assessor review", "Hours from provider awareness to assessor review of a reportable incident.", "median(reviewed - aware) in hours",
                        "Reviewed cases", "None (median)", "Regulator case", "First awareness", "Unreviewed cases", ["month"], industry="healthcare", kind="median", unit="hours"),
}
PERIODS = ["this_month", "this_quarter", "fytd", "cytd", "last_30", "last_90", "last_365", "all_time"]
COMPARES = ["none", "previous", "last_year", "two_years"]
MIN_SAMPLE = 5
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def period_range(period, today=None):
    t = today or datetime.now(timezone.utc).date()
    if period == "this_month":
        s = t.replace(day=1)
    elif period == "this_quarter":
        s = date(t.year, 3 * ((t.month - 1) // 3) + 1, 1)
    elif period == "fytd":
        s = date(t.year if t.month >= 7 else t.year - 1, 7, 1)
    elif period == "cytd":
        s = date(t.year, 1, 1)
    elif period in ("last_30", "last_90", "last_365"):
        s = t - timedelta(days=int(period.split("_")[1]))
    else:
        return None, t
    return s, t


def shift_years(d, n):
    try:
        return d.replace(year=d.year - n)
    except ValueError:
        return d.replace(year=d.year - n, day=28)


def compare_range(period, compare):
    s, e = period_range(period)
    if not s or compare == "none":
        return None
    if compare == "previous":
        ln = (e - s).days + 1
        return s - timedelta(days=ln), s - timedelta(days=1)
    n = 1 if compare == "last_year" else 2
    return shift_years(s, n), shift_years(e, n)


def _d(v):
    try:
        return datetime.fromisoformat(str(v)[:19].replace("Z", "")).date()
    except (TypeError, ValueError):
        return None


def _median(xs):
    xs = sorted(xs)
    return xs[len(xs) // 2] if xs else None


def _p90(xs):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(len(xs) * 0.9))] if xs else None


def register_measure_routes(api_router, *, db, get_current_user_dep, worker_blockers=None):
    async def load(user):
        """Records the viewer may see, filtered by account and location overlay."""
        acct = account_id_for(user)
        sc = {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": {"$in": [acct, user.user_id]}}]}
        ids = site_scope(user)
        sites = {s["site_id"]: s["name"] for s in await db.sites.find({"account_id": acct}, {"_id": 0, "site_id": 1, "name": 1}).to_list(2000)}
        wq = {"$and": [sc, {"archived_at": {"$exists": False}}]}
        if ids is not None:
            wq["$and"].append({"site_ids": {"$in": ids}})
        workers = await db.workers.find(wq, {"_id": 0}).to_list(5000)
        wmap = {w["worker_id"]: w for w in workers}
        lics = [x for x in await db.licences.find({"$and": [sc, {"deleted_at": {"$exists": False}}]}, {"_id": 0}).to_list(20000) if x.get("worker_id") in wmap]
        iq = {"$and": [sc, {"archived_at": {"$exists": False}}]}
        if ids is not None:
            iq["$and"].append({"$or": [{"site_id": {"$in": ids}}, {"site": {"$in": [sites[i] for i in ids if i in sites]}}]})
        incidents = await db.incidents.find(iq, {"_id": 0}).to_list(20000)
        cq = {"$and": [sc, {"status": {"$ne": "archived"}}]}
        if ids is not None:
            cq["$and"].append({"site_id": {"$in": ids}})
        capa = await db.capa_items.find(cq, {"_id": 0}).to_list(20000)
        return {"acct": acct, "sites": sites, "workers": workers, "wmap": wmap, "licences": lics, "incidents": incidents, "capa": capa, "user": user}

    def dim_of(key, rec, ctx, dim):
        w = ctx["wmap"].get(rec.get("worker_id")) if key in ("credential_currency", "expiry_exposure") else rec if key == "clearance_rate" else None
        if dim == "site":
            sid = (w or rec).get("site_id") or ((w or rec).get("site_ids") or [None])[0]
            return ctx["sites"].get(sid) or rec.get("site") or "No site"
        if dim == "credential_type":
            return rec.get("licence_type") or "Unknown"
        if dim == "verification":
            return (rec.get("verification_status") or "unverified").title()
        if dim in ("role", "employment_type"):
            return (w or rec).get(dim) or "Not set"
        if dim in ("severity", "incident_type", "status"):
            return str(rec.get(dim) or "Not set").replace("_", " ").title()
        dt = _d(rec.get("occurred_at") or rec.get("created_at") or rec.get("due_date"))
        if dim == "month":
            return dt.strftime("%Y-%m") if dt else "Undated"
        if dim == "day_of_week":
            return WEEKDAYS[dt.weekday()] if dt else "Undated"
        return "All"

    async def records_for(key, ctx, start, end):
        today = datetime.now(timezone.utc).date()
        inrange = lambda v: (_d(v) is not None and (start is None or _d(v) >= start) and _d(v) <= end)  # noqa: E731
        if key == "credential_currency":
            return [x for x in ctx["licences"] if (_d(x.get("created_at")) or end) <= end]
        if key == "expiry_exposure":
            return [x for x in ctx["licences"] if (_d(x.get("expiry_date")) or date.min) >= today and _d(x.get("expiry_date")) <= today + timedelta(days=90)]
        if key == "overdue_actions":
            return [c for c in ctx["capa"] if c.get("status") not in ("closed", "verified", "done") and (_d(c.get("created_at")) or end) <= end]
        if key in ("time_to_close", "open_incidents", "incident_frequency"):
            return [i for i in ctx["incidents"] if inrange(i.get("occurred_at") or i.get("created_at"))]
        if key == "clearance_rate":
            return ctx["workers"]
        acct = ctx["acct"]
        if key == "prestart_completion":
            return await db.shifts.find({"account_id": acct, "status": {"$ne": "cancelled"}}, {"_id": 0}).to_list(5000)
        if key == "supervisor_cover":
            return await db.shifts.find({"account_id": acct, "status": {"$ne": "cancelled"}}, {"_id": 0}).to_list(5000)
        if key == "missed_checkins":
            return await db.lone_worker_logs.find({"account_id": acct}, {"_id": 0}).to_list(5000)
        if key == "time_to_review":
            return await db.regulator_cases.find({"account_id": acct}, {"_id": 0}).to_list(5000)
        return []

    async def evaluate(key, recs, ctx, start, end):
        today = datetime.now(timezone.utc).date()
        if key == "credential_currency":
            ok = sum(1 for x in recs if (_d(x.get("expiry_date")) or date.min) >= end and x.get("verification_status") == "verified")
            return ok, len(recs)
        if key == "expiry_exposure":
            n30 = sum(1 for x in recs if _d(x.get("expiry_date")) <= today + timedelta(days=30))
            return n30, None, {"30_days": n30, "60_days": sum(1 for x in recs if _d(x.get("expiry_date")) <= today + timedelta(days=60)), "90_days": len(recs)}
        if key == "overdue_actions":
            return sum(1 for c in recs if (_d(c.get("due_date")) or date.max) < end), len(recs)
        if key == "time_to_close":
            days = [(_d(i["closed_at"]) - _d(i["created_at"])).days for i in recs if i.get("closed_at") and _d(i.get("created_at")) and _d(i.get("closed_at"))]
            return _median(days), len(days), {"p90": _p90(days)}
        if key == "open_incidents":
            return sum(1 for i in recs if i.get("status") not in ("closed", "resolved")), None
        if key == "incident_frequency":
            return len(recs), len(ctx["workers"])
        if key == "clearance_rate":
            if not worker_blockers:
                return None, len(recs)
            ok = 0
            for w in recs[:500]:
                try:
                    ok += 1 if (await worker_blockers(w["worker_id"], ctx["acct"]))["cleared"] else 0
                except HTTPException:
                    pass
            return ok, len(recs[:500])
        if key == "prestart_completion":
            inspections = await db.pretrip_inspections.count_documents({"account_id": ctx["acct"]})
            return min(inspections, len(recs)), len(recs)
        if key == "supervisor_cover":
            sup = {w["worker_id"] for w in ctx["workers"] if any(t in (w.get("role") or "").lower() for t in ("supervisor", "manager", "lead"))}
            return sum(1 for s in recs if sup & set(s.get("worker_ids") or [])), len(recs)
        if key == "missed_checkins":
            return sum(1 for r in recs if r.get("status") in ("missed", "escalated")), len(recs)
        if key == "time_to_review":
            hrs = [(datetime.fromisoformat(c["reviewed_at"]) - datetime.fromisoformat(c["created_at"])).total_seconds() / 3600 for c in recs if c.get("reviewed_at") and c.get("created_at")]
            return (round(_median(hrs), 1) if hrs else None), len(hrs)
        return None, None

    def shape(key, res):
        m = MEASURES[key]
        num, den = res[0], res[1]
        extra = res[2] if len(res) > 2 else {}
        if m["kind"] == "rate":
            value = round(num / den * 100, 1) if den else None
        elif m["kind"] == "per100":
            value = round(num / den * 100, 1) if den else None
        else:
            value = num
        out = {"value": value, "unit": m["unit"], "numerator": num, "denominator": den, **({"breakdown": extra} if key == "expiry_exposure" else extra)}
        out["too_small"] = m["kind"] in ("rate", "per100") and den is not None and 0 < den < MIN_SAMPLE
        return out

    async def compute(key, user, period="all_time", ctx=None):
        ctx = ctx or await load(user)
        start, end = period_range(period)
        recs = await records_for(key, ctx, start, end)
        return shape(key, await evaluate(key, recs, ctx, start, end))

    async def query(key, user, period="all_time", compare="none", slice_=None):
        if key not in MEASURES:
            raise HTTPException(404, "Unknown measure")
        ctx = await load(user)
        start, end = period_range(period)
        recs = await records_for(key, ctx, start, end)
        cur = shape(key, await evaluate(key, recs, ctx, start, end))
        out = {"key": key, "measure": MEASURES[key], "period": {"key": period, "start": start.isoformat() if start else None, "end": end.isoformat(),
                                                                  "partial": period in ("this_month", "this_quarter", "fytd", "cytd")},
               "current": cur, "computed_at": now_iso(), "freshness": "live"}
        cr = compare_range(period, compare)
        if cr:
            crec = await records_for(key, ctx, cr[0], cr[1])
            prev = shape(key, await evaluate(key, crec, ctx, cr[0], cr[1]))
            out["comparison"] = {"key": compare, "start": cr[0].isoformat(), "end": cr[1].isoformat(), **prev,
                                 "less_data": bool(cur.get("numerator") and (prev.get("numerator") or 0) < 0.5 * cur["numerator"])}
            if cur["value"] is not None and prev["value"] is not None:
                out["change"] = round(cur["value"] - prev["value"], 1)
                out["pct_change"] = round((cur["value"] - prev["value"]) / prev["value"] * 100, 1) if prev["value"] else None
        if slice_:
            groups = {}
            for r in recs:
                groups.setdefault(dim_of(key, r, ctx, slice_), []).append(r)
            rows = []
            for label, rs in sorted(groups.items()):
                if len(rs) < MIN_SAMPLE:
                    rows.append({"label": label, "suppressed": True, "n": None})
                else:
                    rows.append({"label": label, "suppressed": False, "n": len(rs), **shape(key, await evaluate(key, rs, ctx, start, end))})
            out["breakdown"] = {"dimension": slice_, "rows": rows}
        return out

    @api_router.get("/measures")
    async def list_measures(industry: str = None, current_user=Depends(get_current_user_dep)):
        ind = industry or (getattr(current_user, "industry", None) or "trades")
        ctx = await load(current_user)
        out = []
        for k, m in MEASURES.items():
            if m["industry"] and m["industry"] != ind:
                continue
            out.append({"key": k, **m, "result": await compute(k, current_user, ctx=ctx), "computed_at": now_iso(), "freshness": "live"})
        return {"measures": out, "periods": PERIODS, "compares": COMPARES}

    @api_router.get("/measures/{key}/query")
    async def query_measure(key: str, period: str = "all_time", compare: str = "none", slice: str = None, current_user=Depends(get_current_user_dep)):
        if period not in PERIODS or compare not in COMPARES:
            raise HTTPException(400, "Unknown period or comparison")
        if slice and slice not in MEASURES.get(key, {}).get("dimensions", []):
            raise HTTPException(400, "This measure cannot be broken down by that dimension")
        return await query(key, current_user, period, compare, slice)

    @api_router.get("/measures/{key}/records")
    async def drill(key: str, period: str = "all_time", slice: str = None, value: str = None, current_user=Depends(get_current_user_dep)):
        if key not in MEASURES:
            raise HTTPException(404, "Unknown measure")
        ctx = await load(current_user)
        start, end = period_range(period)
        recs = await records_for(key, ctx, start, end)
        if slice and value is not None:
            recs = [r for r in recs if dim_of(key, r, ctx, slice) == value]
        if slice and value is not None and 0 < len(recs) < MIN_SAMPLE:
            return {"records": [], "suppressed": True, "count": None, "computed_at": now_iso()}
        rows = []
        for r in recs[:1000]:
            w = ctx["wmap"].get(r.get("worker_id"), {})
            rows.append({"id": r.get("licence_id") or r.get("incident_id") or r.get("capa_id") or r.get("worker_id") or r.get("id"),
                         "title": r.get("title") or r.get("licence_type") or r.get("name") or r.get("description") or "Record",
                         "who": w.get("name") or r.get("owner_name") or "", "site": dim_of(key, r, ctx, "site") if "site" in MEASURES[key]["dimensions"] else "",
                         "status": r.get("status") or r.get("verification_status") or "", "date": (r.get("expiry_date") or r.get("due_date") or r.get("occurred_at") or r.get("created_at") or "")[:10],
                         "link": "/dashboard/licences" if r.get("licence_id") else "/dashboard/incidents" if r.get("incident_id") else "/dashboard/capa" if r.get("capa_id") else "/dashboard/workers"})
        return {"records": rows, "count": len(recs), "suppressed": False, "computed_at": now_iso()}

    @api_router.get("/measures/{key}")
    async def one_measure(key: str, current_user=Depends(get_current_user_dep)):
        if key not in MEASURES:
            raise HTTPException(404, "Unknown measure")
        return {"key": key, **MEASURES[key], "result": await compute(key, current_user), "computed_at": now_iso()}

    # ---------- dashboards users build themselves ----------
    W = lambda m, t, slice_=None, period="all_time", compare="none", w=4: {"measure": m, "chart": t, "slice": slice_, "period": period, "compare": compare, "w": w}  # noqa: E731
    TEMPLATES = {
        "trades": ("Trades overview", [W("credential_currency", "kpi"), W("clearance_rate", "kpi"), W("expiry_exposure", "kpi"), W("open_incidents", "bar", "severity", w=6), W("credential_currency", "table", "site", w=6)]),
        "hospitality": ("Venue overview", [W("credential_currency", "kpi"), W("supervisor_cover", "kpi"), W("open_incidents", "kpi"), W("incident_frequency", "bar", "month", "last_365", w=12)]),
        "transport": ("Fleet overview", [W("prestart_completion", "kpi"), W("credential_currency", "kpi"), W("open_incidents", "kpi"), W("expiry_exposure", "table", "credential_type", w=12)]),
        "healthcare": ("Care overview", [W("time_to_review", "kpi"), W("credential_currency", "kpi"), W("open_incidents", "kpi"), W("incident_frequency", "bar", "severity", w=12)]),
        "retail": ("Store overview", [W("missed_checkins", "kpi"), W("credential_currency", "kpi"), W("open_incidents", "kpi"), W("open_incidents", "bar", "site", w=12)]),
        "safety_manager": ("Safety manager week", [W("overdue_actions", "gauge"), W("time_to_close", "kpi", period="last_90", compare="previous"), W("incident_frequency", "kpi", period="fytd", compare="last_year"), W("open_incidents", "table", "site", w=12)]),
        "site_manager": ("My sites today", [W("clearance_rate", "kpi"), W("expiry_exposure", "kpi"), W("overdue_actions", "kpi"), W("credential_currency", "bar", "credential_type", w=12)]),
    }

    def scope_q(user):
        return {"account_id": account_id_for(user), "archived_at": {"$exists": False}}

    @api_router.get("/dashboards/templates")
    async def templates(current_user=Depends(get_current_user_dep)):
        ind = getattr(current_user, "industry", None) or "trades"
        allowed = [k for k in TEMPLATES if k == ind or k in ("safety_manager", "site_manager")]
        return {"templates": [{"key": k, "name": n, "widgets": [x for x in w if not MEASURES[x["measure"]]["industry"] or MEASURES[x["measure"]]["industry"] == ind]} for k, (n, w) in TEMPLATES.items() if k in allowed]}

    @api_router.get("/dashboards")
    async def list_dashboards(current_user=Depends(get_current_user_dep)):
        from policy import group_of
        q = {**scope_q(current_user), "$or": [{"owner_id": current_user.user_id}, {"shared_with": {"$in": ["all", group_of(current_user)]}}]}
        return {"dashboards": await db.dashboards.find(q, {"_id": 0}).sort("updated_at", -1).to_list(200)}

    def clean_widgets(ws, ind):
        out = []
        for w in ws or []:
            if w.get("chart") == "text":
                out.append({"id": w.get("id") or uuid.uuid4().hex[:8], "chart": "text", "text": str(w.get("text") or "")[:2000], "w": int(w.get("w") or 12)})
                continue
            if w.get("measure") not in MEASURES:
                raise HTTPException(400, "Every widget reads from a measure in the library")
            if MEASURES[w["measure"]]["industry"] and MEASURES[w["measure"]]["industry"] != ind:
                raise HTTPException(403, "That measure belongs to another industry")
            out.append({"id": w.get("id") or uuid.uuid4().hex[:8], "measure": w["measure"], "chart": w.get("chart") or "kpi", "slice": w.get("slice") or None,
                        "period": w.get("period") if w.get("period") in PERIODS else "all_time", "compare": w.get("compare") if w.get("compare") in COMPARES else "none",
                        "w": max(3, min(12, int(w.get("w") or 4)))})
        return out

    @api_router.post("/dashboards")
    async def create_dashboard(body: dict, current_user=Depends(get_current_user_dep)):
        ind = getattr(current_user, "industry", None) or "trades"
        if body.get("template") and body["template"] not in (ind, "safety_manager", "site_manager"):
            raise HTTPException(403, "Dashboards can only use your own industry's templates")
        tpl = TEMPLATES.get(body.get("template"))
        name = (body.get("name") or (tpl[0] if tpl else "")).strip()
        if not name:
            raise HTTPException(400, "Name the dashboard")
        doc = {"dashboard_id": f"dsh_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "owner_id": current_user.user_id, "owner_name": current_user.name,
               "name": name, "widgets": clean_widgets(body.get("widgets") or (tpl[1] if tpl else []), ind), "shared_with": [], "schedule": None,
               "created_at": now_iso(), "updated_at": now_iso()}
        await db.dashboards.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.put("/dashboards/{dashboard_id}")
    async def update_dashboard(dashboard_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        d = await db.dashboards.find_one({**scope_q(current_user), "dashboard_id": dashboard_id, "owner_id": current_user.user_id}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Only the creator can edit this dashboard")
        upd = {"updated_at": now_iso()}
        if "name" in body:
            upd["name"] = str(body["name"]).strip() or d["name"]
        if "widgets" in body:
            upd["widgets"] = clean_widgets(body["widgets"], getattr(current_user, "industry", None) or "trades")
        if "shared_with" in body:
            upd["shared_with"] = [g for g in body["shared_with"] if g in ("all", "owner", "safety_manager", "site_manager", "supervisor", "worker", "external")]
        if "schedule" in body:
            s = body["schedule"] or None
            if s and s.get("frequency") not in ("daily", "weekly", "monthly", "quarter_end"):
                raise HTTPException(400, "Choose daily, weekly, monthly or quarter end")
            upd["schedule"] = s and {"frequency": s["frequency"], "recipients": s.get("recipients") or [], "format": s.get("format") or "link"}
        await db.dashboards.update_one({"dashboard_id": dashboard_id}, {"$set": upd})
        return {**d, **upd}

    @api_router.delete("/dashboards/{dashboard_id}")
    async def archive_dashboard(dashboard_id: str, current_user=Depends(get_current_user_dep)):
        res = await db.dashboards.update_one({**scope_q(current_user), "dashboard_id": dashboard_id, "owner_id": current_user.user_id}, {"$set": {"archived_at": now_iso()}})
        if not res.matched_count:
            raise HTTPException(404, "Only the creator can archive this dashboard")
        return {"archived": True}

    @api_router.get("/dashboards/{dashboard_id}/render")
    async def render(dashboard_id: str, current_user=Depends(get_current_user_dep)):
        from policy import group_of
        d = await db.dashboards.find_one({**scope_q(current_user), "dashboard_id": dashboard_id,
                                          "$or": [{"owner_id": current_user.user_id}, {"shared_with": {"$in": ["all", group_of(current_user)]}}]}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Dashboard not found")
        out = []
        for w in d["widgets"]:
            if w["chart"] == "text":
                out.append({**w, "result": None})
                continue
            out.append({**w, "result": await query(w["measure"], current_user, w["period"], w["compare"], w.get("slice"))})
        scope = site_scope(current_user)
        return {**d, "widgets": out, "viewer_scope": "Every site" if scope is None else f"{len(scope)} assigned sites", "computed_at": now_iso()}
