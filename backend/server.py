from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends, Cookie, Header
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import asyncio
import json
import logging
import bcrypt
import jwt
import uuid
import httpx
from pathlib import Path
from pydantic import model_validator, BaseModel, Field, EmailStr, ConfigDict
from typing import List, Optional, Literal
from datetime import datetime, timezone, timedelta
from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.payments.stripe.checkout import StripeCheckout, CheckoutSessionRequest
import resend

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
from soft_delete_db import SoftDeleteDB
db = SoftDeleteDB(client[os.environ['DB_NAME']])

JWT_SECRET = os.environ['JWT_SECRET']
EMERGENT_LLM_KEY = os.environ['EMERGENT_LLM_KEY']
STRIPE_API_KEY = os.environ['STRIPE_API_KEY']
JWT_ALGO = "HS256"

app = FastAPI(title="SafeTradie API")
import security as _security  # noqa: E402
_security.add_security_headers(app)
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# =================== MODELS ===================
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    name: str
    company_name: Optional[str] = None
    role: Literal["owner", "admin", "supervisor", "worker"] = "owner"


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: str
    email: str
    name: str
    role: str = "owner"
    company_name: Optional[str] = None
    picture: Optional[str] = None
    auth_provider: str = "email"
    phone: Optional[str] = None
    job_title: Optional[str] = None
    created_at: datetime
    industry: Optional[str] = "trades"
    role_title: Optional[str] = "owner"
    role_variant: Optional[str] = "owner"
    active_industries: Optional[List[str]] = None
    primary_industry: Optional[str] = None
    account_id: Optional[str] = None
    policy_group: Optional[str] = None
    site_ids: Optional[List[str]] = None
    access_expires_at: Optional[str] = None
    is_training: Optional[bool] = False
    is_super: Optional[bool] = False
    timezone: Optional[str] = None
    training_of: Optional[str] = None
    acting_for: Optional[str] = None
    super_training: Optional[bool] = False
    mfa_enabled: Optional[bool] = False
    mfa_exempt: Optional[bool] = False
    group_caps: Optional[List[str]] = None


_BILLING_DENY = tuple(f"/api/{p}" for p in ("incident", "incidents", "public-incidents", "licences", "credentials", "me/credentials", "speak-up", "psy", "psychosocial",
                                             "wellbeing", "confidential", "injury", "rtw", "venue-register", "passport", "workers/", "siteops/passport"))


async def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None),
) -> User:
    from super_access import principal_for
    user = await _base_current_user(request, authorization, session_token)
    user = await principal_for(db, user, request, User)
    from routes.mfa_security import enforce_mfa
    from policy import group_of as _group_of
    enforce_mfa(user, request)
    if _group_of(user) == "billing_manager" and request.url.path.startswith(_BILLING_DENY):
        await db.audit_log.insert_one({"log_id": f"log_{uuid.uuid4().hex[:10]}", "account_id": getattr(user, "account_id", None) or user.user_id, "user_id": user.user_id,
                                       "action": "denied_sensitive_read", "record_type": "endpoint", "record_id": request.url.path, "created_at": datetime.now(timezone.utc).isoformat()})
        raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Billing managers cannot open incident, credential, wellbeing or confidential records."})
    if user.account_id and user.account_id != user.user_id:
        from entitlements import person_allowed, resolve_state
        owner_doc = await db.users.find_one({"user_id": user.account_id}, {"_id": 0, "subscription_status": 1, "account_state": 1, "trial_ends_at": 1, "access_ends_at": 1,
                                                                         "retrieval_months": 1, "demo": 1, "test_account": 1, "extended_access": 1, "user_id": 1})
        if owner_doc and not person_allowed(user, owner_doc, resolve_state(owner_doc)):
            raise HTTPException(403, {"error": "ACCESS_ENDED", "message": "Your access to this business ended 30 days after its trial closed. Ask the owner if you still need it."})
    ov = await db.policy_overrides.find_one({"account_id": user.account_id or user.user_id}, {"_id": 0})
    caps = ((ov or {}).get("caps") or {}).get(_group_of(user))
    if caps is not None and _group_of(user) != "owner":
        user.group_caps = caps
    return user


def _active_user(user_doc):
    if user_doc.get("suspended"):
        raise HTTPException(status_code=403, detail="This account has been suspended. Please contact support.")
    exp = user_doc.get("access_expires_at")
    if exp and str(exp)[:10] < datetime.now(timezone.utc).date().isoformat():
        raise HTTPException(status_code=403, detail="Your access ended on " + str(exp)[:10] + ". Ask the business to extend it.")
    return User(**user_doc)


class WorkerIn(BaseModel):
    name: str
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    role: str
    trade: Optional[str] = None

    @model_validator(mode="after")
    def _required(self):
        miss = [label for v, label in ((self.name, "Name"), (self.email, "Email"), (self.phone, "Mobile number"), (self.role, "Role")) if not (v or "").strip()]
        if miss:
            raise ValueError(f"Complete the required fields: {', '.join(miss)}")
        if "@" not in (self.email or ""):
            raise ValueError("Email: enter a valid email address")
        return self


class Worker(WorkerIn):
    worker_id: str
    user_id: str
    created_at: datetime


class LicenceIn(BaseModel):
    worker_id: str
    licence_type: str  # white_card, electrical, plumbing, first_aid, high_risk, etc.
    licence_number: str
    issuing_authority: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: str  # ISO date


class Licence(LicenceIn):
    licence_id: str
    user_id: str
    status: str = "active"
    created_at: datetime


class IncidentIn(BaseModel):
    title: str
    description: str
    severity: Literal["near_miss", "minor", "moderate", "serious", "critical"]
    incident_type: str  # injury, near_miss, property_damage, environmental
    location: Optional[str] = None
    site: Optional[str] = None
    site_id: Optional[str] = None
    occurred_at: Optional[str] = None
    photos: List[str] = []
    workers_involved: List[str] = []
    corrective_actions: Optional[str] = None
    state: Optional[str] = None
    mechanism: Optional[str] = None
    body_location: Optional[str] = None
    client_event_id: Optional[str] = None  # mobile offline replay idempotency key


class Incident(IncidentIn):
    incident_id: str
    user_id: str
    status: str = "open"  # open, investigating, closed
    notify_regulator: bool = False
    created_at: datetime


class DocumentGenerateIn(BaseModel):
    document_type: Literal["SWMS", "risk_assessment", "emergency_procedure", "induction_checklist", "hazardous_substance_register"]
    trade: str  # plumbing, electrical, roofing, carpentry, etc.
    job_description: str
    site_location: Optional[str] = None
    hazards: List[str] = []
    extra_notes: Optional[str] = None


class DocumentRecord(BaseModel):
    document_id: str
    user_id: str
    document_type: str
    title: str
    trade: str
    job_description: str
    content: str
    created_at: datetime


# =================== AUTH HELPERS ===================
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def make_jwt(user_id: str) -> str:
    payload = {
        "user_id": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(days=30),
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


# Free-trial config — used by register, google-session, my-subscription, and
# the trial_gate middleware. Kept near auth helpers so all auth/registration
# paths reference the single source of truth.
TRIAL_LENGTH_DAYS = 14
TRIAL_REMINDER_DAY = 10  # send reminder when (TRIAL_LENGTH_DAYS - day) days remain


async def _base_current_user(
    request: Request,
    authorization: Optional[str] = None,
    session_token: Optional[str] = None,
) -> User:
    # 1. Try cookie session_token (Emergent Google Auth)
    token = session_token
    bearer = None
    if authorization and authorization.lower().startswith("bearer "):
        bearer = authorization.split(" ", 1)[1].strip()

    # Try cookie session first
    if token:
        sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
        if sess:
            expires_at = sess["expires_at"]
            if isinstance(expires_at, str):
                expires_at = datetime.fromisoformat(expires_at)
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if expires_at >= datetime.now(timezone.utc):
                user_doc = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0})
                if user_doc:
                    return _active_user(user_doc)

    # 2. Try bearer (could be JWT or session_token)
    if bearer:
        # Try as session_token first
        sess = await db.user_sessions.find_one({"session_token": bearer}, {"_id": 0})
        if sess:
            expires_at = sess["expires_at"]
            if isinstance(expires_at, str):
                expires_at = datetime.fromisoformat(expires_at)
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if expires_at >= datetime.now(timezone.utc):
                user_doc = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0})
                if user_doc:
                    return _active_user(user_doc)
        # Try as JWT
        try:
            payload = jwt.decode(bearer, JWT_SECRET, algorithms=[JWT_ALGO])
            user_doc = await db.users.find_one({"user_id": payload["user_id"]}, {"_id": 0})
            if user_doc:
                # Iter47: reject JWTs issued before the user's last password change
                pwd_changed = user_doc.get("password_changed_at")
                if pwd_changed and "iat" in payload:
                    try:
                        if isinstance(pwd_changed, str):
                            pwd_changed_dt = datetime.fromisoformat(pwd_changed)
                            if pwd_changed_dt.tzinfo is None:
                                pwd_changed_dt = pwd_changed_dt.replace(tzinfo=timezone.utc)
                        else:
                            pwd_changed_dt = pwd_changed
                        iat_dt = datetime.fromtimestamp(payload["iat"], tz=timezone.utc)
                        if iat_dt < pwd_changed_dt:
                            raise HTTPException(status_code=401, detail="Session expired, please log in again")
                    except HTTPException:
                        raise
                    except Exception:
                        pass
                return _active_user(user_doc)
        except HTTPException:
            raise
        except jwt.PyJWTError:
            pass

        # Try as long-lived API key (sb_live_*) — Iter43
        if bearer.startswith("sb_live_"):
            from routes.api_keys import resolve_api_key  # noqa: WPS433
            user_doc = await resolve_api_key(bearer, db)
            if user_doc:
                # Normalise: users in DB use either `user_id` or `id` as primary
                if "user_id" not in user_doc and "id" in user_doc:
                    user_doc["user_id"] = user_doc["id"]
                return _active_user(user_doc)

    raise HTTPException(status_code=401, detail="Not authenticated")


# =================== ROUTES ===================
@api_router.get("/")
async def root():
    return {"service": "SafeBase API", "status": "ok"}


# ----------- AUTH (mounted from routes/auth.py) -----------
from routes.auth import register_auth_routes  # noqa: E402
register_auth_routes(
    api_router,
    db=db,
    User=User,
    get_current_user=get_current_user,
    hash_password=hash_password,
    verify_password=verify_password,
    make_jwt=make_jwt,
    trial_length_days=TRIAL_LENGTH_DAYS,
)

# ----------- INDUSTRIES (public registry + live signal) -----------
from routes.industries import register_industry_routes  # noqa: E402
register_industry_routes(api_router, db=db)


# ----------- PERMISSION GATE (industry × role × plan → 403 hard-block) -----------
from permissions import make_require_feature  # noqa: E402
require_feature = make_require_feature(get_current_user, db)


# ----------- DATA ISOLATION (account_id + role-tier visibility + audit log) -----------
from policy import require_cap, site_scope, mask_personal  # noqa: E402
from data_isolation import (  # noqa: E402
    account_id_for, visibility_filter, assert_account, stamp_account, role_tier,
    log_audit, register_audit_routes, owner_view,
)
register_audit_routes(api_router, db=db, get_current_user_dep=get_current_user)


# ----------- WORKERS -----------
@api_router.get("/workers")
async def list_workers(include_archived: bool = False, current_user: User = Depends(get_current_user)):
    arch = {} if include_archived else {"archived_at": {"$exists": False}}
    # Account-stamped records plus legacy records keyed by user_id only.
    scope = {"$or": [{"account_id": account_id_for(current_user)},
                     {"account_id": {"$exists": False}, "user_id": {"$in": [account_id_for(current_user), current_user.user_id]}}]}
    q = {"$and": [scope, arch, visibility_filter(current_user, "workers")]}
    ids = site_scope(current_user)
    if ids is not None:
        q["$and"].append({"site_ids": {"$in": ids}})
    return [mask_personal(w, current_user) for w in await db.workers.find(q, {"_id": 0}).to_list(500)]


async def check_worker_capacity(current_user, authorised):
    """Adding past paid cover needs the inline preview first. The save click with the preview shown is the authorisation."""
    import catalogue as cat
    from coverage import add_impact, coverage, is_financial
    from entitlements import owner_of, resolve_state
    owner = await owner_of(db, current_user)
    if resolve_state(owner)["state"] != "active" or owner.get("demo"):
        return
    seg, tier, interval, dims = await coverage(db, owner)
    if cat.SEGMENTS[seg]["source"] != "workers register":
        return
    imp = add_impact(seg, tier, interval, dims["main"], 1, 0, dims["main"].get("leaving_this_period", 0))
    if not imp["new_cover"]:
        return
    if (owner.get("dunning") or {}).get("overdue"):
        raise HTTPException(409, {"error": "PAYMENT_ACTION_REQUIRED", "message": "An invoice is overdue, so new paid capacity is paused. Existing capacity is unchanged."})
    if not is_financial(current_user):
        raise HTTPException(409, {"error": "CAPACITY_REQUIRED", "message": "You have reached the places your business has paid for. Request additional capacity and the owner will be asked.", "impact": imp, "can_authorise": False})
    if owner.get("stripe_subscription_id") or not authorised:
        raise HTTPException(409, {"error": "CAPACITY_REQUIRED", "message": imp["message"], "impact": imp, "can_authorise": True,
                                  "needs_payment": bool(owner.get("stripe_subscription_id"))})
    await db.users.update_one({"user_id": owner["user_id"]}, {"$set": {"paid_quantity": dims["main"]["covered"] + imp["new_cover"]}, "$inc": {"access_revision": 1}})
    await db.subscription_changes.insert_one({"change_id": f"chg_{uuid.uuid4().hex[:10]}", "account_id": owner["user_id"], "actor": current_user.user_id, "actor_name": current_user.name,
                                              "kind": "up", "previous": {"covered": dims["main"]["covered"]}, "new": {"covered": dims["main"]["covered"] + imp["new_cover"]},
                                              "quote": imp, "status": "applied", "method": "manual_invoice", "created_at": datetime.now(timezone.utc).isoformat()})


@api_router.post("/workers")
async def create_worker(body: WorkerIn, request: Request, capacity_authorised: bool = False, current_user: User = Depends(get_current_user)):
    require_cap(current_user, "manage_records", "Your access lets you view workers but not add them.")
    await check_worker_capacity(current_user, capacity_authorised)
    worker_id = f"wrk_{uuid.uuid4().hex[:10]}"
    doc = stamp_account({
        "worker_id": worker_id,
        "user_id": current_user.user_id,
        **body.model_dump(),
    }, current_user)
    await db.workers.insert_one({**doc})
    await log_audit(db, user=current_user, action="create", record_type="worker", record_id=worker_id, request=request, detail={"name": doc.get("name")})
    await trigger_webhook_event(current_user.user_id, "worker.added", {"worker_id": worker_id, "name": doc.get("name")})
    return doc


@api_router.delete("/workers/{worker_id}")
async def archive_worker(worker_id: str, request: Request, current_user: User = Depends(get_current_user)):
    """Workers are archived, never deleted: their inductions and incidents are evidence."""
    require_cap(current_user, "manage_records", "Your access lets you view workers but not archive them.")
    rec = await db.workers.find_one({"worker_id": worker_id}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Worker not found")
    assert_account(rec, current_user)
    now = datetime.now(timezone.utc).isoformat()
    await db.workers.update_one({"worker_id": worker_id}, {"$set": {"archived_at": now, "archived_by": current_user.user_id}})
    held = await db.licences.count_documents({"worker_id": worker_id})
    await log_audit(db, user=current_user, action="archive", record_type="worker", record_id=worker_id, request=request, detail={"name": rec.get("name")})
    return {"archived": True, "worker_id": worker_id, "name": rec.get("name"), "credentials_kept": held,
            "message": f"{rec.get('name')} moved to archive. Their {held} credential records stay in reports and audit exports."}


@api_router.post("/workers/{worker_id}/restore")
async def restore_worker(worker_id: str, request: Request, current_user: User = Depends(get_current_user)):
    rec = await db.workers.find_one({"worker_id": worker_id}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Worker not found")
    assert_account(rec, current_user)
    await db.workers.update_one({"worker_id": worker_id}, {"$unset": {"archived_at": "", "archived_by": ""}})
    await log_audit(db, user=current_user, action="restore", record_type="worker", record_id=worker_id, request=request)
    return {"restored": True, "worker_id": worker_id}


@api_router.get("/licences")
async def list_licences(current_user: User = Depends(get_current_user)):
    acct = account_id_for(current_user)
    scope = {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": {"$in": [acct, current_user.user_id]}}]}
    licences = await db.licences.find({"$and": [scope, {"deleted_at": {"$exists": False}}]}, {"_id": 0}).to_list(1000)
    from policy import group_of
    if group_of(current_user) == "worker":
        # Workers see their own credentials only.
        mine = {w["worker_id"] for w in await db.workers.find({"$or": [{"linked_user_id": current_user.user_id}, {"account_id": acct, "email": current_user.email}]}, {"_id": 0, "worker_id": 1}).to_list(20)}
        licences = [x for x in licences if x.get("worker_id") in mine or x.get("holder_user_id") == current_user.user_id]
    else:
        ids = site_scope(current_user)
        if ids is not None:
            allowed = {w["worker_id"] for w in await db.workers.find({"site_ids": {"$in": ids}}, {"_id": 0, "worker_id": 1}).to_list(5000)}
            licences = [x for x in licences if x.get("worker_id") in allowed]
    licences = [mask_personal(x, current_user) for x in licences]
    now = datetime.now(timezone.utc)
    for lic in licences:
        try:
            exp = datetime.fromisoformat(lic["expiry_date"]).replace(tzinfo=timezone.utc) if "T" not in lic["expiry_date"] else datetime.fromisoformat(lic["expiry_date"])
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            days = (exp.date() - now.date()).days
            if days < 0:
                lic["status"] = "expired"
            elif days <= 30:
                lic["status"] = "expiring_soon"
            else:
                lic["status"] = "active"
            lic["days_until_expiry"] = days
        except Exception:
            lic["status"] = "unknown"
            lic["days_until_expiry"] = None
    return licences


@api_router.post("/licences")
async def create_licence(body: LicenceIn, current_user: User = Depends(get_current_user)):
    require_cap(current_user, "manage_records", "Your access lets you view credentials but not add them.")
    licence_id = f"lic_{uuid.uuid4().hex[:10]}"
    doc = {
        "licence_id": licence_id,
        "user_id": current_user.user_id,
        **body.model_dump(),
        "account_id": account_id_for(current_user),
        "verification_status": "unverified",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.licences.insert_one({**doc})
    return doc


@api_router.delete("/licences/{licence_id}")
async def delete_licence(licence_id: str, current_user: User = Depends(get_current_user)):
    require_cap(current_user, "manage_records", "Your access lets you view credentials but not remove them.")
    acct = account_id_for(current_user)
    res = await db.licences.update_one({"licence_id": licence_id, "$or": [{"account_id": acct}, {"user_id": acct}, {"user_id": current_user.user_id}]},
                                       {"$set": {"deleted_at": datetime.now(timezone.utc).isoformat(), "deleted_by": current_user.user_id}})
    return {"deleted": res.modified_count}


# ----------- INCIDENTS -----------
@api_router.get("/incidents")
async def list_incidents(current_user: User = Depends(get_current_user)):
    # Account isolation + role-tier visibility (workers see own only)
    q = {"account_id": account_id_for(current_user), "archived_at": {"$exists": False}}
    q.update(visibility_filter(current_user, "incidents"))
    ids = site_scope(current_user)
    if ids is not None:
        names = [x["name"] for x in await db.sites.find({"site_id": {"$in": ids}}, {"_id": 0, "name": 1}).to_list(500)]
        q["$or"] = [{"site_id": {"$in": ids}}, {"site": {"$in": names}}]
    rows = await db.incidents.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    if not rows and ids is None:
        # Legacy fallback for accounts that never got an account_id stamp.
        legacy_q = {"user_id": current_user.user_id}
        legacy_q.update(visibility_filter(current_user, "incidents"))
        rows = await db.incidents.find(legacy_q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@api_router.post("/incidents")
async def create_incident(body: IncidentIn, request: Request, current_user: User = Depends(get_current_user)):
    body_dict = body.model_dump()
    # Idempotency for offline replay
    from idempotency import idempotency_check, idempotency_store
    cached = await idempotency_check(
        db, current_user, body_dict, endpoint="incidents.create",
        record_collection="incidents", id_field="incident_id",
    )
    if cached is not None:
        return cached
    incident_id = f"inc_{uuid.uuid4().hex[:10]}"
    notify_regulator = body.severity in ("serious", "critical")
    # Strip the idempotency key from the persisted document
    body_dict.pop("client_event_id", None)
    doc = stamp_account({
        "incident_id": incident_id,
        "user_id": current_user.user_id,
        "status": "open",
        "notify_regulator": notify_regulator,
        **body_dict,
    }, current_user)
    await db.incidents.insert_one({**doc})
    await log_audit(db, user=current_user, action="create", record_type="incident", record_id=incident_id, request=request, detail={"severity": body.severity})
    await trigger_webhook_event(current_user.user_id, "incident.created", {"incident_id": incident_id, "severity": body.severity, "notify_regulator": notify_regulator})
    await idempotency_store(
        db, current_user, {"client_event_id": body.client_event_id}, doc,
        endpoint="incidents.create", id_field="incident_id",
    )
    return doc


@api_router.patch("/incidents/{incident_id}")
async def update_incident_status(incident_id: str, body: dict, request: Request, current_user: User = Depends(get_current_user)):
    rec = await db.incidents.find_one({"incident_id": incident_id}, {"_id": 0})
    if rec:
        assert_account(rec, current_user)
    allowed = {k: v for k, v in body.items() if k in ("status", "corrective_actions")}
    if rec:
        await record_change(db, current_user, "incident", incident_id, rec, allowed, "status" if "status" in allowed else "edit")
    await db.incidents.update_one(
        {"incident_id": incident_id, "$or": [
            {"account_id": account_id_for(current_user)},
            {"user_id": current_user.user_id},
        ]},
        {"$set": allowed},
    )
    doc = await db.incidents.find_one({"incident_id": incident_id}, {"_id": 0})
    if doc:
        await log_audit(db, user=current_user, action="update", record_type="incident", record_id=incident_id, request=request, detail=allowed)
        evt = "incident.closed" if allowed.get("status") in ("closed", "resolved") else "incident.updated"
        await trigger_webhook_event(current_user.user_id, evt, {"incident_id": incident_id, "status": doc.get("status")})
    return doc


# ----------- DOCUMENTS / AI GENERATION -----------
@api_router.post("/documents/generate")
async def generate_document(body: DocumentGenerateIn, current_user: User = Depends(get_current_user)):
    type_label = body.document_type.replace("_", " ").upper()
    sys_msg = (
        "You are an expert Australian Workplace Health and Safety (WHS) consultant. "
        "You generate compliant, professional safety documents for Australian trade businesses "
        "in plain English, formatted in Markdown with clear headings, bullet lists and tables. "
        "Always include relevant Australian standards (AS/NZS), WHS Act/Regulations references, "
        "and practical hazard controls following the Hierarchy of Controls."
    )
    user_prompt = (
        f"Generate a {type_label} document for the following job:\n\n"
        f"Trade: {body.trade}\n"
        f"Job description: {body.job_description}\n"
        f"Site location: {body.site_location or 'Not specified'}\n"
        f"Identified hazards: {', '.join(body.hazards) if body.hazards else 'Identify typical hazards for this trade.'}\n"
        f"Additional notes: {body.extra_notes or 'None'}\n\n"
        "Structure the document with sections: Document Header (title, version, date, prepared by), "
        "Scope of Work, Hazard Identification (table: hazard | risk | control), "
        "Risk Matrix Assessment (likelihood x consequence), Control Measures (Hierarchy of Controls), "
        "PPE Requirements, Emergency Procedures, Sign-Off block, and Relevant Legislation. "
        "Make it ready for use on an Australian construction site."
    )
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"doc_{uuid.uuid4().hex[:8]}",
            system_message=sys_msg,
        ).with_model("anthropic", "claude-sonnet-5-5")

        # Run LLM call in a thread (with its own event loop) so the FastAPI
        # event loop is not blocked by litellm's synchronous internals.
        def _run_llm():
            return asyncio.run(chat.send_message(UserMessage(text=user_prompt)))

        response = await asyncio.wait_for(asyncio.to_thread(_run_llm), timeout=50.0)
        from routes.governance_v1 import log_ai_decision
        await log_ai_decision(db, getattr(current_user, "account_id", None) or current_user.user_id, f"document:{body.document_type}", "anthropic/claude-sonnet-4-5-20250929", user_prompt, response)
    except asyncio.TimeoutError:
        raise HTTPException(503, "AI provider is slow/unavailable - please retry shortly.")
    except Exception as e:
        logger.exception("AI generation failed")
        raise HTTPException(503, f"AI provider unavailable: {str(e)[:200]}")

    document_id = f"doc_{uuid.uuid4().hex[:10]}"
    title = f"{type_label} - {body.trade.title()} - {body.job_description[:40]}"
    doc = {
        "document_id": document_id,
        "user_id": current_user.user_id,
        "document_type": body.document_type,
        "title": title,
        "trade": body.trade,
        "job_description": body.job_description,
        "site_location": body.site_location,
        "hazards": body.hazards,
        "content": response,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    doc.setdefault("account_id", account_id_for(current_user))
    await db.documents.insert_one({**doc})
    return doc


@api_router.get("/documents")
async def list_documents(current_user: User = Depends(get_current_user)):
    return await db.documents.find({**owner_view(current_user), "deleted_at": {"$exists": False}}, {"_id": 0}).sort("created_at", -1).to_list(200)


@api_router.get("/documents/{document_id}")
async def get_document(document_id: str, current_user: User = Depends(get_current_user)):
    doc = await db.documents.find_one({"document_id": document_id, "user_id": current_user.user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Document not found")
    return doc


@api_router.delete("/documents/{document_id}")
async def delete_document(document_id: str, current_user: User = Depends(get_current_user)):
    require_cap(current_user, "manage_records", "Your access lets you view documents but not remove them.")
    res = await db.documents.update_one({"document_id": document_id, "user_id": current_user.user_id},
                                        {"$set": {"deleted_at": datetime.now(timezone.utc).isoformat(), "deleted_by": current_user.user_id}})
    return {"deleted": res.modified_count}


# ----------- COMPLIANCE INTELLIGENCE -----------
@api_router.get("/compliance/score")
async def compliance_score(current_user: User = Depends(get_current_user)):
    acct = account_id_for(current_user)
    team = [u["user_id"] for u in await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "user_id": 1}).to_list(500)] or [acct]
    acct_scope = {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": {"$in": team}}]}
    workers = await db.workers.count_documents({"$and": [acct_scope, {"archived_at": {"$exists": False}}]})
    licences_list = await db.licences.find({"$and": [acct_scope, {"deleted_at": {"$exists": False}}]}, {"_id": 0}).to_list(5000)
    inc_scope = {"$or": [{"account_id": acct}, {"user_id": {"$in": team}}]}
    incidents_list = await db.incidents.find(inc_scope, {"_id": 0}).to_list(5000)
    incidents_list += [{**w, "status": "closed" if w.get("stage") in ("closed", "close_out_done") else "open"} for w in await db.incident_workflow.find({"$and": [inc_scope, {"restricted_to.0": {"$exists": False}}]}, {"_id": 0}).to_list(5000)]
    documents = await db.documents.count_documents({"$and": [{"$or": [{"account_id": acct}, {"user_id": {"$in": team}}]}, {"deleted_at": {"$exists": False}}]})
    documents += await db.compliance_docs.count_documents({"$and": [{"$or": [{"account_id": acct}, {"user_id": {"$in": team}}]}, {"deleted_at": {"$in": [None]}}]})

    user_doc = await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1}) or {}
    industry = user_doc.get("industry") or "trades"

    now = datetime.now(timezone.utc)
    expired = 0
    expiring = 0
    for lic in licences_list:
        try:
            exp = datetime.fromisoformat(lic["expiry_date"])
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            days = (exp.date() - now.date()).days
            if days < 0:
                expired += 1
            elif days <= 30:
                expiring += 1
        except Exception:
            pass

    open_incidents = sum(1 for i in incidents_list if (i.get("status") or "") not in ("closed", "resolved"))
    serious_incidents = sum(1 for i in incidents_list if i.get("severity") in ("serious", "critical") and i.get("status") not in ("closed", "resolved"))
    deductions = [d for d in [
        {"key": "expired", "label": "Expired credentials", "count": expired, "points": expired * 8, "each": 8, "fix": "Renew or remove each expired credential", "path": "/dashboard/licences"},
        {"key": "expiring", "label": "Credentials expiring within 30 days", "count": expiring, "points": expiring * 3, "each": 3, "fix": "Upload the renewed credential before it lapses", "path": "/dashboard/licences"},
        {"key": "open_incidents", "label": "Open incidents", "count": open_incidents, "points": open_incidents * 4, "each": 4, "fix": "Move each open incident to its next stage or close it out", "path": "/dashboard/incidents"},
        {"key": "serious", "label": "Open serious or critical incidents", "count": serious_incidents, "points": serious_incidents * 6, "each": 6, "fix": "Complete the investigation and corrective actions", "path": "/dashboard/incidents"},
        {"key": "documents", "label": "No safety documents", "count": 1 if documents == 0 else 0, "points": 15 if documents == 0 else 0, "each": 15, "fix": "Generate or upload your first SWMS, policy or procedure", "path": "/dashboard/document-library"},
        {"key": "workers", "label": "No workers recorded", "count": 1 if workers == 0 else 0, "points": 10 if workers == 0 else 0, "each": 10, "fix": "Add your people so their credentials can be tracked", "path": "/dashboard/workers"},
    ] if d["count"]]

    # Score: start 100, deduct for issues
    score = 100
    score -= expired * 8
    score -= expiring * 3
    score -= open_incidents * 4
    score -= serious_incidents * 6
    if documents == 0:
        score -= 15
    if workers == 0:
        score -= 10
    score = max(0, min(100, score))

    # Per-industry sub-score breakdown (Part 9 of the multi-industry brief).
    # Sub-scores are derived from the overall posture so they trend together,
    # but their relative weights and labels reflect each industry's true
    # compliance burden.
    docs_score      = max(0, 100 - (15 if documents == 0 else 0))
    incidents_score = max(0, 100 - open_incidents * 8 - serious_incidents * 12)
    licences_score  = max(0, 100 - expired * 12 - expiring * 4)
    workers_score   = max(0, 100 - (10 if workers == 0 else 0))

    SUB_SCORES_BY_INDUSTRY = {
        "trades": {
            "label": "Safety Compliance Score",
            "weights": [
                {"key": "documents",   "label": "Documents",     "weight": 0.25, "value": docs_score},
                {"key": "incidents",   "label": "Incidents",     "weight": 0.20, "value": incidents_score},
                {"key": "training",    "label": "Training",      "weight": 0.20, "value": workers_score},
                {"key": "licences",    "label": "Licences",      "weight": 0.20, "value": licences_score},
                {"key": "site_safety", "label": "Site Safety",   "weight": 0.15, "value": (docs_score + incidents_score) // 2},
            ],
        },
        "hospitality": {
            "label": "Safety + Food Safety Score",
            "weights": [
                {"key": "whs_documents",       "label": "WHS Documents",      "weight": 0.20, "value": docs_score},
                {"key": "food_safety",         "label": "Food Safety",        "weight": 0.25, "value": max(0, score - 5)},
                {"key": "staff_certs",         "label": "Staff Certifications", "weight": 0.20, "value": licences_score},
                {"key": "incident_management", "label": "Incident Management", "weight": 0.20, "value": incidents_score},
                {"key": "venue_safety",        "label": "Venue Safety",       "weight": 0.15, "value": workers_score},
            ],
        },
        "transport": {
            "label": "WHS + CoR Compliance Score",
            "weights": [
                {"key": "whs_documents",      "label": "WHS Documents",        "weight": 0.20, "value": docs_score},
                {"key": "fatigue_compliance", "label": "Fatigue Compliance",   "weight": 0.25, "value": max(0, score - 8)},
                {"key": "driver_credentials", "label": "Driver Credentials",   "weight": 0.20, "value": licences_score},
                {"key": "fleet_condition",    "label": "Fleet Condition",      "weight": 0.20, "value": workers_score},
                {"key": "cor_documentation",  "label": "CoR Documentation",    "weight": 0.15, "value": docs_score},
            ],
        },
        "healthcare": {
            "label": "WHS + Care Quality Score",
            "weights": [
                {"key": "whs_documents",       "label": "WHS Documents",       "weight": 0.15, "value": docs_score},
                {"key": "staff_credentials",   "label": "Staff Credentials",   "weight": 0.25, "value": licences_score},
                {"key": "care_quality",        "label": "Care Quality Standards", "weight": 0.25, "value": max(0, score - 5)},
                {"key": "incident_management", "label": "Incident Management", "weight": 0.20, "value": incidents_score},
                {"key": "worker_screening",    "label": "Worker Screening",    "weight": 0.15, "value": workers_score},
            ],
        },
        "retail": {
            "label": "Workplace Safety Score",
            "weights": [
                {"key": "whs_documents",       "label": "WHS Documents",      "weight": 0.20, "value": docs_score},
                {"key": "inductions",          "label": "Inductions",         "weight": 0.25, "value": workers_score},
                {"key": "staff_credentials",   "label": "Staff Credentials",  "weight": 0.20, "value": licences_score},
                {"key": "incident_management", "label": "Incident Management", "weight": 0.20, "value": incidents_score},
                {"key": "lone_worker_safety",  "label": "Lone Worker Safety", "weight": 0.15, "value": 100},
            ],
        },
    }
    industry_scoring = SUB_SCORES_BY_INDUSTRY.get(industry, SUB_SCORES_BY_INDUSTRY["trades"])

    insights = []
    if expired:
        insights.append(f"{expired} licence(s) have expired. Renew them to remain compliant. to remain compliant.")
    if expiring:
        insights.append(f"{expiring} licence(s) expiring within 30 days.")
    if open_incidents:
        insights.append(f"{open_incidents} incident(s) still open. Close investigations promptly..")
    if serious_incidents:
        insights.append(f"{serious_incidents} serious/critical incident(s) recorded. Regulatory notification may apply..")
    if documents < 3:
        insights.append("Generate more SWMS and risk assessments for high-risk activities.")
    has_records = (workers + len(licences_list) + len(incidents_list) + documents) >= 3
    if not has_records:
        # Honest empty state: no records means no score, not an invented one.
        return {"score": None, "industry": industry, "score_label": industry_scoring["label"],
                "sub_scores": [{**w, "value": None} for w in industry_scoring["weights"]],
                "insights": ["Not enough records yet. Your score appears once at least three real records exist, such as workers, credentials, incidents or documents."],
                "has_records": False}
    if not insights:
        insights.append("Compliance posture is strong. Keep documenting toolbox talks and inductions.")

    return {
        "has_records": True,
        "score": score,
        "deductions": deductions,
        "points_lost": sum(d["points"] for d in deductions),
        "industry": industry,
        "score_label": industry_scoring["label"],
        "sub_scores": industry_scoring["weights"],
        "metrics": {
            "workers": workers,
            "licences_total": len(licences_list),
            "licences_expired": expired,
            "licences_expiring_30d": expiring,
            "documents": documents,
            "incidents_total": len(incidents_list),
            "incidents_open": open_incidents,
            "incidents_serious": serious_incidents,
        },
        "insights": insights,
    }


# ----------- SETTINGS / BUSINESS PROFILE -----------
class BusinessProfileIn(BaseModel):
    company_name: Optional[str] = None
    abn: Optional[str] = None
    trade_type: Optional[str] = None
    primary_state: Optional[str] = None
    worker_count_band: Optional[str] = None
    logo_url: Optional[str] = None
    primary_contact_name: Optional[str] = None
    primary_contact_phone: Optional[str] = None
    address: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    whs_rep_name: Optional[str] = None


@api_router.get("/settings/business")
async def get_business(current_user: User = Depends(get_current_user)):
    doc = await db.business_profiles.find_one({"user_id": current_user.user_id}, {"_id": 0})
    return doc or {"user_id": current_user.user_id}


@api_router.put("/settings/business")
async def update_business(body: BusinessProfileIn, current_user: User = Depends(get_current_user)):
    payload = {k: v for k, v in body.model_dump().items() if v is not None}
    _labels = [("company_name", "Company name"), ("abn", "ABN"), ("trade_type", "Business type"), ("primary_state", "Primary state"),
               ("primary_contact_name", "Primary contact name"), ("primary_contact_phone", "Primary contact phone"), ("address", "Business address"),
               ("emergency_contact_name", "Emergency contact name"), ("emergency_contact_phone", "Emergency contact phone"), ("whs_rep_name", "WHS representative")]
    _miss = [lbl for k, lbl in _labels if not str(payload.get(k) or "").strip()]
    if _miss:
        raise HTTPException(400, f"Complete the required fields: {', '.join(_miss)}")
    payload["user_id"] = current_user.user_id
    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.business_profiles.update_one(
        {"user_id": current_user.user_id}, {"$set": payload}, upsert=True
    )
    if body.company_name:
        await db.users.update_one(
            {"user_id": current_user.user_id},
            {"$set": {"company_name": body.company_name}},
        )
    doc = await db.business_profiles.find_one({"user_id": current_user.user_id}, {"_id": 0})
    return doc


# ----------- TEAM / USERS & ROLES -----------
class InviteIn(BaseModel):
    email: EmailStr
    role: Literal["admin", "safety_manager", "supervisor", "worker"]
    name: str = Field(min_length=2)
    phone: str = Field(min_length=6)
    job_title: str = Field(min_length=2)
    site_name: Optional[str] = None


@api_router.get("/team")
async def list_team(current_user: User = Depends(get_current_user)):
    acct = account_id_for(current_user)
    members = await db.team_members.find({"owner_id": acct}, {"_id": 0}).to_list(500)
    users = await db.users.find({"account_id": acct, "user_id": {"$ne": acct}, "is_training": {"$ne": True}},
                                {"_id": 0, "user_id": 1, "email": 1, "name": 1, "role": 1, "role_variant": 1, "job_title": 1, "phone": 1}).to_list(1000)
    seen = {u["email"].lower() for u in users if u.get("email")}
    out = [{"invite_id": u["user_id"], "kind": "user", "email": u.get("email"), "name": u.get("name"), "job_title": u.get("job_title"),
            "role": u.get("role_variant") if u.get("role_variant") in ("admin", "safety_manager", "supervisor", "worker") else "worker",
            "status": "active"} for u in users]
    out += [m for m in members if (m.get("email") or "").lower() not in seen]
    o = await db.users.find_one({"user_id": acct}, {"_id": 0, "email": 1, "name": 1})
    return ([{"invite_id": acct, "kind": "owner", "email": (o or {}).get("email"), "name": (o or {}).get("name"), "role": "owner", "status": "active"}] if o else []) + out


@api_router.post("/team/invite")
async def invite_team_member(body: InviteIn, current_user: User = Depends(get_current_user)):
    if role_tier(current_user) < 3:
        raise HTTPException(403, "Only owners and admins can invite people")
    acct = account_id_for(current_user)
    existing = await db.team_members.find_one(
        {"owner_id": acct, "email": body.email.lower()}
    )
    if existing:
        raise HTTPException(400, "Already invited")
    invite_id = f"inv_{uuid.uuid4().hex[:10]}"
    doc = {
        "invite_id": invite_id,
        "owner_id": acct,
        "invited_by": current_user.user_id,
        "email": body.email.lower(),
        "name": body.name,
        "phone": body.phone,
        "job_title": body.job_title,
        "site_name": body.site_name,
        "role": body.role,
        "status": "pending",
        "invited_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.team_members.insert_one({**doc})
    return doc


@api_router.delete("/team/{invite_id}")
async def remove_team_member(invite_id: str, current_user: User = Depends(get_current_user)):
    if role_tier(current_user) < 3:
        raise HTTPException(403, "Only owners and admins can remove invites")
    await db.team_members.delete_one({"invite_id": invite_id, "owner_id": account_id_for(current_user)})
    return {"deleted": True}


class RoleUpdateIn(BaseModel):
    role: Literal["admin", "safety_manager", "supervisor", "worker"]


@api_router.patch("/team/{invite_id}")
async def update_team_role(invite_id: str, body: RoleUpdateIn, current_user: User = Depends(get_current_user)):
    if role_tier(current_user) < 3:
        raise HTTPException(403, "Only owners and admins can change roles")
    acct = account_id_for(current_user)
    if invite_id.startswith("user_"):
        await db.users.update_one({"user_id": invite_id, "account_id": acct}, {"$set": {"role_variant": body.role}})
    else:
        await db.team_members.update_one({"invite_id": invite_id, "owner_id": acct}, {"$set": {"role": body.role}})
    return {"updated": True}


# ----------- NOTIFICATION PREFERENCES -----------
class NotificationPrefsIn(BaseModel):
    credential_expiry_days: List[int] = [60, 30, 14, 7]
    credential_delivery: Literal["email", "sms", "both", "inapp"] = "both"
    incident_score_threshold: int = 70
    weekly_summary: bool = True
    legislative_digest: Literal["immediate", "weekly", "monthly"] = "weekly"


@api_router.get("/settings/notifications")
async def get_notif_prefs(current_user: User = Depends(get_current_user)):
    doc = await db.notification_prefs.find_one({"user_id": current_user.user_id}, {"_id": 0})
    return doc or NotificationPrefsIn().model_dump()


@api_router.put("/settings/notifications")
async def update_notif_prefs(body: NotificationPrefsIn, current_user: User = Depends(get_current_user)):
    payload = body.model_dump()
    payload["user_id"] = current_user.user_id
    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.notification_prefs.update_one(
        {"user_id": current_user.user_id}, {"$set": payload}, upsert=True
    )
    return payload


# ----------- NOTIFICATIONS CENTRE -----------
async def push_notification(
    user_id: str, tone: str, tag: str, title: str, body: str,
    link: Optional[str] = None,
    *,
    template_key: Optional[str] = None,
    template_ctx: Optional[dict] = None,
):
    """Persist an in-app notification and (best-effort) fan it out to any
    registered mobile devices.

    template_key / template_ctx: when provided, the title/body/link are
    overridden by the industry-specific copy registered in
    routes.notification_templates. The caller still gets the rendered doc
    back so legacy code that displays the result keeps working.
    """
    # Industry-aware template override (Iter57 — wires the template registry
    # built in Iter55 into the live dispatcher).
    if template_key:
        try:
            from routes.notification_templates import render as render_template  # noqa: WPS433
            user_doc = await db.users.find_one({"user_id": user_id}, {"_id": 0, "industry": 1})
            industry = (user_doc or {}).get("industry")
            rendered = render_template(template_key, industry, **(template_ctx or {}))
            title = rendered.get("title") or title
            body = rendered.get("body") or body
            link = rendered.get("cta_path") or link
        except Exception as exc:  # never let template rendering kill a notify
            import logging
            logging.getLogger(__name__).warning("template render failed for %s: %s", template_key, exc)

    doc = {
        "notification_id": f"ntf_{uuid.uuid4().hex[:12]}",
        "user_id": user_id,
        "tone": tone,  # critical | expiry | insight | update | task
        "tag": tag,
        "title": title,
        "body": body,
        "link": link,
        "read": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.notifications.insert_one({**doc})

    # Fan out to mobile devices (Iter57 — P1 push backend hook). Fire-and-forget,
    # never block the in-app write on a push failure.
    try:
        from routes.push_notifications import dispatch_to_devices  # noqa: WPS433
        await dispatch_to_devices(db, user_id=user_id, title=title, body=body,
                                   data={"link": link or "", "tag": tag, "tone": tone})
    except Exception as exc:
        import logging
        logging.getLogger(__name__).warning("push fan-out failed: %s", exc)

    return doc


@api_router.get("/notifications")
async def list_notifications(current_user: User = Depends(get_current_user)):
    items = await db.notifications.find(
        {"user_id": current_user.user_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)

    # If empty, synthesize live notifications from current data
    if not items:
        incidents_list = await db.incidents.find({"user_id": current_user.user_id}, {"_id": 0}).to_list(100)
        licences_list = await db.licences.find({"user_id": current_user.user_id}, {"_id": 0}).to_list(200)
        now = datetime.now(timezone.utc)
        synth = []
        for lic in licences_list:
            try:
                exp = datetime.fromisoformat(lic["expiry_date"])
                if exp.tzinfo is None:
                    exp = exp.replace(tzinfo=timezone.utc)
                days = (exp - now).days
                if days < 0:
                    synth.append({"notification_id": f"synth_{lic['licence_id']}", "user_id": current_user.user_id, "tone": "critical", "tag": "LICENCE", "title": f"{lic['licence_type'].replace('_', ' ').title()} expired", "body": f"Expired {-days} days ago. Renew immediately.", "link": "/dashboard/licences", "read": False, "created_at": lic.get("created_at")})
                elif days <= 30:
                    synth.append({"notification_id": f"synth_{lic['licence_id']}", "user_id": current_user.user_id, "tone": "expiry", "tag": "LICENCE", "title": f"{lic['licence_type'].replace('_', ' ').title()} expiring", "body": f"Expires in {days} days. Plan renewal.", "link": "/dashboard/licences", "read": False, "created_at": lic.get("created_at")})
            except Exception:
                pass
        for inc in incidents_list:
            if inc.get("severity") in ("serious", "critical"):
                synth.append({"notification_id": f"synth_{inc['incident_id']}", "user_id": current_user.user_id, "tone": "critical", "tag": "INCIDENT", "title": f"{inc['severity'].title()} incident logged", "body": inc.get("title", ""), "link": "/dashboard/incidents", "read": False, "created_at": inc.get("created_at")})
        return synth[:20]
    return items


@api_router.post("/notifications/{notification_id}/read")
async def mark_read(notification_id: str, current_user: User = Depends(get_current_user)):
    await db.notifications.update_one(
        {"notification_id": notification_id, "user_id": current_user.user_id},
        {"$set": {"read": True}},
    )
    return {"read": True}


@api_router.post("/notifications/read-all")
async def mark_all_read(current_user: User = Depends(get_current_user)):
    await db.notifications.update_many(
        {"user_id": current_user.user_id, "read": False},
        {"$set": {"read": True}},
    )
    return {"success": True}


# ----------- ONBOARDING STATE -----------
class OnboardingIn(BaseModel):
    step: int
    data: dict = {}
    completed: bool = False


@api_router.get("/onboarding")
async def get_onboarding(current_user: User = Depends(get_current_user)):
    doc = await db.onboarding.find_one({"user_id": current_user.user_id}, {"_id": 0})
    return doc or {"user_id": current_user.user_id, "step": 1, "completed": False, "data": {}}


@api_router.put("/onboarding")
async def update_onboarding(body: OnboardingIn, current_user: User = Depends(get_current_user)):
    payload = body.model_dump()
    payload["user_id"] = current_user.user_id
    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.onboarding.update_one(
        {"user_id": current_user.user_id}, {"$set": payload}, upsert=True
    )
    # mirror completion onto user
    if body.completed:
        await db.users.update_one(
            {"user_id": current_user.user_id},
            {"$set": {"onboarding_complete": True}},
        )
    return payload



# ============================================================
# GENERIC SAFETY MODULES (batch b)
# toolbox_talks | plant | substances | inspections | risks | first_aid | ppe
# ============================================================
_SAFETY_REQUIRED = {"toolbox_talks": ["topic", "scheduled_at"], "plant": ["name", "type"], "substances": ["product_name"], "inspections": ["template_name"],
                    "risks": ["title", "category", "likelihood", "consequence"], "first_aid": ["person_treated", "treatment_date", "injury_type"], "ppe": ["worker_name", "ppe_type", "date_issued"]}
_SAFETY_MODULES = {"toolbox_talks", "plant", "substances", "inspections", "risks", "first_aid", "ppe"}
_ID_PREFIX = {
    "toolbox_talks": "tbt", "plant": "plt", "substances": "sub",
    "inspections": "ins", "risks": "rsk", "first_aid": "fa", "ppe": "ppe",
}


def _validate_module(module: str):
    if module not in _SAFETY_MODULES:
        raise HTTPException(404, f"Unknown safety module: {module}")


def _compute_risk_level(likelihood: int, consequence: int) -> str:
    score = (likelihood or 0) * (consequence or 0)
    if score <= 4:
        return "low"
    if score <= 9:
        return "medium"
    if score <= 15:
        return "high"
    return "extreme"


def _safe_int(v):
    try:
        return int(v) if v not in (None, "") else 0
    except (TypeError, ValueError):
        return 0


def _enrich(module: str, item: dict) -> dict:
    """Add computed fields by module type."""
    if module == "risks":
        lk = _safe_int(item.get("likelihood"))
        cq = _safe_int(item.get("consequence"))
        item["inherent_score"] = lk * cq
        item["inherent_level"] = _compute_risk_level(lk, cq)
        rlk = _safe_int(item.get("residual_likelihood"))
        rcq = _safe_int(item.get("residual_consequence"))
        if rlk and rcq:
            item["residual_score"] = rlk * rcq
            item["residual_level"] = _compute_risk_level(rlk, rcq)
    if module in ("plant", "ppe"):
        # status based on next_inspection / next_service
        now = datetime.now(timezone.utc)
        for date_field in ("next_inspection", "next_service", "rego_expiry"):
            v = item.get(date_field)
            if v:
                try:
                    d = datetime.fromisoformat(v).replace(tzinfo=timezone.utc)
                    days = (d - now).days
                    item[f"{date_field}_days"] = days
                except Exception:
                    pass
    if module == "toolbox_talks":
        # default status
        item.setdefault("status", "scheduled")
    return item


@api_router.get("/safety/summary")
async def safety_summary(current_user: User = Depends(get_current_user)):
    """Returns counts per module for dashboard widgets. Must be defined BEFORE generic /safety/{module}."""
    out = {}
    for m in _SAFETY_MODULES:
        out[m] = await db[f"safety_{m}"].count_documents({"user_id": current_user.user_id})
    return out


def _insp_scope(user):
    acct = user.account_id or user.user_id
    return {"$or": [{"account_id": acct}, {"user_id": {"$in": [acct, user.user_id]}}]}


def _insp_can_edit(user, doc) -> bool:
    from policy import group_of
    return group_of(user) in ("owner", "safety_manager", "administrator") or user.user_id in (doc.get("editors") or [])


def _safety_scope(module, user):
    return _insp_scope(user) if module == "inspections" else {"user_id": user.user_id}


@api_router.get("/safety/inspections/{item_id}")
async def get_inspection(item_id: str, current_user: User = Depends(get_current_user)):
    from policy import group_of
    doc = await db.safety_inspections.find_one({"$and": [{"item_id": item_id}, _insp_scope(current_user)]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Inspection not found")
    return {**_enrich("inspections", doc), "can_edit": _insp_can_edit(current_user, doc),
            "can_manage_editors": group_of(current_user) in ("owner", "safety_manager", "administrator")}


@api_router.get("/safety/{module}")
async def list_safety_items(module: str, current_user: User = Depends(get_current_user)):
    _validate_module(module)
    items = await db[f"safety_{module}"].find(
        _safety_scope(module, current_user), {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    if module == "inspections":
        return [{**_enrich(module, i), "can_edit": _insp_can_edit(current_user, i)} for i in items]
    return [_enrich(module, i) for i in items]


@api_router.post("/safety/{module}")
async def create_safety_item(module: str, body: dict, current_user: User = Depends(get_current_user)):
    _validate_module(module)
    # coerce numeric fields per module so storage is well-typed
    if module == "risks":
        for k in ("likelihood", "consequence", "residual_likelihood", "residual_consequence"):
            if k in body and body[k] not in (None, ""):
                body[k] = _safe_int(body[k])
    miss = [k.replace("_", " ") for k in _SAFETY_REQUIRED.get(module, []) if not str(body.get(k) or "").strip()]
    if miss:
        raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
    body = {k: v for k, v in body.items() if k not in ("_id", "item_id", "user_id", "account_id", "module", "created_at", "updated_at", "deleted_at", "is_deleted")}
    # Idempotency for offline replay from the phone app
    from idempotency import idempotency_check, idempotency_store
    cached = await idempotency_check(db, current_user, body, endpoint=f"safety.{module}.create", record_collection=f"safety_{module}", id_field="item_id")
    if cached is not None:
        return cached
    event = {"client_event_id": body.pop("client_event_id", None)}
    item_id = f"{_ID_PREFIX[module]}_{uuid.uuid4().hex[:10]}"
    doc = {
        **body,
        "item_id": item_id,
        "user_id": current_user.user_id,
        "account_id": current_user.account_id or current_user.user_id,
        "created_by_name": current_user.name,
        "module": module,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db[f"safety_{module}"].insert_one({**doc})
    doc.pop("_id", None)
    await idempotency_store(db, current_user, event, doc, endpoint=f"safety.{module}.create", id_field="item_id")
    return _enrich(module, doc)


@api_router.patch("/safety/{module}/{item_id}")
async def update_safety_item(module: str, item_id: str, body: dict, current_user: User = Depends(get_current_user)):
    _validate_module(module)
    updates = {k: v for k, v in body.items() if k not in ("_id", "user_id", "item_id", "created_at", "account_id", "module")}
    if module == "risks":
        for k in ("likelihood", "consequence", "residual_likelihood", "residual_consequence"):
            if k in updates and updates[k] not in (None, ""):
                updates[k] = _safe_int(updates[k])
    updates.pop("client_event_id", None)
    updates.pop("can_edit", None)
    updates.pop("can_manage_editors", None)
    scope = {"$and": [{"item_id": item_id}, _safety_scope(module, current_user)]}
    if module == "inspections":
        from policy import group_of
        before = await db.safety_inspections.find_one(scope, {"_id": 0})
        if not before:
            raise HTTPException(404, "Not found")
        if not _insp_can_edit(current_user, before):
            raise HTTPException(403, "Only the owner, an admin or someone named on this inspection can change it.")
        if "editors" in updates and group_of(current_user) not in ("owner", "safety_manager", "administrator"):
            raise HTTPException(403, "Only the owner or an admin can choose who may edit this inspection.")
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db[f"safety_{module}"].update_one(scope, {"$set": updates})
    doc = await db[f"safety_{module}"].find_one(scope, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Not found")
    return _enrich(module, doc)


@api_router.delete("/safety/{module}/{item_id}")
async def delete_safety_item(module: str, item_id: str, current_user: User = Depends(get_current_user)):
    _validate_module(module)
    if module == "inspections":
        doc = await db.safety_inspections.find_one({"$and": [{"item_id": item_id}, _insp_scope(current_user)]}, {"_id": 0})
        if doc and not _insp_can_edit(current_user, doc):
            raise HTTPException(403, "Only the owner, an admin or someone named on this inspection can remove it.")
    res = await db[f"safety_{module}"].delete_one(
        {"$and": [{"item_id": item_id}, _safety_scope(module, current_user)]}
    )
    return {"deleted": res.deleted_count}


# ============================================================
# REPORTS (Prompt 21) — 10 report types computed on-the-fly
# ============================================================
_REPORT_TYPES = {
    "compliance_score", "incidents_trend", "licence_expiry", "training_matrix",
    "swms_register", "toolbox_talks_log", "risk_register_export",
    "inspections_summary", "plant_register", "worker_roster",
}

_REPORT_META = {
    "compliance_score":     {"title": "Compliance Score Report",       "desc": "Overall compliance posture, score breakdown by pillar, and trend over last 90 days."},
    "incidents_trend":      {"title": "Incidents Trend Report",        "desc": "Incidents by type, severity, injury class and month: WorkSafe-ready."},
    "licence_expiry":       {"title": "Licence Expiry Report",         "desc": "All worker licences grouped by status (valid / expiring / expired)."},
    "training_matrix":      {"title": "Training Matrix",               "desc": "Worker × licence/training: gap analysis."},
    "swms_register":        {"title": "SWMS Register",                 "desc": "All SWMS documents with status, date, trade and site."},
    "toolbox_talks_log":    {"title": "Toolbox Talks Log",              "desc": "All toolbox talks with topic, date, site, attendees."},
    "risk_register_export": {"title": "Risk Register Export",          "desc": "Full risk register with inherent/residual scores, owner, review date."},
    "inspections_summary":  {"title": "Inspections Summary",           "desc": "Inspections by type and outcome, overdue flags."},
    "plant_register":       {"title": "Plant & Equipment Register",    "desc": "Equipment list with next inspection, next service, rego expiry."},
    "worker_roster":        {"title": "Worker Roster",                 "desc": "Active workers with role, trade, start date, site assignment."},
}


@api_router.get("/reports")
async def list_reports(current_user: User = Depends(get_current_user)):
    """Returns catalogue of available reports."""
    return [{"type": t, **meta} for t, meta in _REPORT_META.items()]


@api_router.get("/reports/{report_type}")
async def get_report(report_type: str, current_user: User = Depends(get_current_user)):
    """Returns computed report data for the given type."""
    if report_type not in _REPORT_TYPES:
        raise HTTPException(404, f"Unknown report type: {report_type}")

    uid = current_user.user_id
    now = datetime.now(timezone.utc)
    meta = _REPORT_META[report_type]

    if report_type == "compliance_score":
        # Simple compliance score
        docs_total = await db.documents.count_documents(owner_view(current_user))
        workers_total = await db.workers.count_documents(owner_view(current_user))
        licences = await db.licences.find(owner_view(current_user), {"_id": 0}).to_list(1000)
        incidents = await db.incidents.find(owner_view(current_user), {"_id": 0}).to_list(1000)
        expired = 0
        expiring = 0
        for lic in licences:
            exp = lic.get("expiry_date")
            if exp:
                try:
                    d = datetime.fromisoformat(exp).replace(tzinfo=timezone.utc)
                    days = (d - now).days
                    if days < 0:
                        expired += 1
                    elif days <= 30:
                        expiring += 1
                except Exception:
                    pass
        open_incidents = sum(1 for i in incidents if (i.get("status") or "").lower() not in ("closed", "resolved"))
        # naive scoring
        score = 100
        score -= expired * 10
        score -= expiring * 3
        score -= open_incidents * 5
        score = max(0, min(100, score))
        return {
            "meta": meta, "generated_at": now.isoformat(), "score": score,
            "pillars": [
                {"key": "documents", "label": "Documents", "value": docs_total, "status": "good" if docs_total > 0 else "warn"},
                {"key": "workers", "label": "Workers", "value": workers_total, "status": "good" if workers_total > 0 else "warn"},
                {"key": "licences_valid", "label": "Valid licences", "value": len(licences) - expired - expiring, "status": "good"},
                {"key": "licences_expiring", "label": "Expiring ≤30d", "value": expiring, "status": "warn" if expiring else "good"},
                {"key": "licences_expired", "label": "Expired", "value": expired, "status": "bad" if expired else "good"},
                {"key": "incidents_open", "label": "Open incidents", "value": open_incidents, "status": "bad" if open_incidents else "good"},
            ],
        }

    if report_type == "incidents_trend":
        incidents = await db.incidents.find(owner_view(current_user), {"_id": 0}).to_list(5000)
        by_type = {}
        by_severity = {}
        by_month = {}
        for i in incidents:
            by_type[i.get("type", "other")] = by_type.get(i.get("type", "other"), 0) + 1
            by_severity[i.get("severity", "unknown")] = by_severity.get(i.get("severity", "unknown"), 0) + 1
            d = i.get("occurred_at") or i.get("created_at")
            if d:
                key = d[:7]
                by_month[key] = by_month.get(key, 0) + 1
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(incidents),
                "by_type": by_type, "by_severity": by_severity, "by_month": by_month,
                "rows": incidents[:200]}

    if report_type == "licence_expiry":
        licences = await db.licences.find(owner_view(current_user), {"_id": 0}).to_list(2000)
        out = {"valid": [], "expiring": [], "expired": []}
        for lic in licences:
            exp = lic.get("expiry_date")
            days = None
            if exp:
                try:
                    d = datetime.fromisoformat(exp).replace(tzinfo=timezone.utc)
                    days = (d - now).days
                except Exception:
                    pass
            lic["days_to_expiry"] = days
            if days is None or days > 30:
                out["valid"].append(lic)
            elif days < 0:
                out["expired"].append(lic)
            else:
                out["expiring"].append(lic)
        return {"meta": meta, "generated_at": now.isoformat(),
                "counts": {k: len(v) for k, v in out.items()}, **out}

    if report_type == "training_matrix":
        workers = await db.workers.find(owner_view(current_user), {"_id": 0}).to_list(500)
        licences = await db.licences.find(owner_view(current_user), {"_id": 0}).to_list(2000)
        # build types
        lic_types = sorted({lic.get("licence_type", "Unknown") for lic in licences})
        # map worker_id -> set of licence_type
        worker_lic = {}
        for lic in licences:
            wid = lic.get("worker_id")
            if wid:
                worker_lic.setdefault(wid, set()).add(lic.get("licence_type", "Unknown"))
        matrix = []
        for w in workers:
            held = worker_lic.get(w.get("worker_id") or w.get("id") or "", set())
            matrix.append({
                "worker_id": w.get("worker_id") or w.get("id"),
                "name": w.get("name"),
                "role": w.get("role"),
                "trade": w.get("trade"),
                "held": list(held),
                "gaps": [t for t in lic_types if t not in held],
            })
        return {"meta": meta, "generated_at": now.isoformat(),
                "licence_types": lic_types, "workers_count": len(workers), "rows": matrix}

    if report_type == "swms_register":
        docs = await db.documents.find(owner_view(current_user), {"_id": 0}).to_list(1000)
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(docs), "rows": docs}

    if report_type == "toolbox_talks_log":
        rows = await db.safety_toolbox_talks.find(owner_view(current_user), {"_id": 0}).sort("scheduled_at", -1).to_list(500)
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(rows), "rows": rows}

    if report_type == "risk_register_export":
        rows = await db.safety_risks.find(owner_view(current_user), {"_id": 0}).to_list(500)
        rows = [_enrich("risks", r) for r in rows]
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(rows), "rows": rows}

    if report_type == "inspections_summary":
        rows = await db.safety_inspections.find(owner_view(current_user), {"_id": 0}).to_list(500)
        by_outcome = {}
        for r in rows:
            by_outcome[r.get("outcome", "pending")] = by_outcome.get(r.get("outcome", "pending"), 0) + 1
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(rows), "by_outcome": by_outcome, "rows": rows}

    if report_type == "plant_register":
        rows = await db.safety_plant.find(owner_view(current_user), {"_id": 0}).to_list(500)
        rows = [_enrich("plant", r) for r in rows]
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(rows), "rows": rows}

    if report_type == "worker_roster":
        rows = await db.workers.find(owner_view(current_user), {"_id": 0}).to_list(500)
        return {"meta": meta, "generated_at": now.isoformat(), "total": len(rows), "rows": rows}

    return {"meta": meta, "generated_at": now.isoformat(), "rows": []}


def _summarise_report_for_llm(report_type: str, data: dict) -> str:
    """Produces a compact JSON-like string of key facts for the LLM, avoids sending full rows."""
    meta = data.get("meta", {})
    parts = [f"Report: {meta.get('title', report_type)}"]
    if report_type == "compliance_score":
        parts.append(f"Score: {data.get('score')}/100")
        parts.append("Pillars:")
        for p in data.get("pillars", []):
            parts.append(f"  - {p['label']}: {p['value']} ({p['status']})")
    elif report_type == "incidents_trend":
        parts.append(f"Total incidents: {data.get('total')}")
        parts.append(f"By severity: {data.get('by_severity')}")
        parts.append(f"By type: {data.get('by_type')}")
        parts.append(f"By month: {data.get('by_month')}")
    elif report_type == "licence_expiry":
        parts.append(f"Counts: {data.get('counts')}")
        top_exp = data.get("expired", [])[:5] + data.get("expiring", [])[:5]
        for lic in top_exp:
            parts.append(f"  - {lic.get('licence_type')} for {lic.get('worker_name') or lic.get('holder_name') or '—'}: {lic.get('days_to_expiry')}d")
    elif report_type == "training_matrix":
        parts.append(f"Workers: {data.get('workers_count')} · Licence types: {len(data.get('licence_types', []))}")
        for w in data.get("rows", [])[:10]:
            parts.append(f"  - {w.get('name')} ({w.get('trade')}): gaps = {w.get('gaps')}")
    else:
        parts.append(f"Total rows: {data.get('total', len(data.get('rows', [])))}")
        if data.get("by_outcome"):
            parts.append(f"By outcome: {data.get('by_outcome')}")
    return "\n".join(parts)


@api_router.post("/reports/{report_type}/insights")
async def get_report_insights(report_type: str, current_user: User = Depends(get_current_user)):
    """Claude Sonnet 4.5 analyses the report and returns summary + 3 recommended actions. 24h cache."""
    if report_type not in _REPORT_TYPES:
        raise HTTPException(404, f"Unknown report type: {report_type}")

    # 24h cache
    cached = await db.report_insights.find_one(
        {"user_id": current_user.user_id, "report_type": report_type}, {"_id": 0}
    )
    if cached:
        try:
            gen = datetime.fromisoformat(cached["generated_at"])
            if (datetime.now(timezone.utc) - gen).total_seconds() < 86400:
                cached["cached"] = True
                return cached
        except Exception:
            pass

    # Regenerate report data (reuse the same path)
    report_data = await get_report(report_type, current_user)  # type: ignore
    summary_text = _summarise_report_for_llm(report_type, report_data)

    sys_msg = (
        "You are a senior Australian WHS consultant analysing a compliance report for a trade business. "
        "Respond in plain English, practical and specific. Reference WHS Act/Regulations or AS/NZS only when relevant."
    )
    user_prompt = (
        f"Analyse this report data and provide:\n"
        f"1) A 2–3 sentence plain-English summary of the current state.\n"
        f"2) Exactly 3 prioritised, specific recommended actions the business owner should take next.\n"
        f"Return pure JSON with keys: summary (string), actions (array of 3 objects each with "
        f"{{priority: 'high'|'medium'|'low', action: string, why: string}}). No prose outside the JSON.\n\n"
        f"REPORT DATA:\n{summary_text}"
    )

    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"insights_{uuid.uuid4().hex[:8]}",
            system_message=sys_msg,
        ).with_model("anthropic", "claude-sonnet-5-5")

        def _run_llm():
            return asyncio.run(chat.send_message(UserMessage(text=user_prompt)))

        raw = await asyncio.wait_for(asyncio.to_thread(_run_llm), timeout=50.0)
        from routes.governance_v1 import log_ai_decision
        await log_ai_decision(db, getattr(current_user, "account_id", None) or current_user.user_id, f"insights:{report_type}", "anthropic/claude-sonnet-4-5-20250929", summary_text, raw)
    except asyncio.TimeoutError:
        raise HTTPException(503, "AI provider is slow/unavailable, please retry shortly.")
    except Exception as e:
        logger.exception("AI insights failed")
        # Graceful fallback so UI doesn't crash when LLM budget exhausted etc.
        fallback = {
            "user_id": current_user.user_id,
            "report_type": report_type,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "summary": "AI insights are temporarily unavailable. Review the raw report and prioritise overdue licences, open incidents, and overdue inspections first.",
            "actions": [
                {"priority": "high", "action": "Review the report data below", "why": "AI provider unavailable, human review recommended."},
                {"priority": "medium", "action": "Check /dashboard/notifications for any unread alerts", "why": "Time-sensitive items often surface there first."},
                {"priority": "low", "action": "Retry AI insights later", "why": f"Last error: {str(e)[:120]}"},
            ],
            "cached": False,
            "fallback": True,
        }
        return fallback

    # Try parse JSON
    import json as _json, re as _re
    parsed = None
    try:
        parsed = _json.loads(raw)
    except Exception:
        m = _re.search(r"\{[\s\S]*\}", raw or "")
        if m:
            try:
                parsed = _json.loads(m.group(0))
            except Exception:
                parsed = None
    if not parsed or "summary" not in parsed or "actions" not in parsed:
        parsed = {"summary": (raw or "")[:500], "actions": []}

    result = {
        "user_id": current_user.user_id,
        "report_type": report_type,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": parsed.get("summary", ""),
        "actions": parsed.get("actions", []),
        "cached": False,
    }
    # upsert
    await db.report_insights.update_one(
        {"user_id": current_user.user_id, "report_type": report_type},
        {"$set": result},
        upsert=True,
    )
    return result


# ============================================================
# WORKFLOWS (Batch c) — W1..W5 instances with stepped progress
# ============================================================
_WORKFLOW_TYPES = {"new_employee", "incident_resolution", "swms_job_start", "annual_review", "subcontractor"}
_WORKFLOW_STEPS = {
    "new_employee": [
        {"key": "profile", "label": "Worker profile created"},
        {"key": "induction", "label": "Site induction completed"},
        {"key": "licences", "label": "Licences uploaded & verified"},
        {"key": "ppe", "label": "PPE issued"},
        {"key": "toolbox", "label": "First toolbox talk attended"},
        {"key": "swms_read", "label": "SWMS read & signed"},
        {"key": "ready", "label": "Ready for work"},
    ],
    "incident_resolution": [
        {"key": "reported", "label": "Incident reported"},
        {"key": "triage", "label": "Triaged & notifier assigned"},
        {"key": "regulator", "label": "Regulator notified (if required)"},
        {"key": "investigation", "label": "Root-cause investigation"},
        {"key": "corrective", "label": "Corrective actions defined"},
        {"key": "implemented", "label": "Corrective actions implemented"},
        {"key": "closed", "label": "Closed out & learnings shared"},
    ],
    "swms_job_start": [
        {"key": "draft", "label": "SWMS drafted"},
        {"key": "reviewed", "label": "Reviewed by safety manager"},
        {"key": "approved", "label": "Approved for job"},
        {"key": "site_brief", "label": "Pre-start site brief"},
        {"key": "signoff", "label": "Worker sign-off captured"},
        {"key": "started", "label": "Job started"},
    ],
    "annual_review": [
        {"key": "scope", "label": "Define review scope"},
        {"key": "policies", "label": "WHS policies reviewed"},
        {"key": "registers", "label": "Registers reconciled (risk, plant, substances)"},
        {"key": "incidents", "label": "12-month incident review"},
        {"key": "training", "label": "Training compliance checked"},
        {"key": "audit", "label": "Internal audit run"},
        {"key": "signoff", "label": "Management sign-off"},
    ],
    "subcontractor": [
        {"key": "invite", "label": "Subcontractor invited"},
        {"key": "company", "label": "Company details captured"},
        {"key": "insurance", "label": "Insurance certificates on file"},
        {"key": "licences", "label": "Licences verified"},
        {"key": "swms", "label": "SWMS approved"},
        {"key": "induction", "label": "Induction completed"},
        {"key": "engaged", "label": "Engaged & active"},
    ],
}


def _validate_workflow(wtype: str):
    if wtype not in _WORKFLOW_TYPES:
        raise HTTPException(404, f"Unknown workflow type: {wtype}")


def _workflow_progress(steps: list) -> dict:
    total = len(steps) or 1
    done = sum(1 for s in steps if s.get("completed"))
    pct = round(done / total * 100)
    status = "not_started"
    if done == total:
        status = "complete"
    elif done > 0:
        status = "in_progress"
    return {"progress_pct": pct, "completed_steps": done, "total_steps": total, "status": status}


@api_router.get("/workflows/catalog")
async def workflows_catalog(current_user: User = Depends(get_current_user)):
    return [{"type": t, "steps": s} for t, s in _WORKFLOW_STEPS.items()]


@api_router.get("/workflows/summary")
async def workflows_summary(current_user: User = Depends(get_current_user)):
    """Counts per workflow type + status distribution."""
    out = {}
    for t in _WORKFLOW_TYPES:
        rows = await db.workflows.find({**owner_view(current_user), "workflow_type": t}, {"_id": 0}).to_list(1000)
        dist = {"not_started": 0, "in_progress": 0, "complete": 0}
        for r in rows:
            prog = _workflow_progress(r.get("steps", []))
            dist[prog["status"]] += 1
        out[t] = {"total": len(rows), **dist}
    return out


@api_router.get("/workflows/{wtype}")
async def list_workflows(wtype: str, current_user: User = Depends(get_current_user)):
    _validate_workflow(wtype)
    rows = await db.workflows.find(
        {"user_id": current_user.user_id, "workflow_type": wtype}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    for r in rows:
        r.update(_workflow_progress(r.get("steps", [])))
    return rows


@api_router.post("/workflows/{wtype}")
async def create_workflow(wtype: str, body: dict, current_user: User = Depends(get_current_user)):
    _validate_workflow(wtype)
    instance_id = f"wf_{uuid.uuid4().hex[:10]}"
    # initialise steps from template, steps may be overridden via body.steps
    default_steps = [{**s, "completed": False, "completed_at": None} for s in _WORKFLOW_STEPS[wtype]]
    doc = {
        "instance_id": instance_id,
        "user_id": current_user.user_id,
        "workflow_type": wtype,
        "title": body.get("title") or f"{wtype} workflow",
        "entity_id": body.get("entity_id"),
        "entity_name": body.get("entity_name"),
        "notes": body.get("notes", ""),
        "steps": body.get("steps") or default_steps,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    doc.setdefault("account_id", account_id_for(current_user))
    await db.workflows.insert_one({**doc})
    doc.update(_workflow_progress(doc["steps"]))
    return doc


@api_router.patch("/workflows/{wtype}/{instance_id}")
async def update_workflow(wtype: str, instance_id: str, body: dict, current_user: User = Depends(get_current_user)):
    _validate_workflow(wtype)
    updates = {k: v for k, v in body.items() if k not in ("_id", "user_id", "instance_id", "created_at", "workflow_type")}
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.workflows.update_one(
        {"instance_id": instance_id, "user_id": current_user.user_id, "workflow_type": wtype},
        {"$set": updates},
    )
    doc = await db.workflows.find_one(
        {"instance_id": instance_id, "user_id": current_user.user_id, "workflow_type": wtype}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(404, "Not found")
    doc.update(_workflow_progress(doc.get("steps", [])))
    return doc


@api_router.post("/workflows/{wtype}/{instance_id}/step")
async def toggle_workflow_step(wtype: str, instance_id: str, body: dict, current_user: User = Depends(get_current_user)):
    """body = {step_key: str, completed: bool}"""
    _validate_workflow(wtype)
    step_key = body.get("step_key")
    completed = bool(body.get("completed"))
    doc = await db.workflows.find_one(
        {"instance_id": instance_id, "user_id": current_user.user_id, "workflow_type": wtype}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(404, "Not found")
    steps = doc.get("steps", [])
    for s in steps:
        if s.get("key") == step_key:
            s["completed"] = completed
            s["completed_at"] = datetime.now(timezone.utc).isoformat() if completed else None
            break
    await db.workflows.update_one(
        {"instance_id": instance_id, "user_id": current_user.user_id, "workflow_type": wtype},
        {"$set": {"steps": steps, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    doc["steps"] = steps
    doc.update(_workflow_progress(steps))
    return doc


@api_router.delete("/workflows/{wtype}/{instance_id}")
async def delete_workflow(wtype: str, instance_id: str, current_user: User = Depends(get_current_user)):
    _validate_workflow(wtype)
    res = await db.workflows.delete_one(
        {"instance_id": instance_id, "user_id": current_user.user_id, "workflow_type": wtype}
    )
    return {"deleted": res.deleted_count}


# ============================================================
# BATCH (d) — Ecosystem Apps
# ============================================================

# -------- SafeInduct (formerly TradeInduct): industry-aware induction template --------
# Default question banks per industry — used when the caller doesn't supply
# their own questions. Trade-specific creds (White Card) are replaced by RSA
# / RSG for hospitality, HR licence + fatigue training for transport, AHPRA
# verification for healthcare, casual roster + lone-worker for retail.
INDUCTION_DEFAULT_QUESTIONS = {
    "trades": [
        {"q": "Have you read the site-specific SWMS?", "required": True},
        {"q": "Do you hold a valid White Card (General Construction Induction)?", "required": True},
        {"q": "Do you have the PPE required for this site (helmet, hi-vis, boots, eye/ear)?", "required": True},
        {"q": "Have you been briefed on the emergency evacuation procedure and assembly point?", "required": True},
        {"q": "Any pre-existing medical conditions or medications we should know about?", "required": False},
    ],
    "hospitality": [
        {"q": "Have you read this venue's Food Safety Program?", "required": True},
        {"q": "Do you hold a current RSA (Responsible Service of Alcohol) certificate?", "required": True},
        {"q": "Do you hold a Food Safety Supervisor certificate (where required)?", "required": False},
        {"q": "Have you been briefed on allergen handling and cross-contamination procedures?", "required": True},
        {"q": "Have you been briefed on the venue evacuation route and emergency contacts?", "required": True},
        {"q": "Any allergies or medical conditions affecting food handling duties?", "required": False},
    ],
    "transport": [
        {"q": "Do you hold a current Australian driver licence valid for the vehicle class?", "required": True},
        {"q": "Have you completed Basic / Advanced Fatigue Management training (where applicable)?", "required": True},
        {"q": "Have you been briefed on the Chain of Responsibility (CoR) obligations for this job?", "required": True},
        {"q": "Have you completed the pre-trip vehicle inspection checklist?", "required": True},
        {"q": "Are you fit for duty (no fatigue, alcohol, drugs or medication impairing driving)?", "required": True},
        {"q": "Any medical conditions affecting your fitness to drive?", "required": False},
    ],
    "healthcare": [
        {"q": "Is your AHPRA registration current and unrestricted (where applicable)?", "required": True},
        {"q": "Have you completed an NDIS Worker Screening Check or Aged Care Worker Screen?", "required": True},
        {"q": "Are your mandatory immunisations up to date (per role requirements)?", "required": True},
        {"q": "Have you completed manual handling training in the last 12 months?", "required": True},
        {"q": "Have you been briefed on infection control and PPE protocols for this site?", "required": True},
        {"q": "Have you completed First Aid / CPR training in the last 12-36 months?", "required": True},
    ],
    "retail": [
        {"q": "Have you completed the store-specific safety induction video / orientation?", "required": True},
        {"q": "Do you understand the lone-worker check-in procedure and safe-cash-handling rules?", "required": True},
        {"q": "Have you been briefed on aggressive customer / armed-robbery response procedures?", "required": True},
        {"q": "Do you know the emergency evacuation plan and assembly point for this store?", "required": True},
        {"q": "Have you been shown manual handling techniques for stock / bulky goods?", "required": True},
        {"q": "Any medical conditions affecting your work?", "required": False},
    ],
}


# -------- TradeInduct: induction programs + invite codes --------
@api_router.get("/tradeinduct/programs")
async def list_induction_programs(current_user: User = Depends(get_current_user)):
    rows = await db.induction_programs.find({**owner_view(current_user), "deleted_at": None}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return rows


@api_router.get("/tradeinduct/default-questions")
async def get_default_induction_questions(current_user: User = Depends(get_current_user)):
    """Returns the default induction question bank for the user's industry.

    Used by the SafeInduct UI to prefill the question list when creating a new
    program, so a hospitality operator gets RSA + Food Safety Supervisor +
    allergen questions instead of the trades default (White Card + SWMS).
    """
    user_doc = await db.users.find_one(
        {"user_id": current_user.user_id}, {"_id": 0, "industry": 1}) or {}
    industry = (user_doc.get("industry") or "trades").lower()
    return {
        "industry": industry,
        "questions": INDUCTION_DEFAULT_QUESTIONS.get(industry, INDUCTION_DEFAULT_QUESTIONS["trades"]),
    }


@api_router.post("/tradeinduct/programs")
async def create_induction_program(body: dict, current_user: User = Depends(get_current_user)):
    from routes.inductions_v2 import builder_check, clean_program
    builder_check(current_user)
    pid = f"ip_{uuid.uuid4().hex[:10]}"
    code = body.get("code") or uuid.uuid4().hex[:6].upper()
    # ensure uniqueness across ALL programs
    while await db.induction_programs.find_one({"code": code}):
        code = uuid.uuid4().hex[:6].upper()
    # Default questions — pull from the user's industry bank if not supplied.
    user_doc = await db.users.find_one(
        {"user_id": current_user.user_id}, {"_id": 0, "industry": 1}) or {}
    user_industry = (user_doc.get("industry") or "trades").lower()
    default_qs = INDUCTION_DEFAULT_QUESTIONS.get(user_industry, INDUCTION_DEFAULT_QUESTIONS["trades"])
    doc = {
        "program_id": pid,
        "user_id": current_user.user_id,
        "code": code,
        "title": body.get("title") or "Site induction",
        "site": body.get("site", ""),
        "trade": body.get("trade", ""),
        "industry": user_industry,
        "questions": body.get("questions") or default_qs,
        **clean_program(body),
        "created_by_name": current_user.name,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    doc.setdefault("account_id", account_id_for(current_user))
    await db.induction_programs.insert_one({**doc})
    return doc


@api_router.delete("/tradeinduct/programs/{program_id}")
async def delete_induction_program(program_id: str, current_user: User = Depends(get_current_user)):
    from routes.inductions_v2 import builder_check
    builder_check(current_user)
    res = await db.induction_programs.update_one({"program_id": program_id, **owner_view(current_user)}, {"$set": {"deleted_at": datetime.now(timezone.utc).isoformat()}})
    return {"deleted": res.modified_count}


@api_router.get("/tradeinduct/programs/{program_id}/submissions")
async def list_submissions(program_id: str, current_user: User = Depends(get_current_user)):
    rows = await db.induction_submissions.find(
        {"user_id": current_user.user_id, "program_id": program_id}, {"_id": 0}
    ).sort("submitted_at", -1).to_list(500)
    return rows


# Public endpoint — worker completes induction via invite code (no auth)
@api_router.get("/tradeinduct/public/{code}")
async def public_induction_program(code: str):
    prog = await db.induction_programs.find_one({"code": code.upper()}, {"_id": 0})
    if not prog:
        raise HTTPException(404, "Unknown induction code")
    if prog.get("deleted_at"):
        raise HTTPException(404, "Unknown induction code")
    from routes.inductions_v2 import public_view
    v2 = bool(prog.get("sections") or prog.get("quiz"))
    return {"program_id": prog["program_id"], "title": prog["title"], "site": prog.get("site"),
            "trade": prog.get("trade"), "questions": prog.get("questions", []), "code": prog["code"], "v2": v2, **(public_view(prog) if v2 else {})}


@api_router.post("/tradeinduct/public/{code}/submit")
async def submit_induction(code: str, body: dict):
    prog = await db.induction_programs.find_one({"code": code.upper()}, {"_id": 0})
    if not prog:
        raise HTTPException(404, "Unknown induction code")
    if prog.get("deleted_at"):
        raise HTTPException(404, "Unknown induction code")
    sub_id = f"sub_{uuid.uuid4().hex[:10]}"
    graded = {}
    if prog.get("sections") or prog.get("quiz"):
        name = " ".join(str(body.get("worker_name") or "").split())
        email = str(body.get("worker_email") or "").strip().lower()
        if len(name) < 3 or "@" not in email:
            raise HTTPException(422, "Enter your full name and email")
        if " ".join(str(body.get("typed_name") or "").split()).lower() != name.lower():
            raise HTTPException(422, "Type your full name exactly as entered above")
        if not str(body.get("signature") or "").startswith("data:image"):
            raise HTTPException(422, "Draw your signature")
        if len([x for x in body.get("acks") or [] if x]) < len(prog.get("acknowledgements") or []):
            raise HTTPException(422, "Tick every acknowledgement")
        tries = await db.induction_submissions.count_documents({"program_id": prog["program_id"], "worker_email": email, "passed": False})
        if tries >= prog.get("max_attempts", 3):
            raise HTTPException(422, "No attempts left. Please see the site supervisor.")
        quiz = prog.get("quiz") or []
        ans = body.get("quiz_answers") or []
        right = sum(1 for i, q in enumerate(quiz) if i < len(ans) and ans[i] == q["answer"])
        score = round(100 * right / len(quiz)) if quiz else 100
        passed = score >= prog.get("pass_mark", 80)
        graded = {"score": score, "passed": passed, "visitor_type": str(body.get("visitor_type") or "visitor")[:40], "company": str(body.get("company") or "")[:120], "kiosk": True}
        body["worker_email"] = email
        if not passed:
            await db.induction_submissions.insert_one({"submission_id": sub_id, "program_id": prog["program_id"], "user_id": prog["user_id"], "account_id": prog.get("account_id"),
                                                       "worker_name": name, "worker_email": email, **graded, "submitted_at": datetime.now(timezone.utc).isoformat()})
            return {"passed": False, "score": score, "pass_mark": prog.get("pass_mark", 80), "attempts_left": prog.get("max_attempts", 3) - tries - 1,
                    "wrong": [i for i, q in enumerate(quiz) if not (i < len(ans) and ans[i] == q["answer"])]}
    doc = {
        **graded,
        "account_id": prog.get("account_id"),
        "submission_id": sub_id,
        "program_id": prog["program_id"],
        "user_id": prog["user_id"],
        "worker_name": body.get("worker_name", ""),
        "worker_email": body.get("worker_email", ""),
        "worker_phone": body.get("worker_phone", ""),
        "answers": body.get("answers", []),
        "signature": body.get("signature", ""),
        "submitted_at": datetime.now(timezone.utc).isoformat(),
        "certificate_id": f"cert_{uuid.uuid4().hex[:10]}",
    }
    await db.induction_submissions.insert_one({**doc})
    return {"passed": True, "score": doc.get("score"), "certificate_id": doc["certificate_id"], "submitted_at": doc["submitted_at"],
            "program_title": prog["title"], "worker_name": doc["worker_name"]}


# -------- SafeCheck (formerly TradeCheck): industry-aware credential bank --------
# Per-industry required credential types. Each entry maps `code` → human label
# + indicates whether it's mandatory or recommended for typical operators in
# that industry. Used by SafeCheck to validate listings + drive the credential
# checklist UI.
SAFECHECK_REQUIRED_CREDENTIALS = {
    "trades": [
        {"code": "white_card", "label": "White Card (General Construction Induction)", "required": True},
        {"code": "trade_licence", "label": "Trade licence (state-specific)", "required": True},
        {"code": "public_liability", "label": "Public liability insurance ≥ $20m", "required": True},
        {"code": "workers_comp", "label": "Workers compensation insurance", "required": True},
        {"code": "first_aid", "label": "First aid certificate (HLTAID011)", "required": False},
        {"code": "high_risk", "label": "High Risk Work Licence (where applicable)", "required": False},
    ],
    "hospitality": [
        {"code": "rsa", "label": "RSA: Responsible Service of Alcohol", "required": True},
        {"code": "food_safety_supervisor", "label": "Food Safety Supervisor certificate", "required": True},
        {"code": "food_handlers", "label": "Food Handlers certificate", "required": False},
        {"code": "rcg_rsg", "label": "RCG/RSG (where gaming applies)", "required": False},
        {"code": "public_liability", "label": "Public liability insurance ≥ $20m", "required": True},
        {"code": "workers_comp", "label": "Workers compensation insurance", "required": True},
        {"code": "first_aid", "label": "First aid certificate (HLTAID011)", "required": False},
    ],
    "transport": [
        {"code": "drivers_licence", "label": "Driver licence (HC / HR / MC as required)", "required": True},
        {"code": "fatigue_management", "label": "Basic / Advanced Fatigue Management training", "required": True},
        {"code": "dangerous_goods", "label": "Dangerous Goods (DG) licence (where applicable)", "required": False},
        {"code": "forklift", "label": "Forklift / High-Risk Work Licence", "required": False},
        {"code": "public_liability", "label": "Public liability insurance ≥ $20m", "required": True},
        {"code": "workers_comp", "label": "Workers compensation insurance", "required": True},
        {"code": "vehicle_rego", "label": "Vehicle registration current", "required": True},
        {"code": "vehicle_inspection", "label": "Heavy vehicle inspection certificate (where required)", "required": False},
    ],
    "healthcare": [
        {"code": "ahpra", "label": "AHPRA registration (current, unrestricted)", "required": True},
        {"code": "ndis_screen", "label": "NDIS Worker Screening Check", "required": True},
        {"code": "aged_care_screen", "label": "Aged Care Worker Screening", "required": False},
        {"code": "wwcc", "label": "Working With Children Check", "required": False},
        {"code": "first_aid_cpr", "label": "First Aid + CPR (HLTAID011 + HLTAID009)", "required": True},
        {"code": "manual_handling", "label": "Manual handling training (annual)", "required": True},
        {"code": "infection_control", "label": "Infection control / hand hygiene training", "required": True},
        {"code": "professional_indemnity", "label": "Professional indemnity insurance", "required": True},
    ],
    "retail": [
        {"code": "store_induction", "label": "Store-specific induction completed", "required": True},
        {"code": "rsa", "label": "RSA (where alcohol is sold)", "required": False},
        {"code": "first_aid", "label": "First aid certificate (HLTAID011)", "required": False},
        {"code": "wwcc", "label": "Working With Children Check (where applicable)", "required": False},
        {"code": "manual_handling", "label": "Manual handling training", "required": True},
        {"code": "lone_worker", "label": "Lone-worker procedure briefing", "required": True},
        {"code": "public_liability", "label": "Public liability insurance ≥ $20m", "required": True},
        {"code": "workers_comp", "label": "Workers compensation insurance", "required": True},
    ],
}


@api_router.get("/tradecheck/required-credentials")
async def get_required_credentials(industry: Optional[str] = None,
                                    current_user: User = Depends(get_current_user)):
    """Returns the credential checklist for the user's (or query) industry.

    The SafeCheck UI renders this list as a checkbox grid when an operator is
    creating their listing, they tick off each credential they hold and
    upload supporting evidence. Industries with non-overlapping credentials
    (e.g. AHPRA for healthcare vs RSA for hospitality) means a hospitality
    operator never sees White Card and a trades operator never sees AHPRA.
    """
    user_doc = await db.users.find_one(
        {"user_id": current_user.user_id}, {"_id": 0, "industry": 1}) or {}
    target = (industry or user_doc.get("industry") or "trades").lower()
    if target not in SAFECHECK_REQUIRED_CREDENTIALS:
        target = "trades"
    creds = SAFECHECK_REQUIRED_CREDENTIALS[target]
    return {
        "industry": target,
        "credentials": creds,
        "required_count": sum(1 for c in creds if c.get("required")),
        "total_count": len(creds),
    }


@api_router.post("/tradecheck/validate-listing")
async def validate_tradecheck_listing(body: dict,
                                       current_user: User = Depends(get_current_user)):
    """Validate a listing's credential set against the industry checklist.

    Body: `{industry?: str, credentials: [str|{code:str}, ...]}`. Returns
    `{ok, missing_required[], coverage_pct}`. Used by the SafeCheck listing
    form before allowing submission.
    """
    user_doc = await db.users.find_one(
        {"user_id": current_user.user_id}, {"_id": 0, "industry": 1}) or {}
    industry = (body.get("industry") or user_doc.get("industry") or "trades").lower()
    if industry not in SAFECHECK_REQUIRED_CREDENTIALS:
        industry = "trades"
    spec = SAFECHECK_REQUIRED_CREDENTIALS[industry]
    submitted_codes = set()
    for c in body.get("credentials") or []:
        if isinstance(c, str):
            submitted_codes.add(c.lower())
        elif isinstance(c, dict) and c.get("code"):
            submitted_codes.add(c["code"].lower())
    required = [c for c in spec if c.get("required")]
    missing = [c for c in required if c["code"] not in submitted_codes]
    held = [c for c in spec if c["code"] in submitted_codes]
    coverage = round((len(held) / len(spec)) * 100) if spec else 0
    return {
        "ok": len(missing) == 0,
        "industry": industry,
        "missing_required": missing,
        "held": held,
        "required_count": len(required),
        "coverage_pct": coverage,
    }


# -------- TradeCheck: verified contractor marketplace --------
@api_router.get("/tradecheck/stats")
async def tradecheck_stats():
    """Public social-proof stats, verified count, total trades."""
    total = await db.tradecheck_listings.count_documents({})
    verified = await db.tradecheck_listings.count_documents({"status": "verified"})
    trades = await db.tradecheck_listings.distinct("trade", {"status": "verified"})
    states = await db.tradecheck_listings.distinct("state", {"status": "verified"})
    return {
        "verified_count": verified,
        "total_count": total,
        "trade_count": len([t for t in trades if t]),
        "state_count": len([s for s in states if s]),
    }


@api_router.get("/tradecheck/listings")
async def list_tradecheck(trade: Optional[str] = None, state: Optional[str] = None):
    """Public listing, returns verified contractors."""
    q = {"status": "verified"}
    if trade: q["trade"] = trade
    if state: q["state"] = state
    rows = await db.tradecheck_listings.find(q, {"_id": 0, "user_id": 0}).sort("rating", -1).to_list(200)
    return rows


@api_router.post("/tradecheck/listings")
async def create_tradecheck(body: dict, current_user: User = Depends(get_current_user)):
    """Business owner creates their own listing."""
    existing = await db.tradecheck_listings.find_one({"user_id": current_user.user_id}, {"_id": 0})
    listing_id = existing.get("listing_id") if existing else f"tc_{uuid.uuid4().hex[:10]}"
    doc = {
        "listing_id": listing_id,
        "user_id": current_user.user_id,
        "business_name": body.get("business_name", ""),
        "trade": body.get("trade", ""),
        "state": body.get("state", ""),
        "abn": body.get("abn", ""),
        "years_trading": body.get("years_trading", 0),
        "team_size": body.get("team_size", 0),
        "licences": body.get("licences", []),
        "insurance": body.get("insurance", []),
        "certifications": body.get("certifications", []),
        "description": body.get("description", ""),
        "contact_email": body.get("contact_email", ""),
        "contact_phone": body.get("contact_phone", ""),
        "rating": body.get("rating", 0),
        "status": body.get("status", "pending"),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.tradecheck_listings.update_one(
        {"listing_id": listing_id}, {"$set": doc}, upsert=True
    )
    return doc


@api_router.get("/tradecheck/my")
async def get_my_tradecheck(current_user: User = Depends(get_current_user)):
    doc = await db.tradecheck_listings.find_one({"user_id": current_user.user_id}, {"_id": 0})
    return doc or {}


@api_router.post("/tradecheck/verify/{listing_id}")
async def verify_tradecheck(listing_id: str, current_user: User = Depends(get_current_user)):
    """Mark own listing as verified (simplified, real flow would require admin review)."""
    await db.tradecheck_listings.update_one(
        {"listing_id": listing_id, "user_id": current_user.user_id},
        {"$set": {"status": "verified", "verified_at": datetime.now(timezone.utc).isoformat()}}
    )
    return {"ok": True}


# -------- Academy LMS: courses, enrolments, certificates --------
_ACADEMY_COURSES = [
    {"course_id": "c_whs_fundamentals", "title": "WHS Fundamentals for Tradies", "duration_mins": 60, "modules": 6,
     "description": "Essential WHS duties, rights and responsibilities under the Australian WHS Act.",
     "topics": ["Duty of care", "Consultation", "Risk management", "Incident reporting", "First aid", "Recordkeeping"]},
    {"course_id": "c_working_heights", "title": "Working Safely at Heights", "duration_mins": 45, "modules": 5,
     "description": "Working above 2m, controls, equipment, rescue, and legal obligations.",
     "topics": ["Fall-prevention hierarchy", "Scaffold vs edge protection", "Harness inspection", "Rescue plans", "Recordkeeping"]},
    {"course_id": "c_electrical_safety", "title": "Electrical Safety Essentials", "duration_mins": 40, "modules": 4,
     "description": "Electrical hazards on trade sites, isolation, test-before-touch, and RCDs.",
     "topics": ["Isolation procedures", "Test and tag", "Portable appliance testing", "Emergency response"]},
    {"course_id": "c_manual_handling", "title": "Manual Handling & Musculoskeletal", "duration_mins": 30, "modules": 4,
     "description": "Reduce the #1 cause of worker injury in construction.",
     "topics": ["Risk assessment", "Lifting technique", "Team lifts", "Mechanical aids"]},
    {"course_id": "c_mental_health", "title": "Mental Health & Psychosocial", "duration_mins": 50, "modules": 5,
     "description": "Recognising and responding to psychosocial hazards, mandated since 2023.",
     "topics": ["Psychosocial hazards", "Workload & control", "Bullying prevention", "Talking to mates", "Support resources"]},
    {"course_id": "c_confined_space", "title": "Confined Space Entry", "duration_mins": 55, "modules": 5,
     "description": "Permit-to-work, gas testing, and rescue plans for confined spaces.",
     "topics": ["Permit system", "Atmospheric testing", "Stand-by person", "Rescue drill", "Recordkeeping"]},
    {"course_id": "c_incident_investigation", "title": "Incident Investigation", "duration_mins": 45, "modules": 4,
     "description": "Root-cause analysis and 5-Whys for real site incidents.",
     "topics": ["Sequence of events", "5-Whys", "Corrective actions", "Learnings and share-back"]},
    {"course_id": "c_sds_hazardous", "title": "Hazardous Substances & SDS", "duration_mins": 35, "modules": 4,
     "description": "Read an SDS in 60 seconds and manage chemical risks.",
     "topics": ["SDS structure", "Labelling (GHS)", "PPE selection", "Spill response"]},
]


@api_router.get("/academy/courses")
async def list_academy_courses(current_user: User = Depends(get_current_user)):
    return _ACADEMY_COURSES


@api_router.get("/academy/enrolments")
async def my_enrolments(current_user: User = Depends(get_current_user)):
    rows = await db.academy_enrolments.find({"user_id": current_user.user_id}, {"_id": 0}).to_list(200)
    return rows


@api_router.post("/academy/enrolments")
async def enrol_course(body: dict, current_user: User = Depends(get_current_user)):
    course_id = body.get("course_id")
    course = next((c for c in _ACADEMY_COURSES if c["course_id"] == course_id), None)
    if not course:
        raise HTTPException(404, "Unknown course")
    existing = await db.academy_enrolments.find_one({"user_id": current_user.user_id, "course_id": course_id}, {"_id": 0})
    if existing:
        return existing
    doc = {
        "enrolment_id": f"en_{uuid.uuid4().hex[:10]}",
        "user_id": current_user.user_id,
        "course_id": course_id,
        "course_title": course["title"],
        "modules_completed": 0,
        "modules_total": course["modules"],
        "progress_pct": 0,
        "status": "enrolled",
        "started_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None,
        "certificate_id": None,
    }
    await db.academy_enrolments.insert_one({**doc})
    return doc


@api_router.post("/academy/enrolments/{enrolment_id}/progress")
async def update_progress(enrolment_id: str, body: dict, current_user: User = Depends(get_current_user)):
    modules_completed = int(body.get("modules_completed", 0))
    doc = await db.academy_enrolments.find_one({"enrolment_id": enrolment_id, "user_id": current_user.user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Not found")
    total = doc.get("modules_total") or 1
    modules_completed = max(0, min(modules_completed, total))
    pct = round(modules_completed / total * 100)
    updates = {"modules_completed": modules_completed, "progress_pct": pct}
    if modules_completed >= total:
        updates["status"] = "completed"
        updates["completed_at"] = datetime.now(timezone.utc).isoformat()
        if not doc.get("certificate_id"):
            updates["certificate_id"] = f"cert_{uuid.uuid4().hex[:10]}"
    else:
        updates["status"] = "in_progress" if modules_completed > 0 else "enrolled"
    await db.academy_enrolments.update_one(
        {"enrolment_id": enrolment_id, "user_id": current_user.user_id},
        {"$set": updates}
    )
    doc.update(updates)
    return doc


# -------- Partner / Consultant white-label portal --------
@api_router.get("/partner/clients")
async def list_partner_clients(current_user: User = Depends(get_current_user)):
    rows = await db.partner_clients.find({"user_id": current_user.user_id}, {"_id": 0}).sort("added_at", -1).to_list(500)
    # enrich with quick compliance snapshot
    for r in rows:
        cid = r.get("client_id")
        r["docs_count"] = await db.documents.count_documents({"user_id": cid})
        r["incidents_open"] = await db.incidents.count_documents({"user_id": cid, "status": {"$nin": ["closed", "resolved"]}})
        r["licences_total"] = await db.licences.count_documents({"user_id": cid})
    return rows


@api_router.post("/partner/clients")
async def add_partner_client(body: dict, current_user: User = Depends(get_current_user)):
    cid = f"pc_{uuid.uuid4().hex[:10]}"
    doc = {
        "client_id": cid,
        "user_id": current_user.user_id,  # partner's user id
        "business_name": body.get("business_name", ""),
        "contact_name": body.get("contact_name", ""),
        "contact_email": body.get("contact_email", ""),
        "contact_phone": body.get("contact_phone", ""),
        "state": body.get("state", ""),
        "trade": body.get("trade", ""),
        "retainer_monthly": body.get("retainer_monthly", 0),
        "status": body.get("status", "active"),
        "notes": body.get("notes", ""),
        "added_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.partner_clients.insert_one({**doc})
    return doc


@api_router.patch("/partner/clients/{client_id}")
async def update_partner_client(client_id: str, body: dict, current_user: User = Depends(get_current_user)):
    updates = {k: v for k, v in body.items() if k not in ("_id", "user_id", "client_id", "added_at")}
    await db.partner_clients.update_one(
        {"client_id": client_id, "user_id": current_user.user_id}, {"$set": updates}
    )
    doc = await db.partner_clients.find_one(
        {"client_id": client_id, "user_id": current_user.user_id}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(404, "Not found")
    return doc


@api_router.delete("/partner/clients/{client_id}")
async def delete_partner_client(client_id: str, current_user: User = Depends(get_current_user)):
    res = await db.partner_clients.delete_one({"client_id": client_id, "user_id": current_user.user_id})
    return {"deleted": res.deleted_count}


@api_router.get("/partner/summary")
async def partner_summary(current_user: User = Depends(get_current_user)):
    clients = await db.partner_clients.find({"user_id": current_user.user_id}, {"_id": 0}).to_list(500)
    total = len(clients)
    active = sum(1 for c in clients if c.get("status") == "active")
    mrr = sum(c.get("retainer_monthly", 0) for c in clients if c.get("status") == "active")
    return {"total_clients": total, "active_clients": active, "monthly_recurring_revenue": mrr,
            "at_risk": sum(1 for c in clients if c.get("status") == "at_risk")}


# -------- Partner Portal · White-label Branding --------
# Each partner (user) owns one branding doc keyed by user_id. Logos/favicon are stored as
# base64 data URLs (simple, no filesystem/S3 dependency for MVP). DNS verify + test email
# are stubbed at MVP level — real DNS lookup + Resend send can be wired when infra is ready.

BRANDING_DEFAULTS = {
    "partner_name": "",
    "logo_primary": None,      # data URL (any background)
    "logo_dark": None,         # data URL, dark logo for light bg
    "logo_light": None,        # data URL, light logo for dark bg
    "favicon": None,
    "primary_colour": "#0A0A0A",
    "secondary_colour": "#FFCC00",
    "subdomain": "",           # e.g. "clients" -> clients.partnerbiz.com.au
    "custom_domain_status": "not_configured",  # not_configured | pending | active
    "welcome_message": "",
    "support_contact_name": "",
    "support_contact_email": "",
    "support_contact_phone": "",
    "show_powered_by": True,   # hide only on Level 2+
    "email_header_logo": None,
    "email_signature": "",
    "partnership_level": 1,    # Level 1 default; Level 2 unlocks custom domain + hide "Powered by"
    "updated_at": None,
}


@api_router.get("/partner/branding")
async def get_partner_branding(current_user: User = Depends(get_current_user)):
    doc = await db.partner_branding.find_one({"user_id": current_user.user_id}, {"_id": 0})
    # Always merge defaults on top so the frontend receives a complete shape
    # regardless of which keys were previously persisted.
    merged = {**BRANDING_DEFAULTS, "user_id": current_user.user_id}
    if doc:
        merged.update(doc)
    return merged


@api_router.put("/partner/branding")
async def update_partner_branding(body: dict, current_user: User = Depends(get_current_user)):
    # Whitelist allowed keys to prevent arbitrary writes.
    allowed = set(BRANDING_DEFAULTS.keys())
    clean = {k: v for k, v in body.items() if k in allowed}
    # Level 1 partners cannot hide "Powered by" or set custom domain status to active.
    current = await db.partner_branding.find_one({"user_id": current_user.user_id}) or {}
    level = current.get("partnership_level", 1)
    if level < 2:
        clean["show_powered_by"] = True
        clean.pop("custom_domain_status", None)
    clean["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.partner_branding.update_one(
        {"user_id": current_user.user_id},
        {"$set": {**clean, "user_id": current_user.user_id}},
        upsert=True,
    )
    saved = await db.partner_branding.find_one({"user_id": current_user.user_id}, {"_id": 0})
    return saved


@api_router.post("/partner/branding/verify-dns")
async def verify_partner_dns(body: dict, current_user: User = Depends(get_current_user)):
    """Stubbed DNS verification. In production this would dig the CNAME of
    {subdomain}.{partner_domain} and confirm it points to partners.safetradie.com.au.
    For MVP we mark the domain 'pending' immediately; an operator promotes to 'active'
    after manual SSL provisioning."""
    subdomain = (body.get("subdomain") or "").strip()
    if not subdomain:
        raise HTTPException(400, "subdomain required")
    await db.partner_branding.update_one(
        {"user_id": current_user.user_id},
        {"$set": {
            "subdomain": subdomain,
            "custom_domain_status": "pending",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )
    return {"status": "pending", "subdomain": subdomain, "target": "partners.safetradie.com.au",
            "message": "DNS verification pending. SSL will auto-provision within 24 hours of the CNAME resolving."}


@api_router.post("/partner/branding/test-email")
async def send_partner_test_email(current_user: User = Depends(get_current_user)):
    """Queues a sample licence-expiry alert email using the partner's branding to
    current_user.email. Actual delivery uses Resend if RESEND_API_KEY is set, otherwise
    logs to the partner_test_emails collection as a dry-run record."""
    doc = await db.partner_branding.find_one({"user_id": current_user.user_id}, {"_id": 0}) or {}
    partner_name = doc.get("partner_name") or "your consulting brand"
    signature = doc.get("email_signature") or f"{partner_name} · Managed on SafeTradie"
    record = {
        "user_id": current_user.user_id,
        "to": current_user.email,
        "subject": f"[{partner_name}] Sample: licence expiry alert for your client",
        "preview_line_1": f"G'day: this is a preview of how your clients will receive alerts under the {partner_name} brand.",
        "preview_line_2": "A worker credential is expiring in 14 days. Sample data, no action required.",
        "signature": signature,
        "sent_at": datetime.now(timezone.utc).isoformat(),
        "mode": "dry_run",
    }
    await db.partner_test_emails.insert_one({**record})
    record.pop("_id", None)
    return {"queued": True, **record}



# -------- Mobile Worker app — lightweight "my stuff" endpoints --------
@api_router.get("/worker/my-summary")
async def worker_summary(current_user: User = Depends(get_current_user)):
    uid = current_user.user_id
    now = datetime.now(timezone.utc)
    # "my" data: for a worker role, return assignments.
    # For owner previewing, return aggregate. Simple and pragmatic.
    my_licences = await db.licences.find({"user_id": uid, "worker_email": current_user.email}, {"_id": 0}).to_list(50)
    if not my_licences:
        # fallback to all licences (owner preview)
        my_licences = await db.licences.find({"user_id": uid}, {"_id": 0}).to_list(50)
    expiring = []
    for lic in my_licences:
        exp = lic.get("expiry_date")
        if exp:
            try:
                d = datetime.fromisoformat(exp).replace(tzinfo=timezone.utc)
                days = (d - now).days
                if days <= 60:
                    lic["days_to_expiry"] = days
                    expiring.append(lic)
            except Exception:
                pass
    toolbox = await db.safety_toolbox_talks.find(
        {"user_id": uid}, {"_id": 0}
    ).sort("scheduled_at", -1).to_list(10)
    swms = await db.documents.find({"user_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(10)
    enrolments = await db.academy_enrolments.find({"user_id": uid}, {"_id": 0}).to_list(20)
    return {
        "name": current_user.name,
        "role": current_user.role,
        "licences_total": len(my_licences),
        "licences_expiring_soon": expiring,
        "upcoming_toolbox": toolbox[:5],
        "recent_swms": swms[:5],
        "my_courses": enrolments,
    }


@api_router.post("/worker/checkin")
async def worker_checkin(body: dict, current_user: User = Depends(get_current_user)):
    # Idempotency for offline replay from the phone app
    from idempotency import idempotency_check, idempotency_store
    cached = await idempotency_check(
        db, current_user, body, endpoint="worker.checkin",
        record_collection="worker_checkins", id_field="checkin_id",
    )
    if cached is not None:
        return cached
    now = datetime.now(timezone.utc)
    # A check-in captured offline keeps the time it was captured on the phone
    captured = body.get("captured_at")
    try:
        ts = datetime.fromisoformat(str(captured).replace("Z", "+00:00")) if captured else now
        if ts.tzinfo is None or ts > now or ts < now - timedelta(days=7):
            ts = now
    except ValueError:
        ts = now
    doc = {
        "checkin_id": f"ci_{uuid.uuid4().hex[:10]}",
        "user_id": current_user.user_id,
        "worker_email": current_user.email,
        "worker_name": current_user.name,
        "site": body.get("site", ""),
        "notes": body.get("notes", ""),
        "timestamp": ts.isoformat(),
        "synced_at": now.isoformat(),
    }
    await db.worker_checkins.insert_one({**doc})
    doc.pop("_id", None)
    await idempotency_store(db, current_user, body, doc, endpoint="worker.checkin", id_field="checkin_id")
    return doc


@api_router.get("/worker/checkins")
async def worker_checkins(current_user: User = Depends(get_current_user)):
    rows = await db.worker_checkins.find(
        {"user_id": current_user.user_id}, {"_id": 0}
    ).sort("timestamp", -1).to_list(50)
    return rows


# ============================================================
# BILLING  (routes in routes/billing.py — factory-mounted below)
# ============================================================
from routes.billing import register_billing_routes  # noqa: E402
RESEND_API_KEY_ENV = os.environ.get("RESEND_API_KEY", "")
register_billing_routes(
    api_router,
    db=db,
    User=User,
    get_current_user=get_current_user,
    logger=logger,
    stripe_api_key=STRIPE_API_KEY,
    resend_api_key=RESEND_API_KEY_ENV,
    trial_length_days=TRIAL_LENGTH_DAYS,
    trial_reminder_day=TRIAL_REMINDER_DAY,
)


# ----------- PER-INDUSTRY SUBSCRIPTIONS + PERMISSIONS (Iter58) -----------
from routes.subscriptions import register_subscription_routes  # noqa: E402
register_subscription_routes(
    api_router,
    db=db,
    User=User,
    get_current_user=get_current_user,
    logger=logger,
    stripe_api_key=STRIPE_API_KEY,
)


# ============================================================
# OUTBOUND WEBHOOKS  (routes in routes/webhooks.py — factory-mounted below)
# ============================================================
WEBHOOK_EVENTS = {
    "incident.created", "incident.updated", "incident.closed",
    "licence.expiring", "licence.expired",
    "worker.added", "worker.removed",
    "document.generated",
    "workflow.completed",
    "induction.submitted",
    "subscription.activated",
}


async def _deliver_webhook(sub: dict, event: str, payload: dict) -> dict:
    """POSTs the event to sub.target_url. Never raises, records the attempt."""
    record = {
        "delivery_id": f"dl_{uuid.uuid4().hex[:10]}",
        "user_id": sub["user_id"],
        "subscription_id": sub["subscription_id"],
        "target_url": sub["target_url"],
        "event": event,
        "payload": payload,
        "delivered_at": datetime.now(timezone.utc).isoformat(),
        "status_code": None,
        "success": False,
        "error": None,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.post(sub["target_url"], json={
                "event": event,
                "delivered_at": record["delivered_at"],
                "subscription_id": sub["subscription_id"],
                "payload": payload,
            }, headers={"X-SafeBase-Secret": sub.get("secret", "")})
            record["status_code"] = r.status_code
            record["success"] = 200 <= r.status_code < 300
    except Exception as e:
        record["error"] = str(e)[:300]

    await db.webhook_deliveries.insert_one({**record})
    inc = {"delivery_count": 1} if record["success"] else {"failure_count": 1}
    await db.webhook_subscriptions.update_one(
        {"subscription_id": sub["subscription_id"]},
        {"$set": {"last_delivered_at": record["delivered_at"]}, "$inc": inc}
    )
    record.pop("_id", None)
    return record


from routes.webhooks import register_webhooks_routes  # noqa: E402
register_webhooks_routes(
    api_router,
    db=db,
    get_current_user=get_current_user,
    webhook_events=WEBHOOK_EVENTS,
    deliver_webhook=_deliver_webhook,
)


# ============================================================
# NATIVE AUTOMATIONS  (routes in routes/automations.py — factory-mounted below)
# ============================================================
from routes.automations import register_automations_routes  # noqa: E402
_automations_ctx = register_automations_routes(
    api_router,
    db=db,
    User=User,
    get_current_user=get_current_user,
    logger=logger,
    webhook_events=WEBHOOK_EVENTS,
)
run_automations_for_event = _automations_ctx["run_automations_for_event"]


# Resources hub + AI compliance assistant — public routes
from routes.resources import register_resources_routes  # noqa: E402
register_resources_routes(
    api_router,
    db=db,
    LlmChat=LlmChat,
    UserMessage=UserMessage,
    emergent_llm_key=EMERGENT_LLM_KEY,
    logger=logger,
)


async def trigger_webhook_event(user_id: str, event: str, payload: dict):
    """Fire-and-forget: deliver to all enabled webhook subscriptions AND run
    any matching native automations for the user. Never blocks the caller."""
    if event not in WEBHOOK_EVENTS:
        return
    try:
        subs = await db.webhook_subscriptions.find(
            {"user_id": user_id, "enabled": True}, {"_id": 0}
        ).to_list(50)
    except Exception:
        logger.exception("trigger_webhook_event: failed to load subs")
        subs = []
    for s in subs:
        if not s.get("events") or event in s["events"]:
            asyncio.create_task(_deliver_webhook(s, event, payload))
    asyncio.create_task(run_automations_for_event(user_id, event, payload))


# ----------- RISK REGISTER & LIBRARY MODULE -----------
# Mounted under /api via api_router below. AI helpers reuse the same Emergent
# LLM key + Claude Sonnet pattern as other modules.
from risk_module import register_library_routes  # noqa: E402
from incident_workflow import register_incident_workflow  # noqa: E402
from competency_module import register_competency_routes  # noqa: E402
from swms_module import register_swms_routes  # noqa: E402
from docs_module import register_docs_routes  # noqa: E402

_risk_router, _register_risk_ai, _HRCW_CATEGORIES = register_library_routes(db, get_current_user)
_register_risk_ai(LlmChat, UserMessage, EMERGENT_LLM_KEY)
api_router.include_router(_risk_router)

_inc_router, _register_inc_ai, _REGULATORS = register_incident_workflow(db, get_current_user)
_register_inc_ai(LlmChat, UserMessage, EMERGENT_LLM_KEY)
api_router.include_router(_inc_router)

_comp_router = register_competency_routes(db, get_current_user)
api_router.include_router(_comp_router)

_swms_router = register_swms_routes(db, get_current_user, LlmChat, UserMessage, EMERGENT_LLM_KEY, feature_gate=require_feature("swms_signoff"), author_gate=require_feature("swms_generator"))
api_router.include_router(_swms_router)

_docs_router = register_docs_routes(db, get_current_user, LlmChat, UserMessage, EMERGENT_LLM_KEY)
api_router.include_router(_docs_router)


# ----------- AI document generator (Part 2 of multi-industry brief) -----------
from ai_docs_module import register_ai_docs_routes  # noqa: E402
register_ai_docs_routes(
    api_router,
    db=db,
    get_current_user_dep=get_current_user,
    llm_chat_cls=LlmChat,
    user_message_cls=UserMessage,
    llm_key=EMERGENT_LLM_KEY,
    account_id_for_fn=account_id_for,
    stamp_account_fn=stamp_account,
    log_audit_fn=log_audit,
    logger=logger,
)

@api_router.post("/contact")
async def contact_message(body: dict):
    name, email, msg = (body.get("name") or "").strip(), (body.get("email") or "").strip(), (body.get("message") or "").strip()
    if not name or "@" not in email or len(msg) < 10:
        raise HTTPException(400, "Add your name, a valid email and a message of at least 10 characters.")
    doc = {"message_id": f"msg_{uuid.uuid4().hex[:10]}", "name": name[:120], "email": email[:200],
           "company": (body.get("company") or "")[:200], "phone": (body.get("phone") or "")[:40],
           "industry": body.get("industry") or None, "topic": body.get("topic") or "other",
           "message": msg[:5000], "status": "new", "created_at": datetime.now(timezone.utc).isoformat()}
    await db.contact_messages.insert_one({**doc})
    return {"message_id": doc["message_id"], "received": True}


@api_router.post("/pricing/quotes")
async def save_quote(body: dict):
    answers = body.get("answers") or {}
    doc = {"quote_id": f"q_{uuid.uuid4().hex[:10]}", "answers": {k: answers.get(k) for k in (
        "segment", "qty", "sites", "states", "subs", "accreditation", "regulator", "owner", "current", "trigger", "modules")},
        "tier": body.get("tier"), "monthly": body.get("monthly"),
        "created_at": datetime.now(timezone.utc).isoformat()}
    await db.pricing_quotes.insert_one({**doc})
    return {"quote_id": doc["quote_id"]}


from routes.record_history import register_record_history_routes, record_change  # noqa: E402
register_record_history_routes(api_router, db=db, get_current_user_dep=get_current_user, log_audit_fn=log_audit)
from routes.field_dictionary import register_field_dictionary_routes  # noqa: E402
register_field_dictionary_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.imports import register_import_routes  # noqa: E402
register_import_routes(api_router, db=db, get_current_user_dep=get_current_user)

# ----------- CAPABILITY REGISTRY (launch spec prompt 05) -----------
from routes.capabilities import register_capabilities_routes  # noqa: E402
from ai_docs_module import AI_DOC_REGISTRY  # noqa: E402
from permissions import _resolve_plan_tier  # noqa: E402
register_capabilities_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    ai_doc_registry=AI_DOC_REGISTRY, resolve_plan=_resolve_plan_tier,
)



# ----------- ADD-ON MARKETPLACE (Part 4) -----------
from addons_module import register_addons_routes  # noqa: E402
register_addons_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, log_audit_fn=log_audit,
)


# ----------- ACADEMY (Part 5) -----------
from academy_module import register_academy_routes  # noqa: E402
register_academy_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, log_audit_fn=log_audit,
)


# ----------- PEOPLE PICKER (cross-cutting) -----------
from routes.people_picker import register_people_picker_routes  # noqa: E402
register_people_picker_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for,
)


# ----------- CAPA REGISTER (Corrective & Preventive Actions) -----------
from routes.capa import register_capa_routes  # noqa: E402
register_capa_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, log_audit_fn=log_audit,
)


# ----------- "MENTIONED ME" INBOX -----------
from routes.inbox import register_inbox_routes  # noqa: E402
register_inbox_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for,
)


# ----------- HAZARD LIBRARY (industry-tagged) -----------
from routes.hazard_library import register_hazard_library_routes  # noqa: E402
register_hazard_library_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for,
)


# ----------- INDUSTRY-SPECIFIC MODULES (Iter 35) -----------
# Each of these is hard-blocked to a single industry via require_feature().
from routes.hospitality import register_hospitality_routes  # noqa: E402
register_hospitality_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    require_feature=require_feature, account_id_for_fn=account_id_for,
    stamp_account_fn=stamp_account, visibility_filter_fn=visibility_filter,
    log_audit_fn=log_audit, logger=logger,
)

from routes.transport import register_transport_routes  # noqa: E402
register_transport_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    require_feature=require_feature, account_id_for_fn=account_id_for,
    stamp_account_fn=stamp_account, visibility_filter_fn=visibility_filter,
    log_audit_fn=log_audit, logger=logger,
)

from routes.healthcare import register_healthcare_routes  # noqa: E402
register_healthcare_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    require_feature=require_feature, account_id_for_fn=account_id_for,
    stamp_account_fn=stamp_account, visibility_filter_fn=visibility_filter,
    log_audit_fn=log_audit, logger=logger,
)

from routes.retail import register_retail_routes  # noqa: E402
register_retail_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    require_feature=require_feature, account_id_for_fn=account_id_for,
    stamp_account_fn=stamp_account, visibility_filter_fn=visibility_filter,
    log_audit_fn=log_audit, logger=logger,
)


# ----------- INDUSTRY ALERT TILE INLINE ACTIONS (Iter57) -----------
from routes.inline_actions import register_inline_action_routes  # noqa: E402
register_inline_action_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, log_audit_fn=log_audit, logger=logger,
)


# ----------- COMPLIANCE INBOX (cross-industry aggregator) -----------
from routes.compliance_inbox import register_compliance_inbox_routes  # noqa: E402
register_compliance_inbox_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, logger=logger,
)


# ----------- INTEGRATION WEBHOOKS (IoT / EWD / AHPRA) -----------
from routes.integrations import register_integration_routes  # noqa: E402
register_integration_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, stamp_account_fn=stamp_account,
    log_audit_fn=log_audit, logger=logger,
)


@api_router.post("/demo/request")
async def submit_demo_request(body: dict):
    """Public endpoint, captures demo requests from /book-demo page.
    Public (no auth) because the form is pre-signup. Stored in
    `demo_requests` collection for sales follow-up.
    """
    import uuid as _uuid
    required = ("industry", "first_name", "email")
    for f in required:
        if not body.get(f):
            raise HTTPException(400, f"{f} is required")
    doc = {
        "request_id": f"DMO-{_uuid.uuid4().hex[:10]}",
        "industry": body.get("industry"),
        "first_name": body.get("first_name"),
        "last_name": body.get("last_name"),
        "business_name": body.get("business_name"),
        "email": body.get("email"),
        "phone": body.get("phone"),
        "role": body.get("role"),
        "staff_count": body.get("staff_count"),
        "locations": body.get("locations"),
        "current_approach": body.get("current_approach"),
        "challenge": body.get("challenge"),
        "best_time": body.get("best_time"),
        "status": "new",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.demo_requests.insert_one(doc)
    doc.pop("_id", None)
    return {"ok": True, "request_id": doc["request_id"]}


# ----------- ITER39 AUX: right-sizer / demo-requests admin / regulatory digest -----------
from routes.iter39_aux import register_iter39_routes  # noqa: E402
register_iter39_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, logger=logger,
)

# ----------- ITER68: Site / Location Register -----------
from routes.sites import register_sites_routes  # noqa: E402
register_sites_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, logger=logger,
)

# ----------- ITER69: Analytics & Reporting (Phase 1: KPI strip) -----------
from routes.analytics import register_analytics_routes  # noqa: E402
register_analytics_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, logger=logger,
)

# ----------- ITER73: Reports Phase 5 — saved views, schedules, history -----------
from routes.reports_phase5 import register_reports_phase5_routes  # noqa: E402
register_reports_phase5_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, logger=logger,
)

# ----------- ITER40: credential-driven scheduling block -----------
from routes.scheduling import register_scheduling_routes  # noqa: E402
_worker_blockers = register_scheduling_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, stamp_account_fn=stamp_account, logger=logger,
)

from routes.measures import register_measure_routes  # noqa: E402
register_measure_routes(api_router, db=db, get_current_user_dep=get_current_user, worker_blockers=_worker_blockers)
from routes.notifiable_triage import register_notifiable_triage_routes
register_notifiable_triage_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.notifiable_triage import register_control_failure_routes
register_control_failure_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.ask_safebase import register_ask_routes
register_ask_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.consultation import register_consultation_routes
register_consultation_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.hva_map import register_hva_routes
register_hva_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.evidence_maps import register_evidence_map_routes
register_evidence_map_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.assets import register_asset_routes
register_asset_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.assets import register_inspection_template_routes
register_inspection_template_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.compliance_automation import register_compliance_automation_routes
register_compliance_automation_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.whs_injury_permits import register_injury_permit_routes  # noqa: E402
_active_permit_for = register_injury_permit_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.whs_obs_health_meetings import register_obs_health_meeting_routes  # noqa: E402
register_obs_health_meeting_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.people_access import register_people_access_routes  # noqa: E402
register_people_access_routes(api_router, db=db, get_current_user_dep=get_current_user, worker_blockers=_worker_blockers, hash_password=hash_password, active_permit_for=_active_permit_for)
from routes.policy_groups import register_policy_group_routes  # noqa: E402
register_policy_group_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.autofill import register_autofill_routes  # noqa: E402
register_autofill_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.events_reports import register_events_reports_routes  # noqa: E402
register_events_reports_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.safe_delete import register_safe_delete_routes  # noqa: E402
register_safe_delete_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.governance_v1 import register_governance_v1_routes  # noqa: E402
from routes.overview import register_overview_routes  # noqa: E402
register_overview_routes(api_router, db=db, get_current_user_dep=get_current_user)
register_governance_v1_routes(api_router, db=db, get_current_user_dep=get_current_user)

# ----------- ITER41: regulator pipeline automation (SIRS / NDIS / NHVR) -----------
from routes.regulator_pipeline import register_regulator_pipeline_routes  # noqa: E402
register_regulator_pipeline_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, stamp_account_fn=stamp_account, logger=logger,
)

# ----------- ITER43: API keys (universal — every plan) -----------
from routes.api_keys import register_api_keys_routes  # noqa: E402
register_api_keys_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
    account_id_for_fn=account_id_for, stamp_account_fn=stamp_account, logger=logger,
)

# ─────── Concierge chatbot + Accessibility prefs (Iter50) ───────
from routes.concierge import register_concierge_routes  # noqa: E402
register_concierge_routes(
    api_router, db=db,
    get_optional_user_dep=lambda req: get_current_user(req, req.headers.get("authorization"), req.cookies.get("session_token")),
)

# ─────── Per-industry Dashboard Widgets (Iter54) ───────
from routes.dashboard_widgets import register_dashboard_widgets  # noqa: E402
register_dashboard_widgets(
    api_router, db=db, get_current_user_dep=get_current_user,
)

# ─────── Mobile push notifications (Iter57 / P1.4) ───────
from routes.push_notifications import register_push_routes  # noqa: E402
register_push_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
)

# ─────── Native OAuth integrations scaffolding (Iter57 / P1.2) ───────
from routes.native_oauth import register_native_oauth_routes  # noqa: E402
register_native_oauth_routes(
    api_router, db=db, get_current_user_dep=get_current_user,
)

# ─────── Internal Admin (Iter49) — completely separate from customer auth ───
from internal_admin import mount_internal_admin  # noqa: E402
from internal_admin.seed import seed_super_admin  # noqa: E402
_admin_deps = mount_internal_admin(api_router, db=db)

@app.on_event("startup")
async def _seed_internal_admin():
    try:
        await seed_super_admin(db)
    except Exception as exc:
        logger.warning("seed_super_admin failed: %s", exc)


@app.on_event("startup")
async def _ensure_security_indexes():
    import security
    await security.ensure_indexes(db)


@app.on_event("startup")
async def _ensure_idempotency_index():
    try:
        from idempotency import ensure_idempotency_index
        await ensure_idempotency_index(db)
    except Exception as exc:
        logger.warning("ensure_idempotency_index failed: %s", exc)



@api_router.get("/incident-workflow/meta/regulators")
async def list_regulators():
    """State regulator phone numbers used by the Triage 'Call Now' button."""
    return _REGULATORS


@api_router.get("/risks/meta/hrcw")
async def list_hrcw():
    """Return the 19 High Risk Construction Work categories for the Task form."""
    return {"categories": _HRCW_CATEGORIES}


# ----------- INCLUDE & MIDDLEWARE -----------

# Trial gate: block write methods when trial expired & no active subscription.
# Allow-listed paths stay open (auth, billing, read-only health). All GETs pass
# through unconditionally so users can still view + export their data.
_TRIAL_WRITE_METHODS = {"POST", "PATCH", "PUT", "DELETE"}
_TRIAL_ALLOWLIST_PREFIXES = (
    "/api/auth/",
    "/api/quotes",
    "/api/exports",
    "/api/trial/",
    "/api/mfa",
    "/api/me/mfa",
    "/api/people-access/suspend",
    "/api/billing/",
    "/api/webhook/stripe",
    "/api/stripe/",
    "/api/memberships/",  # revocations always work
    "/api/notifications",  # mark-read etc.
    "/api/public/",  # public sign flows (no auth, used by SMS sign links)
    "/api/accessibility/",  # a11y prefs must always work (Iter50)
    "/api/concierge/",  # support chatbot must always be reachable (Iter50)
    "/api/device-tokens/",  # push registration must work even for expired trials (re-engagement)
    "/api/push/",  # alias prefix if any client uses it
    "/api/pricing/",  # quote engine is read-only maths
    "/api/contact",
    "/api/subscriptions/",  # choosing a plan must work in view only
    "/api/data-export",  # full data export at any time
)


from audit_middleware import register_audit_middleware  # noqa: E402
register_audit_middleware(app, db=db, jwt_secret=JWT_SECRET, jwt_algo=JWT_ALGO)
from routes.trial_routes import register_trial_routes  # noqa: E402
register_trial_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.people_lifecycle import register_people_lifecycle_routes  # noqa: E402
register_people_lifecycle_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.worker_tools import register_worker_tools_routes  # noqa: E402
register_worker_tools_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.oversight import register_oversight_routes  # noqa: E402
register_oversight_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.site_ops import register_site_ops_routes  # noqa: E402
register_site_ops_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.project_packs import register_project_pack_routes  # noqa: E402
register_project_pack_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.swms_signoff import register_swms_signoff_routes  # noqa: E402
register_swms_signoff_routes(api_router, db=db, get_current_user_dep=get_current_user)
@api_router.get("/tradeinduct/kiosk-log")
async def kiosk_log(day: Optional[str] = None, current_user: User = Depends(get_current_user)):
    """Who completed a site QR induction on a day (AEST), newest first."""
    from routes.inductions_v2 import builder_check
    builder_check(current_user)
    d = day or (datetime.now(timezone.utc) + timedelta(hours=10)).date().isoformat()
    start = (datetime.fromisoformat(d) - timedelta(hours=10)).replace(tzinfo=timezone.utc)
    progs = {p["program_id"]: p for p in await db.induction_programs.find(owner_view(current_user), {"_id": 0, "program_id": 1, "title": 1, "site": 1}).to_list(500)}
    rows = await db.induction_submissions.find({"program_id": {"$in": list(progs)}, "submitted_at": {"$gte": start.isoformat(), "$lt": (start + timedelta(days=1)).isoformat()}},
                                               {"_id": 0, "signature": 0, "answers": 0, "quiz_answers": 0}).sort("submitted_at", -1).to_list(500)
    out = [{"submission_id": r.get("submission_id"), "name": r.get("worker_name"), "email": r.get("worker_email"), "company": r.get("company") or r.get("worker_company"),
            "visitor_type": r.get("visitor_type") or "worker", "program_title": progs[r["program_id"]].get("title"), "site": progs[r["program_id"]].get("site"),
            "at": r.get("submitted_at"), "certificate_id": r.get("certificate_id"), "passed": r.get("passed", True), "score": r.get("score")} for r in rows]
    return {"day": d, "completed": sum(1 for r in out if r["passed"]), "failed": sum(1 for r in out if not r["passed"]), "rows": out}


@api_router.post("/auth/refresh")
async def refresh_token(current_user: User = Depends(get_current_user)):
    """Sliding sign-in: each app open swaps in a fresh 30-day token."""
    return {"token": make_jwt(current_user.user_id)}


from routes.rulesets import register_ruleset_routes  # noqa: E402
register_ruleset_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.venue_register import register_venue_register_routes  # noqa: E402
register_venue_register_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.doc_catalogue import register_doc_catalogue_routes  # noqa: E402
register_doc_catalogue_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.inductions_v2 import register_induction_v2_routes  # noqa: E402
register_induction_v2_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.training_records import register_training_records_routes  # noqa: E402
register_training_records_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.handovers import register_handover_routes  # noqa: E402
register_handover_routes(api_router, db=db, get_current_user_dep=get_current_user)
from coverage import register_coverage_routes  # noqa: E402
register_coverage_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.stripe_billing import register_stripe_billing_routes  # noqa: E402
_sb_jobs = register_stripe_billing_routes(api_router, db=db, get_current_user_dep=get_current_user)
api_router.run_billing_jobs = _sb_jobs["run_all"]
from routes.catalogue_routes import register_catalogue_routes  # noqa: E402
register_catalogue_routes(api_router)
from routes.files_store import register_file_routes  # noqa: E402
register_file_routes(api_router, db=db, get_current_user_dep=get_current_user, jwt_secret=JWT_SECRET, jwt_algo=JWT_ALGO)
from routes.data_tools import register_data_tool_routes  # noqa: E402
register_data_tool_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.ops_tools import register_ops_routes  # noqa: E402
register_ops_routes(api_router, db=db, get_current_user_dep=get_current_user, admin_deps=_admin_deps, create_token=make_jwt)
from routes.mfa_security import register_mfa_security_routes  # noqa: E402
register_mfa_security_routes(api_router, db=db, get_current_user_dep=get_current_user, make_jwt=make_jwt, admin_deps=_admin_deps)
from super_access import register_super_routes  # noqa: E402
register_super_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.incident_reviewers import register_incident_reviewer_routes  # noqa: E402
register_incident_reviewer_routes(api_router, db=db, get_current_user_dep=get_current_user)
from routes.incident_v2 import register_incident_v2  # noqa: E402
register_incident_v2(api_router, db=db, get_current_user_dep=get_current_user)
from plan_gates import register_plan_gates  # noqa: E402
register_plan_gates(app, api_router, db=db, get_current_user_dep=get_current_user, jwt_secret=JWT_SECRET, jwt_algo=JWT_ALGO)
from confirm_middleware import register_confirm_middleware  # noqa: E402
register_confirm_middleware(app)


@app.middleware("http")
async def trial_gate(request, call_next):
    if request.method not in _TRIAL_WRITE_METHODS:
        return await call_next(request)
    path = request.url.path
    if not path.startswith("/api/"):
        return await call_next(request)
    if any(path.startswith(p) for p in _TRIAL_ALLOWLIST_PREFIXES):
        return await call_next(request)
    auth = request.headers.get("authorization", "")
    cookie_token = request.cookies.get("session_token")
    user_id = None
    if auth.lower().startswith("bearer "):
        token = auth.split(" ", 1)[1].strip()
        # Try session_token first
        sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
        if sess:
            user_id = sess.get("user_id")
        else:
            try:
                payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
                user_id = payload.get("user_id")
            except Exception:
                pass
    if not user_id and cookie_token:
        sess = await db.user_sessions.find_one({"session_token": cookie_token}, {"_id": 0})
        if sess:
            user_id = sess.get("user_id")
    if not user_id:
        return await call_next(request)  # let downstream return 401
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not user or user.get("is_super"):
        return await call_next(request)
    if user.get("account_id") and user["account_id"] != user_id:
        owner = await db.users.find_one({"user_id": user["account_id"]}, {"_id": 0})
        if owner:
            user = owner
    from entitlements import resolve_state
    st = resolve_state(user)
    if st["write_allowed"]:
        return await call_next(request)
    return JSONResponse(
        status_code=403,
        content={"detail": {"error": "TRIAL_EXPIRED" if st["state"] == "read_only" else "ACCESS_ENDED",
                            "message": ("Read only. A payment is overdue, so nothing can be changed until it is paid. You can still view and export your records."
                                        if st["reason"] == "payment_overdue" else "Read only. Your trial has ended, so nothing can be changed. You can still view and export your records."),
                            "fallback_reporting_route": user.get("fallback_reporting_route")},
                 "code": "view_only", "reason": st["reason"], "trial_ended_at": st["trial_ends_at"], "trial_expired": True},
    )


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-SB-Confirm", "X-SB-Undo"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
