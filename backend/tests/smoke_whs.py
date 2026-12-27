import json, requests
from datetime import datetime, timedelta, timezone
API = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0] + "/api"
def login(e):
    r = requests.post(f"{API}/auth/login", json={"email": e, "password": "Demo@1234"}); r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['token']}"}
O = login("owner@safetradie.demo"); W = login("worker@safetradie.demo")
def p(label, r):
    try: body = r.json()
    except Exception: body = r.text[:200]
    print(label, r.status_code, json.dumps(body)[:230]); return body
sid = requests.post(f"{API}/sites", headers=O, json={"name": "WHS Site", "state": "NSW"}).json()["site_id"]
wid = requests.post(f"{API}/workers", headers=O, json={"name": "Inj Worker", "role": "Labourer"}).json()["worker_id"]
c = p("case", requests.post(f"{API}/injury-cases", headers=O, json={"worker_id": wid, "injury_date": "2026-11-20", "mechanism": "Fall", "diagnosis": "SECRET_DX", "jurisdiction": "NSW"}))
cid = c["case_id"]; today = datetime.now(timezone.utc).date()
p("cert", requests.post(f"{API}/injury-cases/{cid}/certificates", headers=O, json={"practitioner": "Dr A", "issue_date": str(today), "period_from": str(today), "period_to": str(today + timedelta(days=5)), "capacity": "partial", "restrictions": {"no_heights": True, "max_lift_kg": 10}}))
p("assign heights", requests.post(f"{API}/sites/{sid}/assign", headers=O, json={"worker_id": wid, "task_types": ["work_at_heights"]}))
p("plan bad", requests.post(f"{API}/injury-cases/{cid}/rtw-plans", headers=O, json={"duties": [{"duty": "Ladder work", "tags": ["work_at_heights"]}]}))
p("plan ok", requests.post(f"{API}/injury-cases/{cid}/rtw-plans", headers=O, json={"duties": [{"duty": "Admin", "tags": []}], "hours_by_week": [20]}))
p("estimate", requests.post(f"{API}/injury-cases/{cid}/estimate", headers=O, json={"pre_injury_weekly_earnings": 1500, "weeks_off": 20, "medical_costs": 2000}))
p("worker view", requests.get(f"{API}/injury-cases/{cid}", headers=W))
p("del case", requests.get(f"{API}/records/injury_case/{cid}/delete-check", headers=O))
now = datetime.now(timezone.utc)
pm = p("permit", requests.post(f"{API}/permits", headers=O, json={"permit_type": "heights", "title": "Roof edge", "site_id": sid, "start": now.isoformat(), "end": (now + timedelta(hours=8)).isoformat()}))
pid = pm["permit_id"]
p("req", requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "requested"}))
p("approve self", requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "approved"}))
p("skip", requests.post(f"{API}/permits/{pid}/transition", headers=O, json={"to": "closed"}))
ex = p("permit2", requests.post(f"{API}/permits", headers=O, json={"permit_type": "custom", "title": "Expiring", "site_id": sid, "start": (now - timedelta(hours=3)).isoformat(), "end": (now - timedelta(minutes=1)).isoformat()}))
print([x["state"] for x in requests.get(f"{API}/permits", headers=O).json()["permits"][:3]])
o = p("obs", requests.post(f"{API}/observations", headers=O, json={"obs_type": "unsafe_condition", "what": "Trip hazard cable", "site_id": sid, "area": "Gate"}))
p("promote", requests.post(f"{API}/observations/{o['observation_id']}/promote", headers=O, json={"to": "hazard"}))
p("analytics", requests.get(f"{API}/observations/analytics", headers=O))
e = p("exposure", requests.post(f"{API}/health-monitoring/exposures", headers=O, json={"worker_id": wid, "exposure": "silica", "source": "task", "reference": "Benchtop cutting"}))
r = p("hm rec", requests.post(f"{API}/health-monitoring/records", headers=O, json={"requirement_id": e["created"][0]["requirement_id"], "provider": "Clinic", "date_conducted": str(today), "outcome": "fit", "clinical": {"fev1": 3.2}}))
p("clinical owner", requests.get(f"{API}/health-monitoring/records/{r['record_id']}/clinical", headers=O))
p("del hm", requests.get(f"{API}/records/health_record/{r['record_id']}/delete-check", headers=O))
m1 = p("mtg1", requests.post(f"{API}/meetings", headers=O, json={"meeting_type": "hs_committee", "date": "2026-10-01", "site_id": sid, "chair": "Owner", "attendee_ids": [wid], "actions": [{"title": "Fix rail"}]}))
m2 = p("mtg2", requests.post(f"{API}/meetings", headers=O, json={"meeting_type": "hs_committee", "date": "2026-11-01", "site_id": sid, "chair": "Owner"}))
p("sched", requests.put(f"{API}/preparedness/schedule", headers=O, json={"site_id": sid, "kind": "drill", "type": "evacuation", "interval_days": 90}))
p("gaps", requests.get(f"{API}/preparedness/gaps", headers=O))
p("drill none", requests.post(f"{API}/drills", headers=O, json={"drill_type": "evacuation", "date": "2026-11-01", "site_id": sid, "run_by": "Owner"}))
p("plans", requests.get(f"{API}/emergency-plans", headers=O))
