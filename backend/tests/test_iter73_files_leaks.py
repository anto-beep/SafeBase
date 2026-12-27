# Iter73: file access edge cases (worker listing files of incidents they cannot open; plain attach moving restricted files)
import os
import uuid
from datetime import datetime, timezone

import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
OWNER_ACCT = "user_65427c7a8cd2"


def login(email, pw):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {r.json()['token']}"})
    return s


def _sub(desc):
    return {"involved_type": "self", "description": desc, "category": "Slip", "was_hurt": "no", "treatment_given": "no",
            "date": "2026-12-01", "time": "09:00", "state": "NSW", "witnessed": "no", "site": "TEST_ Site"}


def _file(iid):
    fid = f"fil_t73{uuid.uuid4().hex[:6]}"
    _db.files.insert_one({"file_id": fid, "account_id": OWNER_ACCT, "storage_path": "x", "filename": "TEST_iter73_leak.png", "content_type": "image/png", "size": 1,
                          "record_type": "incident", "record_id": iid, "purpose": "attachment", "uploaded_by": OWNER_ACCT, "is_deleted": False,
                          "created_at": datetime.now(timezone.utc).isoformat()})
    return fid


def test_worker_cannot_list_files_of_incident_they_cannot_open():
    owner, worker = login("owner@safetradie.demo", "Demo@1234"), login("worker@safetradie.demo", "Demo@1234")
    iid = owner.post(f"{API}/incident-workflow", json={"submission": _sub("TEST_ iter73 owner only incident")}).json()["incident_id"]
    fid = _file(iid)
    try:
        assert worker.get(f"{API}/incident-workflow/{iid}/workspace").status_code == 404
        rows = worker.get(f"{API}/files", params={"record_type": "incident", "record_id": iid}).json()["files"]
        assert fid not in [f["file_id"] for f in rows], "worker lists files of an incident they cannot open"
    finally:
        _db.files.delete_many({"file_id": fid})
        _db.incident_workflow.delete_many({"incident_id": iid})


def test_plain_attach_cannot_move_hidden_file():
    owner, worker = login("owner@safetradie.demo", "Demo@1234"), login("worker@safetradie.demo", "Demo@1234")
    iid = owner.post(f"{API}/incident-workflow", json={"submission": _sub("TEST_ iter73 owner only incident 2")}).json()["incident_id"]
    fid = _file(iid)
    try:
        worker.post(f"{API}/files/attach", json={"file_ids": [fid], "record_type": "incident", "record_id": "TEST_elsewhere"})
        assert _db.files.find_one({"file_id": fid})["record_id"] == iid, "worker moved a file they cannot see"
    finally:
        _db.files.delete_many({"file_id": fid})
        _db.incident_workflow.delete_many({"incident_id": iid})
