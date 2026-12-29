"""Master document catalogue: core, contractor, incident and industry documents tagged by industry, with a starter draft for each."""
import json
import os
import uuid

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import group_of, now_iso

CATALOGUE = json.load(open(os.path.join(os.path.dirname(__file__), "..", "data", "doc_catalogue.json")))
BY_ID = {c["id"]: c for c in CATALOGUE}
SEGMENTS = {"healthcare": ["aged_care", "ndis", "allied"]}
SET_LABEL = {"core": "Core WHS", "contractor": "Contractor", "incident": "Incident", "trades": "Trades and Construction", "retail": "Retail", "hospitality": "Hospitality",
             "transport": "Transport and Logistics", "aged_care": "Residential Aged Care", "ndis": "NDIS and Home Care", "allied": "Allied Health"}
EDITORS = ("owner", "administrator", "safety_manager", "site_manager")


def legal(status):
    s = (status or "").strip()
    return "Mandatory" if s.startswith("M") else "Conditional" if s.startswith("C") else "Good Practice" if s.startswith("GP") else "Check"


def evidence(text):
    return "Verified" if "[V]" in text else "Secondary Source" if "[S]" in text else "Unconfirmed, check before relying on it" if "[U]" in text else None


def tags_for(industry, segment=None):
    if industry in SEGMENTS:
        return [segment] if segment in SEGMENTS[industry] else SEGMENTS[industry]
    return [industry]


def template(c, business):
    src = " ".join(x for x in (c.get("status"), c.get("notes")) if x)
    return (f"# {c['name']}\n\n**Business:** {business or '[Business name]'}  \n**Document type:** {c.get('type') or 'Record'}  \n**Legal status:** {legal(c.get('status'))}\n\n"
            f"## 1. Purpose\n{c.get('purpose') or 'State why this document exists and what harm it prevents.'}\n\n"
            f"## 2. Scope\nWho, which locations and which work this covers. [Fill in]\n\n"
            f"## 3. Legal basis and source\n{src or 'Name the law, regulation or standard this meets.'}\n\n"
            "> Items marked [U] are unconfirmed. Check the official source before relying on them for a legal claim.\n\n"
            "## 4. Responsibilities\n| Role | Responsibility |\n|---|---|\n| Owner or officer | Resources and due diligence |\n| Manager | Makes sure it is used and kept current |\n| Workers | Follow it and report issues |\n\n"
            "## 5. What to do or record\n1. [Step or record field]\n2. [Step or record field]\n3. [Step or record field]\n\n"
            "## 6. Consultation\nWho was consulted (workers, HSRs) and when. [Fill in]\n\n"
            "## 7. Review\nReview at least every 12 months, after an incident, or when the work or law changes.\n\n"
            "| Version | Date | Approved by |\n|---|---|---|\n| 1.0 | [DD-MM-YYYY] | [Name] |\n")


def register_doc_catalogue_routes(api_router, *, db, get_current_user_dep):
    async def ctx(user):
        acct = account_id_for(user)
        o = await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1, "signup_profile": 1, "business_name": 1, "company_name": 1}) or {}
        ind = (o.get("industry") or "trades").lower()
        return acct, ind, tags_for(ind, (o.get("signup_profile") or {}).get("segment")), o.get("business_name") or o.get("company_name")

    @api_router.get("/doc-catalogue")
    async def catalogue(current_user=Depends(get_current_user_dep)):
        acct, ind, tags, _ = await ctx(current_user)
        have = {d["catalogue_id"]: d async for d in db.compliance_docs.find({"account_id": acct, "catalogue_id": {"$exists": True}, "status": {"$ne": "archived"}},
                                                                          {"_id": 0, "catalogue_id": 1, "doc_id": 1, "status": 1})}
        items = []
        for c in CATALOGUE:
            if not set(c["industries"]) & set(tags):
                continue
            h = have.get(c["id"])
            items.append({**c, "set_label": SET_LABEL[c["set"]], "legal": legal(c["status"]), "evidence": evidence(f"{c['status']} {c['notes']}"),
                          "doc_id": (h or {}).get("doc_id"), "doc_status": (h or {}).get("status")})
        return {"industry": ind, "total": len(items), "started": sum(1 for i in items if i["doc_id"]), "items": items}

    @api_router.post("/doc-catalogue/{cid}/start")
    async def start(cid: str, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in EDITORS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Owners and managers start documents."})
        c = BY_ID.get(cid)
        if not c:
            raise HTTPException(404, "Not in the catalogue")
        acct, _, tags, biz = await ctx(current_user)
        if not set(c["industries"]) & set(tags):
            raise HTTPException(403, "This document is not part of your industry")
        ex = await db.compliance_docs.find_one({"account_id": acct, "catalogue_id": cid, "status": {"$ne": "archived"}}, {"_id": 0, "doc_id": 1})
        if ex:
            return {"doc_id": ex["doc_id"], "existing": True}
        n = await db.compliance_docs.count_documents({"account_id": acct, "catalogue_id": {"$exists": True}}) + 1
        doc = {"doc_id": f"cdoc_{uuid.uuid4().hex[:10]}", "account_id": acct, "user_id": current_user.user_id, "catalogue_id": cid, "doc_type": "catalogue",
               "label": c["name"], "title": c["name"], "reference": f"DOC-{n:04d}", "category": c["category"], "status": "draft", "content": template(c, biz),
               "created_by_name": current_user.name, "created_at": now_iso(), "updated_at": now_iso(), "versions": []}
        await db.compliance_docs.insert_one({**doc})
        return {"doc_id": doc["doc_id"], "existing": False}

    async def mine(acct, doc_id):
        d = await db.compliance_docs.find_one({"doc_id": doc_id, "account_id": acct, "catalogue_id": {"$exists": True}}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Document not found")
        return d

    @api_router.get("/doc-catalogue/docs/{doc_id}")
    async def get_doc(doc_id: str, current_user=Depends(get_current_user_dep)):
        d = await mine(account_id_for(current_user), doc_id)
        from routes.project_packs import md_html
        return {**{k: d.get(k) for k in ("doc_id", "label", "reference", "status", "content", "created_by_name", "approved_by_name", "approved_at", "updated_at")},
                "html": md_html(d.get("content")), "versions": len(d.get("versions") or []), "catalogue": BY_ID.get(d["catalogue_id"])}

    @api_router.put("/doc-catalogue/docs/{doc_id}")
    async def save_doc(doc_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        if group_of(current_user) not in EDITORS:
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Owners and managers edit documents."})
        acct = account_id_for(current_user)
        d = await mine(acct, doc_id)
        upd = {"updated_at": now_iso(), "updated_by_name": current_user.name}
        if "content" in body:
            upd["content"] = str(body["content"])[:200000]
        push = {}
        if body.get("approve"):
            if "[Fill in]" in upd.get("content", d.get("content") or ""):
                raise HTTPException(422, "Fill in every [Fill in] part before approving")
            upd.update({"status": "final", "approved_by_name": current_user.name, "approved_at": now_iso()})
            push = {"versions": {"at": now_iso(), "by": current_user.name, "content": upd.get("content", d.get("content"))}}
        await db.compliance_docs.update_one({"doc_id": doc_id}, {"$set": upd, **({"$push": push} if push else {})})
        return await get_doc(doc_id, current_user)
