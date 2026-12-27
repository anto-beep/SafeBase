"""Account scoped file storage (logos, record attachments, support screenshots) on Emergent object storage."""
import asyncio
import os
import uuid
from datetime import datetime, timezone

import jwt
import safe_upload
import requests
from fastapi import Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response

from data_isolation import account_id_for, role_tier

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP = "safebase"
ALLOWED = {"image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml", "application/pdf", "text/plain", "text/csv",
           "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
           "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "video/mp4", "video/quicktime"}
ALLOWED |= {"audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg"}
EXT = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "application/pdf": "pdf",
       "text/plain": "txt", "text/csv": "csv", "application/msword": "doc", "application/vnd.ms-excel": "xls",
       "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "video/mp4": "mp4", "video/quicktime": "mov",
       "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav", "audio/ogg": "ogg"}
_key = {"v": None}


def _init(force=False):
    if _key["v"] and not force:
        return _key["v"]
    r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": os.environ["EMERGENT_LLM_KEY"]}, timeout=30)
    r.raise_for_status()
    _key["v"] = r.json()["storage_key"]
    return _key["v"]


def _put(path, data, ctype):
    for attempt in (0, 1):
        r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": _init(force=attempt == 1), "Content-Type": ctype}, data=data, timeout=120)
        if r.status_code == 404 and attempt == 0:
            continue
        r.raise_for_status()
        return r.json()


def _get(path):
    for attempt in (0, 1):
        r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": _init(force=attempt == 1)}, timeout=60)
        if r.status_code == 404 and attempt == 0:
            continue
        r.raise_for_status()
        return r.content


def public_file(doc):
    return {k: doc.get(k) for k in ("file_id", "filename", "content_type", "size", "record_type", "record_id", "purpose", "uploaded_by_name", "created_at")}


def register_file_routes(api_router, *, db, get_current_user_dep, jwt_secret, jwt_algo):
    async def save(file: UploadFile, user, record_type, record_id, purpose):
        data = await file.read(safe_upload.LIMITS["other"] + 1)
        if len(data) > safe_upload.LIMITS["other"]:
            raise HTTPException(400, "Files must be 20 MB or smaller.")
        try:
            ctype = safe_upload.check(data, file.filename or "file", ALLOWED)
        except safe_upload.MalwareFound as e:
            from security import alert
            who = getattr(user, "email", None) or f"public:{account_id_for(user)}"
            await alert(db, "malware_upload", f"Blocked upload '{file.filename}' from {who} ({getattr(user, 'name', '')}): {e}", who)
            await db.security_alerts.update_one({"kind": "malware_upload", "key": who, "resolved": False}, {"$set": {"severity": "critical", "account_id": account_id_for(user)}})
            raise HTTPException(400, "This file failed our virus check and was not saved. Your administrator has been told.")
        acct = account_id_for(user)
        ext = EXT.get(ctype, "bin")
        res = await asyncio.to_thread(_put, f"{APP}/{acct}/{uuid.uuid4().hex}.{ext}", data, ctype)
        doc = {"file_id": f"fil_{uuid.uuid4().hex[:12]}", "account_id": acct, "storage_path": res["path"], "filename": file.filename,
               "content_type": ctype, "size": len(data), "record_type": record_type or None, "record_id": record_id or None,
               "purpose": purpose or "attachment", "uploaded_by": user.user_id, "uploaded_by_name": user.name,
               "is_deleted": False, "created_at": datetime.now(timezone.utc).isoformat()}
        await db.files.insert_one(doc)
        return public_file(doc)

    @api_router.post("/public/incident-files/{token}")
    async def public_upload(token: str, file: UploadFile = File(...)):
        from types import SimpleNamespace
        owner = await db.users.find_one({"public_incident_token": token}, {"_id": 0, "user_id": 1})
        if not owner:
            raise HTTPException(404, "This incident reporting link is not valid")
        if not (file.content_type or "").startswith(("image/", "video/")) and file.content_type != "application/pdf":
            raise HTTPException(400, "Attach photos, videos or PDF files only.")
        who = SimpleNamespace(user_id=None, name="Member of the public", account_id=owner["user_id"])
        return await save(file, who, "public_incident_pending", token, "attachment")

    @api_router.post("/files")
    async def upload(file: UploadFile = File(...), record_type: str = Form(""), record_id: str = Form(""), purpose: str = Form(""),
                     current_user=Depends(get_current_user_dep)):
        return await save(file, current_user, record_type, record_id, purpose)

    @api_router.get("/files")
    async def list_files(record_type: str, record_id: str, current_user=Depends(get_current_user_dep)):
        rows = await db.files.find({"account_id": account_id_for(current_user), "record_type": record_type, "record_id": record_id, "is_deleted": False},
                                   {"_id": 0}).sort("created_at", -1).to_list(200)
        return {"files": [public_file(r) for r in await visible(rows, current_user)]}

    async def visible(rows, user):
        inc_ids = {(r.get("record_id") or "").split(":")[0] for r in rows if (r.get("record_type") or "").startswith("incident")} - {""}
        hidden = set()
        if inc_ids:
            acct, tier = account_id_for(user), role_tier(user)
            async for d in db.incident_workflow.find({"incident_id": {"$in": list(inc_ids)}}, {"_id": 0, "incident_id": 1, "restricted_to": 1, "reporter_id": 1, "user_id": 1}):
                mine = user.user_id in (d.get("restricted_to") or []) or d.get("reporter_id") == user.user_id
                if not (mine or (not d.get("restricted_to") and tier >= 2 and d.get("user_id") == acct)):
                    hidden.add(d["incident_id"])
        return [r for r in rows if (r.get("record_id") or "").split(":")[0] not in hidden or not (r.get("record_type") or "").startswith("incident")]

    @api_router.get("/files-library")
    async def files_library(current_user=Depends(get_current_user_dep)):
        q = {"account_id": account_id_for(current_user), "is_deleted": False, "purpose": {"$nin": ["logo", "support"]}, "record_type": {"$ne": "support_ticket"}}
        if role_tier(current_user) < 2:
            q["uploaded_by"] = current_user.user_id
        rows = await db.files.find(q, {"_id": 0}).sort("created_at", -1).to_list(300)
        return {"files": [public_file(r) for r in await visible(rows, current_user)]}

    @api_router.post("/files/attach")
    async def attach(body: dict, current_user=Depends(get_current_user_dep)):
        ids = body.get("file_ids") or []
        if body.get("copy"):
            acct = account_id_for(current_user)
            src = await visible(await db.files.find({"file_id": {"$in": ids}, "account_id": acct, "is_deleted": False}, {"_id": 0}).to_list(50), current_user)
            for d in src:
                await db.files.insert_one({**d, "file_id": f"fil_{uuid.uuid4().hex[:12]}", "record_type": body.get("record_type"), "record_id": body.get("record_id"), "created_at": datetime.now(timezone.utc).isoformat()})
            return {"attached": len(src)}
        q = {"file_id": {"$in": ids}, "account_id": account_id_for(current_user), "is_deleted": False}
        if role_tier(current_user) < 2:
            q["uploaded_by"] = current_user.user_id
        ids = [f["file_id"] for f in await visible(await db.files.find(q, {"_id": 0}).to_list(50), current_user)]
        await db.files.update_many({"file_id": {"$in": ids}, "account_id": account_id_for(current_user)},
                                   {"$set": {"record_type": body.get("record_type"), "record_id": body.get("record_id")}})
        return {"attached": len(ids)}

    async def _user_from(request, auth):
        hdr = request.headers.get("authorization", "")
        token = hdr.split(" ", 1)[1].strip() if hdr.lower().startswith("bearer ") else auth
        if not token:
            raise HTTPException(401, "Sign in to open this file")
        sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0, "user_id": 1})
        uid = (sess or {}).get("user_id")
        if not uid:
            try:
                uid = jwt.decode(token, jwt_secret, algorithms=[jwt_algo]).get("user_id")
            except Exception:
                raise HTTPException(401, "Sign in to open this file")
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "user_id": 1, "account_id": 1})
        if not u:
            raise HTTPException(401, "Sign in to open this file")
        return u.get("account_id") or u["user_id"]

    @api_router.get("/files/{file_id}")
    async def download(file_id: str, request: Request, auth: str = Query(None), download: int = Query(0)):
        acct = await _user_from(request, auth)
        doc = await db.files.find_one({"file_id": file_id, "is_deleted": False}, {"_id": 0})
        if not doc or doc["account_id"] != acct:
            raise HTTPException(404, "File not found")
        data = await asyncio.to_thread(_get, doc["storage_path"])
        disp = "attachment" if download else "inline"
        return Response(content=data, media_type=doc["content_type"], headers={"Content-Disposition": f'{disp}; filename="{doc["filename"]}"', "Cache-Control": "private, max-age=3600"})

    @api_router.delete("/files/{file_id}")
    async def remove(file_id: str, current_user=Depends(get_current_user_dep)):
        r = await db.files.update_one({"file_id": file_id, "account_id": account_id_for(current_user)},
                                      {"$set": {"is_deleted": True, "deleted_at": datetime.now(timezone.utc).isoformat(), "deleted_by": current_user.user_id}})
        if not r.matched_count:
            raise HTTPException(404, "File not found")
        return {"ok": True}

    @api_router.post("/files/{file_id}/restore")
    async def restore_file(file_id: str, current_user=Depends(get_current_user_dep)):
        await db.files.update_one({"file_id": file_id, "account_id": account_id_for(current_user)}, {"$set": {"is_deleted": False, "deleted_at": None}})
        return {"ok": True}

    @api_router.post("/branding/logo")
    async def upload_logo(file: UploadFile = File(...), current_user=Depends(get_current_user_dep)):
        if not (file.content_type or "").startswith("image/"):
            raise HTTPException(400, "Upload your logo as a PNG, JPG, SVG or WebP image.")
        f = await save(file, current_user, "account", account_id_for(current_user), "logo")
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": {"logo_file_id": f["file_id"]}})
        return f

    @api_router.put("/branding")
    async def save_branding(body: dict, current_user=Depends(get_current_user_dep)):
        upd = {k: body[k] for k in ("brand_color",) if k in body}
        if "remove_logo" in body and body["remove_logo"]:
            upd["logo_file_id"] = None
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": upd})
        return {"ok": True, **upd}

    @api_router.get("/upload-scanner/status")
    async def scanner_status(current_user=Depends(get_current_user_dep)):
        return await asyncio.to_thread(safe_upload.scanner_status)

    @api_router.get("/branding/logo-data")
    async def logo_data(current_user=Depends(get_current_user_dep)):
        """The business logo as a data URL, for the phone app header."""
        import base64
        owner = await db.users.find_one({"user_id": account_id_for(current_user)}, {"_id": 0, "logo_file_id": 1, "company_name": 1, "business_name": 1})
        fid = (owner or {}).get("logo_file_id")
        doc = await db.files.find_one({"file_id": fid, "is_deleted": False}, {"_id": 0}) if fid else None
        if not doc:
            return {"data_url": None, "file_id": None}
        data = await asyncio.to_thread(_get, doc["storage_path"])
        return {"file_id": fid, "data_url": f"data:{doc['content_type']};base64,{base64.b64encode(data).decode()}",
                "company_name": (owner or {}).get("business_name") or (owner or {}).get("company_name")}

    @api_router.get("/branding")
    async def get_branding(current_user=Depends(get_current_user_dep)):
        owner = await db.users.find_one({"user_id": account_id_for(current_user)}, {"_id": 0, "logo_file_id": 1, "brand_color": 1, "company_name": 1, "business_name": 1})
        return {"logo_file_id": (owner or {}).get("logo_file_id"), "brand_color": (owner or {}).get("brand_color"),
                "company_name": (owner or {}).get("business_name") or (owner or {}).get("company_name")}
