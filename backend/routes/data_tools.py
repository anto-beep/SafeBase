"""Screen insights with filters, multi register exports, and cross register custom dashboards."""
import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from data_isolation import account_id_for, role_tier
from registers import REGISTERS, STATUS_FIELDS, SITE_FIELDS, build_query, fields_for, flat, group_counts, row_summary, scope, humanise

SHARE_ROLES = ("owner", "admin", "safety", "safety_manager", "manager")


def _first_field(sample, fields):
    return next((f for f in fields if sample and sample.get(f) not in (None, "")), fields[0])


def register_data_tool_routes(api_router, *, db, get_current_user_dep):
    def reg(key):
        if key not in REGISTERS:
            raise HTTPException(404, "Unknown register")
        return REGISTERS[key]

    @api_router.get("/explore/registers")
    async def list_registers(current_user=Depends(get_current_user_dep)):
        sc = await scope(db, current_user)
        out = []
        for k, (label, coll, *_r) in REGISTERS.items():
            n = await db[coll].count_documents(sc)
            out.append({"key": k, "label": label, "count": n})
        return {"registers": out}

    @api_router.get("/explore/{key}")
    async def explore(key: str, state: str = "active", q: str = "", status: str = "", site: str = "", date_from: str = "", date_to: str = "",
                      group: str = "", group_value: str = "", page: int = 1, cols: str = "", current_user=Depends(get_current_user_dep)):
        label, coll, idf, _t = reg(key)
        sc = await scope(db, current_user)
        sample = await db[coll].find_one(sc, {"_id": 0}) or {}
        sf = _first_field(sample, STATUS_FIELDS)
        sitef = _first_field(sample, SITE_FIELDS)
        filters = {}
        if status:
            filters[sf] = status
        if site:
            filters[sitef] = site
        if group and group_value:
            filters[group] = None if group_value == "Not set" else group_value
        query = build_query(sc, state, q, {k: v for k, v in filters.items() if k != "created_at"}, date_from, date_to)
        if group == "created_at" and group_value:
            query["$and"].append({"created_at": {"$regex": f"^{group_value}"}})
        total = await db[coll].count_documents(query)
        docs = await db[coll].find(query, {"_id": 0}).sort("created_at", -1).skip((max(page, 1) - 1) * 50).limit(50).to_list(50)
        base = build_query(sc, state, q, {}, date_from, date_to)
        states = {s: await db[coll].count_documents(build_query(sc, s)) for s in ("active", "archived", "deleted")}
        return {
            "key": key, "label": label, "total": total, "page": page, "status_field": sf, "site_field": sitef, "states": states,
            "rows": [{**row_summary(key, d), "values": {c: flat(d).get(c) for c in cols.split(",") if c}} for d in docs],
            "fields": await fields_for(db, coll, sc),
            "charts": {
                "by_status": await group_counts(db, coll, base, sf),
                "by_month": await group_counts(db, coll, base, "created_at", by_month=True),
                "by_site": await group_counts(db, coll, base, sitef, limit=8),
            },
        }

    async def _record(key, rid, user):
        label, coll, idf, _t = reg(key)
        sc = await scope(db, user)
        q = {"$and": [sc, {"$or": [{idf: rid}, {"id": rid}]}]}
        doc = await db._db[coll].find_one(q, {"_id": 0}) if hasattr(db, "_db") else await db[coll].find_one(q, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Record not found")
        mine = user.user_id in (doc.get("created_by"), doc.get("created_by_user_id"), doc.get("created_by_id"), doc.get("user_id"))
        if role_tier(user) < 1 and not mine:
            raise HTTPException(403, "Only the person who created this record or a supervisor and above can change it")
        return coll, idf, doc

    @api_router.get("/explore/{key}/{rid}")
    async def record_detail(key: str, rid: str, current_user=Depends(get_current_user_dep)):
        label, coll, idf, _t = reg(key)
        sc = await scope(db, current_user)
        raw = db._db if hasattr(db, "_db") else db
        doc = await raw[coll].find_one({"$and": [sc, {"$or": [{idf: rid}, {"id": rid}]}]}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Record not found")
        skip = ("_id", "account_id", "user_id", "password", "hash", "token")
        return {"key": key, "label": label, "summary": row_summary(key, doc),
                "fields": [{"key": k, "label": humanise(k), "value": v} for k, v in flat(doc).items() if not any(x in k for x in skip) and v not in (None, "", [], {})]}

    @api_router.post("/explore/{key}/{rid}/delete")
    async def delete_record(key: str, rid: str, current_user=Depends(get_current_user_dep)):
        coll, idf, doc = await _record(key, rid, current_user)
        today = datetime.now(timezone.utc).date().isoformat()
        if key in ("incidents", "legacy_incidents", "regulator_cases") and (doc.get("notifiable") or doc.get("notify_regulator") or doc.get("severity") in ("serious", "critical")):
            raise HTTPException(409, "Notifiable incident records must be kept for at least five years under the WHS Regulations. Close or archive it instead.")
        if key == "health_records" and str(doc.get("retention_until") or "9999") > today:
            raise HTTPException(409, f"Health monitoring records must be kept until {doc.get('retention_until')}. Archive the worker instead.")
        now = datetime.now(timezone.utc).isoformat()
        raw = db._db if hasattr(db, "_db") else db
        await raw[coll].update_one({idf: doc.get(idf)} if doc.get(idf) else {"id": doc.get("id")}, {"$set": {"deleted_at": now, "is_deleted": True, "deleted_by": current_user.user_id}})
        await raw.audit_log.insert_one({"audit_id": f"aud_{uuid.uuid4().hex[:12]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id, "action": "delete", "record_type": key, "record_id": rid, "at": now})
        return {"ok": True, "state": "deleted"}

    @api_router.post("/explore/{key}/{rid}/restore")
    async def restore_record(key: str, rid: str, current_user=Depends(get_current_user_dep)):
        coll, idf, doc = await _record(key, rid, current_user)
        now = datetime.now(timezone.utc).isoformat()
        raw = db._db if hasattr(db, "_db") else db
        await raw[coll].update_one({idf: doc.get(idf)} if doc.get(idf) else {"id": doc.get("id")}, {"$set": {"deleted_at": None, "is_deleted": False, "restored_at": now, "restored_by": current_user.user_id}})
        await raw.audit_log.insert_one({"audit_id": f"aud_{uuid.uuid4().hex[:12]}", "account_id": account_id_for(current_user), "user_id": current_user.user_id, "action": "restore", "record_type": key, "record_id": rid, "at": now})
        return {"ok": True, "state": "active"}

    @api_router.get("/exports/registers")
    async def export_registers(current_user=Depends(get_current_user_dep)):
        return await list_registers(current_user)

    @api_router.get("/exports/download")
    async def export_download(registers: str = Query(...), fmt: str = "csv", state: str = "all", current_user=Depends(get_current_user_dep)):
        keys = [k for k in registers.split(",") if k in REGISTERS]
        if not keys:
            raise HTTPException(400, "Choose at least one register")
        sc = await scope(db, current_user)
        sheets = {}
        for k in keys:
            label, coll, *_r = REGISTERS[k]
            rows = [flat(d) | {"record_state": row_summary(k, d)["state"]} async for d in db[coll].find(build_query(sc, state), {"_id": 0}).limit(20000)]
            cols = []
            for r in rows:
                cols += [c for c in r if c not in cols]
            sheets[label] = (cols, rows)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
        if fmt == "xlsx":
            from openpyxl import Workbook
            from openpyxl.styles import Font, PatternFill
            wb = Workbook()
            wb.remove(wb.active)
            for name, (cols, rows) in sheets.items():
                ws = wb.create_sheet(name[:31])
                ws.append([humanise(c) for c in cols] or ["No records"])
                for c in ws[1]:
                    c.font = Font(bold=True, color="FFFFFF")
                    c.fill = PatternFill("solid", fgColor="3730A3")
                for r in rows:
                    ws.append([str(r.get(c)) if isinstance(r.get(c), (dict, list)) else r.get(c) for c in cols])
                ws.freeze_panes = "A2"
                for i, c in enumerate(cols, 1):
                    ws.column_dimensions[ws.cell(1, i).column_letter].width = min(40, max(12, len(humanise(c)) + 2))
            buf = io.BytesIO()
            wb.save(buf)
            buf.seek(0)
            return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                     headers={"Content-Disposition": f'attachment; filename="safebase-export-{stamp}.xlsx"'})
        if len(sheets) > 1:
            import zipfile
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                for name, (cols, rows) in sheets.items():
                    s = io.StringIO()
                    w = csv.writer(s)
                    w.writerow([humanise(c) for c in cols])
                    for r in rows:
                        w.writerow([r.get(c, "") for c in cols])
                    z.writestr(f"{name}.csv", s.getvalue())
            buf.seek(0)
            return StreamingResponse(buf, media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="safebase-export-{stamp}.zip"'})
        name, (cols, rows) = next(iter(sheets.items()))
        s = io.StringIO()
        w = csv.writer(s)
        w.writerow([humanise(c) for c in cols])
        for r in rows:
            w.writerow([r.get(c, "") for c in cols])
        return StreamingResponse(iter([s.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}-{stamp}.csv"'})

    # Custom dashboards
    @api_router.get("/custom-dash/sources")
    async def sources(current_user=Depends(get_current_user_dep)):
        sc = await scope(db, current_user)
        out = []
        for k, (label, coll, *_r) in REGISTERS.items():
            if await db[coll].count_documents(sc, limit=1):
                out.append({"key": k, "label": label, "fields": await fields_for(db, coll, sc)})
        return {"sources": out}

    def can_share(user):
        return (getattr(user, "role_variant", None) or getattr(user, "role", "") or "").lower() in SHARE_ROLES or role_tier(user) >= 2

    async def visible(user):
        acct = account_id_for(user)
        role = (getattr(user, "role_variant", None) or getattr(user, "role", "") or "").lower()
        return {"account_id": acct, "deleted_at": None, "$or": [{"created_by": user.user_id}, {"shared_roles": role}, {"shared_roles": "everyone"}]}

    @api_router.get("/custom-dash")
    async def list_dash(current_user=Depends(get_current_user_dep)):
        rows = await db.custom_dashboards.find(await visible(current_user), {"_id": 0}).sort("updated_at", -1).to_list(200)
        return {"dashboards": rows, "can_share": can_share(current_user), "roles": ["everyone", "owner", "admin", "safety", "manager", "supervisor", "worker"]}

    @api_router.post("/custom-dash")
    async def create_dash(body: dict, current_user=Depends(get_current_user_dep)):
        if not (body.get("name") or "").strip():
            raise HTTPException(400, "Name the dashboard")
        now = datetime.now(timezone.utc).isoformat()
        doc = {"dash_id": f"cdb_{uuid.uuid4().hex[:10]}", "account_id": account_id_for(current_user), "name": body["name"].strip(),
               "widgets": body.get("widgets") or [], "shared_roles": body.get("shared_roles") if can_share(current_user) else [],
               "created_by": current_user.user_id, "created_by_name": current_user.name, "created_at": now, "updated_at": now, "deleted_at": None}
        await db.custom_dashboards.insert_one(doc)
        doc.pop("_id", None)
        return doc

    @api_router.put("/custom-dash/{dash_id}")
    async def update_dash(dash_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        d = await db.custom_dashboards.find_one({"dash_id": dash_id, "account_id": account_id_for(current_user), "deleted_at": None})
        if not d:
            raise HTTPException(404, "Dashboard not found")
        if d["created_by"] != current_user.user_id and not can_share(current_user):
            raise HTTPException(403, "Only the person who built this dashboard can change it")
        upd = {k: body[k] for k in ("name", "widgets") if k in body}
        if "shared_roles" in body:
            if not can_share(current_user):
                raise HTTPException(403, "Only owners, admins and safety owners can share dashboards")
            upd["shared_roles"] = body["shared_roles"]
        upd["updated_at"] = datetime.now(timezone.utc).isoformat()
        await db.custom_dashboards.update_one({"dash_id": dash_id}, {"$set": upd})
        return {**{k: v for k, v in d.items() if k != "_id"}, **upd}

    @api_router.delete("/custom-dash/{dash_id}")
    async def delete_dash(dash_id: str, current_user=Depends(get_current_user_dep)):
        r = await db.custom_dashboards.update_one({"dash_id": dash_id, "account_id": account_id_for(current_user), "created_by": current_user.user_id},
                                                  {"$set": {"deleted_at": datetime.now(timezone.utc).isoformat()}})
        if not r.matched_count:
            raise HTTPException(404, "Dashboard not found")
        return {"ok": True}

    @api_router.post("/custom-dash/{dash_id}/restore")
    async def restore_dash(dash_id: str, current_user=Depends(get_current_user_dep)):
        await db.custom_dashboards.update_one({"dash_id": dash_id, "account_id": account_id_for(current_user), "created_by": current_user.user_id}, {"$set": {"deleted_at": None}})
        return {"ok": True}

    @api_router.get("/custom-dash/{dash_id}/render")
    async def render(dash_id: str, current_user=Depends(get_current_user_dep)):
        d = await db.custom_dashboards.find_one({**await visible(current_user), "dash_id": dash_id}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Dashboard not found")
        # Shared viewers see everything the creator sees: the whole account, without site limits.
        sc = await scope(db, current_user)
        out = []
        for w in d["widgets"]:
            if w.get("source") not in REGISTERS:
                continue
            coll = REGISTERS[w["source"]][1]
            q = build_query(sc, w.get("state") or "active", None, w.get("filters") or {})
            chart = w.get("chart") or "bar"
            if chart == "number":
                data = [{"key": "Total", "count": await db[coll].count_documents(q)}]
            else:
                field = w.get("group_by") or "status"
                data = await group_counts(db, coll, q, field, by_month=field.endswith("_at") or field == "date", limit=12)
            out.append({**w, "data": data})
        return {**d, "widgets": out}
