# Iter64: creates TEST_ records used by the UI retest (permit requested by owner, credential to reject, site with location)
import json, uuid, requests
from datetime import datetime, timedelta, timezone
BASE = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0].rstrip("/") + "/api"
tok = requests.post(f"{BASE}/auth/login", json={"email": "owner@safetradie.demo", "password": "Demo@1234"}).json()["token"]
H = {"Authorization": f"Bearer {tok}"}
sfx = uuid.uuid4().hex[:5]
site = requests.post(f"{BASE}/sites", headers=H, json={"name": f"TEST_UISite_{sfx}", "address": "9 Test Rd, Parramatta", "state": "NSW"}).json()
w = requests.post(f"{BASE}/workers", headers=H, json={"name": f"TEST_UIWorker_{sfx}", "role": "Labourer"}).json()
lic = requests.post(f"{BASE}/licences", headers=H, json={"worker_id": w["worker_id"], "licence_type": f"TEST_UI White Card {sfx}", "licence_number": "T64", "expiry_date": "2030-01-01"}).json()
now = datetime.now(timezone.utc)
p = requests.post(f"{BASE}/permits", headers=H, json={"permit_type": "custom", "title": f"TEST_UIPermit_{sfx}", "site_id": site["site_id"], "start": now.isoformat(), "end": (now + timedelta(hours=8)).isoformat()}).json()
t = requests.post(f"{BASE}/permits/{p['permit_id']}/transition", headers=H, json={"to": "requested"})
print(json.dumps({"site_id": site["site_id"], "site_name": site["name"], "site": site, "worker_id": w["worker_id"], "licence_id": lic["licence_id"], "permit_id": p["permit_id"], "req": t.status_code}))
