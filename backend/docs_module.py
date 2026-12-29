"""
Document Library, routes + CRUD for SafeTradie.

PDF renderers live in docs_pdf.py; doc-type registry + field schemas live in
docs_registry.py. This module holds only the FastAPI router and business logic.
"""
from __future__ import annotations

import uuid
import asyncio
import re
import json as _json
from datetime import datetime, timezone, timedelta
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Response

from docs_pdf import STATE_REGULATORS  # noqa: F401 (re-exported for back-compat)
from docs_registry import DOC_TYPES, CATEGORIES, register_doc_type  # noqa: F401
from data_isolation import owner_view, account_id_for as _acct_of

TRADES_ONLY = {"sssp", "confined_space_permit", "asbestos_register", "ccew", "plumbing_coc", "hot_work_permit", "excavation_permit", "lift_plan", "fall_protection",
               "gas_compliance", "pressure_test", "backflow_test", "tmp", "plant_prestart", "scaffold_handover", "heights_permit", "silica_plan", "welding_procedure"}


def allowed_doc_types(industry: str) -> list:
    """Document types visible to an industry; gated types for other industries are never disclosed."""
    return [k for k, t in DOC_TYPES.items() if not t.get("industries") or (industry or "trades") in t["industries"]]

REQUIRED_KEYS = {"prepared_by", "site_address", "site", "site_name", "site_state", "work_description", "work_date", "location", "project", "project_name",
                 "company_name", "scope", "start_datetime", "controls", "principal_contractor", "site_supervisor", "supervisor_phone", "worker_name",
                 "emergency_procedures", "licensee_name", "customer_name", "venue_name", "store_name", "task", "nearest_hospital", "assembly_point",
                 "first_aider", "hazards", "ppe", "evacuation_procedure", "site_location", "assessor_name", "title", "date", "trade"}
for _spec in DOC_TYPES.values():
    for _i, _f in enumerate(_spec.get("fields", [])):
        _f.setdefault("required", _f["key"] in REQUIRED_KEYS or (_i == 0 and _f.get("type", "text") in ("text", "textarea", "date")))


def missing_required(spec, data):
    def empty(v):
        return v is None or (isinstance(v, str) and not v.strip()) or (isinstance(v, (list, dict)) and not v)
    return [f.get("label") or f["key"] for f in (spec or {}).get("fields", []) if f.get("required") and empty(data.get(f["key"]))]

docs_router = APIRouter()



async def _call_claude(system: str, user_prompt: str, fallback: Any,
                       llm_chat_cls, user_message_cls, llm_key: str,
                       timeout: float = 55.0) -> Any:
    try:
        chat = llm_chat_cls(
            api_key=llm_key, session_id=f"doc_{uuid.uuid4().hex[:8]}",
            system_message=system,
        ).with_model("anthropic", "claude-sonnet-5-5")

        def _run():
            return asyncio.run(chat.send_message(user_message_cls(text=user_prompt)))

        raw = await asyncio.wait_for(asyncio.to_thread(_run), timeout=timeout)
        txt = raw if isinstance(raw, str) else str(raw)
        m = re.search(r"\{[\s\S]*\}|\[[\s\S]*\]", txt)
        if m:
            return _json.loads(m.group(0))
        return fallback
    except Exception:
        return fallback


def register_docs_routes(app_db, get_current_user, llm_chat_cls, user_message_cls, llm_key):

    @docs_router.get("/docs/types")
    async def list_doc_types(industry: str | None = None, current_user=Depends(get_current_user)):
        """Returns lightweight catalog for the hub UI, filtered by industry.
        Universal types (no `industries` key) show to everyone. Industry-gated
        types only show if the requested industry is in the list.

        If `industry` query param is provided, it overrides the user's saved
        industry, used by the Document Library tab switcher (Part 7) to let
        users preview docs for other industries before switching their account.
        """
        user_doc = await app_db.users.find_one(
            {"user_id": _acct_of(current_user)}, {"_id": 0, "industry": 1, "signup_profile": 1}) or {}
        target_industry = industry or user_doc.get("industry") or "trades"
        out = []
        for t in DOC_TYPES.values():
            gate = t.get("industries") or (["trades"] if t["id"] in TRADES_ONLY else None)
            if gate and target_industry not in gate:
                continue
            out.append({k: v for k, v in t.items() if k != "pdf"})
        from routes.doc_catalogue import CATALOGUE, tags_for, legal
        tags = set(tags_for(target_industry, (user_doc.get("signup_profile") or {}).get("segment")))
        have = {d["catalogue_id"]: d async for d in app_db.compliance_docs.find({"account_id": _acct_of(current_user), "catalogue_id": {"$exists": True}}, {"_id": 0, "catalogue_id": 1, "doc_id": 1, "status": 1})}
        cat_map = {"core": "safety", "contractor": "contractor", "incident": "incident"}
        catalogue = [{"id": c["id"], "label": c["name"], "category": cat_map.get(c["set"], "trade"), "legal": legal(c["status"]), "week_one": c["week_one"],
                      "doc_id": (have.get(c["id"]) or {}).get("doc_id"), "doc_status": (have.get(c["id"]) or {}).get("status")}
                     for c in CATALOGUE if set(c["industries"]) & tags]
        return {
            "categories": [({**c, "label": "Industry-Specific Documents", "blurb": "Documents your industry needs, from the SafeBase catalogue"} if c["id"] == "trade" and target_industry != "trades" else c) for c in CATEGORIES],
            "types": out,
            "catalogue": catalogue,
            "states": list(STATE_REGULATORS.keys()),
            "user_industry": user_doc.get("industry") or "trades",
            "viewing_industry": target_industry,
        }

    async def _next_ref(user_id: str, prefix: str) -> str:
        year = datetime.now(timezone.utc).year
        res = await app_db.docs_counters.find_one_and_update(
            {"user_id": user_id, "year": year, "prefix": prefix},
            {"$inc": {"count": 1}},
            upsert=True, return_document=True,
        )
        n = (res or {}).get("count") or 1
        return f"{prefix}-{year}-{n:04d}"

    @docs_router.post("/docs/{doc_type}")
    async def create_doc(doc_type: str, body: dict, current_user=Depends(get_current_user)):
        spec = DOC_TYPES.get(doc_type)
        if not spec:
            raise HTTPException(404, f"Unknown doc type: {doc_type}")
        # Industry hard-block — if this doc_type is industry-gated and the
        # user's industry is not in the allowed list, return 403. Universal
        # types (no `industries` key) bypass this check.
        gate = spec.get("industries")
        if gate:
            user_doc = await app_db.users.find_one(
                {"user_id": current_user.user_id}, {"_id": 0, "industry": 1}) or {}
            user_industry = (user_doc.get("industry") or "trades").lower()
            if user_industry not in gate:
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "feature_not_available",
                        "code": f"doc_type:{doc_type}",
                        "label": spec.get("label", doc_type),
                        "industry": user_industry,
                        "allowed_industries": list(gate),
                        "message": (
                            f"'{spec.get('label', doc_type)}' is only available for "
                            f"{', '.join(gate)} industries, your account is set to {user_industry}."
                        ),
                    },
                )
        allowed_keys = {f["key"] for f in spec.get("fields", [])}
        allowed_keys |= {"status", "signatures"}
        clean_body = {k: v for k, v in body.items() if k in allowed_keys}
        if (clean_body.get("status") or "draft") != "draft":
            miss = missing_required(spec, clean_body)
            if miss:
                raise HTTPException(400, f"Complete the required fields before finalising: {', '.join(miss)}")
        doc_id = f"doc_{uuid.uuid4().hex[:10]}"
        ref = await _next_ref(current_user.user_id, spec["counter_prefix"])
        now = datetime.now(timezone.utc).isoformat()
        doc = {
            "doc_id": doc_id,
            "reference": ref,
            "user_id": current_user.user_id,
            "account_id": _acct_of(current_user),
            "doc_type": doc_type,
            "category": spec["category"],
            "label": spec["label"],
            "status": "draft",
            "version": 1,
            "created_at": now,
            "updated_at": now,
            "retention_until": (datetime.now(timezone.utc) + timedelta(days=5*365)).isoformat(),
            **clean_body,
        }
        await app_db.compliance_docs.insert_one({**doc})
        return {k: v for k, v in doc.items() if k != "_id"}

    @docs_router.get("/docs/stats")
    async def docs_stats(current_user=Depends(get_current_user)):
        """Aggregated per-category + per-doc-type + per-status counts + recent (<=5) docs.
        Single query beats the legacy Hub pattern of fetching the full doc list."""
        pipeline = [
            {"$match": {**owner_view(current_user),
                        "status": {"$ne": "archived"}}},
            {"$group": {"_id": {"category": "$category", "doc_type": "$doc_type",
                                 "status": "$status"},
                        "count": {"$sum": 1}}},
        ]
        agg = await app_db.compliance_docs.aggregate(pipeline).to_list(500)
        by_cat: dict[str, int] = {}
        by_type: dict[str, int] = {}
        by_status: dict[str, int] = {}
        for row in agg:
            key = row.get("_id") or {}
            cat = key.get("category") or "_unknown"
            dt = key.get("doc_type") or "_unknown"
            st = key.get("status") or "draft"
            n = row.get("count", 0)
            by_cat[cat] = by_cat.get(cat, 0) + n
            by_type[dt] = by_type.get(dt, 0) + n
            by_status[st] = by_status.get(st, 0) + n
        recent = await app_db.compliance_docs.find(
            {**owner_view(current_user)},
            {"_id": 0, "doc_id": 1, "reference": 1, "doc_type": 1,
             "label": 1, "category": 1, "status": 1, "updated_at": 1}
        ).sort("updated_at", -1).to_list(5)
        total = sum(by_cat.values())
        return {"total": total, "by_category": by_cat,
                "by_doc_type": by_type, "by_status": by_status, "recent": recent}

    @docs_router.get("/docs")
    async def list_docs(doc_type: Optional[str] = None,
                         category: Optional[str] = None,
                         current_user=Depends(get_current_user)):
        q = {**owner_view(current_user), "generation_status": {"$ne": "failed"},
             "doc_type": {"$in": allowed_doc_types(getattr(current_user, "industry", None) or "trades")}}
        if doc_type:
            q["doc_type"] = doc_type
        if category:
            q["category"] = category
        rows = await app_db.compliance_docs.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)

        def first(d, keys):
            for k in keys:
                v = d.get(k)
                if isinstance(v, dict):
                    v = v.get("display_name") or v.get("name")
                if isinstance(v, str) and v.strip():
                    return v.strip()[:120]
            return None
        for r in rows:
            r["title"] = first(r, ("title", "document_title", "project_name", "project", "job_name", "work_description", "subject", "topic", "activity", "task"))
            r["site"] = first(r, ("site_name", "site", "location", "site_address", "store", "venue"))
            r["prepared_by"] = first(r, ("prepared_by", "author", "issued_by", "supervisor", "site_supervisor", "conducted_by", "completed_by"))
        return rows

    @docs_router.get("/docs/{doc_id}")
    async def get_doc(doc_id: str, current_user=Depends(get_current_user)):
        doc = await app_db.compliance_docs.find_one(
            {"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Document not found")
        return doc

    async def _snapshot(cur, user, reason=""):
        if cur:
            await app_db.doc_versions.insert_one({"doc_id": cur["doc_id"], "version": cur.get("version", 1), "status": cur.get("status"), "data": cur,
                                                  "saved_at": datetime.now(timezone.utc).isoformat(), "saved_by": user.name, "reason": reason or None})

    @docs_router.get("/docs/{doc_id}/versions")
    async def doc_versions(doc_id: str, current_user=Depends(get_current_user)):
        if not await app_db.compliance_docs.find_one({"doc_id": doc_id, **owner_view(current_user)}, {"_id": 1}):
            raise HTTPException(404, "Document not found")
        rows = await app_db.doc_versions.find({"doc_id": doc_id}, {"_id": 0, "data": 0}).sort("saved_at", -1).to_list(100)
        return rows

    @docs_router.post("/docs/{doc_id}/versions/{version}/restore")
    async def restore_version(doc_id: str, version: int, current_user=Depends(get_current_user)):
        cur = await app_db.compliance_docs.find_one({"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0})
        if not cur:
            raise HTTPException(404, "Document not found")
        old = await app_db.doc_versions.find_one({"doc_id": doc_id, "version": version}, {"_id": 0}, sort=[("saved_at", -1)])
        if not old:
            raise HTTPException(404, "Version not found")
        await _snapshot(cur, current_user, f"Before restoring version {version}")
        data = {k: v for k, v in old["data"].items() if k not in ("_id", "doc_id", "user_id", "reference", "created_at", "version", "account_id")}
        data.update({"status": "draft", "restored_from_version": version, "updated_at": datetime.now(timezone.utc).isoformat()})
        await app_db.compliance_docs.update_one({"doc_id": doc_id}, {"$set": data, "$inc": {"version": 1}})
        return await app_db.compliance_docs.find_one({"doc_id": doc_id}, {"_id": 0})

    @docs_router.patch("/docs/{doc_id}")
    async def update_doc(doc_id: str, body: dict, current_user=Depends(get_current_user)):
        spec_check = await app_db.compliance_docs.find_one(
            {"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0, "doc_type": 1})
        if not spec_check:
            raise HTTPException(404, "Document not found")
        spec = DOC_TYPES.get(spec_check.get("doc_type"))
        allowed_keys = set()
        if spec:
            allowed_keys = {f["key"] for f in spec.get("fields", [])}
            allowed_keys |= {"status", "signatures", "archived_at"}
        reserved = {"_id", "doc_id", "user_id", "reference", "created_at",
                    "doc_type", "category", "version"}
        amendment_reason = str(body.pop("amendment_reason", "") or "").strip()
        for k in list(body.keys()):
            if k in reserved:
                body.pop(k, None)
            elif allowed_keys and k not in allowed_keys and k != "updated_at":
                # Silently drop unknown field keys (prevents typos from persisting)
                body.pop(k, None)
        if spec and body.get("status") and body["status"] not in ("draft", "archived"):
            cur = await app_db.compliance_docs.find_one({"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0})
            miss = missing_required(spec, {**(cur or {}), **body})
            if miss:
                raise HTTPException(400, f"Complete the required fields before finalising: {', '.join(miss)}")
        cur = await app_db.compliance_docs.find_one({"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0})
        reason = amendment_reason
        if cur and cur.get("status") == "final" and body.get("status") != "archived":
            if not reason:
                raise HTTPException(400, "This document is issued. Give a reason for the amendment; the issued version stays on file.")
            body["amended"] = True
        await _snapshot(cur, current_user, reason)
        body["updated_at"] = datetime.now(timezone.utc).isoformat()
        res = await app_db.compliance_docs.update_one(
            {"doc_id": doc_id, **owner_view(current_user)},
            {"$set": body, "$inc": {"version": 1}},
        )
        if res.matched_count == 0:
            raise HTTPException(404, "Document not found")
        return await app_db.compliance_docs.find_one(
            {"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0}
        )

    @docs_router.delete("/docs/{doc_id}")
    async def delete_doc(doc_id: str, current_user=Depends(get_current_user)):
        doc = await app_db.compliance_docs.find_one(
            {"doc_id": doc_id, **owner_view(current_user)})
        if not doc:
            raise HTTPException(404, "Document not found")
        if doc.get("status") != "archived":
            await app_db.compliance_docs.update_one(
                {"doc_id": doc_id, **owner_view(current_user)},
                {"$set": {"status": "archived",
                          "archived_at": datetime.now(timezone.utc).isoformat()}})
            return {"archived": True}
        await app_db.compliance_docs.delete_one(
            {"doc_id": doc_id, **owner_view(current_user)})
        return {"deleted": True}

    @docs_router.post("/docs/{doc_id}/ai-draft")
    async def ai_draft(doc_id: str, current_user=Depends(get_current_user)):
        doc = await app_db.compliance_docs.find_one(
            {"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Document not found")
        spec = DOC_TYPES.get(doc.get("doc_type"))
        if not spec or not spec.get("ai_prompt"):
            raise HTTPException(400, "AI draft not available for this doc type")
        system = ("You are a senior Australian WHS consultant. Output ONLY valid JSON "
                  "matching the requested schema, no prose.")
        # Context from existing doc fields
        ctx = {k: v for k, v in doc.items() if k in
               ("task", "activity", "site", "site_name", "topic", "trade", "worker_role", "company_name")}
        user_prompt = f"Context: {_json.dumps(ctx)}\n\nSchema: {spec['ai_prompt']}"
        res = await _call_claude(system, user_prompt, {}, llm_chat_cls, user_message_cls, llm_key)
        return res or {}

    @docs_router.get("/docs/{doc_id}/pdf")
    async def get_pdf(doc_id: str, current_user=Depends(get_current_user)):
        doc = await app_db.compliance_docs.find_one(
            {"doc_id": doc_id, **owner_view(current_user)}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Document not found")
        spec = DOC_TYPES.get(doc.get("doc_type"))
        if not spec:
            raise HTTPException(400, "Unknown doc type")
        try:
            from weasyprint import HTML
        except Exception:
            raise HTTPException(503, "PDF engine unavailable")
        html = spec["pdf"](doc)
        from branding import get_logo, logo_html
        from data_isolation import account_id_for as _acct
        _logo = await get_logo(app_db, _acct(current_user))
        html = re.sub(r"(<body[^>]*>)", lambda m: m.group(1) + logo_html(_logo), html, count=1)
        try:
            pdf_bytes = await asyncio.wait_for(
                asyncio.to_thread(lambda: HTML(string=html).write_pdf()),
                timeout=30.0,
            )
        except asyncio.TimeoutError:
            raise HTTPException(504, "PDF generation timed out")
        return Response(
            content=pdf_bytes, media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{doc.get("reference")}.pdf"'})

    return docs_router
