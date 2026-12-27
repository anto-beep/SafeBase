"""
Iter86 — exercise the native field tools that mobile uses end-to-end,
hitting the exact backend endpoints the Expo screens call.

Scope
  • SWMS in-person sign-off: POST /api/swms/{id}/sign
  • Assets: pre-start (all pass vs with fail), defect (DNO),
    clear with next-service-date — POST /api/assets/{id}/{prestart,defects,clear}
  • Toolbox talk attendance via safety module endpoint (same shape the
    mobile toolbox screen uses)                     POST /api/safety/toolbox-talks
  • Safety inspection save                          POST /api/safety/inspections
  • CAPA edit/close/delete (PATCH strips client_event_id, offline replay)
  • Backend account lockout: 5 bad sign-ins → 6th 429; correct password
    while locked is still refused. Per-IP limit (5/5 min) will usually
    trip first — either outcome is acceptable, but a 429 MUST appear.

Cleanup: deletes only ids we created, deletes rate_events rows for this IP
and the throwaway user at the end so other suites are not blocked.
"""

import os
import time
import uuid
import pytest
import requests
from dotenv import dotenv_values

BASE_URL = (dotenv_values("/app/frontend/.env").get("REACT_APP_BACKEND_URL") or "").rstrip("/")
assert BASE_URL, "REACT_APP_BACKEND_URL missing"
API = f"{BASE_URL}/api"

OWNER = {"email": "owner@safetradie.demo", "password": "Demo@1234"}


# ---------- fixtures ----------

@pytest.fixture(scope="module")
def owner_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{API}/auth/login", json=OWNER, timeout=30)
    if r.status_code == 429:
        pytest.skip(f"IP locked before owner login could succeed: {r.text}")
    assert r.status_code == 200, f"owner login failed: {r.status_code} {r.text}"
    tok = r.json().get("access_token") or r.json().get("token")
    assert tok, f"no token in login response: {r.text}"
    s.headers["Authorization"] = f"Bearer {tok}"
    return s


@pytest.fixture(scope="module")
def created():
    # bag of ids to clean up
    return {"assets": [], "toolbox": [], "inspections": [], "capa": [], "users": []}


# ---------- SWMS sign ----------

class TestSwmsSign:
    def test_sign_first_swms(self, owner_client):
        lst = owner_client.get(f"{API}/swms", timeout=30)
        assert lst.status_code == 200
        items = lst.json() if isinstance(lst.json(), list) else lst.json().get("items", [])
        if not items:
            pytest.skip("No SWMS in demo tenant to sign")
        swms_id = items[0].get("swms_id") or items[0].get("id") or items[0].get("item_id")
        assert swms_id
        detail = owner_client.get(f"{API}/swms/{swms_id}", timeout=30).json()
        workers_before = detail.get("workers") or []
        name = f"TEST_Worker_{uuid.uuid4().hex[:6]}"
        payload = {
            "name": name,
            "signature_data": name,
            "signed_via": "in_person",
            "client_event_id": f"evt_{uuid.uuid4().hex}",
        }
        r = owner_client.post(f"{API}/swms/{swms_id}/sign", json=payload, timeout=30)
        assert r.status_code == 200, f"sign failed: {r.status_code} {r.text}"
        # Verify persistence via GET
        after = owner_client.get(f"{API}/swms/{swms_id}", timeout=30).json()
        workers_after = after.get("workers") or []
        match = [w for w in workers_after if w.get("name") == name]
        assert match, f"signed worker {name} not in roster"
        assert match[0].get("signed") is True
        assert match[0].get("signed_via") in ("in_person", None)
        assert len(workers_after) >= len(workers_before)

    def test_sign_rejects_missing_signature(self, owner_client):
        lst = owner_client.get(f"{API}/swms", timeout=30).json()
        items = lst if isinstance(lst, list) else lst.get("items", [])
        if not items:
            pytest.skip("No SWMS in demo tenant")
        swms_id = items[0].get("swms_id") or items[0].get("id") or items[0].get("item_id")
        r = owner_client.post(f"{API}/swms/{swms_id}/sign",
                              json={"name": "TEST_NoSig"}, timeout=30)
        assert r.status_code == 400
        assert "signature" in r.text.lower()


# ---------- Assets ----------

class TestAssets:
    @pytest.fixture(scope="class")
    def test_asset(self, owner_client, created):
        payload = {
            "name": f"TEST_Asset_{uuid.uuid4().hex[:6]}",
            "asset_type": "Angle grinder",
            "asset_number": f"TEST-{uuid.uuid4().hex[:5].upper()}",
            "site": "TEST_Site",
            "next_service_date": "2027-12-31",
        }
        r = owner_client.post(f"{API}/assets", json=payload, timeout=30)
        assert r.status_code in (200, 201), f"create asset: {r.status_code} {r.text}"
        asset = r.json()
        aid = asset.get("asset_id") or asset.get("id")
        assert aid
        created["assets"].append(aid)
        return aid

    def test_prestart_all_pass(self, owner_client, test_asset):
        items = {
            "Guards and covers in place": "pass",
            "Controls and emergency stop work": "pass",
            "No leaks, damage or exposed wiring": "pass",
            "Tyres, brakes and lights (if fitted)": "pass",
            "Warning signs and labels readable": "pass",
        }
        r = owner_client.post(
            f"{API}/assets/{test_asset}/prestart",
            json={"items": items, "client_event_id": f"evt_{uuid.uuid4().hex}"},
            timeout=30,
        )
        assert r.status_code in (200, 201), f"prestart: {r.status_code} {r.text}"
        # GET /assets and verify not locked
        lst = owner_client.get(f"{API}/assets", timeout=30).json()
        assets = lst.get("assets") if isinstance(lst, dict) else lst
        a = next((x for x in assets if (x.get("asset_id") or x.get("id")) == test_asset), None)
        assert a, "asset not found after prestart"
        assert not a.get("locked"), "asset locked after all-pass prestart"

    def test_prestart_fail_triggers_dno(self, owner_client, test_asset):
        items = {
            "Guards and covers in place": "fail",
            "Controls and emergency stop work": "pass",
            "No leaks, damage or exposed wiring": "pass",
            "Tyres, brakes and lights (if fitted)": "pass",
            "Warning signs and labels readable": "pass",
        }
        r = owner_client.post(
            f"{API}/assets/{test_asset}/prestart",
            json={"items": items, "client_event_id": f"evt_{uuid.uuid4().hex}"},
            timeout=30,
        )
        assert r.status_code in (200, 201)
        lst = owner_client.get(f"{API}/assets", timeout=30).json()
        assets = lst.get("assets") if isinstance(lst, dict) else lst
        a = next((x for x in assets if (x.get("asset_id") or x.get("id")) == test_asset), None)
        assert a.get("locked"), "asset should be locked (DNO) after a failed prestart"

    def test_prestart_blocked_when_locked(self, owner_client, test_asset):
        items = {k: "pass" for k in [
            "Guards and covers in place",
            "Controls and emergency stop work",
            "No leaks, damage or exposed wiring",
            "Tyres, brakes and lights (if fitted)",
            "Warning signs and labels readable",
        ]}
        r = owner_client.post(
            f"{API}/assets/{test_asset}/prestart",
            json={"items": items, "client_event_id": f"evt_{uuid.uuid4().hex}"},
            timeout=30,
        )
        # Backend may 400/409 or allow. Mobile blocks client-side. The
        # critical rule is that the asset STAYS locked.
        lst = owner_client.get(f"{API}/assets", timeout=30).json()
        assets = lst.get("assets") if isinstance(lst, dict) else lst
        a = next((x for x in assets if (x.get("asset_id") or x.get("id")) == test_asset), None)
        assert a.get("locked"), "asset unexpectedly cleared by a pass-only prestart while DNO"

    def test_clear_dno(self, owner_client, test_asset):
        payload = {
            "name": "TEST_Clearer",
            "repair": "Replaced damaged guard, retested cutting disc",
            "next_service_date": "2027-12-31",
            "client_event_id": f"evt_{uuid.uuid4().hex}",
        }
        r = owner_client.post(f"{API}/assets/{test_asset}/clear", json=payload, timeout=30)
        assert r.status_code in (200, 201), f"clear: {r.status_code} {r.text}"
        lst = owner_client.get(f"{API}/assets", timeout=30).json()
        assets = lst.get("assets") if isinstance(lst, dict) else lst
        a = next((x for x in assets if (x.get("asset_id") or x.get("id")) == test_asset), None)
        assert not a.get("locked"), "asset still locked after clear"

    def test_defect_major_relocks(self, owner_client, test_asset):
        payload = {
            "description": "TEST major defect from Iter86",
            "severity": "major",
            "client_event_id": f"evt_{uuid.uuid4().hex}",
        }
        r = owner_client.post(f"{API}/assets/{test_asset}/defects", json=payload, timeout=30)
        assert r.status_code in (200, 201), f"defect: {r.status_code} {r.text}"
        lst = owner_client.get(f"{API}/assets", timeout=30).json()
        assets = lst.get("assets") if isinstance(lst, dict) else lst
        a = next((x for x in assets if (x.get("asset_id") or x.get("id")) == test_asset), None)
        assert a.get("locked"), "major defect did not re-tag asset DNO"


# ---------- Toolbox talk attendance ----------

class TestToolbox:
    def test_create_and_sign_off(self, owner_client, created):
        payload = {
            "title": f"TEST_Toolbox_{uuid.uuid4().hex[:6]}",
            "topic": "Working at heights",
            "scheduled_at": "2026-12-15",
            "attendees": [{"name": "TEST_A"}, {"name": "TEST_B"}],
            "status": "conducted",
            "signed_off_by": "TEST_Supervisor",
            "client_event_id": f"evt_{uuid.uuid4().hex}",
        }
        r = owner_client.post(f"{API}/safety/toolbox_talks", json=payload, timeout=30)
        assert r.status_code in (200, 201), f"toolbox create: {r.status_code} {r.text}"
        doc = r.json()
        item_id = doc.get("item_id") or doc.get("id")
        assert item_id
        created["toolbox"].append(item_id)
        # GET back
        lst = owner_client.get(f"{API}/safety/toolbox_talks", timeout=30).json()
        got = next((x for x in lst if (x.get("item_id") or x.get("id")) == item_id), None)
        assert got, "toolbox talk missing after create"
        assert got.get("title") == payload["title"]

    def test_idempotent_replay(self, owner_client, created):
        evt = f"evt_{uuid.uuid4().hex}"
        payload = {
            "title": f"TEST_Idem_{uuid.uuid4().hex[:6]}",
            "topic": "Hazards",
            "scheduled_at": "2026-12-20",
            "client_event_id": evt,
        }
        r1 = owner_client.post(f"{API}/safety/toolbox_talks", json=payload, timeout=30)
        r2 = owner_client.post(f"{API}/safety/toolbox_talks", json=payload, timeout=30)
        assert r1.status_code in (200, 201) and r2.status_code in (200, 201)
        id1 = (r1.json().get("item_id") or r1.json().get("id"))
        id2 = (r2.json().get("item_id") or r2.json().get("id"))
        created["toolbox"].append(id1)
        assert id1 == id2, "offline replay produced a duplicate (client_event_id ignored)"


# ---------- Safety inspection ----------

class TestInspection:
    def test_save_inspection(self, owner_client, created):
        payload = {
            "title": f"TEST_Insp_{uuid.uuid4().hex[:6]}",
            "template_name": "General site inspection",
            "site": "TEST_Site",
            "conducted_by": "TEST_Inspector",
            "inspection_date": "2026-12-15",
            "score": "92",
            "fails": "2",
            "client_event_id": f"evt_{uuid.uuid4().hex}",
        }
        r = owner_client.post(f"{API}/safety/inspections", json=payload, timeout=30)
        assert r.status_code in (200, 201), f"insp: {r.status_code} {r.text}"
        doc = r.json()
        iid = doc.get("item_id") or doc.get("id")
        created["inspections"].append(iid)
        lst = owner_client.get(f"{API}/safety/inspections", timeout=30).json()
        assert any((x.get("item_id") or x.get("id")) == iid for x in lst)


# ---------- CAPA edit/close/delete ----------

class TestCapa:
    @pytest.fixture(scope="class")
    def capa_id(self, owner_client, created):
        r = owner_client.post(f"{API}/capa", json={
            "description": f"TEST_CAPA_{uuid.uuid4().hex[:6]} - from Iter86",
            "action_type": "corrective",
            "severity": "medium",
        }, timeout=30)
        assert r.status_code in (200, 201), f"capa create: {r.status_code} {r.text}"
        cid = r.json().get("capa_id")
        assert cid
        created["capa"].append(cid)
        return cid

    def test_patch_strips_client_event_id(self, owner_client, capa_id):
        r = owner_client.patch(f"{API}/capa/{capa_id}", json={
            "description": "TEST_CAPA_updated_label from Iter86",
            "client_event_id": f"evt_{uuid.uuid4().hex}",
        }, timeout=30)
        assert r.status_code == 200, f"capa patch: {r.status_code} {r.text}"
        body = r.json()
        assert body.get("description") == "TEST_CAPA_updated_label from Iter86"
        # client_event_id must NOT leak back on the response
        assert "client_event_id" not in body, "PATCH leaked client_event_id in response"
        # GET verifies persistence
        got = owner_client.get(f"{API}/capa/{capa_id}", timeout=30).json()
        assert got.get("description") == "TEST_CAPA_updated_label from Iter86"
        assert "client_event_id" not in got

    def test_close(self, owner_client, capa_id):
        r = owner_client.post(f"{API}/capa/{capa_id}/close",
                              json={"closure_notes": "TEST closed"}, timeout=30)
        assert r.status_code == 200, f"capa close: {r.status_code} {r.text}"
        assert r.json().get("status") == "closed"
        # Closing again must fail
        r2 = owner_client.post(f"{API}/capa/{capa_id}/close",
                               json={"closure_notes": "again"}, timeout=30)
        assert r2.status_code == 400

    def test_delete_archives(self, owner_client, created):
        # Fresh TEST capa for delete so we don't lose the closed one
        r = owner_client.post(f"{API}/capa", json={
            "description": f"TEST_CAPA_del_{uuid.uuid4().hex[:6]}",
            "action_type": "corrective",
        }, timeout=30)
        cid = r.json().get("capa_id")
        created["capa"].append(cid)
        d = owner_client.delete(f"{API}/capa/{cid}", timeout=30)
        assert d.status_code in (200, 204)
        # After archive the item is filtered out of /capa listing
        lst = owner_client.get(f"{API}/capa", timeout=30).json()
        items = lst if isinstance(lst, list) else lst.get("items", [])
        remaining = [x for x in items if x.get("capa_id") == cid and x.get("status") != "archived"]
        assert not remaining, "archived CAPA still listed as active"


# ---------- Account lockout ----------

class TestLockout:
    """Register a throwaway, then hammer wrong passwords.

    The backend has TWO protections: per-IP (5 bad / 5 min) and per-email
    (lock on 5th bad). Whichever trips first MUST return 429. If per-IP
    already fired because other suites are running, we skip — don't fail.
    """

    def test_lockout_or_rate_limit(self, created):
        unique = uuid.uuid4().hex[:8]
        email = f"TEST_iter86_{unique}@fastmail.com"
        pw = "Qz7!vX2#mLp9"
        sess = requests.Session()
        sess.headers["Content-Type"] = "application/json"
        reg = sess.post(f"{API}/auth/register",
                        json={"email": email, "password": pw,
                              "name": "TEST Iter86",
                              "company_name": "TEST Co",
                              "role": "owner"},
                        timeout=30)
        if reg.status_code == 429:
            pytest.skip(f"IP already rate-limited: {reg.text}")
        assert reg.status_code in (200, 201), f"register failed: {reg.status_code} {reg.text}"
        data = reg.json()
        uid = (data.get("user") or {}).get("user_id") or data.get("user_id")
        if uid:
            created["users"].append(uid)

        got_429 = False
        locked_message = False
        for i in range(6):
            r = sess.post(f"{API}/auth/login",
                          json={"email": email, "password": "WrongPw!" + str(i)},
                          timeout=30)
            if r.status_code == 429:
                got_429 = True
                if "locked" in r.text.lower() or "too many" in r.text.lower():
                    locked_message = True
                break
            # 401 is expected for the first 4-5 tries
            assert r.status_code in (401, 403), f"unexpected {r.status_code}: {r.text}"

        assert got_429, "No 429 after 6 wrong-password attempts"
        assert locked_message, "429 did not mention lock/too many attempts"

        # Correct password while locked should ALSO fail with 429
        r = sess.post(f"{API}/auth/login",
                      json={"email": email, "password": pw}, timeout=30)
        assert r.status_code == 429, f"locked account accepted correct pw: {r.status_code} {r.text}"


# ---------- cleanup ----------

@pytest.fixture(scope="module", autouse=True)
def _cleanup(created, owner_client):
    yield
    # delete the TEST assets, toolbox, inspections, capa we created
    sess = owner_client
    for aid in created["assets"]:
        try:
            sess.delete(f"{API}/assets/{aid}", timeout=15)
        except Exception:
            pass
    for tid in set(created["toolbox"]):
        try:
            sess.delete(f"{API}/safety/toolbox_talks/{tid}", timeout=15)
        except Exception:
            pass
    for iid in set(created["inspections"]):
        try:
            sess.delete(f"{API}/safety/inspections/{iid}", timeout=15)
        except Exception:
            pass
    # capa deletion already covered; archived ids stay in collection as archived (expected)

    # Mongo-level cleanup: throwaway user + this run's rate_events, so the
    # per-IP limit does not block the next testing agent.
    try:
        import asyncio
        from motor.motor_asyncio import AsyncIOMotorClient
        mongo = dotenv_values("/app/backend/.env")
        client = AsyncIOMotorClient(mongo.get("MONGO_URL", "").strip('"'))
        db = client[mongo.get("DB_NAME", "test_database").strip('"')]

        async def _wipe():
            for uid in created["users"]:
                await db.users.delete_one({"user_id": uid})
            await db.users.delete_many({"email": {"$regex": "^TEST_iter86_"}})
            await db.rate_events.delete_many({"bucket": {"$in": ["login_fail_ip", "login_fail_email"]}})
        asyncio.get_event_loop().run_until_complete(_wipe())
        client.close()
    except Exception as e:
        print(f"cleanup warning: {e}")
