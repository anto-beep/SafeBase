# Iter74 helper: list backend-required body fields per POST endpoint from OpenAPI (required-fields audit)
import os, requests
B = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
spec = requests.get(os.environ.get("OPENAPI_URL", f"{B}/api/openapi.json")).json()
comps = spec.get("components", {}).get("schemas", {})
keep = ("workers", "sites", "risk", "licence", "credential", "capa", "actions", "permit", "inspection", "toolbox", "swms", "plant", "substance", "support", "public", "food", "temperature", "cor", "fatigue", "sirs", "care", "store", "lone", "incident", "observ", "contractor", "visitor", "meeting", "event", "injury")
for path, ops in sorted(spec.get("paths", {}).items()):
    op = ops.get("post")
    if not op or not any(k in path for k in keep) or "{" in path.split("/")[-1]:
        continue
    sch = (op.get("requestBody") or {}).get("content", {}).get("application/json", {}).get("schema", {})
    ref = sch.get("$ref", "").split("/")[-1]
    req = comps.get(ref, {}).get("required") if ref else None
    print(path, "->", ref or sch.get("type", "?"), req)
