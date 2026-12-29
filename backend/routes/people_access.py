"""People access (launch spec prompt 12, routes 4 to 6), credential verification, clearance gate and overrides."""
import hashlib
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request, Response

from data_isolation import account_id_for, log_audit
from policy import GROUPS, GROUP_TO_ROLE, CAP_LABEL, group_of, require_cap, site_scope, now_iso
from routes.email_util import send_email

EMAIL_RE = re.compile(r"[^@\s,;<>]+@[^@\s,;<>]+\.[a-z]{2,}", re.I)
OVERRIDE_HOURS = 12
INVITE_HOURS = {"owner": 24, "administrator": 72, "billing_manager": 72, "safety_manager": 72, "site_manager": 168, "supervisor": 168, "worker": 336, "external": 168}


def _digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _invite_q(token):
    return {"$or": [{"token_hash": _digest(token)}, {"token": token}], "status": "pending"}


def _clean(d, keys):
    return {k: str(d.get(k) or "").strip() for k in keys if str(d.get(k) or "").strip()}


def _base(request):
    o = request.headers.get("origin") or ""
    if not o and request.headers.get("referer"):
        o = "/".join(request.headers["referer"].split("/")[:3])
    return o.rstrip("/")


SITE_MANAGER_LABEL = {"trades": "Site Manager", "hospitality": "Venue Manager", "transport": "Fleet Manager", "retail": "Store Manager",
                      "agedcare": "Service Manager", "ndis": "Service Manager", "allied": "Practice Manager", "healthcare": "Practice Manager"}
SUPERVISOR_LABEL = {"trades": "Supervisor or Leading Hand", "hospitality": "Shift Supervisor", "transport": "Depot Supervisor", "retail": "Team Leader",
                    "agedcare": "Team Leader", "ndis": "Team Leader", "allied": "Senior Clinician", "healthcare": "Team Leader"}
TEAM_ROLES = [("administrator", 5), ("safety_manager", 5), ("site_manager", 20), ("supervisor", 50), ("worker", 200), ("billing_manager", 2)]


def role_label(group, user):
    ind = (getattr(user, "industry", None) or "trades").lower()
    return {"site_manager": SITE_MANAGER_LABEL.get(ind, "Site Manager"), "supervisor": SUPERVISOR_LABEL.get(ind, "Supervisor"),
            "safety_manager": "Safety Manager", "administrator": "Administrator", "billing_manager": "Billing Manager", "worker": "Worker"}.get(group, GROUPS[group]["label"])


async def invite_reminder_sweep(db):
    """One friendly reminder for invites still pending after three days. A fresh link replaces the old one."""
    import os
    from routes.email_util import send_email
    base = (os.environ.get("APP_PUBLIC_URL") or "").rstrip("/")
    cutoff = (datetime.now(timezone.utc) - timedelta(days=3)).isoformat()
    now = datetime.now(timezone.utc).isoformat()
    async for inv in db.user_invites.find({"status": "pending", "created_at": {"$lt": cutoff}, "reminded_at": None, "expires_at": {"$gt": now}}, {"_id": 0}):
        token = secrets.token_urlsafe(24)
        await db.user_invites.update_one({"invite_id": inv["invite_id"]}, {"$set": {"token_hash": _digest(token), "reminded_at": now}, "$unset": {"token": ""}})
        owner = await db.users.find_one({"user_id": inv["account_id"]}, {"_id": 0, "business_name": 1, "company_name": 1, "industry": 1})
        biz = (owner or {}).get("business_name") or (owner or {}).get("company_name") or "Your team"
        role = role_label(inv["policy_group"], type("U", (), {"industry": (owner or {}).get("industry")}))
        try:
            await send_email(to=inv["email"], subject=f"Friendly reminder: {biz} is waiting for you on SafeBase",
                             html=f"<p>Hi,</p><p>Just a friendly nudge. {biz} invited you to SafeBase as <b>{role}</b> a few days ago and your account is not set up yet.</p>"
                                  f"<p>{GROUPS[inv['policy_group']]['summary']}</p>"
                                  f"<p><a href='{base}/accept-invite/{token}' style='display:inline-block;background:#4338CA;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none'>Set Up My Account</a></p>"
                                  f"<p>It takes about a minute. You choose your own password. This new link replaces the one in the first email.</p>",
                             account_id=inv["account_id"], kind="invite_reminder")
        except Exception:  # noqa: BLE001
            pass


def register_people_access_routes(api_router, *, db, get_current_user_dep, worker_blockers, hash_password, active_permit_for):
    async def business_name(acct):
        u = await db.users.find_one({"user_id": acct}, {"_id": 0, "company_name": 1, "business_name": 1, "name": 1}) or {}
        return u.get("company_name") or u.get("business_name") or u.get("name") or "Your employer"

    async def add_credentials(acct, owner_id, worker_id, creds, source):
        for c in creds or []:
            if not (c.get("licence_type") and c.get("expiry_date")):
                continue
            await db.licences.insert_one({"licence_id": f"lic_{uuid.uuid4().hex[:10]}", "user_id": owner_id, "account_id": acct, "worker_id": worker_id,
                                          "licence_type": c["licence_type"], "licence_number": c.get("licence_number") or "", "expiry_date": c["expiry_date"],
                                          "verification_status": "unverified", "source": source, "created_at": now_iso()})

    # ---------- bulk invite by email ----------
    @api_router.post("/people/invites/bulk")
    async def bulk_invite(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        group = body.get("policy_group") or "worker"
        if group not in GROUPS:
            raise HTTPException(400, "Choose a policy group")
        if GROUPS[group]["tier"] >= GROUPS[group_of(current_user)]["tier"] and group_of(current_user) != "owner":
            raise HTTPException(403, "You can only invite people into a group below your own.")
        raw = body.get("emails") or ""
        emails = sorted({e.lower() for e in EMAIL_RE.findall(" ".join(map(str, raw)) if isinstance(raw, list) else str(raw))})
        if not emails:
            raise HTTPException(400, "Paste at least one email address")
        site_ids = [body["site_id"]] if body.get("site_id") else []
        scope = site_scope(current_user)
        if scope is not None and any(s not in scope for s in site_ids):
            raise HTTPException(403, "You can only invite people to your own sites.")
        if group == "external" and not body.get("expires_at"):
            raise HTTPException(400, "External access needs an end date")
        acct = account_id_for(current_user)
        biz = await business_name(acct)
        owner = await db.users.find_one({"user_id": acct}, {"_id": 0, "trial_ends_at": 1, "subscription_status": 1, "account_state": 1, "demo": 1, "test_account": 1}) or {}
        from entitlements import resolve_state
        st = resolve_state(owner)
        if not st["write_allowed"]:
            raise HTTPException(403, {"error": "TRIAL_EXPIRED", "message": "Read only. Invitations cannot be sent until the account is active."})
        exp = datetime.now(timezone.utc) + timedelta(hours=INVITE_HOURS.get(group, 336))
        if group == "external" and body.get("expires_at"):
            exp = min(exp, datetime.fromisoformat(str(body["expires_at"])[:10] + "T23:59:59+00:00"))
        if st["state"] == "trial" and st["trial_ends_at"]:
            exp = min(exp, datetime.fromisoformat(st["trial_ends_at"]))
        cap = dict(TEAM_ROLES).get(group)
        if cap:
            used = await db.users.count_documents({"account_id": acct, "policy_group": group, "suspended": {"$ne": True}}) + \
                await db.user_invites.count_documents({"account_id": acct, "policy_group": group, "status": "pending"})
            if used + len(emails) > cap:
                left = max(0, cap - used)
                raise HTTPException(422, f"{role_label(group, current_user)} allows up to {cap} people. {left} {'place is' if left == 1 else 'places are'} left.")
        sent, skipped = [], []
        for e in emails[:200]:
            if await db.users.find_one({"email": e}) or await db.user_invites.find_one({"account_id": acct, "email": e, "status": "pending"}):
                skipped.append({"email": e, "reason": "Already has an account or a pending invite"})
                continue
            token = secrets.token_urlsafe(24)
            doc = {"invite_id": f"uinv_{uuid.uuid4().hex[:10]}", "token_hash": _digest(token), "account_id": acct, "email": e, "policy_group": group,
                   "site_ids": site_ids, "access_expires_at": body.get("expires_at"), "status": "pending", "invited_by": current_user.user_id,
                   "invited_by_name": current_user.name, "created_at": now_iso(), "expires_at": exp.isoformat()}
            await db.user_invites.insert_one({**doc})
            link = f"{_base(request)}/accept-invite/{token}"
            role_name = role_label(group, current_user)
            perms = "".join(f"<li>{CAP_LABEL[c]}</li>" for c in GROUPS[group]["caps"])
            res = await send_email(to=e, subject=f"{biz} invited you to SafeBase as {role_name}",
                                   html=f"<p>Hi,</p><p>{current_user.name} has invited you to join {biz} on SafeBase, the safety and compliance system the business uses.</p>"
                                        f"<p><b>Your role: {role_name}</b><br>{GROUPS[group]['summary']}</p><p>What you can do:</p><ul>{perms}</ul>"
                                        f"<p><a href='{link}' style='display:inline-block;background:#4338CA;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none'>Accept And Set Your Password</a></p>"
                                        f"<p>Choose your own password when you accept. As soon as you sign in you have the access of this role.</p>"
                                        f"<p>This link works once and expires {exp.astimezone(timezone(timedelta(hours=10))).strftime('%d %b %Y %I:%M %p')} AEST.</p>", account_id=acct, kind="invite")
            sent.append({"email": e, "link": link, "emailed": bool(res.get("sent"))})
        return {"sent": sent, "skipped": skipped, "expires_at": exp.isoformat(),
                "summary": f"{len(sent)} invites created, {len(skipped)} skipped. An invitation grants no paid capacity and costs nothing."}

    # ---------- build your team, offered once right after sign-up ----------
    @api_router.get("/team-setup")
    async def team_setup(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        me = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "team_setup_pending": 1})
        roles = []
        for g, cap in TEAM_ROLES:
            used = await db.users.count_documents({"account_id": acct, "policy_group": g, "suspended": {"$ne": True}}) + \
                await db.user_invites.count_documents({"account_id": acct, "policy_group": g, "status": "pending"})
            roles.append({"policy_group": g, "label": role_label(g, current_user), "summary": GROUPS[g]["summary"], "permissions": [CAP_LABEL[c] for c in GROUPS[g]["caps"]],
                          "max": cap, "used": used, "remaining": max(0, cap - used)})
        return {"pending": bool((me or {}).get("team_setup_pending")), "roles": roles}

    @api_router.post("/team-setup/done")
    async def team_setup_done(body: dict, current_user=Depends(get_current_user_dep)):
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"team_setup_pending": False, "team_setup_at": now_iso(), "team_setup_skipped": bool(body.get("skipped"))}})
        return {"ok": True}

    @api_router.post("/people/invites/{invite_id}/revoke")
    async def revoke_invite(invite_id: str, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        r = await db.user_invites.update_one({"invite_id": invite_id, "account_id": account_id_for(current_user), "status": "pending"},
                                             {"$set": {"status": "revoked", "revoked_at": now_iso(), "revoked_by": current_user.user_id}, "$unset": {"token": "", "token_hash": ""}})
        if not r.matched_count:
            raise HTTPException(404, "Invite not found or no longer pending")
        return {"ok": True}

    @api_router.post("/people/invites/{invite_id}/resend")
    async def resend_invite(invite_id: str, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        inv = await db.user_invites.find_one({"invite_id": invite_id, "account_id": acct, "status": "pending"}, {"_id": 0})
        if not inv:
            raise HTTPException(404, "Invite not found or no longer pending")
        token = secrets.token_urlsafe(24)
        exp = datetime.now(timezone.utc) + timedelta(hours=INVITE_HOURS.get(inv["policy_group"], 336))
        from entitlements import resolve_state
        st = resolve_state(await db.users.find_one({"user_id": acct}, {"_id": 0}) or {})
        if st["state"] == "trial" and st["trial_ends_at"]:
            exp = min(exp, datetime.fromisoformat(st["trial_ends_at"]))
        await db.user_invites.update_one({"invite_id": invite_id}, {"$set": {"token_hash": _digest(token), "expires_at": exp.isoformat(), "resent_at": now_iso()}, "$unset": {"token": ""}})
        link = f"{_base(request)}/accept-invite/{token}"
        res = await send_email(to=inv["email"], subject=f"{await business_name(acct)} invited you to SafeBase",
                               html=f"<p>Your SafeBase invitation was sent again. <a href='{link}'>Set up your account</a>. The earlier link no longer works.</p>")
        return {"ok": True, "link": link, "emailed": bool(res.get("sent")), "expires_at": exp.isoformat()}

    @api_router.get("/people/invites")
    async def list_invites(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        rows = await db.user_invites.find({"account_id": account_id_for(current_user)}, {"_id": 0, "token": 0, "token_hash": 0}).sort("created_at", -1).to_list(500)
        return {"invites": rows}

    @api_router.get("/public/invites/{token}")
    async def public_invite(token: str, response: Response):
        response.headers["Referrer-Policy"] = "no-referrer"
        inv = await db.user_invites.find_one(_invite_q(token), {"_id": 0})
        if not inv or inv["expires_at"] < now_iso():
            raise HTTPException(404, "This invite has expired or was already used")
        g = GROUPS[inv["policy_group"]]
        return {"email": inv["email"], "business_name": await business_name(inv["account_id"]), "policy_group": inv["policy_group"],
                "group_label": g["label"], "permissions": [CAP_LABEL[c] for c in g["caps"]], "access_expires_at": inv.get("access_expires_at")}

    @api_router.post("/public/invites/{token}/accept")
    async def accept_invite(token: str, body: dict, response: Response):
        response.headers["Referrer-Policy"] = "no-referrer"
        inv = await db.user_invites.find_one(_invite_q(token), {"_id": 0})
        if not inv or inv["expires_at"] < now_iso():
            raise HTTPException(404, "This invite has expired or was already used")
        from entitlements import resolve_state
        owner_doc = await db.users.find_one({"user_id": inv["account_id"]}, {"_id": 0}) or {}
        if not resolve_state(owner_doc)["write_allowed"]:
            raise HTTPException(403, {"error": "TRIAL_EXPIRED", "message": "This workspace is read only, so new people cannot join right now. Ask the owner."})
        inviter = await db.users.find_one({"user_id": inv.get("invited_by")}, {"_id": 0, "suspended": 1})
        if inviter and inviter.get("suspended"):
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "The person who invited you no longer has access. Ask the owner for a new invitation."})
        if await db.users.find_one({"email": inv["email"]}):
            raise HTTPException(409, "An account with this email already exists. Sign in instead.")
        name, pw = (body.get("name") or "").strip(), body.get("password") or ""
        if not name:
            raise HTTPException(400, "Complete the required fields: Full name")
        from routes.auth import validate_password
        pw_errors = validate_password(pw)
        if pw_errors:
            raise HTTPException(400, "Password needs " + ", ".join(pw_errors))
        owner = await db.users.find_one({"user_id": inv["account_id"]}, {"_id": 0}) or {}
        uid = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({"user_id": uid, "email": inv["email"], "name": name, "password_hash": hash_password(pw), "auth_provider": "email",
                                   "account_id": inv["account_id"], "role": "member", "role_variant": GROUP_TO_ROLE[inv["policy_group"]],
                                   "policy_group": inv["policy_group"], "site_ids": inv["site_ids"], "access_expires_at": inv.get("access_expires_at"),
                                   "industry": owner.get("industry") or "trades", "company_name": owner.get("company_name"), "created_at": datetime.now(timezone.utc)})
        await db.user_invites.update_one({"invite_id": inv["invite_id"]}, {"$set": {"status": "accepted", "accepted_at": now_iso(), "user_id": uid}, "$unset": {"token": "", "token_hash": ""}})
        from routes.inductions_v2 import assign_starter_inductions
        await assign_starter_inductions(db, inv["account_id"], {"user_id": uid, "name": name, "email": inv["email"], "policy_group": inv["policy_group"], "site_ids": inv["site_ids"]})
        return {"ok": True, "email": inv["email"]}

    # ---------- self registration by QR or link ----------
    async def reg_link(acct):
        doc = await db.registration_links.find_one({"account_id": acct, "active": True}, {"_id": 0})
        if not doc:
            doc = {"token": secrets.token_urlsafe(16), "account_id": acct, "active": True, "created_at": now_iso()}
            await db.registration_links.insert_one({**doc})
            doc.pop("_id", None)
        return doc

    @api_router.get("/people/self-register")
    async def get_reg_link(request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        doc = await reg_link(account_id_for(current_user))
        return {"url": f"{_base(request)}/join/{doc['token']}", "token": doc["token"]}

    @api_router.post("/people/self-register/rotate")
    async def rotate_reg_link(request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        await db.registration_links.update_many({"account_id": acct}, {"$set": {"active": False, "retired_at": now_iso()}})
        doc = await reg_link(acct)
        return {"url": f"{_base(request)}/join/{doc['token']}", "token": doc["token"]}

    @api_router.get("/public/join/{token}")
    async def public_join(token: str):
        link = await db.registration_links.find_one({"token": token, "active": True}, {"_id": 0})
        if not link:
            raise HTTPException(404, "This registration link is no longer active")
        from routes.capabilities import CREDENTIAL_TYPES
        owner = await db.users.find_one({"user_id": link["account_id"]}, {"_id": 0, "industry": 1}) or {}
        sites = await db.sites.find({"account_id": link["account_id"], "status": {"$ne": "archived"}}, {"_id": 0, "site_id": 1, "name": 1}).to_list(200)
        return {"business_name": await business_name(link["account_id"]), "sites": sites,
                "credential_types": CREDENTIAL_TYPES.get(owner.get("industry") or "trades", CREDENTIAL_TYPES["trades"])}

    @api_router.post("/public/join/{token}")
    async def public_join_submit(token: str, body: dict):
        link = await db.registration_links.find_one({"token": token, "active": True}, {"_id": 0})
        if not link:
            raise HTTPException(404, "This registration link is no longer active")
        d = _clean(body, ["first_name", "last_name", "phone", "email", "site_id", "role", "date_of_birth"])
        if not (d.get("first_name") and d.get("last_name") and d.get("phone")):
            raise HTTPException(400, "First name, last name and mobile are required")
        if not body.get("induction_acknowledged"):
            raise HTTPException(400, "Read and acknowledge the site induction before you submit")
        acct = link["account_id"]
        wid = f"wrk_{uuid.uuid4().hex[:10]}"
        await db.workers.insert_one({"worker_id": wid, "user_id": acct, "account_id": acct, "name": f"{d['first_name']} {d['last_name']}", **d,
                                     "role": d.get("role") or "Worker", "site_ids": [d["site_id"]] if d.get("site_id") else [], "status": "pending_verification",
                                     "source": "self_registration", "inductions_completed": [{"key": "site_induction", "at": now_iso()}], "created_at": now_iso()})
        await add_credentials(acct, acct, wid, body.get("credentials"), "self_registration")
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:12]}", "user_id": acct, "tone": "task", "tag": "People",
                                           "title": f"{d['first_name']} {d['last_name']} registered", "body": "Waiting for your approval in People access.",
                                           "link": "/dashboard/people-access?tab=pending", "read": False, "created_at": now_iso()})
        return {"ok": True, "status": "pending_verification", "message": "You are registered. A manager will approve you before your first shift."}

    @api_router.get("/people/pending")
    async def pending(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        q = {"account_id": account_id_for(current_user), "status": "pending_verification", "archived_at": {"$exists": False}}
        scope = site_scope(current_user)
        if scope is not None:
            q["site_ids"] = {"$in": scope}
        rows = await db.workers.find(q, {"_id": 0}).to_list(500)
        for w in rows:
            w["credentials"] = await db.licences.find({"worker_id": w["worker_id"]}, {"_id": 0}).to_list(50)
        return {"pending": rows}

    @api_router.post("/people/pending/{worker_id}/approve")
    async def approve_pending(worker_id: str, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        res = await db.workers.update_one({"worker_id": worker_id, "account_id": account_id_for(current_user), "status": "pending_verification"},
                                          {"$set": {"status": "active", "approved_by": current_user.user_id, "approved_by_name": current_user.name, "approved_at": now_iso()}})
        if not res.matched_count:
            raise HTTPException(404, "No pending registration found")
        await log_audit(db, user=current_user, action="approve_registration", record_type="worker", record_id=worker_id, request=request)
        return {"ok": True}

    # ---------- contractor self registration ----------
    async def contractor_by_token(token):
        c = await db.contractors.find_one({"token": token, "status": "active"}, {"_id": 0})
        if not c:
            raise HTTPException(404, "This contractor portal link is no longer active")
        return c

    async def contractor_view(c, public=False):
        people = await db.workers.find({"contractor_id": c["contractor_id"], "archived_at": {"$exists": False}}, {"_id": 0}).to_list(500)
        for p in people:
            p["credentials"] = await db.licences.find({"worker_id": p["worker_id"]}, {"_id": 0}).to_list(50)
        docs = await db.contractor_documents.find({"contractor_id": c["contractor_id"]}, {"_id": 0}).sort("expiry_date", 1).to_list(100)
        expiries = sorted([x["expiry_date"] for x in docs] + [l["expiry_date"] for p in people for l in p["credentials"] if l.get("expiry_date")])
        out = {k: v for k, v in c.items() if k != "token" or not public}
        return {**out, "people": people, "documents": docs, "next_expiry": expiries[0] if expiries else None,
                "expired_count": sum(1 for e in expiries if e < now_iso()[:10])}

    @api_router.post("/contractors")
    async def invite_contractor(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        d = _clean(body, ["business_name", "contact_email", "abn", "location", "address", "mobile", "main_contact", "internal_contact"])
        miss = [l for k, l in (("business_name", "Contractor organisation"), ("contact_email", "Email address"), ("mobile", "Mobile number"), ("main_contact", "Main contact person"), ("location", "Location")) if not d.get(k)]
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        d["org_types"] = [str(x) for x in body.get("org_types") or []][:40]
        d["stage"] = "details"
        d["prequal"] = {}
        d["activity"] = [{"what": "Contractor record created", "by": current_user.name, "at": now_iso()}]
        token = secrets.token_urlsafe(20)
        doc = {"contractor_id": f"ctr_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "token": token, **d,
               "status": "active", "invited_by": current_user.user_id, "created_at": now_iso()}
        await db.contractors.insert_one({**doc})
        link = f"{_base(request)}/contractor/{token}"
        biz = await business_name(doc["account_id"])
        await send_email(to=d["contact_email"], subject=f"{biz} invited {d['business_name']} to its contractor portal",
                         html=f"<p>Add your people and upload your insurances and licences here: <a href='{link}'>{link}</a>. Keep them current and {biz} sees them without chasing.</p>")
        doc.pop("_id", None)
        return {**doc, "link": link}

    @api_router.patch("/contractors/{cid}")
    async def update_contractor(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_people")
        acct = account_id_for(current_user)
        c = await db.contractors.find_one({"contractor_id": cid, "account_id": acct}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Contractor not found")
        keys = ["business_name", "contact_email", "abn", "location", "address", "mobile", "main_contact", "internal_contact"]
        upd = {k: str(body.get(k) or "").strip() for k in keys if k in body}
        merged = {**c, **upd}
        miss = [l for k, l in (("business_name", "Contractor organisation"), ("contact_email", "Email address"), ("mobile", "Mobile number"), ("main_contact", "Main contact person"), ("location", "Location")) if not merged.get(k)]
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        if "org_types" in body:
            upd["org_types"] = [str(x) for x in body["org_types"]][:40]
        need = ["whs_policy", "insurance_current", "licences_current", "incident_history", "swms_provided"]
        pq = {**(c.get("prequal") or {}), **(body.get("prequal") or {})}
        if body.get("prequal") is not None:
            upd["prequal"] = {k: pq.get(k) for k in need + ["notes"]}
        if body.get("stage") == "verification" and any(pq.get(k) in (None, "") for k in need):
            raise HTTPException(400, "Answer every pre-qualification question before sending for verification")
        if body.get("stage") in ("details", "prequal", "verification"):
            upd["stage"] = body["stage"]
        await db.contractors.update_one({"contractor_id": cid}, {"$set": upd, "$push": {"activity": {"what": f"Updated {', '.join(upd) or 'record'}", "by": current_user.name, "at": now_iso()}}})
        return {**c, **upd}

    @api_router.post("/contractors/{cid}/verify")
    async def verify_contractor(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "verify")
        if body.get("decision") not in ("approved", "rejected") or (body["decision"] == "rejected" and not (body.get("note") or "").strip()):
            raise HTTPException(400, "Approve, or reject with a reason")
        acct = account_id_for(current_user)
        c = await db.contractors.find_one({"contractor_id": cid, "account_id": acct}, {"_id": 0, "invited_by": 1})
        if not c:
            raise HTTPException(404, "Contractor not found")
        from policy import assert_separation
        await assert_separation(db, current_user, c.get("invited_by"), "created this contractor record")
        await db.contractors.update_one({"contractor_id": cid}, {"$set": {"stage": "activity", "verification": {"decision": body["decision"], "note": body.get("note"), "by": current_user.name, "at": now_iso()}},
                                                              "$push": {"activity": {"what": f"Verification {body['decision']}", "by": current_user.name, "at": now_iso()}}})
        return {"ok": True}

    @api_router.post("/contractors/{cid}/reviews")
    async def review_contractor(cid: str, body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        try:
            rating = int(body.get("rating"))
        except (TypeError, ValueError):
            rating = 0
        if not 1 <= rating <= 5 or not (body.get("comments") or "").strip() or not body.get("review_date"):
            raise HTTPException(400, "Rating from 1 to 5, review date and comments are required")
        r = {"rating": rating, "comments": body["comments"].strip()[:2000], "review_date": body["review_date"], "next_review": body.get("next_review"), "by": current_user.name, "at": now_iso()}
        res = await db.contractors.update_one({"contractor_id": cid, "account_id": account_id_for(current_user)}, {"$push": {"reviews": r, "activity": {"what": f"Reviewed, rated {rating} of 5", "by": current_user.name, "at": now_iso()}}})
        if not res.matched_count:
            raise HTTPException(404, "Contractor not found")
        return r

    @api_router.get("/contractors")
    async def list_contractors(request: Request, current_user=Depends(get_current_user_dep)):
        rows = await db.contractors.find({"account_id": account_id_for(current_user), "status": "active"}, {"_id": 0}).to_list(200)
        out = []
        for c in rows:
            v = await contractor_view(c)
            v["link"] = f"{_base(request)}/contractor/{c['token']}"
            out.append(v)
        return {"contractors": out}

    @api_router.get("/public/contractor/{token}")
    async def contractor_portal(token: str):
        c = await contractor_by_token(token)
        v = await contractor_view(c, public=True)
        v.pop("token", None)
        return {**v, "head_contractor": await business_name(c["account_id"])}

    @api_router.post("/public/contractor/{token}/people")
    async def contractor_add_person(token: str, body: dict):
        c = await contractor_by_token(token)
        d = _clean(body, ["name", "phone", "role", "email"])
        if not (d.get("name") and d.get("phone")):
            raise HTTPException(400, "Name and mobile are required")
        wid = f"wrk_{uuid.uuid4().hex[:10]}"
        await db.workers.insert_one({"worker_id": wid, "user_id": c["account_id"], "account_id": c["account_id"], **d, "role": d.get("role") or "Contractor",
                                     "employment_type": "Subcontractor", "employer": c["business_name"], "contractor_id": c["contractor_id"],
                                     "status": "active", "source": "contractor_portal", "created_at": now_iso()})
        await add_credentials(c["account_id"], c["account_id"], wid, body.get("credentials"), "contractor_portal")
        return {"ok": True, "worker_id": wid}

    @api_router.post("/public/contractor/{token}/documents")
    async def contractor_add_doc(token: str, body: dict):
        c = await contractor_by_token(token)
        d = _clean(body, ["doc_type", "insurer", "policy_number", "expiry_date"])
        if not (d.get("doc_type") and d.get("expiry_date")):
            raise HTTPException(400, "Document type and expiry date are required")
        doc = {"document_id": f"cdoc_{uuid.uuid4().hex[:10]}", "contractor_id": c["contractor_id"], "account_id": c["account_id"], **d, "updated_at": now_iso()}
        await db.contractor_documents.update_one({"contractor_id": c["contractor_id"], "doc_type": d["doc_type"]}, {"$set": doc}, upsert=True)
        return {"ok": True}

    # ---------- credential verification ----------
    @api_router.post("/licences/{licence_id}/verify")
    async def verify_credential(licence_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "verify")
        decision = body.get("decision")
        if decision not in ("verified", "rejected"):
            raise HTTPException(400, "Decision must be verified or rejected")
        note = (body.get("note") or "").strip()
        if decision == "rejected" and not note:
            raise HTTPException(400, "Say why the credential is rejected")
        acct = account_id_for(current_user)
        lic = await db.licences.find_one({"licence_id": licence_id, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
        if not lic:
            raise HTTPException(404, "Credential not found")
        upd = {"verification_status": decision, "verified_by": {"user_id": current_user.user_id, "name": current_user.name}, "verified_at": now_iso(), "verification_note": note}
        await db.licences.update_one({"licence_id": licence_id}, {"$set": upd})
        await db.record_history.insert_one({"history_id": f"hist_{uuid.uuid4().hex[:10]}", "account_id": acct, "record_type": "credential", "record_id": licence_id,
                                            "action": "verify", "changes": {"verification_status": [lic.get("verification_status") or "unverified", decision]},
                                            "by": current_user.user_id, "by_name": current_user.name, "at": upd["verified_at"], "undone": False})
        await log_audit(db, user=current_user, action=f"credential_{decision}", record_type="credential", record_id=licence_id, request=request, detail={"note": note[:120]})
        return {**lic, **upd}

    # ---------- clearance gate ----------
    @api_router.get("/clearance/{worker_id}")
    async def clearance(worker_id: str, current_user=Depends(get_current_user_dep)):
        return await worker_blockers(worker_id, account_id_for(current_user))

    @api_router.post("/sites/{site_id}/assign")
    async def assign_to_site(site_id: str, body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records")
        acct = account_id_for(current_user)
        scope = site_scope(current_user)
        if scope is not None and site_id not in scope:
            raise HTTPException(403, "You can only assign people to your own sites.")
        site = await db.sites.find_one({"site_id": site_id, "account_id": acct}, {"_id": 0, "name": 1})
        if not site:
            raise HTTPException(404, "Site not found")
        wid = body.get("worker_id")
        res = await worker_blockers(wid, acct)
        from plan_gates import plan_of as _plan_of, has as _has
        if not res["can_roster"] and not _has(await _plan_of(db, current_user), "assignment_blocking"):
            await db.workers.update_one({"worker_id": wid}, {"$addToSet": {"site_ids": site_id}})
            return {"ok": True, "warning": f"{res['worker_name']} is assigned, but is not cleared for {site['name']}. Essential warns rather than blocks.", "blockers": res["blockers"]}
        if not res["can_roster"]:
            raise HTTPException(409, {"error": "clearance_blocked", "message": f"{res['worker_name']} is not cleared for {site['name']}.",
                                      "blockers": res["blockers"], "fix_path": f"/dashboard/licences?worker={wid}"})
        from routes.whs_injury_permits import restriction_blockers
        tasks = body.get("task_types") or []
        blocks = await restriction_blockers(db, wid, acct, tasks)
        for t in tasks:
            if t in ("work_at_heights", "hot_work", "confined_space") and not await active_permit_for(acct, site_id, t):
                blocks.append({"kind": "permit", "label": f"No active {t.replace('_', ' ')} permit at {site['name']}", "detail": "Issue a permit to work first. An expired permit no longer authorises the work."})
        from plan_gates import plan_of, has
        warn_only = not has(await plan_of(db, current_user), "assignment_blocking")
        if blocks and warn_only:
            await db.workers.update_one({"worker_id": wid}, {"$addToSet": {"site_ids": site_id}})
            return {"ok": True, "warning": f"{res['worker_name']} is assigned, but is not compliant for this work. Essential warns rather than blocks.", "blockers": blocks}
        if blocks:
            raise HTTPException(409, {"error": "assignment_blocked", "message": f"{res['worker_name']} cannot be assigned to this work.", "blockers": blocks})
        await db.workers.update_one({"worker_id": wid}, {"$addToSet": {"site_ids": site_id}})
        await db.site_assignments.insert_one({"assignment_id": f"asg_{uuid.uuid4().hex[:10]}", "account_id": acct, "site_id": site_id, "worker_id": wid,
                                              "override_id": (res.get("override") or {}).get("override_id"), "by": current_user.user_id, "at": now_iso()})
        await log_audit(db, user=current_user, action="assign_site", record_type="worker", record_id=wid, request=request, detail={"site_id": site_id})
        return {"ok": True, "via_override": bool(res.get("override") and not res["cleared"])}

    @api_router.post("/clearance/override")
    async def override(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "override", "Only an owner or safety manager can override a clearance block.")
        reason = (body.get("reason") or "").strip()
        if len(reason) < 15:
            raise HTTPException(400, "Type a reason of at least 15 characters")
        acct = account_id_for(current_user)
        res = await worker_blockers(body.get("worker_id"), acct)
        if res["cleared"]:
            raise HTTPException(400, "This worker is already cleared")
        now = datetime.now(timezone.utc)
        doc = {"override_id": f"ovr_{uuid.uuid4().hex[:10]}", "account_id": acct, "worker_id": body["worker_id"], "worker_name": res["worker_name"],
               "site_id": body.get("site_id"), "reason": reason, "blockers": res["blockers"], "by": current_user.user_id, "by_name": current_user.name,
               "granted_by_name": current_user.name, "created_at": now.isoformat(), "expires_at_end_of_shift": True,
               "expires_at": min(now + timedelta(hours=OVERRIDE_HOURS), now.replace(hour=23, minute=59, second=0)).isoformat()}
        await db.clearance_overrides.insert_one({**doc})
        from routes.oversight import emit
        doc["notified"] = await emit(db, acct, "override_used", f"Clearance override for {res['worker_name']}", f"{current_user.name}: {reason}. Ends at the end of this shift.",
                                     "/dashboard/people-access?tab=overrides", site_id=body.get("site_id"), exclude=[current_user.user_id])
        await db.clearance_overrides.update_one({"override_id": doc["override_id"]}, {"$set": {"alert_id": doc["notified"]}})
        await log_audit(db, user=current_user, action="clearance_override", record_type="worker", record_id=body["worker_id"], request=request, detail={"reason": reason[:200]})
        doc.pop("_id", None)
        return doc

    @api_router.get("/clearance-overrides")
    async def overrides_report(current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "approve")
        rows = await db.clearance_overrides.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("created_at", -1).to_list(1000)
        now = now_iso()
        for r in rows:
            r["active"] = r["expires_at"] > now
        return {"overrides": rows}
