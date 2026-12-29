"""
Authentication routes, register, login, Google session, me, logout.

Factory pattern: call register_auth_routes(api_router, deps) from server.py.
Kept here so server.py doesn't own low-level auth logic.
"""
from __future__ import annotations

import re
import uuid
import os
from datetime import datetime, timezone, timedelta
from typing import Optional

import httpx
import security
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr
from typing import Literal


def validate_password(pw: str) -> list[str]:
    """Strong password rules shared by sign-up, invite acceptance and reset."""
    errors: list[str] = []
    if len(pw or "") < 10:
        errors.append("at least 10 characters")
    if not re.search(r"[A-Z]", pw or ""):
        errors.append("one uppercase letter")
    if not re.search(r"[a-z]", pw or ""):
        errors.append("one lowercase letter")
    if not re.search(r"\d", pw or ""):
        errors.append("one number")
    if not re.search(r"[^A-Za-z0-9]", pw or ""):
        errors.append("one symbol, such as ! or #")
    return errors


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    name: str
    company_name: Optional[str] = None
    role: Literal["owner", "worker"] = "owner"
    industry: Optional[Literal["trades", "hospitality", "transport", "healthcare", "retail"]] = "trades"
    role_title: Optional[str] = None  # e.g. "head_chef": drives dashboard variant
    role_variant: Optional[Literal["owner", "safety_lead", "supervisor", "worker"]] = "owner"
    website: Optional[str] = None  # hidden bot trap: people never see or fill it
    quote_id: Optional[str] = None  # server-signed plan selection from the pricing page
    tier: Optional[str] = None  # direct plan choice when no quote link was used


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class GoogleSessionIn(BaseModel):
    session_id: str


class IndustriesUpdate(BaseModel):
    """Owner-level: replace the user's `active_industries` roster + primary.

    Defined at module scope so Pydantic can resolve the Literal annotations
    (under `from __future__ import annotations`, function-local classes have
    forward refs that Pydantic v2 can't resolve without a namespace hint).
    """
    active_industries: list[Literal["trades", "hospitality", "transport", "healthcare", "retail"]]
    primary_industry: Optional[Literal["trades", "hospitality", "transport", "healthcare", "retail"]] = None


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: str
    new_password: str


def _mfa_setup_needed(user_doc: dict) -> bool:
    from types import SimpleNamespace
    from routes.mfa_security import mfa_required_for
    u = SimpleNamespace(policy_group=user_doc.get("policy_group"), role_variant=user_doc.get("role_variant"), is_super=user_doc.get("is_super"))
    return mfa_required_for(u) and not user_doc.get("mfa_enabled") and not user_doc.get("mfa_exempt")


def register_auth_routes(api_router: APIRouter, *, db, User,
                         get_current_user, hash_password, verify_password,
                         make_jwt, trial_length_days: int = 14):
    """Mount /auth/* routes onto the given api_router."""

    @api_router.post("/auth/register")
    async def register(body: RegisterIn, request: Request):
        await security.check_signup(db, request, body.email.lower(), body.website)
        pw_errors = validate_password(body.password)
        if pw_errors:
            raise HTTPException(400, "Password needs " + ", ".join(pw_errors))
        await security.check_new_password(body.password)
        import catalogue as cat
        try:
            if body.quote_id:
                q = cat.read_quote(body.quote_id)
            else:
                seg = cat.INDUSTRY_SEGMENTS.get(body.industry or "trades", ["trades"])[0]
                q = cat.quote(seg, body.tier or "essential", 1, 1, "monthly")
        except cat.QuoteError as e:
            raise HTTPException(422, {"error": e.code, "message": str(e)})
        if q["segment"] not in cat.INDUSTRY_SEGMENTS.get(body.industry or "trades", []):
            raise HTTPException(422, {"error": "QUOTE_INVALID", "message": "This plan is for a different industry. Choose your plan again."})
        existing = await db.users.find_one({"email": body.email.lower()}, {"_id": 0})
        if existing:
            raise HTTPException(400, "Email already registered")
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc)
        doc = {
            "user_id": user_id,
            "email": body.email.lower(),
            "name": body.name,
            "role": body.role,
            "company_name": body.company_name,
            "industry": body.industry or "trades",
            "role_title": body.role_title or "owner",
            "role_variant": body.role_variant or "owner",
            "auth_provider": "email",
            "password_hash": hash_password(body.password),
            "created_at": now.isoformat(),
            "trial_started_at": now.isoformat(),
            "trial_ends_at": (now + timedelta(hours=336)).isoformat(),
            "subscription_status": "trial",
            "account_state": "trial",
            "segment": q["segment"], "tier": q["tier"], "plan": q["tier"], "billing_interval": q["interval"],
            "original_tier_version": q["catalogue_version"], "signup_quote": {k: q[k] for k in ("segment", "tier", "interval", "qty", "sites", "monthly_cents", "total_cents")},
            "access_revision": 1,
            "team_setup_pending": True,
            "signup_ip": security.client_ip(request),
        }
        await db.users.insert_one(doc)
        await security.sign_in_event(db, request, "signup", doc["email"], user_id)
        token = make_jwt(user_id)
        return {
            "token": token,
            "user": {
                "user_id": user_id,
                "email": body.email.lower(),
                "name": body.name,
                "role": body.role,
                "company_name": body.company_name,
                "industry": body.industry or "trades",
                "role_title": body.role_title or "owner",
                "role_variant": body.role_variant or "owner",
                "auth_provider": "email",
            },
        }

    @api_router.post("/auth/login")
    async def login(body: LoginIn, request: Request):
        email = body.email.lower()
        user_doc = await db.users.find_one({"email": email}, {"_id": 0})
        await security.check_login_allowed(db, request, email, user_doc)
        # Same message for an unknown email and a wrong password, so it cannot reveal who has an account.
        if not user_doc or not user_doc.get("password_hash") or not verify_password(body.password, user_doc["password_hash"]):
            await security.login_failed(db, request, email, user_doc)
            raise HTTPException(401, "Invalid email or password")
        await security.login_succeeded(db, request, user_doc)
        from routes.mfa_security import start_challenge
        if user_doc.get("mfa_enabled"):
            return await start_challenge(db, user_doc)
        token = make_jwt(user_doc["user_id"])
        # Build a lightweight User-shaped object so we can compute feature flags
        from permissions import compute_user_features  # local import
        class _U:
            user_id = user_doc["user_id"]
            industry = user_doc.get("industry") or "trades"
            role_variant = user_doc.get("role_variant") or "owner"
        try:
            enabled = sorted(await compute_user_features(_U(), db))
        except Exception:
            enabled = []
        return {
            "token": token,
            "user": {
                "user_id": user_doc["user_id"],
                "email": user_doc["email"],
                "name": user_doc["name"],
                "role": user_doc.get("role", "owner"),
                "company_name": user_doc.get("company_name"),
                "industry": user_doc.get("industry") or "trades",
                "role_title": user_doc.get("role_title") or "owner",
                "role_variant": user_doc.get("role_variant") or "owner",
                "auth_provider": user_doc.get("auth_provider", "email"),
                "active_industries": user_doc.get("active_industries") or [user_doc.get("industry") or "trades"],
                "primary_industry": user_doc.get("primary_industry") or user_doc.get("industry") or "trades",
                "enabled_features": enabled,
                "is_super": bool(user_doc.get("is_super")),
                "timezone": user_doc.get("timezone"),
            },
            "mfa_setup_required": _mfa_setup_needed(user_doc),
        }

    @api_router.post("/auth/google-session")
    async def google_session(body: GoogleSessionIn, response: Response):
        """Process session_id from Emergent Google OAuth callback."""
        async with httpx.AsyncClient() as cli:
            r = await cli.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": body.session_id},
                timeout=15.0,
            )
        if r.status_code != 200:
            raise HTTPException(401, "Invalid session")
        data = r.json()
        email = data["email"].lower()
        user_doc = await db.users.find_one({"email": email}, {"_id": 0})
        if not user_doc:
            user_id = f"user_{uuid.uuid4().hex[:12]}"
            now = datetime.now(timezone.utc)
            user_doc = {
                "user_id": user_id,
                "email": email,
                "name": data.get("name", email.split("@")[0]),
                "picture": data.get("picture"),
                "role": "owner",
                "auth_provider": "google",
                "created_at": now.isoformat(),
                "team_setup_pending": True,
                "trial_started_at": now.isoformat(),
                "trial_ends_at": (now + timedelta(days=trial_length_days)).isoformat(),
                "subscription_status": "trial",
            }
            await db.users.insert_one({**user_doc})
        else:
            user_id = user_doc["user_id"]
            await db.users.update_one(
                {"user_id": user_id},
                {"$set": {"picture": data.get("picture"),
                          "name": data.get("name", user_doc["name"])}},
            )

        if user_doc.get("mfa_enabled"):
            from routes.mfa_security import start_challenge
            return await start_challenge(db, user_doc)
        session_token = data["session_token"]
        expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        await db.user_sessions.insert_one({
            "user_id": user_id,
            "session_token": session_token,
            "expires_at": expires_at.isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        response.set_cookie(
            key="session_token",
            value=session_token,
            max_age=30 * 24 * 60 * 60,
            httponly=True,
            secure=True,
            samesite="none",
            path="/",
        )
        return {
            # The phone app has no cookies; it sends this back as a Bearer token.
            "session_token": session_token,
            "user": {
                "user_id": user_id,
                "email": email,
                "name": user_doc.get("name"),
                "picture": data.get("picture"),
                "role": user_doc.get("role", "owner"),
                "auth_provider": "google",
            }
        }

    @api_router.get("/auth/me")
    async def get_me(current_user=Depends(get_current_user)):
        data = current_user.model_dump()
        user_doc = await db.users.find_one(
            {"user_id": current_user.user_id}, {"_id": 0})
        if user_doc:
            data["onboarding_complete"] = user_doc.get("onboarding_complete", False)
            data["industry"] = user_doc.get("industry") or "trades"
            data["role_title"] = user_doc.get("role_title") or "owner"
            data["role_variant"] = user_doc.get("role_variant") or "owner"
            data["active_industries"] = user_doc.get("active_industries") or [data["industry"]]
            data["primary_industry"] = user_doc.get("primary_industry") or data["industry"]
            data["mfa_setup_required"] = _mfa_setup_needed(user_doc)
            data["team_setup_pending"] = bool(user_doc.get("team_setup_pending"))
        data.pop("group_caps", None)
        # Embed the feature flag set so the SPA can hide nav items + cards
        # without an extra round-trip. The 403 hard-block on the API side
        # remains the source of truth.
        try:
            from permissions import compute_user_features  # local import to avoid cycle
            data["enabled_features"] = sorted(await compute_user_features(current_user, db))
        except Exception:
            data["enabled_features"] = []
        return data

    @api_router.get("/features/me")
    async def get_features_me(current_user=Depends(get_current_user)):
        """Returns the full feature/nav payload for the current session.

        Frontend `useFeatureFlags()` uses this to render the sidebar and to
        decide which dashboard cards to show. The 403 hard-block on each
        gated endpoint is the actual security boundary; this endpoint is
        purely a UI hint.
        """
        from permissions import compute_user_session  # local import
        return await compute_user_session(current_user, db)

    @api_router.patch("/auth/me/role")
    async def update_role_title(body: dict, current_user=Depends(get_current_user)):
        """Update role_title + role_variant: used by Settings → My Profile."""
        role_title = body.get("role_title")
        role_variant = body.get("role_variant")
        if not role_title or role_variant not in ("owner", "safety_lead", "supervisor", "worker"):
            raise HTTPException(400, "role_title and role_variant required")
        await db.users.update_one(
            {"user_id": current_user.user_id},
            {"$set": {"role_title": role_title, "role_variant": role_variant,
                       "role_updated_at": datetime.now(timezone.utc).isoformat()}},
        )
        return {"role_title": role_title, "role_variant": role_variant}

    @api_router.patch("/auth/me/timezone")
    async def update_timezone(body: dict, current_user=Depends(get_current_user)):
        from zoneinfo import available_timezones
        tz = body.get("timezone")
        if tz not in available_timezones():
            raise HTTPException(400, "Choose a valid timezone")
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"timezone": tz}})
        return {"timezone": tz}

    @api_router.patch("/auth/me/profile")
    async def update_my_profile(body: dict, current_user=Depends(get_current_user)):
        from policy import group_of
        if "job_title" in body and group_of(current_user) not in ("owner", "administrator", "safety_manager"):
            cur = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "job_title": 1}) or {}
            if str(body.get("job_title") or "").strip() != (cur.get("job_title") or ""):
                raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Your job title is set by an owner, administrator or safety manager."})
            body.pop("job_title")
        upd = {}
        for k, n in (("name", 80), ("phone", 30), ("job_title", 80)):
            if k in body:
                v = str(body.get(k) or "").strip()[:n]
                if k == "name" and not v:
                    raise HTTPException(400, "Enter your name")
                upd[k] = v
        if "phone" in upd and upd["phone"] and not re.fullmatch(r"[+()0-9 ]{8,20}", upd["phone"]):
            raise HTTPException(400, "Enter a valid phone number")
        if upd:
            await db.users.update_one({"user_id": current_user.user_id}, {"$set": upd})
            if "name" in upd or "phone" in upd:
                await db.workers.update_many({"linked_user_id": current_user.user_id}, {"$set": {k: v for k, v in upd.items() if k in ("name", "phone")}})
        doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "name": 1, "email": 1, "phone": 1, "job_title": 1, "auth_provider": 1})
        return doc

    @api_router.post("/auth/change-password")
    async def change_password(body: dict, request: Request, current_user=Depends(get_current_user)):
        await security.limit(db, "pwchange_user", current_user.user_id, 5, 900)
        await security.record(db, "pwchange_user", current_user.user_id)
        user_doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0}) or {}
        if not user_doc.get("password_hash"):
            raise HTTPException(400, "You sign in with Google, so there is no SafeBase password to change.")
        if not verify_password(str(body.get("current_password") or ""), user_doc["password_hash"]):
            raise HTTPException(400, "Your current password is not right.")
        new = str(body.get("new_password") or "")
        errors = _validate_password(new)
        if errors:
            raise HTTPException(400, "Password needs " + ", ".join(errors))
        if verify_password(new, user_doc["password_hash"]):
            raise HTTPException(422, "New password must be different from your current password.")
        await security.check_new_password(new)
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {"password_hash": hash_password(new), "password_changed_at": datetime.now(timezone.utc).isoformat()},
                                                                      "$inc": {"auth_revision": 1}})
        return {"ok": True}

    @api_router.patch("/auth/me/industry")
    async def update_industry(body: dict, current_user=Depends(get_current_user)):
        # One business account per owner and one industry per account. A second industry is a separate signup with a different email.
        user_doc0 = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "is_super": 1, "super_training": 1}) or {}
        if not (user_doc0.get("is_super") or user_doc0.get("super_training")):
            raise HTTPException(403, "The industry is fixed for this account. To use SafeBase for another industry, sign up again with a different email.")
        industry = body.get("industry")
        if industry not in ("trades", "hospitality", "transport", "healthcare", "retail"):
            raise HTTPException(400, "Invalid industry")
        # Also append to active_industries if not already there — switching
        # implicitly adds the industry to the user's roster. Owner/manager can
        # remove it later via /auth/me/industries.
        user_doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0}) or {}
        active = list(user_doc.get("active_industries") or [user_doc.get("industry") or "trades"])
        if industry not in active and not (user_doc.get("is_super") or user_doc.get("super_training")):
            raise HTTPException(403, "You can only switch to industries you have signed up for. Add an industry from Settings, Billing.")
        if industry not in active:
            active.append(industry)
        primary = user_doc.get("primary_industry") or user_doc.get("industry") or industry
        await db.users.update_one(
            {"user_id": current_user.user_id},
            {"$set": {"industry": industry,
                       "active_industries": active,
                       "primary_industry": primary,
                       "industry_updated_at": datetime.now(timezone.utc).isoformat()}},
        )
        return {"industry": industry, "active_industries": active, "primary_industry": primary}

    @api_router.get("/auth/me/industries")
    async def get_industries(current_user=Depends(get_current_user)):
        """Returns the user's industry context: active list + primary + current."""
        user_doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0}) or {}
        current = user_doc.get("industry") or "trades"
        return {
            "current": current,
            "primary_industry": user_doc.get("primary_industry") or current,
            "active_industries": user_doc.get("active_industries") or [current],
        }

    @api_router.put("/auth/me/industries")
    async def set_industries(body: IndustriesUpdate, current_user=Depends(get_current_user)):
        """Owner-level: update the full active_industries roster + primary."""
        raise HTTPException(403, "The industry is fixed for this account. To use SafeBase for another industry, sign up again with a different email.")

    @api_router.post("/auth/logout")
    async def logout(response: Response, session_token: Optional[str] = Cookie(None)):
        if session_token:
            await db.user_sessions.delete_one({"session_token": session_token})
        response.delete_cookie("session_token", path="/")
        return {"success": True}

    # ─────────────────────────────────────────────────────────────────────
    # Password reset (Iter47)
    # POST /auth/forgot-password  → always 200, never reveals enumeration
    # GET  /auth/verify-reset-token?token=…  → validity + masked email
    # POST /auth/reset-password   → atomic reset + session invalidation
    # ─────────────────────────────────────────────────────────────────────
    import hashlib  # noqa: E402
    import re  # noqa: E402
    import secrets as _secrets  # noqa: E402

    from routes.email_util import send_email, password_reset_html  # noqa: E402

    def _hash_token(tok: str) -> str:
        return hashlib.sha256(tok.encode("utf-8")).hexdigest()

    def _mask_email(addr: str) -> str:
        local, _, domain = addr.partition("@")
        if not local:
            return addr
        if len(local) <= 2:
            masked = local[0] + "*"
        else:
            masked = local[0] + "*" * (len(local) - 1)
        return f"{masked}@{domain}"

    _validate_password = validate_password

    @api_router.post("/auth/forgot-email")
    async def forgot_email(body: dict):
        """Always 200 so nobody can learn who has an account. A match gets a reminder at its own sign-in address."""
        name = str(body.get("name") or "").strip()
        company = str(body.get("company_name") or "").strip()
        key = f"{name.lower()}|{company.lower()}"
        since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        if await db.forgot_email_requests.count_documents({"key": key, "at": {"$gte": since}}) >= 3:
            raise HTTPException(429, "Too many requests. Please wait an hour before trying again.")
        await db.forgot_email_requests.insert_one({"key": key, "at": datetime.now(timezone.utc).isoformat()})
        if len(name) < 2 or len(company) < 2:
            raise HTTPException(400, "Complete the required fields: Full name, Business name")
        owners = await db.business_profiles.find({"company_name": {"$regex": f"^{re.escape(company)}$", "$options": "i"}}, {"_id": 0, "user_id": 1}).to_list(20)
        accts = [o["user_id"] for o in owners]
        if accts:
            users = await db.users.find({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}, "$or": [{"user_id": {"$in": accts}}, {"account_id": {"$in": accts}}]}, {"_id": 0, "email": 1}).to_list(5)
            from routes.email_util import send_email
            for u in users:
                try:
                    await send_email(to=u["email"], subject="Your SafeBase sign-in email",
                                     html=f"<p>Someone asked which email address you use for SafeBase.</p><p>You sign in with <strong>{u['email']}</strong>.</p><p>If this was not you, you can ignore this email.</p>")
                except Exception:
                    pass
        return {"ok": True}

    @api_router.post("/auth/forgot-password")
    async def forgot_password(body: ForgotIn, request: Request):
        email = body.email.lower()
        now = datetime.now(timezone.utc)
        # Rate-limit: max 3 requests per email per rolling hour. We track
        # EVERY attempt (existing or not) so an attacker can't bypass the
        # limit by spamming non-existent emails.
        one_hour_ago = (now - timedelta(hours=1)).isoformat()
        recent = await db.password_resets.count_documents({
            "email": email,
            "created_at": {"$gte": one_hour_ago},
        })
        if recent >= 3:
            raise HTTPException(429, "Too many reset requests. Please wait before trying again.")

        user_doc = await db.users.find_one({"email": email}, {"_id": 0})
        dev_url: Optional[str] = None
        if user_doc:
            raw_token = _secrets.token_urlsafe(32)
            token_hash = _hash_token(raw_token)
            await db.password_resets.insert_one({
                "user_id": user_doc["user_id"],
                "token_hash": token_hash,
                "email": email,
                "created_at": now.isoformat(),
                "expires_at": (now + timedelta(hours=1)).isoformat(),
                "used": False,
                "ip_address": (request.client.host if request.client else None),
            })
            # Build the reset URL — frontend route is /reset-password?token=...
            origin = request.headers.get("origin") or ""
            origin = origin.rstrip("/")
            reset_url = f"{origin}/reset-password?token={raw_token}" if origin else f"/reset-password?token={raw_token}"
            dev_url = reset_url
            import logging as _logging
            _logging.getLogger(__name__).info("[forgot_password] Reset link: %s", reset_url)
            # Fire-and-forget email — never block the response
            try:
                await send_email(
                    to=email,
                    subject="Reset your SafeBase password",
                    html=password_reset_html(reset_url=reset_url, name=user_doc.get("name")),
                )
            except Exception:
                pass  # always succeed for the user
        else:
            # Insert a no-op record so the rate limit applies even to
            # non-existent emails. Has user_id=None so it can never be
            # honoured by the reset endpoint.
            await db.password_resets.insert_one({
                "user_id": None,
                "token_hash": None,
                "email": email,
                "created_at": now.isoformat(),
                "expires_at": (now + timedelta(hours=1)).isoformat(),
                "used": True,
                "decoy": True,
                "ip_address": (request.client.host if request.client else None),
            })

        # Always 200, never reveal whether the email exists
        payload = {"message": "If an account exists with that email, a password reset link has been sent."}
        if dev_url and os.environ.get("EXPOSE_RESET_TOKEN", "").lower() in ("1", "true", "yes"):
            payload["dev_reset_url"] = dev_url
        return payload

    @api_router.get("/auth/verify-reset-token")
    async def verify_reset_token(token: str):
        if not token:
            raise HTTPException(400, "Token required")
        token_hash = _hash_token(token)
        now = datetime.now(timezone.utc).isoformat()
        rec = await db.password_resets.find_one(
            {"token_hash": token_hash, "used": False, "expires_at": {"$gt": now}},
            {"_id": 0, "email": 1},
        )
        if not rec:
            raise HTTPException(400, "This reset link is invalid or has expired. Please request a new one.")
        return {"valid": True, "email_hint": _mask_email(rec["email"])}

    @api_router.post("/auth/reset-password")
    async def reset_password(body: ResetIn, request: Request):
        await security.limit(db, "reset_ip", security.client_ip(request), 5, 3600)
        await security.record(db, "reset_ip", security.client_ip(request))
        if not body.token:
            raise HTTPException(400, "Token required")
        token_hash = _hash_token(body.token)
        now = datetime.now(timezone.utc)
        rec = await db.password_resets.find_one(
            {"token_hash": token_hash, "used": False, "expires_at": {"$gt": now.isoformat()}},
            {"_id": 0},
        )
        if not rec:
            raise HTTPException(400, "This reset link is invalid or has expired. Please request a new one.")

        errors = _validate_password(body.new_password)
        if errors:
            raise HTTPException(400, "Password needs " + ", ".join(errors))
        await security.check_new_password(body.new_password)

        user_doc = await db.users.find_one({"user_id": rec["user_id"]}, {"_id": 0})
        if not user_doc:
            raise HTTPException(400, "This reset link is invalid or has expired. Please request a new one.")

        # Reject reuse of the same password if one exists
        try:
            if user_doc.get("password_hash") and verify_password(body.new_password, user_doc["password_hash"]):
                raise HTTPException(422, "New password must be different from your current password.")
        except HTTPException:
            raise
        except Exception:
            pass

        new_hash = hash_password(body.new_password)
        await db.users.update_one(
            {"user_id": user_doc["user_id"]},
            {"$set": {"password_hash": new_hash, "failed_logins": 0, "locked_until": None,
                       "password_changed_at": now.isoformat()}},
        )
        # Mark this token used + invalidate any other active tokens for the user
        await db.password_resets.update_one(
            {"token_hash": token_hash},
            {"$set": {"used": True, "used_at": now.isoformat()}},
        )
        await db.password_resets.update_many(
            {"user_id": user_doc["user_id"], "used": False},
            {"$set": {"used": True, "used_at": now.isoformat(), "invalidated": True}},
        )
        # Invalidate all active sessions for this user
        try:
            await db.user_sessions.delete_many({"user_id": user_doc["user_id"]})
        except Exception:
            pass

        return {"message": "Password has been reset successfully. Please log in with your new password."}
