"""Training records: induction completions and toolbox talk attendance, managers see the team, others see their own."""
from typing import Optional

from fastapi import Depends

from data_isolation import account_id_for
from policy import group_of

MANAGERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")


def register_training_records_routes(api_router, *, db, get_current_user_dep):

    async def my_worker_ids(user):
        acct = account_id_for(user)
        q = {"deleted_at": None, "$or": [{"linked_user_id": user.user_id}, {"email": user.email, "$or": [{"account_id": acct}, {"user_id": acct}]}]}
        return [w["worker_id"] for w in await db.workers.find(q, {"_id": 0, "worker_id": 1}).to_list(50)]

    @api_router.get("/training-records")
    async def training_records(kind: Optional[str] = None, q: Optional[str] = None, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        manager = group_of(current_user) in MANAGERS
        acct_scope = {"$or": [{"account_id": acct}, {"user_id": acct}]}
        rows = []
        if kind in (None, "", "induction"):
            iq = {"status": "completed", "account_id": acct} if manager else {"status": "completed", "user_id": current_user.user_id}
            for a in await db.induction_assignments.find(iq, {"_id": 0, "signature": 0, "attempts": 0}).sort("completed_at", -1).to_list(2000):
                rows.append({"id": a["assignment_id"], "kind": "induction", "person": a.get("name") or a.get("email"), "title": a.get("program_title"),
                             "at": a.get("completed_at"), "certificate_id": a.get("certificate_id"), "score": a.get("score"),
                             "expires_at": a.get("expires_at"), "source": "Assigned Induction", "current": not a.get("superseded")})
            if manager:
                progs = {p["program_id"]: p.get("title") for p in await db.induction_programs.find(acct_scope, {"_id": 0, "program_id": 1, "title": 1}).to_list(500)}
                for s in await db.induction_submissions.find({"program_id": {"$in": list(progs)}, "passed": {"$ne": False}},
                                                             {"_id": 0, "submission_id": 1, "worker_name": 1, "worker_email": 1, "program_id": 1, "submitted_at": 1, "certificate_id": 1, "score": 1}).sort("submitted_at", -1).to_list(2000):
                    rows.append({"id": s.get("submission_id"), "kind": "induction", "person": s.get("worker_name") or s.get("worker_email"), "title": progs.get(s["program_id"]),
                                 "at": s.get("submitted_at"), "certificate_id": s.get("certificate_id"), "score": s.get("score"), "expires_at": None, "source": "QR Kiosk", "current": True})
        if kind in (None, "", "toolbox"):
            tq = {**acct_scope, "source_toolbox_talk_id": {"$ne": None}}
            if not manager:
                tq["worker_id"] = {"$in": await my_worker_ids(current_user)}
            for c in await db.worker_competencies.find(tq, {"_id": 0}).sort("attended_at", -1).to_list(2000):
                rows.append({"id": c.get("competency_id"), "kind": "toolbox", "person": c.get("worker_name"), "title": c.get("topic"),
                             "at": c.get("attended_at"), "certificate_id": None, "score": None, "expires_at": c.get("expires_at"), "source": "Toolbox Talk", "current": True})
        if q:
            needle = q.lower()
            rows = [r for r in rows if needle in f"{r['person'] or ''} {r['title'] or ''} {r['certificate_id'] or ''}".lower()]
        rows.sort(key=lambda r: r["at"] or "", reverse=True)
        return {"scope": "team" if manager else "mine", "rows": rows,
                "counts": {"induction": sum(1 for r in rows if r["kind"] == "induction"), "toolbox": sum(1 for r in rows if r["kind"] == "toolbox"),
                           "people": len({r["person"] for r in rows if r["person"]})}}
