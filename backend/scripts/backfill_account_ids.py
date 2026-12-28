"""Stamp account_id on team-member records created without one, so owners see all business data. Additive only."""
import asyncio, os
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
SKIP = {"library_seed", "library_process", "library_activity", "library_control", "users", "login_events", "signin_events", "accessibility_prefs", "notifications", "user_sessions", "sessions", "mfa", "password_resets", "audit_log"}


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    members = {u["user_id"]: u["account_id"] async for u in db.users.find({"account_id": {"$exists": True, "$ne": None}}, {"_id": 0, "user_id": 1, "account_id": 1}) if u["account_id"] != u["user_id"]}
    for c in await db.list_collection_names():
        if c in SKIP or c.startswith("system."):
            continue
        n = 0
        for uid, acct in members.items():
            r = await db[c].update_many({"user_id": uid, "account_id": {"$exists": False}}, {"$set": {"account_id": acct}})
            n += r.modified_count
        if n:
            print(c, n)

asyncio.run(main())
