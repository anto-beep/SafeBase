"""Field dictionary (launch spec prompt 11), trades and construction first.

Three kinds, enforced in code:
- creation: the record cannot save without it.
- before_use: the record saves, but what it feeds is BLOCKED until filled; the block names the field and why.
- progressive: asked when first needed, with the reason attached.
"""
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for

HRCW = [
    "Risk of a person falling more than 2 metres", "Work on a telecommunication tower", "Demolition of an element that is load bearing",
    "Demolition related to the physical integrity of a structure", "Disturbing or likely to disturb asbestos",
    "Temporary load bearing support for structural alterations or repairs", "Work in or near a confined space",
    "Work in or near a shaft or trench deeper than 1.5 metres, or a tunnel", "Use of explosives",
    "Work on or near pressurised gas distribution mains or piping", "Work on or near chemical, fuel or refrigerant lines",
    "Work on or near energised electrical installations or services", "Work in an area that may have a contaminated or flammable atmosphere",
    "Tilt up or precast concrete elements", "Work on, in or adjacent to a road, railway or shipping lane in use",
    "Work in an area with movement of powered mobile plant", "Work in or near water or liquid with a risk of drowning",
    "Diving work",
]
HRCW_VIC_EXTRA = ["Work in an area with artificial extremes of temperature"]
THRESHOLD = {"VIC": 350000}
DEFAULT_THRESHOLD = 250000

F = lambda key, label, kind, reason="", ftype="text", opts=None: {"key": key, "label": label, "kind": kind, "reason": reason, "type": ftype, "options": opts}  # noqa: E731

DICTIONARY = {
    "business": [
        F("company_name", "Legal entity name", "creation"),
        F("primary_state", "Primary state or territory", "creation", ftype="state"),
        F("industry", "Industry", "creation"),
        F("abn", "ABN", "before_use", "Every generated document carries your ABN."),
        F("registered_address", "Registered address", "before_use", "Documents and regulator notices need a registered address."),
        F("postal_address", "Postal address", "before_use", "Regulators send written notices here."),
        F("officers", "Officers and responsible persons", "before_use", "Officers carry a personal due diligence duty and are named in plans.", "textarea"),
        F("whs_representative", "WHS representative", "before_use", "Named in your WHS plan and on site signage."),
        F("emergency_contact", "Emergency contact and after hours number", "before_use", "Printed on every SWMS and emergency plan."),
        F("trading_name", "Trading name", "progressive", "Shown instead of the legal name on customer facing documents."),
        F("acn", "ACN", "progressive", "Needed by some head contractors at prequalification."),
        F("other_states", "Other states operated in", "progressive", "Switches on the document variants for those states."),
        F("workers_comp", "Workers compensation insurer and policy number", "progressive", "Head contractors ask for it before you start."),
        F("public_liability", "Public liability insurer, policy number and expiry", "progressive", "Tracked like any credential, with alerts before it lapses."),
    ],
    "site": [
        F("name", "Site name, as the crew calls it", "creation"),
        F("address", "Full address with state and postcode", "creation"),
        F("state", "Site state", "creation", ftype="state"),
        F("site_type", "Site type", "creation", ftype="select", opts=["Residential build", "Commercial build", "Fit out", "Civil", "Maintenance"]),
        F("status", "Status", "creation", ftype="select", opts=["planned", "active", "suspended", "closed"]),
        F("assembly_point", "Emergency assembly point and evacuation contact", "before_use", "Workers cannot be signed on to a site without a known assembly point."),
        F("first_aid", "First aid provision and trained first aiders", "before_use", "Every operational site needs first aid provision under the WHS Regulations."),
        F("site_hazards", "Site specific hazards confirmed", "before_use", "Pre filled from the industry library, then confirmed for this site.", "textarea"),
        F("operating_hours", "Operating hours and whether anyone works alone", "before_use", "Lone work changes the controls required."),
        F("principal_contractor", "Principal contractor", "progressive", "Decides who holds the principal contractor duties.", "select", ["Us", "Another business"]),
        F("project_value", "Project value (A$)", "progressive", "Drives the construction project threshold for this site's state.", "number"),
        F("hrcw", "High risk construction work categories present", "before_use", "Decides which SWMS are required before work starts.", "multiselect"),
        F("asbestos", "Asbestos register exists and asbestos present", "progressive", "Triggers asbestos controls and awareness requirements.", "select", ["No asbestos", "Register exists, none present", "Asbestos present"]),
        F("sign_on", "Site sign on method", "progressive", "", "select", ["QR", "Kiosk", "Manual"]),
    ],
    "worker": [
        F("first_name", "First name", "creation"), F("last_name", "Last name", "creation"), F("phone", "Mobile", "creation"),
        F("start_date", "Start date", "creation", ftype="date"),
        F("employment_type", "Employment type", "creation", ftype="select", opts=["Employee", "Casual", "Apprentice", "Subcontractor"]),
        F("role", "Role", "creation"),
        F("white_card_number", "White card number and issue date", "before_use", "No one starts construction work without general construction induction."),
        F("last_on_site", "Last date on site", "progressive", "A white card holder out of the industry for more than two years must redo it.", "date"),
        F("trade", "Trade and qualification", "progressive", "Matches the worker to the tasks and SWMS they can sign."),
        F("hrw_classes", "High risk work licence classes, number and expiry per class", "progressive", "Required before operating that class of plant.", "textarea"),
        F("trade_licence", "Trade licence or registration, state and expiry", "progressive", "Licensed trade work cannot be assigned without it."),
        F("apprentice", "Apprentice year and supervising tradesperson", "progressive", "Apprentices must be supervised by a named tradesperson."),
    ],
}


def threshold_for(state: str) -> int:
    return THRESHOLD.get((state or "").upper(), DEFAULT_THRESHOLD)


def missing(level: str, doc: dict, kind: str):
    return [{"key": f["key"], "label": f["label"], "reason": f["reason"]} for f in DICTIONARY[level]
            if f["kind"] == kind and not doc.get(f["key"])]


def site_readiness(site: dict) -> dict:
    blocks = missing("site", site, "before_use")
    try:
        value = float(site.get("project_value") or 0)
    except ValueError:
        value = 0
    limit = threshold_for(site.get("state"))
    return {
        "site_id": site.get("site_id"), "name": site.get("name"), "state": site.get("state"),
        "operational": not blocks, "blocked_by": blocks,
        "whs_management_plan_required": value >= limit, "threshold": limit,
        "threshold_note": f"Construction project duties apply from A${limit:,} in {site.get('state') or 'this state'}.",
        "hrcw_options": HRCW + (HRCW_VIC_EXTRA if (site.get("state") or "").upper() == "VIC" else []),
    }


def worker_completeness(w: dict) -> dict:
    flags = []
    last = w.get("last_on_site")
    if last:
        try:
            gap = (datetime.now(timezone.utc) - datetime.fromisoformat(last).replace(tzinfo=timezone.utc)).days
            if gap > 730:
                flags.append("More than two years since last on site. The white card must be redone.")
        except ValueError:
            pass
    return {"worker_id": w.get("worker_id"), "name": w.get("name"),
            "incomplete": missing("worker", w, "before_use"), "progressive": missing("worker", w, "progressive"), "flags": flags}


def register_field_dictionary_routes(api_router, *, db, get_current_user_dep):
    def scope(user):
        acct = account_id_for(user)
        return {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": {"$in": [acct, user.user_id]}}]}

    @api_router.get("/fields")
    async def get_dictionary(current_user=Depends(get_current_user_dep)):
        return {"industry": "trades", "levels": DICTIONARY, "hrcw": HRCW, "hrcw_vic_extra": HRCW_VIC_EXTRA,
                "thresholds": {"default": DEFAULT_THRESHOLD, **THRESHOLD}}

    @api_router.get("/business-profile")
    async def get_business(current_user=Depends(get_current_user_dep)):
        u = await db.users.find_one({"user_id": account_id_for(current_user)}, {"_id": 0, "password_hash": 0}) or {}
        prof = {**(u.get("business_profile") or {}), "company_name": u.get("company_name") or u.get("business_name"),
                "primary_state": u.get("primary_state"), "industry": u.get("industry")}
        return {"profile": prof, "blocked_for_documents": missing("business", prof, "before_use"),
                "progressive": missing("business", prof, "progressive")}

    @api_router.put("/business-profile")
    async def put_business(body: dict, current_user=Depends(get_current_user_dep)):
        from policy import require_cap
        require_cap(current_user, "manage_records", "Your access lets you view these records but not change them.")
        keys = {f["key"] for f in DICTIONARY["business"]} - {"industry"}
        patch = {k: v for k, v in body.items() if k in keys}
        if "company_name" in patch and not str(patch["company_name"]).strip():
            raise HTTPException(400, "Legal entity name is required")
        top = {k: patch.pop(k) for k in ("company_name", "primary_state") if k in patch}
        await db.users.update_one({"user_id": account_id_for(current_user)}, {"$set": {
            **top, **{f"business_profile.{k}": v for k, v in patch.items()}}})
        return await get_business(current_user)

    @api_router.get("/sites-readiness")
    async def sites_readiness(current_user=Depends(get_current_user_dep)):
        sites = await db.sites.find(scope(current_user), {"_id": 0}).to_list(200)
        return {"sites": [site_readiness(s) for s in sites]}

    @api_router.patch("/sites/{site_id}/fields")
    async def patch_site_fields(site_id: str, body: dict, current_user=Depends(get_current_user_dep)):
        from policy import require_cap
        require_cap(current_user, "manage_records", "Your access lets you view these records but not change them.")
        keys = {f["key"] for f in DICTIONARY["site"]}
        patch = {k: v for k, v in body.items() if k in keys}
        res = await db.sites.update_one({"$and": [{"site_id": site_id}, scope(current_user)]}, {"$set": patch})
        if not res.matched_count:
            raise HTTPException(404, "Site not found")
        return site_readiness(await db.sites.find_one({"site_id": site_id}, {"_id": 0}))

    @api_router.get("/sites/{site_id}/readiness")
    async def one_site(site_id: str, current_user=Depends(get_current_user_dep)):
        s = await db.sites.find_one({"$and": [{"site_id": site_id}, scope(current_user)]}, {"_id": 0})
        if not s:
            raise HTTPException(404, "Site not found")
        return site_readiness(s)

    @api_router.get("/workers-completeness")
    async def workers_completeness(current_user=Depends(get_current_user_dep)):
        ws = await db.workers.find({"$and": [scope(current_user), {"archived_at": {"$exists": False}}]}, {"_id": 0}).to_list(500)
        return {"workers": [worker_completeness(w) for w in ws]}
