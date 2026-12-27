"""Heavy Vehicle Accreditation: SMS evidence map keyed to the five Safety Management System Standard 2026 outcomes.
Each element is checked Present, Suitable, Operating and Effective (PSOE) against the operator's own records."""
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for

OUTCOMES = [
    ("leadership", "Leadership and commitment", [
        ("policy", "Safety policy and SMS documents", "compliance_docs", "/dashboard/document-library"),
        ("cor", "Chain of responsibility due diligence", "cor_due_diligence", "/dashboard/cor"),
        ("review", "Management safety meetings and reviews", "meetings", "/dashboard/meetings-drills"),
    ]),
    ("risk", "Risk management", [
        ("register", "Risk register for heavy vehicle operations", "risks", "/dashboard/risk-register"),
        ("fatigue", "Fatigue risk records", "fatigue_logs", "/dashboard/cor"),
        ("load", "Load restraint checks", "load_restraint", "/dashboard/cor"),
        ("mass", "Mass and dimension declarations", "mass_declarations", "/dashboard/cor"),
    ]),
    ("people", "People", [
        ("induction", "Driver induction", "quick_inducts", "/dashboard/workers"),
        ("licences", "Driver licences, medicals and fatigue training", "licences", "/dashboard/licences"),
        ("fitness", "Fitness for duty declarations", "fitness_for_duty", "/dashboard/cor"),
        ("consult", "Consultation with drivers", "consultation_records", "/dashboard/consultation"),
    ]),
    ("assurance", "Assurance, monitoring and improvement", [
        ("pretrip", "Daily pre-trip checks and defects", "pretrip_inspections", "/dashboard/cor"),
        ("incidents", "Incident reporting and investigation", "incident_workflow", "/dashboard/incidents"),
        ("actions", "Corrective actions closed out", "capa_items", "/dashboard/capa"),
        ("audits", "Internal audits and inspections", "safety_inspections", "/dashboard/inspections"),
    ]),
    ("systems", "Safety systems", [
        ("vehicles", "Vehicle and trailer register", "fleet_vehicles", "/dashboard/cor"),
        ("assets", "Maintenance and do-not-operate controls", "assets", "/dashboard/assets"),
        ("docs", "Document control and versions", "doc_versions", "/dashboard/document-library"),
    ]),
]
CLOSED = ["closed", "resolved", "complete", "completed", "done", "cancelled", "verified"]


async def evaluate(db, user, outcomes, prefix=""):
    acct = account_id_for(user)
    sc = {"$or": [{"account_id": acct}, {"user_id": acct}, {"user_id": user.user_id}]}
    now = datetime.now(timezone.utc)
    d90, d365, today = (now - timedelta(days=90)).isoformat(), (now - timedelta(days=365)).isoformat(), now.date().isoformat()
    marks = {m["element"]: m for m in await db.hva_assessments.find({"account_id": acct}, {"_id": 0}).to_list(500)}
    actions = {c["linked_entity_id"]: c for c in await db.capa_items.find(
        {"$and": [sc, {"linked_entity_type": "evidence_map", "status": {"$nin": CLOSED}, "archived_at": {"$exists": False}}]},
        {"_id": 0, "capa_id": 1, "linked_entity_id": 1, "status": 1, "due_date": 1}).to_list(500)}
    outs, gaps = [], []
    for okey, olabel, els in outcomes:
        rows = []
        for ekey, elabel, coll, path, *extra in els:
            opt = extra[0] if extra else {}
            q = {"$and": [sc, opt.get("filter") or {}]}
            if coll == "doc_versions":
                total = await db.doc_versions.count_documents({"doc_id": {"$in": [d["doc_id"] for d in await db.compliance_docs.find(sc, {"_id": 0, "doc_id": 1}).to_list(2000)]}})
                q = {}
            else:
                total = await db[coll].count_documents(q)
            recent = await db[coll].count_documents({"$and": [q, {"created_at": {"$gte": d90}}]}) if total else 0
            year = await db[coll].count_documents({"$and": [q, {"created_at": {"$gte": d365}}]}) if total else 0
            overdue = 0
            if coll == "capa_items":
                overdue = await db.capa_items.count_documents({"$and": [sc, {"status": {"$nin": CLOSED}}, {"due_date": {"$lt": today, "$nin": [None, ""]}}]})
            if coll == "licences":
                overdue = await db.licences.count_documents({"$and": [sc, {"expiry_date": {"$lt": today, "$nin": [None, ""]}}]})
            if opt.get("overdue"):
                overdue = await db[coll].count_documents({"$and": [q, opt["overdue"](today)]})
            key = f"{prefix}{okey}.{ekey}"
            mk = marks.get(key) or {}
            psoe = {"present": total > 0, "suitable": bool(mk.get("suitable")), "operating": recent > 0, "effective": recent > 0 and year >= 3 and overdue == 0}
            why = [] if all(psoe.values()) else [x for x, ok in (("No records yet", psoe["present"]), ("Not yet confirmed as suitable for your operation", psoe["suitable"]),
                                                                   ("No records in the last 90 days", psoe["operating"]), (f"{overdue} {opt.get('overdue_label', 'overdue or expired')}" if overdue else "Fewer than three records in the last year", psoe["effective"])) if not ok]
            rows.append({"key": key, "label": elabel, "path": path, "records": total, "last_90_days": recent, "last_year": year, "overdue": overdue,
                         "psoe": psoe, "gaps": why, "note": mk.get("note"), "confirmed_by": mk.get("by"), "confirmed_at": mk.get("at"), "action": actions.get(key)})
            if why:
                gaps.append({"outcome": olabel, "element": elabel, "gaps": why, "path": path})
        score = sum(sum(r["psoe"].values()) for r in rows)
        outs.append({"key": okey, "label": olabel, "elements": rows, "score": score, "max": len(rows) * 4})
    return {"method": "PSOE (Present, Suitable, Operating, Effective)", "outcomes": outs, "gaps": gaps, "ready": not gaps, "generated_at": now.isoformat()}


async def mark_element(db, user, element, body, valid):
    if element not in valid:
        raise HTTPException(404, "Unknown element")
    note = str(body.get("note") or "").strip()
    if body.get("suitable") and len(note) < 5:
        raise HTTPException(400, "Why it is suitable: say how this element fits your operation")
    doc = {"account_id": account_id_for(user), "element": element, "suitable": bool(body.get("suitable")), "note": note[:1000],
           "by": user.name, "at": datetime.now(timezone.utc).isoformat()}
    await db.hva_assessments.update_one({"account_id": doc["account_id"], "element": element}, {"$set": doc}, upsert=True)
    return doc


def industry_only(user, industry: str, label: str):
    """Evidence maps belong to one industry: other businesses cannot open or mark them, even by calling the server directly."""
    if (getattr(user, "industry", None) or "trades").lower() != industry:
        from fastapi import HTTPException as _H
        raise _H(403, f"The {label} is only available to {industry} businesses.")


def register_hva_routes(api_router, *, db, get_current_user_dep):
    async def build(user):
        return {"standard": "Safety Management System Standard 2026", "pack": "hva", **await evaluate(db, user, OUTCOMES)}

    @api_router.get("/hva/evidence-map")
    async def hva_map(current_user=Depends(get_current_user_dep)):
        industry_only(current_user, "transport", "HVA Evidence Map")
        return await build(current_user)

    @api_router.post("/hva/evidence-map/{element}")
    async def hva_mark(element: str, body: dict, current_user=Depends(get_current_user_dep)):
        industry_only(current_user, "transport", "HVA Evidence Map")
        return await mark_element(db, current_user, element, body, {f"{o}.{e[0]}" for o, _l, els in OUTCOMES for e in els})
