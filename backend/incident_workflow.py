"""
Incident Workflow Module, SafeTradie

5-stage lifecycle: Reported → Triage → Investigation → Actions → Closed.

SLAs are stored alongside the incident so they remain stable even if the
benchmark changes later. Notifiability detection runs both on explicit flags
set during Triage and on a keyword heuristic over the description supplied at
Submission time (so urgent bells fire immediately).
"""
from __future__ import annotations

import asyncio
import json as _json
import re as _re
import uuid
from datetime import datetime, timezone, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from data_isolation import account_id_for, role_tier
from routes.regulator_pipeline import _triage as _reg_triage

inc_router = APIRouter()

STAGES = ["reported", "triage", "investigation", "actions", "closed"]
STAGE_SLAS = {
    "reported": 24 * 3600,           # -> triage within 24h
    "triage": 48 * 3600,             # -> investigation within 48h
    "investigation": 7 * 24 * 3600,  # -> actions within 7d
    "actions": 30 * 24 * 3600,       # -> closed within 30d
}

URGENT_KEYWORDS = [
    "death", "died", "fatal", "fatality",
    "electric shock", "electrocution",
    "fall from height", "fell from", "fall from",
    "hospital", "hospitalised", "hospitalization", "hospitalized",
    "unconscious", "passed out",
    "amputation", "amputated",
    "serious injury", "serious burn", "serious head",
    "spinal", "broken neck", "broken back",
]

REGULATOR_BY_STATE = {
    "NSW": {"name": "SafeWork NSW", "phone": "131050"},
    "VIC": {"name": "WorkSafe Victoria", "phone": "132360"},
    "QLD": {"name": "Workplace Health and Safety QLD", "phone": "1300362128"},
    "WA":  {"name": "WorkSafe WA", "phone": "1300307877"},
    "SA":  {"name": "SafeWork SA", "phone": "1300365255"},
    "TAS": {"name": "WorkSafe Tasmania", "phone": "1300366322"},
    "NT":  {"name": "NT WorkSafe", "phone": "1800019115"},
    "ACT": {"name": "WorkSafe ACT", "phone": "0262073000"},
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _detect_urgent(text: str) -> list[str]:
    t = (text or "").lower()
    return [k for k in URGENT_KEYWORDS if k in t]


def _compute_lifecycle(doc: dict) -> dict:
    """Adds lifecycle metadata used by the UI tracker. Pure function."""
    stages_done = doc.get("stages_done") or []
    current = doc.get("stage") or "reported"
    timestamps = doc.get("stage_timestamps") or {}
    # Days between consecutive stages and total elapsed
    nodes = []
    prev_ts = None
    now = datetime.now(timezone.utc)
    for s in STAGES:
        ts = timestamps.get(s)
        node = {"stage": s, "ts": ts, "status": "future"}
        if s in stages_done and s != current:
            node["status"] = "done"
        if s == current:
            node["status"] = "current"
        if ts and prev_ts:
            try:
                dt1 = datetime.fromisoformat(prev_ts).replace(tzinfo=timezone.utc)
                dt2 = datetime.fromisoformat(ts).replace(tzinfo=timezone.utc)
                node["days_from_prev"] = max(0, round((dt2 - dt1).total_seconds() / 86400, 1))
            except Exception:
                node["days_from_prev"] = None
        if ts:
            prev_ts = ts
        nodes.append(node)
    # SLA overdue for current stage
    overdue = False
    sla_seconds = STAGE_SLAS.get(current)
    current_ts = timestamps.get(current) or doc.get("created_at")
    if current != "closed" and current_ts and sla_seconds:
        try:
            start = datetime.fromisoformat(current_ts).replace(tzinfo=timezone.utc)
            if (now - start).total_seconds() > sla_seconds:
                overdue = True
        except Exception:
            pass
    # total elapsed
    try:
        start = datetime.fromisoformat(doc.get("created_at")).replace(tzinfo=timezone.utc)
        end_ts = timestamps.get("closed") or _now_iso()
        end = datetime.fromisoformat(end_ts).replace(tzinfo=timezone.utc)
        total_days = max(0, round((end - start).total_seconds() / 86400, 1))
    except Exception:
        total_days = None
    doc["lifecycle"] = {"nodes": nodes, "current": current, "overdue": overdue, "total_days": total_days}
    return doc


def _next_incident_ref(user_id: str, db) -> str:
    # Uses a per-user counter doc. Year-prefixed for readability.
    async def _inner():
        year = datetime.now(timezone.utc).year
        res = await db.incident_counters.find_one_and_update(
            {"user_id": user_id, "year": year},
            {"$inc": {"seq": 1}},
            upsert=True,
            return_document=True,
        )
        seq = (res or {}).get("seq") or 1
        return f"INC-{year}-{seq:04d}"
    return _inner


def _audit_entry(user, field, old, new):
    return {
        "at": _now_iso(),
        "user_id": user.user_id,
        "user_name": getattr(user, "name", None),
        "field": field,
        "old": str(old)[:300] if old is not None else None,
        "new": str(new)[:300] if new is not None else None,
    }


async def _notify(db, user_id: str, payload: dict):
    """Log an in-app notification. Hooks for real SMS/email dispatch are in
    place in other modules; this module records the event so dashboards and
    the Communications tab on the incident detail page can render them."""
    await db.notifications.insert_one({
        "user_id": user_id,
        "channel": payload.get("channel", "in_app"),
        "type": payload.get("type"),
        "title": payload.get("title"),
        "body": payload.get("body"),
        "severity": payload.get("severity", "info"),
        "incident_id": payload.get("incident_id"),
        "created_at": _now_iso(),
        "read": False,
    })


def _scope(user):
    if role_tier(user) >= 2:
        uid = user.user_id
        return {"user_id": account_id_for(user), "$or": [{"restricted_to.0": {"$exists": False}}, {"restricted_to": uid}, {"reporter_id": uid}, {"investigator.user_id": uid}]}
    return {"$or": [{"reporter_id": user.user_id, "anonymous": {"$ne": True}}, {"user_id": user.user_id}, {"reviewer_ids": user.user_id}, {"investigator.user_id": user.user_id}]}


def register_incident_workflow(app_db, get_current_user):
    """Mount the module onto the app's DB + auth dependency. Returns the
    router ready to include under /api and an AI-route registrar."""

    nxt = _next_incident_ref(None, app_db)  # curry later via closure

    # ---------------------- REGISTER & STATS ----------------------

    @inc_router.get("/incident-workflow/stats")
    async def incident_stats(current_user=Depends(get_current_user)):
        rows = await app_db.incident_workflow.find(
            _scope(current_user), {"_id": 0}
        ).to_list(5000)
        year = datetime.now(timezone.utc).year
        kinds = {"near_miss": 0, "first_aid": 0, "medical_treatment": 0, "lost_time": 0, "other": 0}
        notifiable = 0
        total_ytd = 0
        close_days = []
        open_over_30 = 0
        now = datetime.now(timezone.utc)
        for r in rows:
            try:
                created = datetime.fromisoformat(r.get("created_at", "")).replace(tzinfo=timezone.utc)
                if created.year == year:
                    total_ytd += 1
            except Exception:
                pass
            if r.get("notifiable"):
                notifiable += 1
            t = (r.get("incident_type") or "").lower()
            if t in ("near_miss", "near miss"): kinds["near_miss"] += 1
            elif t == "first_aid_injury": kinds["first_aid"] += 1
            elif t == "medical_treatment_injury": kinds["medical_treatment"] += 1
            elif t == "lost_time_injury": kinds["lost_time"] += 1
            else: kinds["other"] += 1
            if r.get("stage") == "closed":
                try:
                    start = datetime.fromisoformat(r.get("created_at", "")).replace(tzinfo=timezone.utc)
                    end = datetime.fromisoformat((r.get("stage_timestamps") or {}).get("closed", "")).replace(tzinfo=timezone.utc)
                    close_days.append((end - start).days)
                except Exception:
                    pass
            else:
                try:
                    start = datetime.fromisoformat(r.get("created_at", "")).replace(tzinfo=timezone.utc)
                    if (now - start).days > 30:
                        open_over_30 += 1
                except Exception:
                    pass
        return {
            "total_ytd": total_ytd,
            "notifiable": notifiable,
            "lost_time": kinds["lost_time"],
            "medical_treatment": kinds["medical_treatment"],
            "near_miss": kinds["near_miss"],
            "first_aid": kinds["first_aid"],
            "avg_close_days": round(sum(close_days) / len(close_days), 1) if close_days else 0,
            "open_over_30": open_over_30,
            "total_open": len([r for r in rows if r.get("stage") != "closed"]),
        }

    @inc_router.get("/incident-workflow")
    async def list_incidents(current_user=Depends(get_current_user)):
        rows = await app_db.incident_workflow.find(
            _scope(current_user), {"_id": 0}
        ).sort("created_at", -1).to_list(5000)
        for r in rows:
            _compute_lifecycle(r)
        return rows

    @inc_router.get("/incident-workflow/{incident_id}")
    async def get_incident(incident_id: str, current_user=Depends(get_current_user)):
        doc = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, **_scope(current_user)}, {"_id": 0}
        )
        if not doc:
            raise HTTPException(404, "not found")
        _compute_lifecycle(doc)
        return doc

    # ---------------------- STAGE 1: SUBMISSION ----------------------

    @inc_router.post("/incident-workflow")
    async def create_incident(body: dict, current_user=Depends(get_current_user)):
        # body: submission payload from the 6-step form
        sub = body.get("submission") or {}
        blank = lambda v: not str(v or "").strip()  # noqa: E731
        miss = [label for cond, label in (
            (blank(sub.get("involved_type")), "Who was involved"),
            (len(str(sub.get("description") or "").strip()) < 10, "What happened"),
            (blank(sub.get("category")), "Category"),
            (sub.get("involved_type") != "property" and blank(sub.get("was_hurt")), "Was anyone hurt"),
            (blank(sub.get("treatment_given")), "Was treatment given"),
            (blank(sub.get("date")), "Date"),
            (blank(sub.get("time")), "Time"),
            (blank(sub.get("state")), "State or territory"),
            (blank(sub.get("witnessed")), "Did anyone see what happened"),
            (sub.get("was_hurt") == "yes" and not sub.get("body_parts"), "Body parts injured"),
            (sub.get("was_hurt") == "yes" and not sub.get("injury_natures"), "Nature of injury"),
            (sub.get("treatment_given") == "yes" and not sub.get("treatments"), "Treatments provided"),
            (sub.get("treatment_given") == "yes" and blank(sub.get("ambulance")), "Ambulance called"),
            (sub.get("treatment_given") == "yes" and blank(sub.get("hospital")), "Taken to hospital"),
            (sub.get("hospital") == "yes" and blank(sub.get("hospital_name")), "Which hospital"),
            (sub.get("treatment_given") == "yes" and blank(sub.get("work_stopped")), "Work stopped"),
            (sub.get("witnessed") == "yes" and not any(str((w or {}).get("name") or "").strip() for w in (sub.get("witnesses") or [])), "At least one witness name"),
            (sub.get("treatments") and "Other" in (sub.get("treatments") or []) and blank(sub.get("treatment_other")), "Other treatment"),
            (sub.get("involved_type") == "other" and sub.get("involved_known") != "no" and not any(str((p or {}).get("name") or "").strip() for p in (sub.get("involved_people") or [])), "Name of the person involved"),
            ((sub.get("location_type") or "site") == "site" and blank(sub.get("site_id")) and blank(sub.get("site")), "Site"),
            (sub.get("location_type") == "map" and blank(sub.get("map_address")), "Address"),
            (sub.get("location_type") == "wfh" and blank(sub.get("site_location")), "Specific location"),
        ) if cond]
        sensitive = sub.get("sensitive_type") == "sexual_assault"
        scheme = sub.get("report_scheme") if sub.get("report_scheme") in ("whs", "sirs", "ndis") else "whs"
        if scheme == "sirs":
            miss += [l for c, l in ((blank(sub.get("sirs_category")), "SIRS incident type"), (blank(sub.get("sirs_priority")), "SIRS priority"), (blank(sub.get("became_aware_at")), "When you became aware")) if c]
        if scheme == "ndis":
            miss += [l for c, l in ((blank(sub.get("ndis_category")), "NDIS reportable incident type"), (blank(sub.get("became_aware_at")), "When you became aware")) if c]
        if sensitive:
            miss = [m for m in miss if m in ("Date",)]
            if not body.get("restricted_to"):
                miss.append("Who should receive this report")
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        now = _now_iso()
        # assign INC-YYYY-#### ref
        year = datetime.now(timezone.utc).year
        res = await app_db.incident_counters.find_one_and_update(
            {"user_id": account_id_for(current_user), "year": year},
            {"$inc": {"seq": 1}},
            upsert=True,
            return_document=True,
        )
        seq = (res or {}).get("seq") or 1
        ref = f"INC-{year}-{seq:04d}"
        incident_id = f"inc_{uuid.uuid4().hex[:10]}"

        desc = (body.get("submission", {}) or {}).get("description", "") or body.get("description", "")
        urgent_hits = _detect_urgent(desc)
        urgent = len(urgent_hits) > 0

        _sub = body.get("submission", {}) or {}
        _hay = " ".join(str(_sub.get(k) or "") for k in ("category", "injury_type", "injury_description", "treatment", "outcome")) + " " + str(body.get("incident_type") or "")
        _reg = _reg_triage(_hay, desc, getattr(current_user, "industry", None) or "trades", _sub.get("state") or "")
        doc = {
            "user_id": account_id_for(current_user),
            "incident_id": incident_id,
            "reference": ref,
            "title": (body.get("title") or desc[:80] or "Untitled incident").strip() or "Untitled incident",
            "stage": "reported",
            "stages_done": [],
            "stage_timestamps": {"reported": now},
            "created_at": now,
            "created_by": current_user.user_id,
            "created_by_name": getattr(current_user, "name", None),
            "urgent": urgent,
            "urgent_keywords": urgent_hits,
            "submission": body.get("submission", {}),
            "triage": None,
            "investigation": None,
            "actions": {"short_term": [], "long_term": [], "risk_register": None, "internal_comments": "",
                        "worker_communication": "", "worker_consulted": None},
            "close_out": None,
            "severity": None,  # set at triage
            "incident_type": body.get("incident_type"),
            "notifiable": bool(_reg),
            "notifiable_category": (_reg[0]["pipeline"] if _reg else None),
            "regulator_matches": _reg,
            "site": (body.get("submission", {}) or {}).get("site"),
            "state": (body.get("submission", {}) or {}).get("state"),
            "audit_log": [_audit_entry(current_user, "__created__", None, ref)],
            "linked_risk_id": None,
            "linked_swms_ids": [],
            "linked_toolbox_ids": [],
            "linked_inspection_ids": [],
            "reopened": False,
        }
        restricted = [u for u in (body.get("restricted_to") or []) if u]
        doc["reporter_id"] = current_user.user_id
        doc["anonymous"] = bool(body.get("anonymous"))
        doc["notify_choice"] = body.get("notify_choice") or "manager"
        doc["sensitive_type"] = sub.get("sensitive_type")
        if doc["anonymous"]:
            doc["created_by_name"] = "Anonymous"
        if restricted:
            doc["restricted_to"] = restricted
            doc["user_id"] = restricted[0]
        if sensitive:
            doc["title"] = "Sensitive report"
        doc["report_scheme"] = scheme
        from routes.incident_reviewers import CARE_INDUSTRIES, reviewers_for
        care = (getattr(current_user, "industry", None) or "").lower() in CARE_INDUSTRIES
        routed = []
        if care and not restricted and not doc["anonymous"]:
            routed = await reviewers_for(app_db, account_id_for(current_user), sub.get("site_id"), current_user.user_id)
            doc["reviewer_ids"] = [r["user_id"] for r in routed]
            doc["reviewers"] = routed
            lead = next((r for r in routed if r["designated"]), None)
            if lead and role_tier(current_user) < 2:
                doc["investigator"] = {"user_id": lead["user_id"], "display_name": lead["name"], "assigned_by": "Incident reviewer rule", "assigned_at": now}
        if scheme in ("sirs", "ndis"):
            from routes.healthcare import build_ndis_doc, build_sirs_doc
            from data_isolation import stamp_account
            from routes.notifiable_triage import scheme_classification
            occurred = f"{sub.get('date')}T{sub.get('time') or '00:00'}"
            base = {"summary": desc, "occurred_at": occurred, "became_aware_at": sub.get("became_aware_at"), "state": sub.get("state"), "workflow_incident_id": incident_id}
            if scheme == "sirs":
                rec = build_sirs_doc({**base, "category": sub["sirs_category"], "priority": "one" if sub.get("sirs_priority") in ("1", "one") else "two", "consumer_initials": sub.get("consumer_initials")})
                await app_db.sirs_incidents.insert_one({**stamp_account(rec, current_user)})
            else:
                rec = build_ndis_doc({**base, "category": sub["ndis_category"], "participant_initials": sub.get("participant_initials")})
                await app_db.ndis_reportable.insert_one({**stamp_account(rec, current_user)})
            try:
                aware = datetime.fromisoformat(str(rec["became_aware_at"]).replace("Z", "+00:00"))
            except Exception:
                aware = datetime.now(timezone.utc)
            cls = scheme_classification(scheme.upper(), aware, str(sub.get("state") or "NSW").upper(), 1 if rec.get("priority", "one") == "one" else 2, getattr(current_user, "name", None))
            doc["classifications"] = {scheme.upper(): cls}
            doc["scheme_record"] = {"kind": scheme, "record_id": rec["incident_id"]}
        await app_db.incident_workflow.insert_one({**doc})
        for r in routed:
            await _notify(app_db, r["user_id"], {"channel": "in_app", "type": "incident_routed",
                                                 "title": f"{ref} needs your review" + (" (investigator)" if (doc.get("investigator") or {}).get("user_id") == r["user_id"] else ""),
                                                 "body": f"{'SIRS' if scheme == 'sirs' else 'NDIS reportable' if scheme == 'ndis' else 'Incident'} reported by {doc['created_by_name'] or 'a team member'}: {doc['title']}",
                                                 "severity": "warning" if scheme in ("sirs", "ndis") else "info", "incident_id": incident_id})
        for rid in restricted:
            await _notify(app_db, rid, {"channel": "in_app", "type": "incident_restricted", "title": f"A restricted incident {ref} was sent to you",
                                         "body": "Only you can view this report.", "severity": "warning", "incident_id": incident_id})

        # Fire urgent + triage notifications. We record them against the
        # owner user so the bell reflects the action item.
        await _notify(app_db, current_user.user_id, {
            "channel": "in_app", "type": "incident_reported",
            "title": f"New incident reported: {ref}",
            "body": f"{doc['title']}: triage required within 24 hours.",
            "severity": "warning", "incident_id": incident_id,
        })
        if urgent:
            await _notify(app_db, current_user.user_id, {
                "channel": "in_app", "type": "incident_urgent",
                "title": f"URGENT: potential notifiable incident {ref}",
                "body": "Description contains keywords suggesting a notifiable incident. Call the WHS regulator immediately if applicable.",
                "severity": "urgent", "incident_id": incident_id,
            })
        doc.pop("_id", None)
        _compute_lifecycle(doc)
        return doc

    # ---------------------- STAGE 2: TRIAGE ----------------------

    @inc_router.patch("/incident-workflow/{incident_id}/triage")
    async def submit_triage(incident_id: str, body: dict, current_user=Depends(get_current_user)):
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")

        # Notifiable determination: any of the three signals
        notifiable = bool(
            body.get("resulted_in_death")
            or body.get("serious_injury_items")
            or body.get("dangerous_occurrence_items")
        )
        category = body.get("notifiable_category")
        if notifiable and not category:
            if body.get("resulted_in_death"):
                category = "death"
            elif body.get("serious_injury_items"):
                category = "serious_injury"
            elif body.get("dangerous_occurrence_items"):
                category = "dangerous_incident"

        now = _now_iso()
        save_draft = body.pop("draft", False)
        triage_doc = {
            **(existing.get("triage") or {}),
            **body,
            "notifiable": notifiable,
            "category": category,
        }

        update = {"triage": triage_doc, "updated_at": now,
                  "notifiable": notifiable, "notifiable_category": category,
                  "severity": body.get("severity"),
                  "incident_type": body.get("incident_type")}

        if not save_draft and body.get("signed_off_by"):
            # Advance stage to investigation
            stage_timestamps = existing.get("stage_timestamps") or {}
            stages_done = existing.get("stages_done") or []
            stages_done = list(set(stages_done + ["reported", "triage"]))
            stage_timestamps["triage"] = stage_timestamps.get("triage", now)
            update.update({
                "stage": "investigation",
                "stages_done": stages_done,
                "stage_timestamps": {**stage_timestamps, "investigation": now},
            })
            await _notify(app_db, current_user.user_id, {
                "channel": "in_app", "type": "incident_triaged",
                "title": f"Incident triaged: {existing['reference']}",
                "body": f"Investigation started. Severity {body.get('severity') or '?'} · Notifiable: {notifiable}.",
                "severity": "info", "incident_id": incident_id,
            })

        # Audit log
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, "triage", None, "submitted" if not save_draft else "draft"))
        update["audit_log"] = audit

        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"$set": update}
        )
        doc = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0}
        )
        _compute_lifecycle(doc)
        return doc

    # ---------------------- STAGE 3: INVESTIGATION ----------------------

    @inc_router.patch("/incident-workflow/{incident_id}/investigation")
    async def submit_investigation(incident_id: str, body: dict, current_user=Depends(get_current_user)):
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")
        now = _now_iso()
        save_draft = body.pop("draft", False)
        inv = {**(existing.get("investigation") or {}), **body}
        update = {"investigation": inv, "updated_at": now}
        if not save_draft and body.get("completed"):
            stage_timestamps = existing.get("stage_timestamps") or {}
            stages_done = list(set((existing.get("stages_done") or []) + ["investigation"]))
            stage_timestamps["actions"] = now
            update.update({
                "stage": "actions",
                "stages_done": stages_done,
                "stage_timestamps": stage_timestamps,
            })
            await _notify(app_db, current_user.user_id, {
                "channel": "in_app", "type": "incident_investigated",
                "title": f"Investigation complete: {existing['reference']}",
                "body": "Corrective actions required. Assign and close out.",
                "incident_id": incident_id,
            })
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, "investigation", None, "submitted" if not save_draft else "draft"))
        update["audit_log"] = audit
        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"$set": update}
        )
        doc = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0}
        )
        _compute_lifecycle(doc)
        return doc

    # ---------------------- STAGE 4: ACTIONS ----------------------

    @inc_router.patch("/incident-workflow/{incident_id}/actions")
    async def submit_actions(incident_id: str, body: dict, current_user=Depends(get_current_user)):
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")
        now = _now_iso()
        save_draft = body.pop("draft", False)
        actions = {**(existing.get("actions") or {}), **body}
        update = {"actions": actions, "updated_at": now}
        # "linked_risk_id" can be set during Actions
        if body.get("linked_risk_id"):
            update["linked_risk_id"] = body["linked_risk_id"]
        if not save_draft and body.get("completed"):
            stage_timestamps = existing.get("stage_timestamps") or {}
            stages_done = list(set((existing.get("stages_done") or []) + ["actions"]))
            # move into close_out stage but NOT closed yet
            stage_timestamps["actions_complete"] = now
            update.update({"stages_done": stages_done, "stage_timestamps": stage_timestamps})
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, "actions", None, "saved"))
        update["audit_log"] = audit
        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"$set": update}
        )
        doc = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0}
        )
        _compute_lifecycle(doc)
        return doc

    # ---------------------- STAGE 5: CLOSE-OUT ----------------------

    @inc_router.patch("/incident-workflow/{incident_id}/close-out")
    async def submit_close_out(incident_id: str, body: dict, current_user=Depends(get_current_user)):
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")
        if not body.get("lessons_learned"):
            raise HTTPException(400, "lessons_learned required to close out")
        if not body.get("signed_off_by"):
            raise HTTPException(400, "signed_off_by required to close out")
        now = _now_iso()
        close_out = {
            "checklist": body.get("checklist", {}),
            "lessons_learned": body.get("lessons_learned"),
            "signed_off_by": body.get("signed_off_by"),
            "closed_by_user_id": current_user.user_id,
            "signed_role": body.get("signed_role"),
            "signed_at": now,
            "secondary_sign_off": body.get("secondary_sign_off"),
            "incomplete_items": body.get("incomplete_items", []),
        }
        stage_timestamps = existing.get("stage_timestamps") or {}
        stages_done = list(set((existing.get("stages_done") or []) + ["actions", "closed"]))
        stage_timestamps["closed"] = now
        update = {
            "close_out": close_out,
            "stage": "closed",
            "stages_done": stages_done,
            "stage_timestamps": stage_timestamps,
            "updated_at": now,
        }
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, "close_out", None, "closed"))
        update["audit_log"] = audit
        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"$set": update}
        )
        await _notify(app_db, current_user.user_id, {
            "channel": "in_app", "type": "incident_closed",
            "title": f"Incident closed: {existing['reference']}",
            "body": "Record locked. Reopen requires Admin.",
            "incident_id": incident_id,
        })
        doc = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0}
        )
        _compute_lifecycle(doc)
        return doc

    @inc_router.post("/incident-workflow/{incident_id}/stages/{stage}/reopen")
    async def reopen_stage(incident_id: str, stage: str, body: dict | None = None,
                            current_user=Depends(get_current_user)):
        """
        Reopen a specific stage of an incident for re-editing. The incident's
        current stage is reset to {stage} and any stages after {stage} are
        removed from `stages_done` so the existing stage forms render
        normally. Permission: the original incident creator, or any user with
        owner / safety_lead / supervisor variant. Action is audit-logged.
        """
        if stage not in STAGES:
            raise HTTPException(400, f"unknown stage; must be one of {STAGES}")
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")
        # Permission check — creator OR elevated variant
        variant = (getattr(current_user, "role_variant", "owner") or "owner").lower()
        is_creator = existing.get("created_by") == current_user.user_id
        if not is_creator and variant not in {"owner", "safety_lead", "supervisor"}:
            raise HTTPException(403, "Only the creator or an owner/safety_lead/supervisor can reopen a stage")
        idx = STAGES.index(stage)
        kept_done = [s for s in (existing.get("stages_done") or []) if STAGES.index(s) < idx]
        reason = (body or {}).get("reason") or "Stage reopened for editing"
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, f"reopen_stage:{stage}", existing.get("stage"), reason))
        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id},
            {"$set": {
                "stage": stage,
                "stages_done": kept_done,
                "reopened": True,
                "audit_log": audit,
                "updated_at": _now_iso(),
            }},
        )
        merged = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0}
        )
        return _compute_lifecycle(merged or {})

    @inc_router.post("/incident-workflow/{incident_id}/reopen")
    async def reopen_incident(incident_id: str, body: dict, current_user=Depends(get_current_user)):
        reason = (body or {}).get("reason")
        if not reason:
            raise HTTPException(400, "reason required")
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, "reopen", None, reason))
        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id},
            {"$set": {"stage": "actions", "reopened": True, "audit_log": audit}},
        )
        await _notify(app_db, current_user.user_id, {
            "channel": "in_app", "type": "incident_reopened",
            "title": f"Incident reopened: {existing['reference']}",
            "body": f"Reason: {reason[:200]}",
            "severity": "warning", "incident_id": incident_id,
        })
        return {"reopened": True}

    # ---------------------- RISK REGISTER LOOP ----------------------

    @inc_router.post("/incident-workflow/{incident_id}/accept-risk-draft")
    async def accept_risk_draft(incident_id: str, body: dict, current_user=Depends(get_current_user)):
        """Create a new risk record from an AI draft and link it back to this
        incident. Used by the close-out "Create Risk Register entry from this
        incident" prompt. Body should include the finalised risk fields; we
        always force linked_incident_ids to include this incident."""
        existing = await app_db.incident_workflow.find_one(
            {"incident_id": incident_id, "user_id": current_user.user_id}
        )
        if not existing:
            raise HTTPException(404, "not found")

        # Allocate a new RISK-### for this user
        res = await app_db.risk_counters.find_one_and_update(
            {"user_id": current_user.user_id},
            {"$inc": {"seq": 1}},
            upsert=True,
            return_document=True,
        )
        seq = (res or {}).get("seq") or 1
        risk_id = f"RISK-{seq:03d}"

        now = _now_iso()
        # Sensible defaults from the closed incident
        inv = existing.get("investigation") or {}
        triage = existing.get("triage") or {}
        submission = existing.get("submission") or {}
        derived_title = (body.get("title") or f"Risk derived from {existing.get('reference')}")[:100]
        primary_hazard = body.get("primary_hazard") or ("Electrical" if "electric" in (submission.get("description", "").lower()) else "Other")
        doc = {
            "user_id": current_user.user_id,
            "risk_id": risk_id,
            "title": derived_title,
            "status": "active",
            "process_id": body.get("process_id"),
            "process_name": body.get("process_name"),
            "activity_id": body.get("activity_id"),
            "activity_name": body.get("activity_name"),
            "task_ids": body.get("task_ids", []),
            "task_names": body.get("task_names", []),
            "primary_hazard": primary_hazard,
            "secondary_hazard": body.get("secondary_hazard"),
            "hazard_description": body.get("hazard_description") or submission.get("description", "")[:500],
            "at_risk": body.get("at_risk", []),
            "description": body.get("description") or inv.get("root_cause") or "Auto-drafted from closed incident. Review before use.",
            "risk_owner": body.get("risk_owner") or existing.get("created_by_name"),
            "sites": [submission.get("site")] if submission.get("site") else [],
            "date_identified": now,
            "source": "Incident or Near Miss",
            "linked_incident_ids": list(set((body.get("linked_incident_ids") or []) + [incident_id, existing.get("reference")])),
            "linked_swms_ids": body.get("linked_swms_ids", []),
            "linked_inspection_ids": [],
            "linked_toolbox_ids": [],
            "inherent_likelihood": int(body.get("inherent_likelihood") or 3),
            "inherent_consequence": int(body.get("inherent_consequence") or min(5, max(2, (existing.get("severity") or 3)))),
            "controls": body.get("controls", []),
            "residual_likelihood": body.get("residual_likelihood"),
            "residual_consequence": body.get("residual_consequence"),
            "residual_acceptable": body.get("residual_acceptable", "no"),
            "residual_conditions": body.get("residual_conditions", ""),
            "additional_actions": body.get("additional_actions", []),
            "review_frequency": body.get("review_frequency", "quarterly"),
            "next_review_date": (datetime.now(timezone.utc) + timedelta(days=90)).isoformat(),
            "notify_days_before": 14,
            "notify_safety_manager": True,
            "triggers": {
                "on_new_incident": True, "on_failed_inspection": True,
                "on_swms_update": True, "on_near_miss": True,
            },
            "last_reviewed_at": None,
            "acknowledged_by": None,
            "created_at": now,
            "updated_at": now,
            "derived_from_incident_id": incident_id,
            "audit_log": [{
                "at": now, "user_id": current_user.user_id, "user_name": current_user.name,
                "field": "__created__",
                "old": None,
                "new": f"Auto-drafted from incident {existing.get('reference')}",
            }],
        }
        # Compute scores
        il = (doc.get("inherent_likelihood") or 0) * (doc.get("inherent_consequence") or 0)
        rl = (doc.get("residual_likelihood") or 0) * (doc.get("residual_consequence") or 0)
        doc["inherent_score"] = il
        doc["residual_score"] = rl

        def _lvl(s):
            if not s: return None
            if s <= 5: return "low"
            if s <= 11: return "medium"
            if s <= 19: return "high"
            return "extreme"
        doc["inherent_level"] = _lvl(il)
        doc["residual_level"] = _lvl(rl)

        await app_db.risks.insert_one({**doc})

        # Link risk back onto incident
        audit = existing.get("audit_log") or []
        audit.append(_audit_entry(current_user, "linked_risk_id", existing.get("linked_risk_id"), risk_id))
        await app_db.incident_workflow.update_one(
            {"incident_id": incident_id, "user_id": current_user.user_id},
            {"$set": {"linked_risk_id": risk_id, "updated_at": now, "audit_log": audit}},
        )
        await _notify(app_db, current_user.user_id, {
            "channel": "in_app", "type": "risk_from_incident",
            "title": f"Risk register entry created: {risk_id}",
            "body": f"Derived from incident {existing.get('reference')}. Review controls and residual score.",
            "severity": "info", "incident_id": incident_id,
        })
        doc.pop("_id", None)
        return {"created": True, "risk_id": risk_id, "risk": doc}

    # ---------------------- AI ----------------------

    async def _call_claude(system, prompt, fallback, LlmChat, UserMessage, key):
        try:
            chat = LlmChat(api_key=key, session_id=f"inc_{uuid.uuid4().hex[:8]}",
                           system_message=system).with_model("anthropic", "claude-sonnet-5-5")

            def _run():
                return asyncio.run(chat.send_message(UserMessage(text=prompt)))

            raw = await asyncio.wait_for(asyncio.to_thread(_run), timeout=45.0)
            try:
                return _json.loads(raw)
            except Exception:
                m = _re.search(r"\{[\s\S]*\}", raw or "")
                if m:
                    return _json.loads(m.group(0))
                raise
        except Exception:
            return {**fallback, "fallback": True}

    def register_ai_routes(LlmChat, UserMessage, llm_key):

        @inc_router.post("/incident-workflow/ai/categorise")
        async def ai_categorise(body: dict, current_user=Depends(get_current_user)):
            """Given a worker description, suggest incident category + severity."""
            fallback = {"category": "Near Miss", "severity": 2, "rationale":
                        "No injury mentioned, defaulting to Near Miss (severity 2)."}
            sys = ("You are a WHS triage assistant for Australian tradie businesses. "
                   "Classify the incident into one of: Near Miss, First Aid Injury, "
                   "Medical Treatment Injury, Lost Time Injury, Property Damage, "
                   "Environmental, Dangerous Incident, Other. Severity on 1-6 scale.")
            prompt = (f"Worker description: {body.get('description', '')}\n\n"
                      "Return JSON: {category, severity (1-6), rationale}. No prose outside JSON.")
            return await _call_claude(sys, prompt, fallback, LlmChat, UserMessage, llm_key)

        @inc_router.post("/incident-workflow/ai/root-cause")
        async def ai_root_cause(body: dict, current_user=Depends(get_current_user)):
            """Propose root cause from contributing factors selected."""
            factors = body.get("factors", {})
            fallback = {
                "primary": "Inadequate hazard identification before work commenced.",
                "systemic": "System-level gap in pre-start risk review for this activity type.",
                "pattern": "Management system / planning factors",
            }
            sys = "You are a senior WHS investigator. Identify root causes using the 5-whys pattern."
            prompt = (f"Selected contributing factors (yes=positive, others=null):\n"
                      f"{_json.dumps(factors)[:3500]}\n\n"
                      "Return JSON: {primary, systemic, pattern (one of 'human factors'|"
                      "'management system'|'environment'|'equipment'|'training')}. No prose outside JSON.")
            return await _call_claude(sys, prompt, fallback, LlmChat, UserMessage, llm_key)

        @inc_router.post("/incident-workflow/ai/summary")
        async def ai_summary(body: dict, current_user=Depends(get_current_user)):
            incident_id = body.get("incident_id")
            doc = await app_db.incident_workflow.find_one(
                {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0})
            if not doc:
                raise HTTPException(404, "incident not found")
            fallback = {"summary": (
                f"Incident {doc.get('reference')}: {doc.get('title')} · "
                f"Stage {doc.get('stage')} · Severity {doc.get('severity') or 'TBD'}. "
                "See tabs for full record.")}
            sys = "You are a WHS documentation assistant. Produce a plain-English 4-6 sentence summary."
            prompt = (f"Incident data: {_json.dumps(doc)[:4000]}\n\n"
                      "Return JSON: {summary}. No prose outside JSON.")
            return await _call_claude(sys, prompt, fallback, LlmChat, UserMessage, llm_key)

        @inc_router.post("/incident-workflow/ai/lessons-learned")
        async def ai_lessons(body: dict, current_user=Depends(get_current_user)):
            fallback = {"lessons_learned": (
                "Strengthen pre-start risk assessment for this activity. Ensure current "
                "SWMS is available at the work front, reinforce via toolbox talk, and "
                "update the risk register so controls are consistently applied.")}
            sys = "You are a WHS learning-and-development writer. 2-3 sentences."
            prompt = (f"Incident context: {_json.dumps(body)[:3500]}\n\n"
                      "Return JSON: {lessons_learned}. No prose outside JSON.")
            return await _call_claude(sys, prompt, fallback, LlmChat, UserMessage, llm_key)

        @inc_router.post("/incident-workflow/{incident_id}/ai/suggest-risk-draft")
        async def ai_suggest_risk_draft(incident_id: str, current_user=Depends(get_current_user)):
            """Build an AI-drafted Risk Register entry using root cause +
            contributing factors from the investigation, plus the incident's
            severity + description. Called from the close-out prompt."""
            doc = await app_db.incident_workflow.find_one(
                {"incident_id": incident_id, "user_id": current_user.user_id}, {"_id": 0})
            if not doc:
                raise HTTPException(404, "incident not found")
            inv = doc.get("investigation") or {}
            sev = int(doc.get("severity") or 3)
            fallback_sugg_controls = [
                {"name": "Strengthen pre-start risk review", "hierarchy_level": "administrative",
                 "description": "Formal pre-start briefing covering identified root cause + control gaps.",
                 "effectiveness": "medium"},
                {"name": "Update SWMS with learnings", "hierarchy_level": "administrative",
                 "description": "Revise the relevant SWMS to reflect the incident findings.",
                 "effectiveness": "medium"},
                {"name": "Supervisor sign-off before high-risk work", "hierarchy_level": "administrative",
                 "description": "Require documented sign-off by a supervisor before commencing.",
                 "effectiveness": "medium"},
            ]
            fallback = {
                "title": (doc.get("title") or "Risk derived from incident")[:100],
                "primary_hazard": "Other",
                "hazard_description": (doc.get("submission") or {}).get("description", "")[:500],
                "description": inv.get("root_cause") or "Auto-drafted, review root cause and controls.",
                "inherent_likelihood": 3,
                "inherent_consequence": max(2, min(5, sev)),
                "residual_likelihood": 2,
                "residual_consequence": max(2, min(4, sev - 1)),
                "suggested_controls": fallback_sugg_controls,
                "review_frequency": "quarterly",
            }
            sys = (
                "You are a senior WHS risk assessor for Australian tradie businesses. "
                "Draft a Risk Register entry derived from a closed incident. Use the "
                "root cause + contributing factors identified in the investigation. "
                "Favour elimination/substitution/engineering controls where possible."
            )
            payload = {
                "title": doc.get("title"),
                "severity": sev,
                "description": (doc.get("submission") or {}).get("description", ""),
                "category": doc.get("incident_type"),
                "root_cause": inv.get("root_cause"),
                "contributing_factors": inv.get("factors"),
                "immediate_cause": inv.get("immediate_cause"),
            }
            prompt = (
                f"Closed incident: {_json.dumps(payload)[:3500]}\n\n"
                "Return JSON: {title (<=100 chars), primary_hazard "
                "(one of Electrical|Mechanical|Chemical / Hazardous Substance|"
                "Physical / Ergonomic|Biological|Psychosocial|Environmental|"
                "Fire / Explosion|Height / Fall|Confined Space|Vehicle / Traffic|"
                "Noise|Radiation|Temperature Extremes|Other), hazard_description, "
                "description (root cause framed as a risk), inherent_likelihood (1-5), "
                "inherent_consequence (1-5), residual_likelihood (1-5), "
                "residual_consequence (1-5), suggested_controls: [{name, hierarchy_level "
                "(elimination|substitution|isolation|engineering|administrative|ppe), "
                "description, effectiveness (high|medium|low)}], review_frequency "
                "(monthly|quarterly|6-monthly|annually)}. No prose outside JSON."
            )
            return await _call_claude(sys, prompt, fallback, LlmChat, UserMessage, llm_key)

    return inc_router, register_ai_routes, REGULATOR_BY_STATE
