"""One registry of every register, shared by screen insights, exports and custom dashboards."""
import re

from data_isolation import account_id_for

# key: (label, collection, id field, title fields)
REGISTERS = {
    "incidents": ("Incidents", "incident_workflow", "incident_id", ("title", "reference")),
    "legacy_incidents": ("Incident log", "incidents", "incident_id", ("title",)),
    "risks": ("Risk register", "risks", "risk_id", ("title", "hazard")),
    "risk_hazards": ("Hazards", "library_hazard", "id", ("name",)),
    "assets": ("Assets", "assets", "asset_id", ("name", "asset_number")),
    "consultations": ("Consultation records", "consultation_records", "consultation_id", ("title",)),
    "risk_controls": ("Controls", "library_control", "id", ("name",)),
    "risk_tasks": ("Tasks", "library_task", "id", ("name",)),
    "risk_activities": ("Activities", "library_activity", "id", ("name",)),
    "actions": ("Corrective actions", "capa_items", "capa_id", ("title", "description")),
    "workers": ("Workers", "workers", "worker_id", ("name",)),
    "credentials": ("Credentials", "licences", "licence_id", ("licence_type", "worker_name")),
    "sites": ("Locations", "sites", "site_id", ("name",)),
    "documents": ("Documents", "compliance_docs", "doc_id", ("title",)),
    "inspections": ("Inspections", "safety_inspections", "item_id", ("title", "template_name")),
    "swms": ("SWMS", "swms", "swms_id", ("title", "job_title")),
    "permits": ("Permits to work", "permits", "permit_id", ("title", "permit_type")),
    "injury_cases": ("Injury cases", "injury_cases", "case_id", ("worker_name",)),
    "observations": ("Observations", "observations", "observation_id", ("description", "title")),
    "meetings": ("Meetings", "meetings", "meeting_id", ("title",)),
    "drills": ("Emergency drills", "drills", "drill_id", ("title", "drill_type")),
    "events": ("Events", "events", "event_id", ("title", "name")),
    "contractors": ("Contractors", "contractors", "contractor_id", ("business_name", "name")),
    "visitors": ("Visitors", "visitors", "visitor_id", ("name",)),
    "quality_ncrs": ("Non conformances", "quality_ncrs", "id", ("title",)),
    "env_aspects": ("Environmental aspects", "env_aspects", "id", ("title", "aspect")),
    "enterprise_risks": ("Enterprise risks", "enterprise_risks", "id", ("title",)),
    "psy_surveys": ("Psychosocial surveys", "psy_surveys", "survey_id", ("title",)),
    "toolbox_talks": ("Toolbox talks", "safety_toolbox_talks", "item_id", ("title", "topic")),
    "plant": ("Plant", "safety_plant", "item_id", ("title", "name")),
    "substances": ("Substances", "safety_substances", "item_id", ("title", "name")),
    "temperature_logs": ("Temperature logs", "temperature_logs", "log_id", ("unit_name", "unit")),
    "cleaning": ("Cleaning tasks", "cleaning_tasks", "task_id", ("task", "title")),
    "allergens": ("Allergen register", "allergen_register", "item_id", ("dish", "name")),
    "fatigue": ("Fatigue logs", "fatigue_logs", "log_id", ("driver_name",)),
    "pretrip": ("Pre-trip inspections", "pretrip_inspections", "inspection_id", ("vehicle", "rego")),
    "fleet": ("Fleet vehicles", "fleet_vehicles", "vehicle_id", ("rego", "name")),
    "nhvr": ("NHVR occurrences", "nhvr_occurrences", "occurrence_id", ("title", "description")),
    "sirs": ("SIRS incidents", "sirs_incidents", "incident_id", ("title", "summary")),
    "ndis": ("NDIS reportable incidents", "ndis_reportable", "incident_id", ("title", "category")),
    "ahpra": ("AHPRA register", "ahpra_register", "reg_id", ("practitioner_name", "name")),
    "lone_worker": ("Lone worker logs", "lone_worker_logs", "checkin_id", ("worker_name",)),
    "customer_incidents": ("Customer incidents", "customer_incidents", "incident_id", ("title", "description")),
    "regulator_cases": ("Regulator cases", "regulator_cases", "case_id", ("title", "regulator")),
    "health_records": ("Health monitoring", "health_records", "record_id", ("type_label",)),
}
STATUS_FIELDS = ("status", "stage", "state", "severity")
DATE_FIELDS = ("created_at", "occurred_at", "date", "updated_at")
SITE_FIELDS = ("site_name", "site", "location", "venue", "store")
HIDE = {"_id", "account_id", "user_id", "password_hash", "audit_log", "submission", "embedding"}


async def team_ids(db, user):
    acct = account_id_for(user)
    ids = [u["user_id"] for u in await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "user_id": 1}).to_list(500)]
    return acct, ids or [acct]


async def scope(db, user):
    acct, ids = await team_ids(db, user)
    return {"$or": [{"account_id": acct}, {"user_id": {"$in": ids}}]}


def state_filter(state):
    archived = {"$or": [{"archived_at": {"$nin": [None]}}, {"status": "archived"}]}
    deleted = {"$or": [{"deleted_at": {"$nin": [None]}}, {"is_deleted": True}]}
    if state == "archived":
        return archived
    if state == "deleted":
        return deleted
    if state == "all":
        return {}
    return {"$nor": [archived, deleted]}


def record_state(d):
    if d.get("deleted_at") or d.get("is_deleted"):
        return "deleted"
    if d.get("archived_at") or d.get("status") == "archived":
        return "archived"
    return "active"


def pick(d, fields):
    return next((d.get(f) for f in fields if d.get(f) not in (None, "")), None)


def flat(d, prefix=""):
    out = {}
    for k, v in d.items():
        if k in HIDE:
            continue
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flat(v, f"{key}."))
        elif isinstance(v, list):
            out[key] = ", ".join(str(x.get("name") or x.get("label") or x) if isinstance(x, dict) else str(x) for x in v[:20])
        else:
            out[key] = v
    return out


def humanise(field):
    w = field.split(".")[-1].replace("_", " ").strip()
    return w[:1].upper() + w[1:]


async def fields_for(db, coll, sc):
    seen = {}
    async for d in db[coll].find(sc, {"_id": 0}).sort("_id", -1).limit(40):
        for k, v in flat(d).items():
            if k not in seen and v not in (None, ""):
                seen[k] = "number" if isinstance(v, (int, float)) and not isinstance(v, bool) else "date" if isinstance(v, str) and re.match(r"^\d{4}-\d{2}-\d{2}", v) else "text"
    def label(k):
        parts = k.split(".")
        return humanise(k) if len(parts) == 1 else f"{humanise(parts[-2])}: {humanise(k).lower()}"
    out = [{"key": k, "label": label(k), "type": t} for k, t in seen.items()]
    return sorted(out, key=lambda f: (f["key"].endswith("_id") or f["key"] == "id", f["label"]))


def build_query(sc, state="active", q=None, filters=None, date_from=None, date_to=None):
    parts = [sc]
    sf = state_filter(state)
    if sf:
        parts.append(sf)
    if q:
        rx = re.compile(re.escape(q), re.I)
        parts.append({"$or": [{f: rx} for f in ("title", "name", "reference", "description", "worker_name", "hazard", "site_name", "location", "business_name", "licence_type")]})
    for k, v in (filters or {}).items():
        if v not in (None, ""):
            parts.append({k: v if not isinstance(v, str) else re.compile(f"^{re.escape(v)}$", re.I)})
    if date_from or date_to:
        rng = {}
        if date_from:
            rng["$gte"] = date_from
        if date_to:
            rng["$lte"] = date_to + "T23:59:59"
        parts.append({"created_at": rng})
    return {"$and": parts}


def row_summary(key, d):
    _, _, idf, titles = REGISTERS[key]
    return {"id": d.get(idf) or d.get("id"), "number": d.get("reference") or d.get("record_number"), "title": pick(d, titles) or "Untitled",
            "status": pick(d, STATUS_FIELDS), "site": pick(d, SITE_FIELDS), "date": pick(d, DATE_FIELDS), "state": record_state(d)}


async def group_counts(db, coll, query, field, by_month=False, limit=12):
    if by_month:
        pipe = [{"$match": query}, {"$group": {"_id": {"$substrCP": [{"$ifNull": [f"${field}", ""]}, 0, 7]}, "n": {"$sum": 1}}}, {"$sort": {"_id": 1}}]
    else:
        pipe = [{"$match": query}, {"$group": {"_id": {"$ifNull": [f"${field}", "Not set"]}, "n": {"$sum": 1}}}, {"$sort": {"n": -1}}, {"$limit": limit}]
    out = []
    async for r in db[coll].aggregate(pipe):
        k = r["_id"]
        if isinstance(k, (list, dict)):
            k = str(k)
        out.append({"key": k if k not in ("", None) else "Not set", "count": r["n"]})
    return out[-limit:] if by_month else out
