"""Record history: who changed what on workers, credentials and incidents, with undo on edits."""
import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request

from data_isolation import account_id_for

COLLECTIONS = {
    "worker": ("workers", "worker_id", ("name", "email", "phone", "role", "trade", "white_card_number", "usi",
                                         "emergency_contact_name", "emergency_contact_phone", "employment_type", "start_date",
                                         "first_name", "last_name", "last_on_site", "hrw_classes", "trade_licence", "apprentice")),
    "credential": ("licences", "licence_id", ("licence_type", "licence_number", "issuer", "issue_date", "expiry_date",
                                               "worker_name", "licence_class", "state")),
    "incident": ("incidents", "incident_id", ("status", "corrective_actions", "title", "description", "severity", "location")),
}
LABELS = {"licence_type": "Credential type", "licence_number": "Number", "expiry_date": "Expiry date", "issue_date": "Issue date",
          "worker_name": "Holder", "white_card_number": "White card number", "usi": "USI", "corrective_actions": "Corrective actions",
          "emergency_contact_name": "Emergency contact", "emergency_contact_phone": "Emergency phone", "licence_class": "Class"}


SITE_FIELD_LABELS = {}
try:
    from routes.sites import PROFILES as _P
    for _lbl, _s, _t, _fields in _P.values():
        for _k, _l, *_ in _fields:
            SITE_FIELD_LABELS[f"details.{_k}"] = _l
except Exception:
    pass


def label(field: str) -> str:
    if field in SITE_FIELD_LABELS:
        return SITE_FIELD_LABELS[field]
    return LABELS.get(field, field.split(".")[-1].replace("_", " ").title())


def _scope(user):
    acct = account_id_for(user)
    return {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": {"$in": [acct, user.user_id]}}]}


async def record_change(db, user, record_type, record_id, before: dict, after: dict, action="edit"):
    # None and "" are the same "blank" value: untouched empty fields are not changes.
    changes = {k: [before.get(k), v] for k, v in after.items() if (before.get(k) or "") != (v or "")}
    if not changes:
        return None
    entry = {"history_id": f"hist_{uuid.uuid4().hex[:12]}", "record_type": record_type, "record_id": record_id,
             "account_id": account_id_for(user), "actor_id": user.user_id, "actor_name": user.name,
             "action": action, "changes": changes, "at": datetime.now(timezone.utc).isoformat(), "undone": False}
    await db.record_history.insert_one({**entry})
    return entry


def register_record_history_routes(api_router, *, db, get_current_user_dep, log_audit_fn):
    async def _apply_edit(record_type, record_id, body, user, request, action="edit"):
        from policy import require_cap
        require_cap(user, "manage_records", "Your access lets you view these records but not change them.")
        coll, key, fields = COLLECTIONS[record_type]
        rec = await db[coll].find_one({"$and": [{key: record_id}, _scope(user)]}, {"_id": 0})
        if not rec:
            raise HTTPException(404, "Record not found")
        patch = {k: v for k, v in body.items() if k in fields and (rec.get(k) or "") != (v or "")}
        if not patch and action != "undo":
            return {"record": rec, "history": None, "summary": "No changes"}
        if not patch:
            raise HTTPException(400, "Nothing to change")
        entry = await record_change(db, user, record_type, record_id, rec, patch, action)
        if entry:
            await db[coll].update_one({key: record_id}, {"$set": {**patch, "updated_at": entry["at"], "updated_by": user.user_id}})
            await log_audit_fn(db, user=user, action=action, record_type=record_type, record_id=record_id,
                               request=request, detail={"fields": list(entry["changes"])})
        doc = await db[coll].find_one({key: record_id}, {"_id": 0})
        summary = "; ".join(f"{label(k)} changed from {v[0] or 'blank'} to {v[1] or 'blank'}" for k, v in (entry or {}).get("changes", {}).items())
        return {"record": doc, "history": entry, "summary": summary or "No changes"}

    @api_router.patch("/workers/{worker_id}")
    async def edit_worker(worker_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        return await _apply_edit("worker", worker_id, body, current_user, request)

    @api_router.patch("/licences/{licence_id}")
    async def edit_licence(licence_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        return await _apply_edit("credential", licence_id, body, current_user, request)

    @api_router.get("/history/{record_type}/{record_id}")
    async def get_history(record_type: str, record_id: str, current_user=Depends(get_current_user_dep)):
        q = {"record_id": record_id, "account_id": account_id_for(current_user)}
        rows = await db.record_history.find(q,
            {"_id": 0}).sort("at", -1).to_list(200)
        for r in rows:
            r["lines"] = [{"field": label(k), "before": v[0], "after": v[1]} for k, v in r["changes"].items()]
            r["can_undo"] = r.get("source") != "auto" and r.get("action") in ("edit", "status") and r.get("record_type") in COLLECTIONS
        if record_type == "incident":
            # Workflow incidents keep their own stage audit trail; show it read only.
            wf = await db.incident_workflow.find_one({"$and": [{"incident_id": record_id}, _scope(current_user)]}, {"_id": 0, "audit_log": 1})
            for e in (wf or {}).get("audit_log") or []:
                rows.append({"history_id": f"wf_{e.get('at')}", "actor_name": e.get("user_name") or "Someone", "action": "workflow",
                             "at": e.get("at"), "undone": False,
                             "lines": [{"field": label(e.get("field") or "stage"), "before": e.get("old"), "after": e.get("new")}]})
            rows.sort(key=lambda r: r.get("at") or "", reverse=True)
        return {"rows": rows}

    @api_router.post("/history/{history_id}/undo")
    async def undo_change(history_id: str, request: Request, current_user=Depends(get_current_user_dep)):
        h = await db.record_history.find_one({"history_id": history_id, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not h:
            raise HTTPException(404, "Change not found")
        if h.get("undone"):
            raise HTTPException(409, "This change was already undone")
        if h.get("action") not in ("edit", "status"):
            raise HTTPException(409, "Only edits can be undone")
        revert = {k: v[0] for k, v in h["changes"].items()}
        result = await _apply_edit(h["record_type"], h["record_id"], revert, current_user, request, action="undo")
        await db.record_history.update_one({"history_id": history_id}, {"$set": {"undone": True}})
        return result
