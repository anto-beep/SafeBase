"""Two-step sign-in (authenticator codes + backup codes) and security alerts for owners and the admin console."""
import hashlib
import io
import os
import secrets
import uuid
from base64 import b64encode
from datetime import datetime, timedelta, timezone

import pyotp
import qrcode
import qrcode.image.svg
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, Request

import security
from data_isolation import account_id_for
from policy import group_of

MFA_GROUPS = ("owner", "administrator", "safety_manager", "billing_manager")
# Paths an owner or admin can still use before two-step sign-in is set up.
MFA_OPEN_PATHS = ("/api/auth/", "/api/capabilities", "/api/policy/me", "/api/branding", "/api/features/me")
ISSUER = "SafeBase"


def _fernet():
    return Fernet(os.environ["MFA_ENC_KEY"].encode())


def _hash(code: str) -> str:
    return hashlib.sha256(code.strip().replace("-", "").lower().encode()).hexdigest()


def _now():
    return datetime.now(timezone.utc)


def mfa_required_for(user) -> bool:
    return group_of(user) in MFA_GROUPS and not getattr(user, "is_super", False)


def enforce_mfa(user, request: Request):
    """Owners and admins must set up two-step sign-in before using the app."""
    path = request.url.path if request else ""
    if any(path.startswith(p) for p in MFA_OPEN_PATHS):
        return
    if mfa_required_for(user) and not getattr(user, "mfa_enabled", False) and not getattr(user, "mfa_exempt", False):
        raise HTTPException(403, {"error": "mfa_setup_required", "message": "Owners, administrators, safety managers and billing managers must turn on two-step sign-in before continuing."})


def check_code(user_doc: dict, code: str) -> bool:
    """Authenticator code, or a one-time backup code (removed once used)."""
    code = (code or "").strip().replace(" ", "")
    if not code or not user_doc.get("mfa_secret_enc"):
        return False
    secret = _fernet().decrypt(user_doc["mfa_secret_enc"].encode()).decode()
    if code.isdigit() and len(code) == 6 and pyotp.TOTP(secret).verify(code, valid_window=1):
        return True
    h = _hash(code)
    return h in (user_doc.get("mfa_backup_hashes") or [])


def _qr_svg(uri: str) -> str:
    img = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    return "data:image/svg+xml;base64," + b64encode(buf.getvalue()).decode()


async def start_challenge(db, user_doc: dict) -> dict:
    tok = secrets.token_urlsafe(32)
    await db.mfa_challenges.insert_one({"token_hash": _hash(tok), "user_id": user_doc["user_id"], "attempts": 0,
                                        "expires_at": (_now() + timedelta(minutes=5)).isoformat()})
    return {"mfa_required": True, "mfa_token": tok, "message": "Enter the 6-digit code from your authenticator app."}


def register_mfa_security_routes(api_router, *, db, get_current_user_dep, make_jwt, admin_deps):
    get_admin = admin_deps["get_current_admin"]

    @api_router.get("/auth/mfa/status")
    async def mfa_status(current_user=Depends(get_current_user_dep)):
        doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "mfa_enabled": 1, "mfa_backup_hashes": 1})
        return {"enabled": bool((doc or {}).get("mfa_enabled")), "required": mfa_required_for(current_user),
                "backup_codes_left": len((doc or {}).get("mfa_backup_hashes") or [])}

    @api_router.post("/auth/mfa/setup")
    async def mfa_setup(current_user=Depends(get_current_user_dep)):
        secret = pyotp.random_base32()
        uri = pyotp.TOTP(secret).provisioning_uri(name=current_user.email, issuer_name=ISSUER)
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"mfa_pending_enc": _fernet().encrypt(secret.encode()).decode()}})
        return {"secret": secret, "otpauth_url": uri, "qr": _qr_svg(uri)}

    @api_router.post("/auth/mfa/enable")
    async def mfa_enable(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0})
        pending = (doc or {}).get("mfa_pending_enc")
        if not pending:
            raise HTTPException(400, "Start the set up again to get a new key.")
        secret = _fernet().decrypt(pending.encode()).decode()
        if not pyotp.TOTP(secret).verify(str(body.get("code") or "").strip(), valid_window=1):
            raise HTTPException(400, "That code did not match. Check the time on your phone and try the newest code.")
        codes = [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}" for _ in range(8)]
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {
            "mfa_enabled": True, "mfa_secret_enc": pending, "mfa_pending_enc": None,
            "mfa_backup_hashes": [_hash(c) for c in codes], "mfa_enabled_at": _now().isoformat()}})
        await security.sign_in_event(db, request, "mfa_enabled", current_user.email, current_user.user_id)
        return {"enabled": True, "backup_codes": codes}

    @api_router.post("/auth/mfa/disable")
    async def mfa_disable(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        if mfa_required_for(current_user):
            raise HTTPException(400, "Owners and admins must keep two-step sign-in on.")
        doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0})
        if not check_code(doc or {}, body.get("code")):
            raise HTTPException(400, "That code did not match.")
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"mfa_enabled": False, "mfa_secret_enc": None, "mfa_backup_hashes": []}})
        await security.sign_in_event(db, request, "mfa_disabled", current_user.email, current_user.user_id)
        return {"enabled": False}

    @api_router.post("/auth/mfa/verify")
    async def mfa_verify(body: dict, request: Request):
        await security.limit(db, "mfa_ip", security.client_ip(request), 10, 300)
        ch = await db.mfa_challenges.find_one({"token_hash": _hash(str(body.get("mfa_token") or ""))}, {"_id": 0})
        if not ch or ch.get("used_at") or ch["expires_at"] < _now().isoformat() or ch.get("attempts", 0) >= 5:
            raise HTTPException(401, "This sign-in has expired. Sign in again.")
        doc = await db.users.find_one({"user_id": ch["user_id"]}, {"_id": 0})
        code = str(body.get("code") or "")
        if not doc or not check_code(doc, code):
            await security.record(db, "mfa_ip", security.client_ip(request))
            await db.mfa_challenges.update_one({"token_hash": ch["token_hash"]}, {"$inc": {"attempts": 1}})
            await security.sign_in_event(db, request, "mfa", (doc or {}).get("email", ""), ch["user_id"], ok=False, reason="bad_code")
            raise HTTPException(401, "That code did not match. Try the newest code or a backup code.")
        h = _hash(code)
        if h in (doc.get("mfa_backup_hashes") or []):
            await db.users.update_one({"user_id": doc["user_id"]}, {"$pull": {"mfa_backup_hashes": h}})
        await db.mfa_challenges.update_one({"token_hash": ch["token_hash"]}, {"$set": {"used_at": _now().isoformat()}})
        await security.sign_in_event(db, request, "mfa", doc["email"], doc["user_id"])
        return {"token": make_jwt(doc["user_id"]), "user": {k: doc.get(k) for k in ("user_id", "email", "name", "role", "industry", "role_title", "role_variant", "company_name")}}

    # ---- Security alerts ----
    def _clean(a):
        return {k: a.get(k) for k in ("alert_id", "kind", "detail", "resolved", "resolve_note", "resolved_by", "resolved_at", "created_at")}

    async def _owner_view(current_user):
        acct = account_id_for(current_user)
        users = await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]},
                                    {"_id": 0, "user_id": 1, "name": 1, "email": 1, "locked_until": 1, "created_at": 1, "signup_ip": 1, "last_login_at": 1, "last_login_ip": 1, "mfa_enabled": 1}).to_list(2000)
        emails = [u["email"] for u in users if u.get("email")]
        alerts = await db.security_alerts.find({"$or": [{"account_id": acct}, {"key": {"$in": emails}}]}, {"_id": 0}).sort("created_at", -1).to_list(200)
        now = _now().isoformat()
        locked = [{"user_id": u["user_id"], "name": u.get("name"), "email": u.get("email"), "locked_until": u["locked_until"]} for u in users if (u.get("locked_until") or "") > now]
        failed = await db.login_events.find({"email": {"$in": emails}, "ok": False}, {"_id": 0}).sort("at", -1).to_list(50)
        return {"alerts": [_clean(a) for a in alerts], "locked": locked,
                "failed_sign_ins": [{"email": f["email"], "ip": f.get("ip"), "at": f["at"].isoformat() if hasattr(f["at"], "isoformat") else f["at"], "reason": f.get("reason")} for f in failed],
                "people": [{"name": u.get("name"), "email": u.get("email"), "joined": u.get("created_at"), "last_sign_in": u.get("last_login_at"), "last_ip": u.get("last_login_ip"), "two_step": bool(u.get("mfa_enabled"))} for u in users]}

    def _need_owner_admin(u):
        if group_of(u) not in MFA_GROUPS:
            raise HTTPException(403, "Only the owner or an admin can see security alerts.")

    @api_router.get("/security/alerts")
    async def owner_alerts(current_user=Depends(get_current_user_dep)):
        _need_owner_admin(current_user)
        return await _owner_view(current_user)

    @api_router.post("/security/alerts/{alert_id}/resolve")
    async def owner_resolve(alert_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        _need_owner_admin(current_user)
        view = await _owner_view(current_user)
        if alert_id not in {a["alert_id"] for a in view["alerts"]}:
            raise HTTPException(404, "Alert not found")
        return await _resolve(alert_id, body, current_user.name)

    @api_router.post("/security/unlock/{user_id}")
    async def owner_unlock(user_id: str, current_user=Depends(get_current_user_dep)):
        _need_owner_admin(current_user)
        acct = account_id_for(current_user)
        r = await db.users.update_one({"user_id": user_id, "$or": [{"user_id": acct}, {"account_id": acct}]}, {"$set": {"locked_until": None, "failed_logins": 0}})
        if not r.matched_count:
            raise HTTPException(404, "Person not found")
        return {"ok": True}

    async def _resolve(alert_id, body, who):
        note = str(body.get("note") or "").strip()
        if len(note) < 3:
            raise HTTPException(400, "Add a short note saying what was done.")
        await db.security_alerts.update_one({"alert_id": alert_id}, {"$set": {"resolved": True, "resolve_note": note, "resolved_by": who, "resolved_at": _now().isoformat()}})
        await db.audit_logs.insert_one({"log_id": f"log_{uuid.uuid4().hex[:12]}", "action": "security_alert_resolved", "record_type": "security_alert",
                                        "record_id": alert_id, "detail": {"note": note}, "user_name": who, "created_at": _now().isoformat()})
        return {"ok": True}

    @api_router.get("/internal-admin/security/alerts")
    async def admin_alerts(admin=Depends(get_admin)):
        alerts = await db.security_alerts.find({}, {"_id": 0}).sort("created_at", -1).to_list(300)
        now = _now().isoformat()
        locked = await db.users.find({"locked_until": {"$gt": now}}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "locked_until": 1}).to_list(200)
        signups = await db.users.find({}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "created_at": 1, "signup_ip": 1, "last_login_at": 1, "last_login_ip": 1, "subscription_status": 1}).sort("created_at", -1).to_list(50)
        return {"alerts": [_clean(a) for a in alerts], "locked": locked, "signups": signups}

    @api_router.post("/internal-admin/security/alerts/{alert_id}/resolve")
    async def admin_resolve(alert_id: str, body: dict, admin=Depends(get_admin)):
        if not await db.security_alerts.find_one({"alert_id": alert_id}):
            raise HTTPException(404, "Alert not found")
        return await _resolve(alert_id, body, (admin or {}).get("email") if isinstance(admin, dict) else getattr(admin, "email", "admin"))
