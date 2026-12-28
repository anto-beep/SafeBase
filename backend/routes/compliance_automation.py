"""Day-one compliance automations tied to named obligations: long-lead credential reminders, clearance before job,
lapsed risk reviews. Every run can be previewed against current data without firing (test mode)."""
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends

from data_isolation import account_id_for

LONG_LEAD = re.compile(r"(ahpra|high.?risk|hrw|screening|wwcc|working with children|ndis|crane|forklift|dogging|rigging|scaffold|asbestos|silica|registration)", re.I)
from catalogue import CREDENTIAL_LADDER  # noqa: E402
LONG_DAYS = tuple(CREDENTIAL_LADDER)
SHORT_DAYS = tuple(CREDENTIAL_LADDER)
RULES = {
    "credential_reminder": {"label": "Credential expiry reminders", "obligation": "Keep high risk work licences, registrations and screening current (WHS Regulations, Health Practitioner Regulation National Law)", "version": 2},
    "clearance_before_job": {"label": "Clearance before job", "obligation": "Do not let a worker do work their licence does not cover on the day of the job", "version": 1},
    "risk_review_lapsed": {"label": "Lapsed risk reviews", "obligation": "Review control measures when due and when they may not be effective (WHS Regulation 38)", "version": 1},
}


def _d(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(str(s)[:10]).date()
    except ValueError:
        return None


def _fmt(d):
    return d.strftime("%d/%m/%Y")


def register_compliance_automation_routes(api_router, *, db, get_current_user_dep):
    async def evaluate(acct=None):
        """Return what each rule would fire today. Pure read, no side effects."""
        today = datetime.now(timezone.utc).date()
        out = []
        lq = {"account_id": acct} if acct else {}
        workers = {}
        async for w in db.workers.find(lq if acct else {}, {"_id": 0, "worker_id": 1, "name": 1, "account_id": 1, "user_id": 1, "linked_user_id": 1, "email": 1}):
            workers[w["worker_id"]] = w
        lic_by_worker = {}
        async for l in db.licences.find({"$or": [{"account_id": acct}, {"user_id": acct}]} if acct else {}, {"_id": 0}):
            exp = _d(l.get("expiry_date") or l.get("expires_at"))
            if not exp:
                continue
            owner = l.get("account_id") or l.get("user_id")
            name = (workers.get(l.get("worker_id")) or {}).get("name") or l.get("worker_name") or "A worker"
            kind = l.get("licence_type") or "Credential"
            lic_by_worker.setdefault(l.get("worker_id"), []).append((l, exp, kind, name))
            days = (exp - today).days
            cadence = LONG_DAYS if LONG_LEAD.search(kind) else SHORT_DAYS
            if days in cadence:
                out.append({"rule": "credential_reminder", "account_id": owner, "key": f"cred:{l['licence_id']}:{days}", "record_id": l["licence_id"],
                            "title": f"{name}'s {kind} expires in {days} days", "body": f"Expires {_fmt(exp)}. Start the renewal now{' (long-lead item)' if cadence is LONG_DAYS else ''}.", "link": "/dashboard/licences",
                            "holder_user_id": l.get("holder_user_id") or (workers.get(l.get("worker_id")) or {}).get("linked_user_id"),
                            "holder_email": (workers.get(l.get("worker_id")) or {}).get("email"), "kind": kind, "days": days})
        horizon = (today + timedelta(days=30)).isoformat()
        async for sh in db.shifts.find({**({"account_id": acct} if acct else {}), "starts_at": {"$gte": today.isoformat(), "$lte": horizon + "T23:59:59"}, "status": {"$ne": "cancelled"}}, {"_id": 0}):
            job = _d(sh.get("ends_at") or sh.get("starts_at"))
            for wid in sh.get("worker_ids") or []:
                for l, exp, kind, name in lic_by_worker.get(wid, []):
                    if today <= exp < job:
                        out.append({"rule": "clearance_before_job", "account_id": sh.get("account_id"), "key": f"clr:{sh['id']}:{l['licence_id']}", "record_id": sh["id"],
                                    "title": f"{name}'s {kind} expires {(job - exp).days} days before a scheduled job",
                                    "body": f"Expires {_fmt(exp)}. The shift at {sh.get('site') or 'the site'} is on {_fmt(job)}. Renew it or reassign the shift.", "link": "/dashboard/scheduling"})
        week = today.isocalendar()[1]
        async for r in db.risks.find({**({"$or": [{"account_id": acct}, {"user_id": acct}]} if acct else {}), "status": {"$nin": ["archived", "closed", "deleted", "draft"]}, "next_review_date": {"$lt": today.isoformat()}}, {"_id": 0}):
            due = _d(r.get("next_review_date"))
            if not due:
                continue
            out.append({"rule": "risk_review_lapsed", "account_id": r.get("account_id") or r.get("user_id"), "key": f"rev:{r['risk_id']}:w{week}", "record_id": r["risk_id"],
                        "title": f"Risk review overdue: {r.get('reference') or r['risk_id']}", "body": f"{r.get('title') or 'A risk'} was due for review on {_fmt(due)} ({(today - due).days} days ago).",
                        "link": f"/dashboard/risk-register/{r['risk_id']}", "owner": r.get("risk_owner")})
        return out

    async def run_compliance_automations():
        fired = 0
        for ev in await evaluate():
            if not ev.get("account_id"):
                continue
            try:
                await db.automation_fires.insert_one({"_id": ev["key"], **{k: v for k, v in ev.items() if k != "key"}, "rule_version": RULES[ev["rule"]]["version"], "at": datetime.now(timezone.utc).isoformat()})
            except Exception:
                continue
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": ev["account_id"], "tone": "critical" if ev["rule"] == "clearance_before_job" else "task",
                                               "tag": RULES[ev["rule"]]["label"], "title": ev["title"], "body": ev["body"], "link": ev["link"], "read": False,
                                               "created_at": datetime.now(timezone.utc).isoformat()})
            if ev["rule"] == "credential_reminder" and (ev.get("holder_user_id") or ev.get("holder_email")):
                await coach_holder(ev)
            fired += 1
        return fired

    async def coach_holder(ev):
        """The worker gets the reminder too, with a one-tap renew that opens the camera prefilled."""
        link = f"/dashboard/my-credentials?renew={ev['record_id']}"
        title = f"Your {ev['kind']} expires in {ev['days']} days. Retake its photo to renew"
        if ev.get("holder_user_id"):
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": ev["holder_user_id"], "tone": "task", "tag": "Renew", "type": "credential_renew",
                                               "title": title, "body": ev["body"], "link": link, "licence_id": ev["record_id"], "read": False, "created_at": datetime.now(timezone.utc).isoformat()})
        u = await db.users.find_one({"user_id": ev.get("holder_user_id")}, {"_id": 0, "email": 1}) if ev.get("holder_user_id") else None
        to = (u or {}).get("email") or ev.get("holder_email")
        if to:
            try:
                from routes.email_util import send_email
                await send_email(to=to, subject=f"SafeBase: {title}", account_id=ev["account_id"], kind="credential_renew",
                                 html=f"<p>{title}.</p><p>{ev['body']}</p><p>Open SafeBase, go to My Credentials and tap Renew. Your supervisor approves the new card.</p>")
            except Exception:  # noqa: BLE001
                pass

    api_router.run_compliance_automations = run_compliance_automations

    @api_router.get("/compliance/automations")
    async def automations_preview(current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        evs = await evaluate(acct)
        done = {d["_id"] for d in await db.automation_fires.find({"_id": {"$in": [e["key"] for e in evs]}}, {"_id": 1}).to_list(2000)}
        return {"rules": [{"key": k, **v} for k, v in RULES.items()],
                "today": [{**{k: v for k, v in e.items() if k != "account_id"}, "already_sent": e["key"] in done} for e in evs]}
