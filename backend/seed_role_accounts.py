"""Idempotent test accounts: six internal roles in each of the seven pricing segments. Run: python seed_role_accounts.py"""
import asyncio
import os
import secrets
from datetime import datetime, timezone

import bcrypt
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
PASSWORD = os.environ.get("TEST_ACCOUNT_PASSWORD") or "SafeBase!Test26"
SEGMENTS = [("trades", "trades", "Trades and Construction"), ("retail", "retail", "Retail"), ("hospitality", "hospitality", "Hospitality"),
            ("transport", "transport", "Transport and Logistics"), ("aged_care", "healthcare", "Residential Aged Care"),
            ("ndis", "healthcare", "NDIS and Home Care"), ("allied", "healthcare", "Allied Health")]
ROLES = [("owner", "Owner", "owner", "owner"), ("admin", "Administrator", "administrator", "admin"), ("safety", "Safety manager", "safety_manager", "safety_manager"),
         ("supervisor", "Supervisor", "supervisor", "supervisor"), ("worker", "Worker", "worker", "worker"), ("billing", "Billing manager", "billing_manager", "billing_manager")]


def email_for(role_key, seg):
    return f"{role_key}.{seg.replace('_', '')}@test.safebase.com.au"


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    pw = bcrypt.hashpw(PASSWORD.encode(), bcrypt.gensalt(12)).decode()
    now = datetime.now(timezone.utc).isoformat()
    rows = []
    for seg, industry, label in SEGMENTS:
        company = f"Test {label} Pty Ltd"
        owner_email = email_for("owner", seg)
        owner = await db.users.find_one({"email": owner_email}, {"_id": 0, "user_id": 1})
        owner_id = owner["user_id"] if owner else f"user_t{secrets.token_hex(5)}"
        for key, label_role, group, variant in ROLES:
            email = email_for(key, seg)
            existing = await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1})
            uid = owner_id if key == "owner" else (existing or {}).get("user_id") or f"user_t{secrets.token_hex(5)}"
            doc = {"user_id": uid, "email": email, "name": f"{label_role} ({label})", "password_hash": pw, "auth_provider": "email",
                   "industry": industry, "primary_industry": industry, "segment": seg, "policy_group": group, "role_variant": variant,
                   "role": "owner" if key == "owner" else "member", "role_title": variant, "mfa_exempt": True, "onboarding_complete": True, "onboarding_completed": True,
                   "failed_logins": 0, "locked_until": None, "test_account": True}
            if key == "owner":
                doc.update({"company_name": company, "business_name": company, "subscription_status": "active", "tier": "professional", "plan": "professional",
                            "account_state": "active"})
            else:
                doc["account_id"] = owner_id
            await db.users.update_one({"email": email}, {"$set": doc, "$setOnInsert": {"created_at": now}}, upsert=True)
            if key in ("worker", "supervisor"):
                await db.workers.update_one({"email": email, "user_id": owner_id},
                                            {"$set": {"name": doc["name"], "email": email, "user_id": owner_id, "account_id": owner_id, "linked_user_id": uid, "status": "active", "role": label_role},
                                             "$setOnInsert": {"worker_id": f"wkr_{secrets.token_hex(5)}", "created_at": now}}, upsert=True)
            rows.append((label, label_role, email))
    return rows


def write_docx(rows, path):
    from docx import Document
    from docx.shared import Pt
    d = Document()
    d.add_heading("SafeBase test accounts", 0)
    d.add_paragraph(f"Password for every account: {PASSWORD}")
    d.add_paragraph("Each industry is its own business. Two-step sign-in is switched off for these test accounts so you can sign in straight away. "
                    "They exist in the preview environment only, not in the published app.")
    current = None
    table = None
    for seg, role, email in rows:
        if seg != current:
            current = seg
            d.add_heading(seg, level=1)
            table = d.add_table(rows=1, cols=3)
            table.style = "Light Grid Accent 1"
            for cell, txt in zip(table.rows[0].cells, ("Role", "Email", "Password")):
                cell.text = txt
        r = table.add_row().cells
        r[0].text, r[1].text, r[2].text = role, email, PASSWORD
    for p in d.paragraphs:
        for run in p.runs:
            run.font.size = Pt(11)
    d.save(path)


if __name__ == "__main__":
    out = asyncio.run(main())
    target = os.environ.get("TEST_ACCOUNT_DOCX")
    if target:
        write_docx(out, target)
    print(len(out), "accounts ready")
