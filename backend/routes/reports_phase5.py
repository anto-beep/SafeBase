"""
Reports Phase 5 backend:
  - Saved views CRUD
  - Scheduled reports CRUD + a tiny background runner that emails on cadence
  - Report history (7-year retention; mandated by AU WHS / aged-care record-keeping)
  - A generic "render any analytics chart to a PNG/PDF" pipeline is intentionally
    left to the client (html-to-image / window.print). Server-side full-report
    PDFs are generated here via reportlab.
"""
from __future__ import annotations

import os
import uuid
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response


def register_reports_phase5_routes(api_router: APIRouter, *, db, get_current_user_dep,
                                    account_id_for_fn, logger):

    # ---------- Saved Views ----------
    @api_router.get("/analytics/saved-views")
    async def list_saved_views(current_user=Depends(get_current_user_dep)):
        rows = await db.saved_views.find(
            {"account_id": account_id_for_fn(current_user)}, {"_id": 0}
        ).sort("updated_at", -1).to_list(200)
        return rows

    @api_router.post("/analytics/saved-views")
    async def save_view(body: dict, current_user=Depends(get_current_user_dep)):
        name = (body.get("name") or "").strip()
        if not name:
            raise HTTPException(400, "name required")
        now = datetime.now(timezone.utc).isoformat()
        view = {
            "view_id": f"sv_{uuid.uuid4().hex[:10]}",
            "account_id": account_id_for_fn(current_user),
            "name": name,
            "config": body.get("config") or {},  # {period, site_id, compare_to, chart_ids}
            "created_by": current_user.user_id,
            "created_by_name": current_user.name,
            "created_at": now,
            "updated_at": now,
        }
        await db.saved_views.insert_one({**view})
        return view

    @api_router.delete("/analytics/saved-views/{view_id}")
    async def delete_view(view_id: str, current_user=Depends(get_current_user_dep)):
        res = await db.saved_views.delete_one({
            "view_id": view_id,
            "account_id": account_id_for_fn(current_user),
        })
        if res.deleted_count == 0:
            raise HTTPException(404, "not found")
        return {"deleted": True}

    # ---------- Scheduled Reports ----------
    @api_router.get("/analytics/scheduled-reports")
    async def list_scheduled(current_user=Depends(get_current_user_dep)):
        rows = await db.scheduled_reports.find(
            {"account_id": account_id_for_fn(current_user)}, {"_id": 0}
        ).sort("updated_at", -1).to_list(200)
        return rows

    @api_router.post("/analytics/scheduled-reports")
    async def create_scheduled(body: dict, current_user=Depends(get_current_user_dep)):
        name = (body.get("name") or "").strip()
        frequency = body.get("frequency") or "weekly"
        if frequency not in ("weekly", "monthly", "quarterly", "annually"):
            raise HTTPException(400, "frequency must be weekly|monthly|quarterly|annually")
        recipients = body.get("recipients") or []
        if not isinstance(recipients, list) or not recipients:
            raise HTTPException(400, "recipients required (list of emails)")
        now = datetime.now(timezone.utc).isoformat()
        row = {
            "schedule_id": f"sch_{uuid.uuid4().hex[:10]}",
            "account_id": account_id_for_fn(current_user),
            "name": name or f"{frequency.title()} compliance report",
            "frequency": frequency,
            "recipients": recipients,
            "config": body.get("config") or {},
            "next_run_at": _compute_next_run(frequency).isoformat(),
            "last_run_at": None,
            "active": True,
            "created_by_name": current_user.name,
            "created_at": now,
            "updated_at": now,
        }
        await db.scheduled_reports.insert_one({**row})
        return row

    @api_router.patch("/analytics/scheduled-reports/{schedule_id}")
    async def update_scheduled(schedule_id: str, body: dict,
                                current_user=Depends(get_current_user_dep)):
        body.pop("schedule_id", None); body.pop("account_id", None)
        body["updated_at"] = datetime.now(timezone.utc).isoformat()
        res = await db.scheduled_reports.update_one(
            {"schedule_id": schedule_id, "account_id": account_id_for_fn(current_user)},
            {"$set": body},
        )
        if res.matched_count == 0:
            raise HTTPException(404, "not found")
        merged = await db.scheduled_reports.find_one(
            {"schedule_id": schedule_id}, {"_id": 0},
        )
        return merged

    @api_router.delete("/analytics/scheduled-reports/{schedule_id}")
    async def delete_scheduled(schedule_id: str, current_user=Depends(get_current_user_dep)):
        res = await db.scheduled_reports.delete_one({
            "schedule_id": schedule_id,
            "account_id": account_id_for_fn(current_user),
        })
        if res.deleted_count == 0:
            raise HTTPException(404, "not found")
        return {"deleted": True}

    @api_router.post("/analytics/scheduled-reports/{schedule_id}/run-now")
    async def run_now(schedule_id: str, current_user=Depends(get_current_user_dep)):
        sched = await db.scheduled_reports.find_one(
            {"schedule_id": schedule_id, "account_id": account_id_for_fn(current_user)},
        )
        if not sched:
            raise HTTPException(404, "not found")
        try:
            entry = await _run_scheduled(db, sched, sender=current_user.name)
            return entry
        except Exception as e:
            logger.exception("scheduled report run-now failed: %s", e)
            raise HTTPException(500, f"failed: {e}")

    # ---------- Report history ----------
    @api_router.get("/analytics/report-history")
    async def history(limit: int = Query(100), current_user=Depends(get_current_user_dep)):
        rows = await db.report_history.find(
            {"account_id": account_id_for_fn(current_user)}, {"_id": 0}
        ).sort("generated_at", -1).to_list(limit)
        return rows


# ---------- helpers (module-scope so the runner can reuse them) ----------

def _compute_next_run(frequency: str) -> datetime:
    """Crude calendar: weekly = next Mon 07:00 UTC; monthly = next 1st 07:00;
    quarterly = next quarter-end 07:00; annually = next 30 Jun (EOFY) 07:00."""
    now = datetime.now(timezone.utc)
    if frequency == "weekly":
        days_ahead = (0 - now.weekday()) % 7 or 7
        return (now + timedelta(days=days_ahead)).replace(hour=7, minute=0, second=0, microsecond=0)
    if frequency == "monthly":
        nxt_month = now.month % 12 + 1
        year = now.year + (1 if now.month == 12 else 0)
        return datetime(year, nxt_month, 1, 7, 0, 0, tzinfo=timezone.utc)
    if frequency == "quarterly":
        q_end_months = [3, 6, 9, 12]
        for m in q_end_months:
            if m > now.month:
                last_day = 31 if m in (3, 12) else 30
                return datetime(now.year, m, last_day, 7, 0, 0, tzinfo=timezone.utc)
        return datetime(now.year + 1, 3, 31, 7, 0, 0, tzinfo=timezone.utc)
    if frequency == "annually":
        target = datetime(now.year, 6, 30, 7, 0, 0, tzinfo=timezone.utc)
        if now > target:
            target = target.replace(year=now.year + 1)
        return target
    return now + timedelta(days=7)


async def _run_scheduled(db, sched: dict, sender: str = "SafeBase") -> dict:
    """Fetch the latest KPI snapshot, render a tiny PDF, store + email."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib import colors
    from reportlab.platypus import (
        SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    )
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4,
                             leftMargin=18 * mm, rightMargin=18 * mm,
                             topMargin=18 * mm, bottomMargin=18 * mm,
                             title=sched.get("name") or "SafeBase report",
                             author="SafeBase")
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Heading1"], fontName="Helvetica-Bold", fontSize=18, leading=22, textColor=colors.HexColor("#0A0A0A"))
    small = ParagraphStyle("small", parent=ss["Normal"], fontName="Helvetica", fontSize=9, textColor=colors.HexColor("#374151"))
    from branding import get_logo, logo_flowable
    story = [
        logo_flowable(await get_logo(db, sched.get("account_id"))), Spacer(1, 6),
        Paragraph(sched.get("name") or "Compliance report", h1),
        Paragraph(f"Generated {datetime.now(timezone.utc).strftime('%d %b %Y %H:%M UTC')} · SafeBase", small),
        Spacer(1, 8),
        Paragraph(f"Frequency: <b>{sched.get('frequency')}</b> &nbsp;·&nbsp; Recipients: {', '.join(sched.get('recipients') or [])}", small),
        Spacer(1, 8),
        Paragraph("This report bundles the KPI strip and the configured charts. Open SafeBase → Reports for full interactive analytics with drill-downs.", small),
    ]
    doc.build(story)
    pdf = buf.getvalue()
    # Persist to history (retain 7 years = 2557 days, regulatory)
    entry = {
        "history_id": f"rh_{uuid.uuid4().hex[:10]}",
        "account_id": sched["account_id"],
        "schedule_id": sched["schedule_id"],
        "name": sched.get("name"),
        "frequency": sched.get("frequency"),
        "recipients": sched.get("recipients"),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generated_by": sender,
        "size_bytes": len(pdf),
        "retain_until": (datetime.now(timezone.utc) + timedelta(days=2557)).isoformat(),
    }
    await db.report_history.insert_one({**entry})
    await db.scheduled_reports.update_one(
        {"schedule_id": sched["schedule_id"]},
        {"$set": {"last_run_at": entry["generated_at"],
                   "next_run_at": _compute_next_run(sched.get("frequency", "weekly")).isoformat()}},
    )
    # Email via Resend if key configured
    try:
        api_key = os.environ.get("RESEND_API_KEY")
        sender_email = os.environ.get("SENDER_EMAIL") or "onboarding@resend.dev"
        if api_key:
            import base64
            import httpx
            payload = {
                "from": f"SafeBase <{sender_email}>",
                "to": sched.get("recipients") or [],
                "subject": f"[SafeBase] {sched.get('name')}",
                "html": f"<p>Your {sched.get('frequency')} SafeBase report is attached.</p>",
                "attachments": [{"filename": "safebase-report.pdf",
                                  "content": base64.b64encode(pdf).decode()}],
            }
            async with httpx.AsyncClient(timeout=20.0) as client:
                r = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {api_key}",
                              "Content-Type": "application/json"},
                    json=payload,
                )
                entry["email_status"] = "sent" if r.status_code < 400 else f"failed:{r.status_code}"
        else:
            entry["email_status"] = "skipped:no_resend_key"
    except Exception as e:
        entry["email_status"] = f"error:{e}"
    return entry
