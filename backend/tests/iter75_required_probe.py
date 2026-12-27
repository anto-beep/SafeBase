# Iter75: required-field audit probe (empty-body POST per industry endpoint). Deletes anything it accidentally creates by returned id.
import os, requests
from pymongo import MongoClient
API = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
GROUPS = {
    "hospitality": ["/hospitality/allergens", "/hospitality/cleaning-tasks", "/hospitality/fss-register", "/hospitality/haccp-ccp", "/hospitality/liquor-certs", "/hospitality/suppliers", "/hospitality/temperature-logs"],
    "healthcare": ["/healthcare/acqsc-evidence", "/healthcare/ahpra-register", "/healthcare/care-minutes", "/healthcare/ndis-reportable", "/healthcare/sirs-incidents", "/healthcare/worker-screening"],
    "transport": ["/transport/cor-due-diligence", "/transport/fatigue-logs", "/transport/fitness-for-duty", "/transport/load-restraint", "/transport/mass-declarations", "/transport/nhvr-occurrences", "/transport/pretrip-inspections", "/transport/vehicles"],
    "retail": ["/retail/customer-incidents", "/retail/quick-induct"],
    "trades": ["/permits", "/contractors", "/support/tickets"],
}
t = requests.post(f"{API}/auth/login", json={"email": "safebaseadmin@test.com", "password": "SafeBaseAdmin#2026"}).json()["token"]
h = {"Authorization": f"Bearer {t}"}
orig = requests.get(f"{API}/auth/me", headers=h).json().get("industry")
created = []
for ind, eps in GROUPS.items():
    requests.patch(f"{API}/auth/me/industry", json={"industry": ind}, headers=h)
    for ep in eps:
        r = requests.post(f"{API}{ep}", json={}, headers=h)
        body = r.text[:140].replace("\n", " ")
        print(f"{ind:12} {ep:34} {r.status_code} {body}")
        if r.status_code < 300:
            try:
                d = r.json()
                ids = [(k, v) for k, v in d.items() if isinstance(v, str) and k.endswith("id") and k not in ("user_id", "account_id", "site_id")]
                created.append((ep, ids))
            except Exception:
                created.append((ep, []))
requests.patch(f"{API}/auth/me/industry", json={"industry": orig}, headers=h)
# cleanup accidental creations
for ep, ids in created:
    for k, v in ids:
        for c in db.list_collection_names():
            res = db[c].delete_one({k: v})
            if res.deleted_count:
                print("cleaned", ep, c, k, v)
                break
print("CREATED_WITH_EMPTY_BODY:", [e for e, _ in created])
