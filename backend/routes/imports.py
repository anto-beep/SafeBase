"""Worker import (launch spec prompt 12): mapped columns, preview, duplicates, batch undo for 24 hours.

Importing is not purchasing: nothing here touches plan or billing.
"""
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for

TARGETS = ["first_name", "last_name", "name", "phone", "email", "start_date", "employment_type", "role", "trade", "date_of_birth", "white_card_number"]


def _norm(s):
    return "".join(ch for ch in str(s or "").lower() if ch.isalnum())


def _row_to_worker(row: dict, mapping: dict) -> dict:
    w = {t: str(row.get(src) or "").strip() for src, t in mapping.items() if t in TARGETS and src in row}
    if not w.get("name"):
        w["name"] = " ".join(x for x in (w.get("first_name"), w.get("last_name")) if x).strip()
    return {k: v for k, v in w.items() if v}


def register_import_routes(api_router, *, db, get_current_user_dep):
    def scope(user):
        acct = account_id_for(user)
        return {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": {"$in": [acct, user.user_id]}}]}

    async def analyse(body, user):
        rows, mapping = body.get("rows") or [], body.get("mapping") or {}
        if not rows:
            raise HTTPException(400, "Add at least one row")
        if len(rows) > 2000:
            raise HTTPException(400, "Import up to 2,000 rows at a time")
        existing = await db.workers.find({"$and": [scope(user), {"archived_at": {"$exists": False}}]}, {"_id": 0, "worker_id": 1, "name": 1, "phone": 1, "date_of_birth": 1}).to_list(5000)
        keys = {}
        for e in existing:
            for k in ((_norm(e.get("name")), _norm(e.get("phone"))), (_norm(e.get("name")), _norm(e.get("date_of_birth")))):
                if k[0] and k[1]:
                    keys[k] = e
        good, errors, dupes = [], [], []
        for i, row in enumerate(rows, start=1):
            w = _row_to_worker(row, mapping)
            if not w.get("name"):
                errors.append({"row": i, "reason": "No name in this row"})
                continue
            if w.get("start_date"):
                try:
                    datetime.fromisoformat(w["start_date"])
                except ValueError:
                    errors.append({"row": i, "reason": f"Start date '{w['start_date']}' is not a date (use YYYY-MM-DD)"})
                    continue
            hit = keys.get((_norm(w["name"]), _norm(w.get("phone")))) or keys.get((_norm(w["name"]), _norm(w.get("date_of_birth"))))
            if hit:
                dupes.append({"row": i, "name": w["name"], "matches": hit["name"], "worker_id": hit["worker_id"]})
                continue
            w["incomplete"] = not all(w.get(k) for k in ("phone", "start_date", "employment_type", "role"))
            good.append({"row": i, **w})
        summary = f"{len(good)} workers will be added, {len(errors)} rows have errors, {len(dupes)} look like duplicates."
        return {"to_add": good, "errors": errors, "duplicates": dupes, "summary": summary}

    @api_router.post("/imports/workers/preview")
    async def preview(body: dict, current_user=Depends(get_current_user_dep)):
        res = await analyse(body, current_user)
        return {**res, "to_add": res["to_add"][:10], "to_add_count": len(res["to_add"])}

    @api_router.post("/imports/workers/commit")
    async def commit(body: dict, current_user=Depends(get_current_user_dep)):
        from policy import require_cap
        require_cap(current_user, "manage_records", "Your access lets you view these records but not change them.")
        res = await analyse(body, current_user)
        batch = f"imp_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()
        acct = account_id_for(current_user)
        docs = []
        for w in res["to_add"]:
            w.pop("row", None)
            docs.append({**w, "worker_id": f"wrk_{uuid.uuid4().hex[:10]}", "user_id": acct, "account_id": acct,
                         "role": w.get("role") or "", "import_batch": batch, "created_at": now})
        if docs:
            await db.workers.insert_many([{**d} for d in docs])
        await db.import_batches.insert_one({"batch_id": batch, "account_id": acct, "kind": "workers", "count": len(docs),
                                            "errors": res["errors"], "duplicates": res["duplicates"], "by": current_user.user_id,
                                            "at": now, "undo_until": (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(), "undone": False})
        return {"batch_id": batch, "added": len(docs), "errors": res["errors"], "duplicates": res["duplicates"],
                "summary": f"{len(docs)} workers added. Undo is available for 24 hours."}

    @api_router.post("/imports/{batch_id}/undo")
    async def undo(batch_id: str, current_user=Depends(get_current_user_dep)):
        from policy import require_cap
        require_cap(current_user, "manage_records", "Your access lets you view these records but not change them.")
        b = await db.import_batches.find_one({"batch_id": batch_id, "account_id": account_id_for(current_user)}, {"_id": 0})
        if not b:
            raise HTTPException(404, "Import not found")
        if b["undone"]:
            raise HTTPException(409, "This import was already undone")
        if datetime.fromisoformat(b["undo_until"]) < datetime.now(timezone.utc):
            raise HTTPException(409, "Undo was available for 24 hours and has expired")
        # Soft undo: the batch's workers are archived with a reason, never hard deleted.
        r = await db.workers.update_many(
            {"import_batch": batch_id, "account_id": b["account_id"], "archived_at": {"$exists": False}},
            {"$set": {"archived_at": datetime.now(timezone.utc).isoformat(), "archived_reason": "import undone"}})
        await db.import_batches.update_one({"batch_id": batch_id}, {"$set": {"undone": True}})
        return {"removed": r.modified_count, "summary": f"Import undone. {r.modified_count} workers removed from the register."}

    @api_router.get("/imports")
    async def list_batches(current_user=Depends(get_current_user_dep)):
        rows = await db.import_batches.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("at", -1).to_list(50)
        return {"batches": rows}
