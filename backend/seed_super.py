import asyncio, os, uuid, bcrypt
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    email = "safebaseadmin@test.com"
    pw = bcrypt.hashpw(b"SafeBaseAdmin#2026", bcrypt.gensalt()).decode()
    now = datetime.now(timezone.utc).isoformat()
    u = await db.users.find_one({"email": email})
    fields = {"is_super": True, "plan": "enterprise", "subscription_tier": "enterprise", "subscription_status": "active", "trial_ends_at": None,
              "role": "owner", "role_variant": "owner", "onboarding_complete": True, "active_industries": ["trades", "hospitality", "transport", "healthcare", "retail"],
              "business_name": "SafeBase Admin Testing", "company_name": "SafeBase Admin Testing"}
    if u:
        await db.users.update_one({"email": email}, {"$set": fields})
    else:
        await db.users.insert_one({"user_id": f"user_{uuid.uuid4().hex[:12]}", "email": email, "name": "SafeBase Admin", "password_hash": pw, "industry": "trades",
                                   "primary_industry": "trades", "created_at": now, **fields})
    print(await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1, "is_super": 1, "password_hash": 1}) is not None)
asyncio.run(main())
