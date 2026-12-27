"""Record history for every record: who changed what, and when, captured for each successful write."""
import json
import re
import uuid
from datetime import datetime, timezone

import jwt
from starlette.responses import Response

from data_isolation import account_id_for

ID_RE = re.compile(r"^(?:[a-z]+_[0-9a-zA-Z]{6,}|[A-Z]{2,6}-\d{2,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$")
SKIP_PREFIX = ("/api/auth", "/api/history", "/api/public", "/api/webhook", "/api/stripe", "/api/billing", "/api/contact", "/api/pricing",
               "/api/notifications", "/api/push", "/api/chat", "/api/concierge", "/api/cron", "/api/analytics/track", "/api/psy-reminders")
SECRET_KEYS = re.compile(r"password|token|secret|signature|api_key", re.I)
# These already write a detailed before/after entry themselves.
EXPLICIT = re.compile(r"^/api/(workers|licences|incidents)/[^/]+$")
ACTIONS = {"POST": "created", "PUT": "edited", "PATCH": "edited", "DELETE": "deleted"}


def _flat(v):
    if v is None or isinstance(v, (str, int, float, bool)):
        return v if not isinstance(v, str) else v[:300]
    if isinstance(v, list) and all(isinstance(x, (str, int, float)) for x in v):
        return ", ".join(str(x) for x in v)[:300]
    return f"{len(v)} items" if isinstance(v, (list, dict)) else str(v)[:300]


def _first_id(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if (k.endswith("_id") or k == "id") and isinstance(v, str) and ID_RE.match(v) and k not in ("user_id", "account_id", "owner_id"):
                return k, v
    return None, None


def register_audit_middleware(app, *, db, jwt_secret, jwt_algo):
    async def _user(request):
        auth = request.headers.get("authorization", "")
        token = auth.split(" ", 1)[1].strip() if auth.lower().startswith("bearer ") else request.cookies.get("session_token")
        if not token:
            return None
        sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0, "user_id": 1})
        uid = sess.get("user_id") if sess else None
        if not uid:
            try:
                uid = jwt.decode(token, jwt_secret, algorithms=[jwt_algo]).get("user_id")
            except Exception:
                return None
        return await db.users.find_one({"user_id": uid}, {"_id": 0, "password_hash": 0})

    ROUTES = {"capa": [("capa_items", "capa_id")], "injury-cases": [("injury_cases", "case_id")], "risks": [("risks", "risk_id")],
              "incident-workflow": [("incident_workflow", "incident_id")], "permits": [("permits", "permit_id")]}
    GOV = {"enterprise-risks": "enterprise_risks", "env-aspects": "env_aspects", "env-conditions": "env_conditions", "env-waste": "env_waste",
           "quality-ncrs": "quality_ncrs", "psy-consultations": "psy_consultations", "psy-controls": "psy_controls"}

    async def _before(segment, rid, segs=()):
        if segment == "gov" and len(segs) > 2 and segs[1] == "reg" and segs[2] in GOV:
            return await db[GOV[segs[2]]].find_one({"id": rid}, {"_id": 0})
        for coll, key in ROUTES.get(segment, []):
            doc = await db[coll].find_one({key: rid}, {"_id": 0})
            if doc:
                return doc
        names = [segment, segment.replace("-", "_")]
        keys = [f"{segment.rstrip('s').replace('-', '_')}_id", "id", f"{rid.split('_')[0]}_id"]
        for n in names:
            for k in keys:
                try:
                    doc = await db[n].find_one({k: rid}, {"_id": 0})
                except Exception:
                    doc = None
                if doc:
                    return doc
        return None

    @app.middleware("http")
    async def record_history_mw(request, call_next):
        path = request.url.path
        if request.method not in ACTIONS or not path.startswith("/api/") or path.startswith(SKIP_PREFIX) or EXPLICIT.match(path):
            return await call_next(request)
        raw = await request.body()
        try:
            body = json.loads(raw) if raw else {}
        except Exception:
            body = {}
        segs = [s for s in path[5:].split("/") if s]
        rid = next((s for s in reversed(segs) if ID_RE.match(s)), None)
        before = await _before(segs[0], rid, segs) if rid and segs else None
        response = await call_next(request)
        if response.status_code >= 400:
            return response
        resp_body = b""
        async for chunk in response.body_iterator:
            resp_body += chunk
        new_resp = Response(content=resp_body, status_code=response.status_code, headers=dict(response.headers), media_type=response.media_type)
        try:
            user = await _user(request)
            if not user:
                return new_resp
            action = ACTIONS[request.method]
            if not rid:
                try:
                    _, rid = _first_id(json.loads(resp_body or b"{}"))
                except Exception:
                    rid = None
            if not rid:
                return new_resp
            tail = segs[-1] if segs and not ID_RE.match(segs[-1]) and rid in segs else None
            if tail and request.method == "POST":
                action = tail.replace("-", " ").replace("_", " ")
            changes = {}
            if isinstance(body, dict):
                flat_body = {}
                for k, v in body.items():
                    if isinstance(v, dict) and v and all(not isinstance(x, (dict, list)) for x in v.values()):
                        for k2, v2 in v.items():
                            flat_body[f"{k}.{k2}"] = v2
                    else:
                        flat_body[k] = v
                for k, v in flat_body.items():
                    if SECRET_KEYS.search(k) or k.startswith("_"):
                        continue
                    src = before or {}
                    if "." in k:
                        p1, p2 = k.split(".", 1)
                        src = (src.get(p1) or {}) if isinstance(src.get(p1), dict) else {}
                        old = _flat(src.get(p2)) if before else None
                    else:
                        old = _flat(src.get(k)) if before else None
                    new = _flat(v)
                    if before is None or (old or "") != (new or ""):
                        changes[k] = [old, new]
            if before is not None and not changes and body and (request.method in ("PUT", "PATCH") or rid in segs):
                return new_resp
            await db.record_history.insert_one({
                "history_id": f"hist_{uuid.uuid4().hex[:12]}", "record_type": segs[0] if segs else "record", "record_id": rid,
                "account_id": user.get("account_id") or user.get("user_id"), "actor_id": user["user_id"], "actor_name": user.get("name") or user.get("email"),
                "action": action, "changes": changes, "at": datetime.now(timezone.utc).isoformat(), "undone": False, "source": "auto"})
        except Exception:
            pass
        return new_resp


__all__ = ["register_audit_middleware", "account_id_for"]
