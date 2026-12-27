"""Sign-in and sign-up protection: attempt limits, account lockout, leaked-password check,
throwaway-email block, bot trap, sign-in history and suspicious-activity alerts."""
import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import HTTPException, Request

LOCK_ATTEMPTS = 5
LOCK_MINUTES = 15
ALERT_IP_FAILS = 20  # failed sign-ins from one IP in 5 minutes
ALERT_EMAIL_FAILS = 50  # failed sign-ins against one email in 5 minutes

DISPOSABLE = {
    "mailinator.com", "yopmail.com", "10minutemail.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com", "grr.la", "tempmail.com",
    "temp-mail.org", "throwawaymail.com", "trashmail.com", "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "mintemail.com",
    "fakeinbox.com", "mailnesia.com", "mohmal.com", "emailondeck.com", "spamgourmet.com", "mailcatch.com", "tempinbox.com", "tempr.email",
    "discard.email", "moakt.com", "mytemp.email", "burnermail.io", "spambox.us", "trashmail.de", "yopmail.net", "yopmail.fr", "33mail.com",
    "inboxkitten.com", "tempmailo.com", "emailfake.com", "fakemail.net", "mail.tm", "mailpoof.com", "dropmail.me", "tmpmail.org", "tmail.ws",
    "1secmail.com", "1secmail.net", "harakirimail.com", "jetable.org", "mailinator.net", "spam4.me", "trbvm.com", "wegwerfmail.de", "tempail.com",
    "byom.de", "mailforspam.com", "mvrht.com", "anonbox.net", "anonymbox.com", "deadaddress.com", "einrot.com", "fakemailgenerator.com",
    "gustr.com", "incognitomail.org", "kasmail.com", "mailexpire.com", "mailmetrash.com", "mailnull.com", "meltmail.com", "mt2015.com",
    "nowmymail.com", "objectmail.com", "proxymail.eu", "rcpt.at", "spamfree24.org", "spaml.com", "teleworm.us", "tempemail.net", "thankyou2010.com",
    "trash-mail.com", "trashymail.com", "uggsrock.com", "wh4f.org", "zetmail.com", "emailtemporanea.net", "tempmail.net",
}


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")) or "unknown"


def _now():
    return datetime.now(timezone.utc)


async def ensure_indexes(db):
    await db.rate_events.create_index("at", expireAfterSeconds=24 * 3600)
    await db.rate_events.create_index([("bucket", 1), ("key", 1), ("at", 1)])
    await db.login_events.create_index([("user_id", 1), ("at", -1)])


async def hits(db, bucket: str, key: str, seconds: int) -> int:
    return await db.rate_events.count_documents({"bucket": bucket, "key": key, "at": {"$gte": _now() - timedelta(seconds=seconds)}})


async def record(db, bucket: str, key: str):
    await db.rate_events.insert_one({"bucket": bucket, "key": key, "at": _now()})


async def limit(db, bucket: str, key: str, max_hits: int, seconds: int):
    """Refuse with a friendly wait time once `max_hits` were recorded for this key in the window."""
    if await hits(db, bucket, key, seconds) < max_hits:
        return
    oldest = await db.rate_events.find({"bucket": bucket, "key": key, "at": {"$gte": _now() - timedelta(seconds=seconds)}}).sort("at", 1).limit(1).to_list(1)
    first = oldest[0]["at"].replace(tzinfo=timezone.utc) if oldest else _now()
    wait = max(1, int(((first + timedelta(seconds=seconds)) - _now()).total_seconds() // 60) + 1)
    raise HTTPException(429, f"Too many attempts. Please try again in {wait} minute{'s' if wait != 1 else ''}.")


async def sign_in_event(db, request: Request, kind: str, email: str, user_id=None, ok=True, reason=None):
    await db.login_events.insert_one({"event_id": f"le_{uuid.uuid4().hex[:12]}", "kind": kind, "email": email, "user_id": user_id, "ok": ok, "reason": reason,
                                      "ip": client_ip(request), "user_agent": (request.headers.get("user-agent") or "")[:300], "at": _now()})


async def alert(db, kind: str, detail: str, key: str):
    """One open alert per kind and key, shown in the internal admin console and the system log."""
    if await db.security_alerts.find_one({"kind": kind, "key": key, "resolved": False}):
        return
    await db.security_alerts.insert_one({"alert_id": f"sa_{uuid.uuid4().hex[:10]}", "kind": kind, "key": key, "detail": detail, "resolved": False, "created_at": _now().isoformat()})


async def check_login_allowed(db, request: Request, email: str, user_doc):
    ip = client_ip(request)
    await limit(db, "login_fail_ip", ip, 5, 5 * 60)
    await limit(db, "login_fail_email", email, 10, 3600)
    if user_doc and user_doc.get("suspended"):
        raise HTTPException(403, "This account has been suspended. Please contact support.")
    until = (user_doc or {}).get("locked_until")
    if until and until > _now().isoformat():
        mins = max(1, int((datetime.fromisoformat(until) - _now()).total_seconds() // 60) + 1)
        raise HTTPException(429, f"Too many failed sign-ins. This account is locked for {mins} more minute{'s' if mins != 1 else ''}.")


async def login_failed(db, request: Request, email: str, user_doc):
    ip = client_ip(request)
    await record(db, "login_fail_ip", ip)
    await record(db, "login_fail_email", email)
    await sign_in_event(db, request, "password", email, (user_doc or {}).get("user_id"), ok=False, reason="bad_credentials")
    if user_doc:
        fails = int(user_doc.get("failed_logins") or 0) + 1
        upd = {"failed_logins": fails}
        if fails >= LOCK_ATTEMPTS:
            upd.update({"failed_logins": 0, "locked_until": (_now() + timedelta(minutes=LOCK_MINUTES)).isoformat()})
            await alert(db, "account_locked", f"{email} was locked for {LOCK_MINUTES} minutes after {LOCK_ATTEMPTS} failed sign-ins", email)
        await db.users.update_one({"user_id": user_doc["user_id"]}, {"$set": upd})
    if await hits(db, "login_fail_ip", ip, 300) > ALERT_IP_FAILS:
        await alert(db, "failed_logins_ip", f"More than {ALERT_IP_FAILS} failed sign-ins from {ip} in 5 minutes", ip)
    if await hits(db, "login_fail_email", email, 300) > ALERT_EMAIL_FAILS:
        await alert(db, "failed_logins_email", f"More than {ALERT_EMAIL_FAILS} failed sign-ins against {email} in 5 minutes", email)


async def login_succeeded(db, request: Request, user_doc):
    await db.users.update_one({"user_id": user_doc["user_id"]}, {"$set": {"failed_logins": 0, "locked_until": None, "last_login_at": _now().isoformat(), "last_login_ip": client_ip(request)}})
    await sign_in_event(db, request, "password", user_doc["email"], user_doc["user_id"])


async def leaked_password(pw: str) -> bool:
    """Have I Been Pwned range check: only the first 5 characters of the SHA-1 hash leave the server. Fails open if the service is down."""
    h = hashlib.sha1(pw.encode("utf-8")).hexdigest().upper()
    try:
        async with httpx.AsyncClient(timeout=4) as c:
            r = await c.get(f"https://api.pwnedpasswords.com/range/{h[:5]}", headers={"Add-Padding": "true"})
        if r.status_code != 200:
            return False
        return any(line.split(":")[0] == h[5:] and int(line.split(":")[1] or 0) > 0 for line in r.text.splitlines())
    except (httpx.HTTPError, ValueError, IndexError):
        return False


async def check_new_password(pw: str):
    if await leaked_password(pw):
        raise HTTPException(400, "This password has appeared in a known data breach. Please choose a different password.")


async def check_signup(db, request: Request, email: str, trap: str | None):
    if trap:
        raise HTTPException(400, "Sign-up could not be completed. Please try again.")
    await limit(db, "signup_ip", client_ip(request), 10, 15 * 60)
    await limit(db, "signup_email", email, 10, 3600)
    await record(db, "signup_ip", client_ip(request))
    await record(db, "signup_email", email)
    if email.split("@")[-1].lower() in DISPOSABLE:
        raise HTTPException(400, "Please use a permanent email address. Temporary email services are not accepted.")


SECURITY_HEADERS = {
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "accelerometer=(), gyroscope=(), magnetometer=(), usb=(), payment=(), interest-cohort=()",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
}


def add_security_headers(app):
    @app.middleware("http")
    async def _headers(request, call_next):
        resp = await call_next(request)
        for k, v in SECURITY_HEADERS.items():
            # PDFs and files opened in the browser still need their own content policy
            if k == "Content-Security-Policy" and not (resp.headers.get("content-type") or "").startswith("application/json"):
                continue
            resp.headers.setdefault(k, v)
        return resp
