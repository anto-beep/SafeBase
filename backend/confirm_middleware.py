"""Adds a plain-English confirmation to every successful add, edit or delete, read by the app to show a toast."""
import re

from audit_middleware import ID_RE

SKIP = re.compile(
    r"^/api/(auth|public|chat|concierge|cron|webhook|stripe|analytics|track|psy-reminders|notifications/(read|seen)|push|history|contact|enterprise/demo-request"
    r"|account/signup-profile|onboarding|accessibility|alerts/escalate|events-suggestions)"
    r"|/(login|logout|refresh|search|preview|calculate|estimate|quote|quotes|generate|suggest|ai|ai-[a-z-]+|autofill|parse|analy[sz]e|validate|check|export|print|pdf|read|seen|track|ping|heartbeat|draft|chat|test|test-[a-z-]+|retry|ack|dismiss|escalate|transition)(/|$)"
)
NOUNS = {"capa": "Corrective action", "ncr": "Non conformance", "swms": "SWMS", "jsa": "JSA", "sds": "Safety data sheet", "ppe": "PPE record",
         "incident-workflow": "Incident", "injury-cases": "Injury case", "people": "Person", "gov": "Record", "reg": "Record",
         "licences": "Licence", "settings": "Settings", "preferences": "Preferences", "quality-ncrs": "Non conformance", "env-aspects": "Environmental aspect", "env-waste": "Waste record", "psy-controls": "Psychosocial control", "psy-consultations": "Consultation", "enterprise-risks": "Enterprise risk", "policies": "Policy", "activities": "Activity", "categories": "Category", "entries": "Entry"}
VERBS = {"approve": "approved", "reject": "rejected", "archive": "archived", "restore": "restored", "submit": "submitted", "sign": "signed",
         "acknowledge": "acknowledged", "assign": "assigned", "close": "closed", "upload": "uploaded", "invite": "invited", "complete": "completed",
         "verify": "verified", "delete": "deleted", "undo": "restored", "promote": "promoted", "remind": "reminder sent", "activate": "activated",
         "deactivate": "deactivated", "pause": "paused", "resume": "resumed", "end": "ended", "conduct": "recorded", "status": "status updated", "bulk": "added", "advance": "moved to the next stage", "remove": "removed", "revoke": "revoked", "cancel": "cancelled", "send": "sent",
         "reopen": "reopened", "publish": "published", "duplicate": "duplicated", "import": "imported", "reorder": "reordered"}
ARCHIVES = {"sites"}
ACRONYMS = {"rtw", "swms", "jsa", "sds", "ppe", "ndis", "sirs", "capa", "ncr", "hva", "cor", "whs", "api", "sso", "qr"}
DEFAULT = {"POST": "added", "PUT": "updated", "PATCH": "updated", "DELETE": "deleted"}


def _noun(seg):
    if seg in NOUNS:
        return NOUNS[seg]
    w = seg.replace("-", " ").replace("_", " ")
    if w.endswith("ies"):
        w = w[:-3] + "y"
    elif w.endswith("s") and not w.endswith(("ss", "us")):
        w = w[:-1]
    words = [x.upper() if x in ACRONYMS else x for x in w.split()]
    w = " ".join(words)
    return w[:1].upper() + w[1:]


def confirmation(method, path):
    if method not in DEFAULT or SKIP.search(path):
        return None
    m = re.match(r"^/api/records/([a-z_]+)/[^/]+/(delete|undo)$", path)
    if m:
        noun = m.group(1).replace("_", " ").capitalize()
        if m.group(2) == "undo":
            return f"{noun} restored"
        return f"{noun} {'archived' if m.group(1) in ('site', 'worker', 'incident') else 'deleted'}"
    segs = [s for s in path[len("/api/"):].split("/") if s]
    if not segs:
        return None
    words = [s for s in segs if not ID_RE.match(s) and not s.isdigit()]
    has_id = len(words) < len(segs)
    if not words:
        return None
    last = words[-1]
    verb = VERBS.get(last) or VERBS.get(last.rstrip("s"))
    nouns = [w for w in words if w not in VERBS and w not in ("gov", "reg", "records")]
    if verb:
        return f"{_noun(nouns[-1] if nouns else words[0])} {verb}"
    if method == "POST" and has_id and len(words) > 1:
        # Action on an existing record: name the record, not the action word.
        return f"{_noun(words[-2])} updated"
    if method == "DELETE" and words[-1] in ARCHIVES:
        return f"{_noun(words[-1])} archived"
    return f"{_noun(words[-1])} {DEFAULT[method]}"


UNDO = [(re.compile(r"^/api/(records/[a-z_]+/[^/]+)/delete$"), "POST", "/{0}/undo"),
        (re.compile(r"^/api/(custom-dash/[^/]+)$"), "DELETE", "/{0}/restore"),
        (re.compile(r"^/api/(files/[^/]+)$"), "DELETE", "/{0}/restore"),
        (re.compile(r"^/api/(workers/[^/]+)$"), "DELETE", "/{0}/restore"),
        (re.compile(r"^/api/sites/([^/]+)$"), "DELETE", "/records/site/{0}/undo")]


def undo_path(method, path):
    for rx, m, tpl in UNDO:
        hit = rx.match(path)
        if hit and method == m:
            return tpl.format(hit.group(1))
    return None


def register_confirm_middleware(app):
    @app.middleware("http")
    async def confirm_mw(request, call_next):
        response = await call_next(request)
        if 200 <= response.status_code < 300:
            msg = confirmation(request.method, request.url.path)
            if msg:
                response.headers["X-SB-Confirm"] = msg
                undo = undo_path(request.method, request.url.path)
                if undo:
                    response.headers["X-SB-Undo"] = undo
        return response
