# Iter74: generic /api/safety/{module} create - required fields + body cannot override owner (tenant isolation)
import os
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def _s():
    t = requests.post(f"{API}/auth/login", json={"email": "owner@safetradie.demo", "password": "Demo@1234"}).json()["token"]
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {t}"
    return s


def test_safety_create_empty_body_rejected():
    s = _s()
    ids = []
    try:
        for m in ("toolbox_talks", "plant", "substances", "inspections"):
            r = s.post(f"{API}/safety/{m}", json={})
            if r.status_code == 200:
                ids.append((m, r.json().get("item_id")))
        assert not ids, f"empty records accepted: {ids}"
    finally:
        for m, i in ids:
            _db[f"safety_{m}"].delete_many({"item_id": i})


def test_safety_create_cannot_set_user_id():
    s = _s()
    r = s.post(f"{API}/safety/toolbox_talks", json={"topic": "TEST_ iter74 tenant", "user_id": "user_TEST_other_tenant", "item_id": "tbx_TEST_forged"})
    doc = _db.safety_toolbox_talks.find_one({"topic": "TEST_ iter74 tenant"}, {"_id": 0, "user_id": 1, "item_id": 1})
    try:
        assert doc is None or doc["user_id"] == "user_65427c7a8cd2", f"body overrode owner: {doc}"
        assert doc is None or doc["item_id"] != "tbx_TEST_forged", f"body overrode id: {doc}"
    finally:
        _db.safety_toolbox_talks.delete_many({"topic": "TEST_ iter74 tenant"})
