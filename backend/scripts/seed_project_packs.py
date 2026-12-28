"""Idempotent demo data for project packs, project cards, SWMS re-sign and My Credentials (trades role test account)."""
import asyncio
import os
from datetime import date, datetime, timedelta, timezone

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    now = datetime.now(timezone.utc)
    u = await db.users.find_one({"email": "worker.trades@test.safebase.com.au"}, {"_id": 0})
    sup = await db.users.find_one({"email": "supervisor.trades@test.safebase.com.au"}, {"_id": 0})
    acct = u["account_id"]
    w = await db.workers.find_one({"$or": [{"linked_user_id": u["user_id"]}, {"email": u["email"]}]}, {"_id": 0})
    await db.workers.update_one({"worker_id": w["worker_id"]}, {"$set": {"linked_user_id": u["user_id"]}})
    sites = [
        ("site_demo_northbourne", "220 Northbourne", "220 Northbourne Ave, Braddon ACT 2612", -35.2736, 149.1309,
         {"project_name": "220 Northbourne", "client_name": "Sample Builders Pty Ltd", "client_abn": "12 345 678 901", "manager_name": "Sam Carter (sample)",
          "manager_phone": "0400 000 001", "start_date": (date.today() + timedelta(days=3)).isoformat(), "access_hours": "6:30am to 5:00pm, Monday to Friday",
          "parking": "Street parking on Lowanna St. No parking in the loading dock.", "ppe": ["Hard hat", "Hi-vis", "Steel caps", "Safety glasses"],
          "what_to_bring": "White Card and photo ID for the gate", "scope": "HVAC rough-in, levels 2 to 4"}),
        ("site_61ec358f9f", None, None, -37.7840, 145.1270,
         {"project_name": "Westfield Doncaster Fit-out", "client_name": "Sample Retail Group", "client_abn": "98 765 432 109", "manager_name": "Alex Nguyen (sample)",
          "manager_phone": "0400 000 002", "access_hours": "10:00pm to 6:00am (after trade)", "ppe": ["Hi-vis", "Steel caps"], "scope": "Ductwork changeover, level 3"}),
    ]
    for sid, name, addr, lat, lng, proj in sites:
        base = {"project": {**proj, "lat": lat, "lng": lng}}
        if name:
            await db.sites.update_one({"site_id": sid}, {"$setOnInsert": {"site_id": sid, "account_id": acct, "user_id": acct, "name": name, "address": addr, "status": "active",
                                                                          "site_type": "construction", "state": "ACT", "timezone": "Australia/Sydney", "created_at": now.isoformat(),
                                                                          "safety": {"emergency_number": "000", "muster_point": "Front footpath, Northbourne Ave", "induction_required": True,
                                                                                     "wardens": [{"name": sup["name"], "user_id": sup["user_id"], "phone": "0400 000 003"}],
                                                                                     "first_aiders": [{"name": "Jo Smith (sample)", "phone": "0400 000 004"}]}}}, upsert=True)
        await db.sites.update_one({"site_id": sid}, {"$set": base})
        await db.workers.update_one({"worker_id": w["worker_id"]}, {"$addToSet": {"site_ids": sid}})
        if not await db.assignments.find_one({"account_id": acct, "worker_id": w["worker_id"], "site_id": sid}):
            await db.assignments.insert_one({"assignment_id": f"asg_demo_{sid[-6:]}", "account_id": acct, "person_key": w["worker_id"], "worker_id": w["worker_id"], "user_id": u["user_id"],
                                             "worker_name": w["name"], "site_id": sid, "window": {"starts_at": None, "ends_at": None}, "source": "manager", "status": "active",
                                             "created_at": now.isoformat()})
    lics = [("lic_demo_white", "White Card", 900), ("lic_demo_ewp", "EWP Licence", 20), ("lic_demo_firstaid", "First Aid", -5)]
    for lid, kind, days in lics:
        await db.licences.update_one({"licence_id": lid}, {"$setOnInsert": {"licence_id": lid, "account_id": acct, "user_id": acct, "worker_id": w["worker_id"], "holder_user_id": u["user_id"],
                                                                            "licence_type": kind, "licence_number": f"DEMO-{lid[-4:].upper()}", "expiry_date": (date.today() + timedelta(days=days)).isoformat(),
                                                                            "verification_status": "verified", "created_at": now.isoformat(),
                                                                            "provenance": {"method": "photo_sighted", "verified_by_name": sup["name"], "verified_at": now.isoformat()}}}, upsert=True)
    sw = "swms_demo_northbourne"
    await db.swms.update_one({"swms_id": sw}, {"$setOnInsert": {
        "swms_id": sw, "reference": "SWMS-DEMO-001", "user_id": acct, "account_id": acct, "site_id": "site_demo_northbourne", "title": "HVAC rough-in at height",
        "work_activity": "Install ductwork from an EWP", "company_name": "Sample Mechanical", "site_location": "220 Northbourne Ave, Braddon ACT", "trade": "HVAC",
        "status": "awaiting_signatures", "version": 2, "ppe": ["Hard hat", "Harness", "Hi-vis"], "deleted_at": None, "created_at": now.isoformat(),
        "rows": [{"row_id": "r1", "step": "Set up the EWP", "hazards": "Overhead services, uneven ground", "controls": "Spotter, ground check, exclusion zone"},
                 {"row_id": "r2", "step": "Lift and fix duct sections", "hazards": "Falls, dropped objects, manual handling", "controls": "Harness clipped on, tool lanyards, two-person lift"}],
        "workers": [{"worker_id": w["worker_id"], "name": w["name"], "signed": True, "signed_at": (now - timedelta(days=10)).isoformat(), "signed_via": "in_person"},
                    {"worker_id": None, "name": "Chris Lee (sample)", "signed": False}],
        "revisions": [{"version": 1, "at": (now - timedelta(days=12)).isoformat(), "by": sup["name"], "nature": "Original"},
                      {"version": 2, "at": now.isoformat(), "by": sup["name"], "nature": "Added exclusion zone for the EWP"}],
        "signoff": {"version": 2, "classification": "material", "summary": "Added an exclusion zone and a spotter for every EWP lift.", "opened_at": now.isoformat(),
                    "opened_by": sup["name"], "grace_until": (now + timedelta(hours=8)).isoformat(), "next_reminder_at": (now + timedelta(hours=24)).isoformat(), "supervisor_alerted": False}}}, upsert=True)
    pk = "pck_demo_northbourne"
    if not await db.project_packs.find_one({"pack_id": pk}):
        start = sites[0][5]["start_date"]
        await db.project_packs.insert_one({"pack_id": pk, "account_id": acct, "site_id": "site_demo_northbourne", "site_name": "220 Northbourne", "title": "220 Northbourne project pack",
                                           "message": "Welcome to 220 Northbourne. Please finish these before your first day.", "start_date": start, "status": "sent", "sent_at": now.isoformat(),
                                           "send": {"mode": "days_before", "days_before": 7, "send_on": date.today().isoformat()}, "audience": {"mode": "site", "worker_ids": []},
                                           "items": [{"item_id": "itm_ind", "kind": "induction", "ref_id": "site_demo_northbourne", "label": "Complete the 220 Northbourne site induction", "required": True},
                                                     {"item_id": "itm_swms", "kind": "swms", "ref_id": sw, "label": "Sign SWMS: HVAC rough-in at height", "required": True},
                                                     {"item_id": "itm_ewp", "kind": "credential", "label": "EWP Licence", "required": True},
                                                     {"item_id": "itm_park", "kind": "note", "label": "Read the parking and gate rules", "detail": "Sign in at the Lowanna St gate. Show your White Card.", "required": True}],
                                           "created_by": sup["name"], "created_at": now.isoformat(), "deleted_at": None})
        await db.pack_deliveries.insert_one({"delivery_id": "pdl_demo_1", "account_id": acct, "pack_id": pk, "site_id": "site_demo_northbourne", "person": u["user_id"], "worker_id": w["worker_id"],
                                             "user_id": u["user_id"], "name": w["name"], "email": u["email"], "sent_at": now.isoformat(), "viewed_at": None, "rsvp": None, "reminded_at": None})
    print("seeded", acct, w["worker_id"])


asyncio.run(main())
