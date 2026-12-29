"""
Site / Location Register, account-wide list of sites that can be attached
to incidents, risks, SWMS, inspections, and toolbox talks.

Each site stores its name, formatted address (from Google Places), lat/lng,
geofence radius (m), site contact, and free-form notes. The account_id field
is used for tenant isolation; visibility is account-wide so any user in the
account can pick the site.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query


from policy import require_cap, site_scope


COMMON_REQUIRED = [("name", "Name"), ("site_type", "Type"), ("address", "Address"), ("state", "State or territory"),
                   ("site_contact_name", "Contact name"), ("site_contact_phone", "Contact phone"), ("site_contact_email", "Contact email")]
YN = ["Yes", "No"]
PROFILES = {
    "trades": ("Sites", "Site", ["Construction site", "Workshop", "Yard or depot", "Office", "Client premises"], [
        ("principal_contractor", "Principal contractor", "text", True, None), ("project_value", "Project value (A$)", "text", False, None),
        ("start_date", "Start date", "date", True, None), ("end_date", "Expected finish date", "date", False, None),
        ("high_risk_work", "High risk construction work on site", "select", True, YN), ("assembly_point", "Emergency assembly point", "text", True, None),
        ("first_aid_location", "First aid kit location", "text", True, None)]),
    "hospitality": ("Venues", "Venue", ["Restaurant", "Cafe", "Bar or pub", "Hotel", "Catering kitchen", "Club"], [
        ("council", "Local council", "text", True, None), ("food_licence", "Food business licence number", "text", True, None),
        ("council_category", "Council category", "select", True, ["Category one", "Category two", "Not yet categorised"]),
        ("liquor_licence", "Liquor licence number", "text", False, None), ("capacity", "Seating capacity", "text", True, None),
        ("trading_hours", "Trading hours", "text", True, None), ("assembly_point", "Emergency assembly point", "text", True, None)]),
    "transport": ("Depots and Facilities", "Depot or Facility", ["Depot", "Warehouse", "Distribution centre", "Yard", "Office"], [
        ("fleet_size", "Vehicles based here", "text", True, None), ("dangerous_goods", "Dangerous goods stored", "select", True, YN),
        ("loading_docks", "Loading docks", "text", False, None), ("operating_hours", "Operating hours", "text", True, None),
        ("forklifts", "Forklifts or mobile plant on site", "select", True, YN), ("assembly_point", "Emergency assembly point", "text", True, None)]),
    "healthcare": ("Facilities", "Facility", ["Residential Aged Care", "Home care office", "NDIS supported living house", "Clinic", "Day program"], [
        ("provider_number", "Provider or registration number", "text", True, None),
        ("registration_category", "Registration category", "text", True, None), ("beds", "Beds or active participants", "text", True, None),
        ("clinical_lead", "Clinical lead or manager", "text", True, None), ("after_hours_contact", "After hours contact number", "text", True, None),
        ("assembly_point", "Emergency assembly point", "text", True, None)]),
    "retail": ("Stores", "Store", ["Supermarket", "Specialty store", "Shopping centre tenancy", "Franchise store", "Warehouse outlet"], [
        ("store_manager", "Store manager", "text", True, None), ("trading_hours", "Trading hours", "text", True, None),
        ("food_counter", "Deli, bakery or hot food counter", "select", True, YN), ("age_restricted", "Sells alcohol, tobacco or vapes", "select", True, YN),
        ("single_staffed", "Opens, closes or trades with one person", "select", True, YN), ("assembly_point", "Emergency assembly point", "text", True, None)]),
}


def register_sites_routes(api_router: APIRouter, *, db, get_current_user_dep,
                          account_id_for_fn, logger):

    @api_router.get("/sites")
    async def list_sites(active_only: bool = Query(True),
                          current_user=Depends(get_current_user_dep)):
        flt = {"account_id": account_id_for_fn(current_user)}
        if active_only:
            flt["status"] = {"$ne": "archived"}
        ids = site_scope(current_user)
        if ids is not None:
            flt["site_id"] = {"$in": ids}
        rows = await db.sites.find(flt, {"_id": 0}).sort("name", 1).to_list(2000)
        return rows

    @api_router.get("/sites/profile")
    async def site_profile(current_user=Depends(get_current_user_dep)):
        ind = getattr(current_user, "industry", None) or "trades"
        label, singular, types, fields = PROFILES.get(ind, PROFILES["trades"])
        return {"industry": ind, "label": label, "singular": singular, "types": types, "fields": [{"key": k, "label": l, "type": t, "required": r, "options": o} for k, l, t, r, o in fields],
                "common_required": [{"key": k, "label": l} for k, l in COMMON_REQUIRED]}

    @api_router.get("/sites/readiness")
    async def site_readiness(current_user=Depends(get_current_user_dep)):
        ind = getattr(current_user, "industry", None) or "trades"
        _, _, _, fields = PROFILES.get(ind, PROFILES["trades"])
        flt = {"account_id": account_id_for_fn(current_user), "status": {"$ne": "archived"}}
        ids = site_scope(current_user)
        if ids is not None:
            flt["site_id"] = {"$in": ids}
        rows = await db.sites.find(flt, {"_id": 0}).to_list(1000)
        out = []
        for r in rows:
            d = r.get("details") or {}
            miss = [l for k, l in COMMON_REQUIRED if not str(r.get(k) or "").strip()] + [l for k, l, _, req, _ in fields if req and not str(d.get(k) or "").strip()]
            total = len(COMMON_REQUIRED) + sum(1 for f in fields if f[3])
            out.append({"site_id": r["site_id"], "name": r.get("name"), "missing": miss, "complete_pct": round((total - len(miss)) * 100 / total)})
        out.sort(key=lambda x: -len(x["missing"]))
        return {"rows": out, "incomplete": sum(1 for x in out if x["missing"]), "total": len(out)}

    def _validate(user, data):
        ind = getattr(user, "industry", None) or "trades"
        _, singular, _, fields = PROFILES.get(ind, PROFILES["trades"])
        details = data.get("details") or {}
        miss = [l for k, l in COMMON_REQUIRED if not str(data.get(k) or "").strip()]
        miss += [l for k, l, _, r, _ in fields if r and not str(details.get(k) or "").strip()]
        if miss:
            raise HTTPException(400, f"Complete the required fields: {', '.join(miss)}")
        if "@" not in str(data.get("site_contact_email") or ""):
            raise HTTPException(400, "Contact email: enter a valid email address")
        return {k: (str(details.get(k)).strip() if details.get(k) is not None else "") for k, *_ in fields}

    @api_router.post("/sites")
    async def create_site(body: dict, current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records", "Your access lets you view sites but not add them.")
        from policy import group_of
        if group_of(current_user) == "supervisor":
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Supervisors cannot create projects. Ask the owner or a manager."})
        name = (body.get("name") or "").strip()
        from plan_gates import assert_site_room
        await assert_site_room(db, current_user)
        details = _validate(current_user, body)
        now = datetime.now(timezone.utc).isoformat()
        site = {
            "site_id": f"site_{uuid.uuid4().hex[:10]}",
            "account_id": account_id_for_fn(current_user),
            "user_id": current_user.user_id,
            "name": name,
            "address": body.get("address") or "",
            "lat": body.get("lat"),
            "lng": body.get("lng"),
            "place_id": body.get("place_id"),
            "geofence_radius_m": int(body.get("geofence_radius_m") or 0),
            "state": (body.get("state") or "").upper(),
            "site_contact_name": body.get("site_contact_name") or "",
            "site_contact_phone": body.get("site_contact_phone") or "",
            "site_contact_email": body.get("site_contact_email") or "",
            "notes": body.get("notes") or "",
            "site_type": (body.get("site_type") or "").strip(),
            "details": details,
            "status": "active",
            "created_at": now,
            "updated_at": now,
            "created_by_name": current_user.name,
        }
        await db.sites.insert_one({**site})
        return site

    @api_router.patch("/sites/{site_id}")
    async def update_site(site_id: str, body: dict,
                          current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records", "Your access lets you view sites but not change them.")
        flt = {"site_id": site_id, "account_id": account_id_for_fn(current_user)}
        existing = await db.sites.find_one(flt)
        if not existing:
            raise HTTPException(404, "site not found")
        if existing.get("status") == "archived" and body.get("status") not in (None, "archived"):
            from plan_gates import assert_site_room
            await assert_site_room(db, current_user)
        allowed = {"name", "site_type", "address", "state", "lat", "lng", "place_id", "geofence_radius_m", "site_contact_name", "site_contact_phone", "site_contact_email", "notes", "details", "status", "suburb", "postcode", "abn"}
        body = {k: v for k, v in body.items() if k in allowed}
        merged_in = {**existing, **body, "details": {**(existing.get("details") or {}), **(body.get("details") or {})}}
        body["details"] = _validate(current_user, merged_in)
        if "state" in body:
            body["state"] = (body.get("state") or "").upper()
        body["updated_at"] = datetime.now(timezone.utc).isoformat()
        await db.sites.update_one(flt, {"$set": body})
        merged = await db.sites.find_one(flt, {"_id": 0})
        return merged

    @api_router.delete("/sites/{site_id}")
    async def archive_site(site_id: str,
                            current_user=Depends(get_current_user_dep)):
        require_cap(current_user, "manage_records", "Your access lets you view sites but not archive them.")
        flt = {"site_id": site_id, "account_id": account_id_for_fn(current_user)}
        res = await db.sites.update_one(
            flt,
            {"$set": {"status": "archived",
                       "updated_at": datetime.now(timezone.utc).isoformat()}},
        )
        if res.matched_count == 0:
            raise HTTPException(404, "site not found")
        return {"archived": True}
