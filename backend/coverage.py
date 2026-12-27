"""Brief phase 4: three numbers per dimension (active, covered, next renewal), the impact preview, import preview, capacity requests and the renewal proof."""
import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

import catalogue as cat
from data_isolation import account_id_for
from entitlements import entitlement, owner_of, resolve_state
from policy import group_of, has_cap, now_iso


def money(c):
    return f"A${c / 100:,.0f}" if c % 100 == 0 else f"A${c / 100:,.2f}"


def is_financial(user):
    return group_of(user) in ("owner", "billing_manager") or has_cap(user, "billing")


def plan_of(owner):
    seg = owner.get("segment") if owner.get("segment") in cat.SEGMENTS else cat.INDUSTRY_SEGMENTS.get(owner.get("industry") or "trades", ["trades"])[0]
    tier = owner.get("tier") if owner.get("tier") in cat.PLANS else "essential"
    return seg, tier, owner.get("billing_interval") or "monthly"


async def departures_in_period(db, acct, period_end):
    """Workers with a dated end inside the current period; they free a place for a replacement."""
    if not period_end:
        return 0
    today = datetime.now(timezone.utc).date().isoformat()
    return await db.workers.count_documents({"$or": [{"account_id": acct}, {"user_id": acct}], "offboard_scheduled": True,
                                             "end_date": {"$gte": today, "$lte": str(period_end)[:10]}, "deleted_at": None})


async def coverage(db, owner):
    """A, C and N per dimension from records and paid cover. Never lowers C inside a period."""
    seg, tier, interval = plan_of(owner)
    acct = owner["user_id"]
    t = cat.SEGMENTS[seg]["tiers"][tier]
    q = {"$or": [{"account_id": acct}, {"user_id": acct}], "status": {"$nin": ["archived", "inactive", "offboarded"]}, "deleted_at": None}
    src = cat.SEGMENTS[seg]["source"]
    if src == "workers register":
        active = await db.workers.count_documents(q)
    elif src == "sites register":
        active = await db.sites.count_documents({**q, "status": {"$nin": ["closed", "archived", "inactive"]}})
    else:
        d = await db.capacity_declarations.find_one({"account_id": acct, "dimension": "main"}, {"_id": 0}, sort=[("effective_at", -1)])
        active = (d or {}).get("quantity")
    covered = max(t["included"], int(owner.get("paid_quantity") or 0))
    leaving = await departures_in_period(db, acct, owner.get("period_end")) if src == "workers register" else 0
    nxt = None if active is None else max(0, active - leaving)
    dims = {"main": {"unit": cat.SEGMENTS[seg]["unit"], "units": cat.SEGMENTS[seg]["units"], "active": active, "covered": covered, "included": t["included"],
                     "next_renewal": nxt, "leaving_this_period": leaving, "covered_through": owner.get("period_end"), "unknown": active is None,
                     "rate_cents": t["rate_cents"], "unlimited": False}}
    if seg == "trades":
        s = cat.SITES[tier]
        sites = await db.sites.count_documents({**q, "status": {"$nin": ["closed", "archived", "inactive"]}})
        dims["site"] = {"unit": "site", "units": "sites", "active": sites, "included": s["included"], "unlimited": s["included"] is None, "hard_max": s["hard_max"],
                        "covered": None if s["included"] is None else max(s["included"], int(owner.get("paid_sites") or 0)), "next_renewal": sites,
                        "rate_cents": s["rate_cents"] or 0, "covered_through": owner.get("period_end")}
    return seg, tier, interval, dims


def recurring(seg, tier, interval, qty, sites=1):
    m = cat.monthly_cents(seg, tier, max(1, qty or 0), sites)
    return None if m is None else m * (cat.ANNUAL_MULTIPLIER if interval == "annual" else 1)


def renewal_sentence(seg, tier, interval, dims):
    m = dims["main"]
    if m["active"] is None:
        return "Confirm your current count so we can show your renewal."
    sites = (dims.get("site") or {}).get("active") or 1
    now_c = recurring(seg, tier, interval, m["covered"], sites)
    next_c = recurring(seg, tier, interval, max(m["next_renewal"], m["included"]), sites)
    per = "year" if interval == "annual" else "month"
    head = f"{m['active']} {m['units']} active, {m['included']} included."
    if m["covered"] > m["included"] and m["covered_through"]:
        head += f" You have already paid for up to {m['covered']} {m['units']} until {str(m['covered_through'])[:10]}."
    if now_c is None or next_c is None:
        return head
    tail = f" Current {per}ly subscription {money(now_c)}. Estimated next subscription {money(next_c)}."
    if next_c < now_c:
        tail += f" Your subscription will decrease by {money(now_c - next_c)} at renewal. Nothing for you to do."
    elif next_c > now_c:
        tail += f" It rises by {money(next_c - now_c)} at renewal."
    return head + tail


def add_impact(seg, tier, interval, dim, add, remove=0, leaving=0):
    """Adding needs new cover only for max(0, proposed A - C), after netting dated departures."""
    a, c = dim["active"] or 0, dim["covered"] if dim["covered"] is not None else 10 ** 9
    proposed = a + add - remove
    netted = proposed - leaving
    new_cover = max(0, netted - c) if not dim.get("unlimited") else 0
    if dim.get("hard_max") is not None and proposed > dim["hard_max"]:
        return {"hard_limit": True, "proposed": proposed, "message": f"Your plan allows {dim['hard_max']} {dim['units'] if dim['hard_max'] > 1 else dim['unit']}. Compare plans to add more."}
    out = {"before": a, "after": proposed, "covered": dim["covered"], "new_cover": new_cover, "hard_limit": False,
           "incremental_monthly_cents": new_cover * (dim["rate_cents"] or 0)}
    if remove and not add:
        out["message"] = "No change now. Your renewal estimate drops from the end date."
        out["action_label"] = "Save, renewal drops later"
    elif new_cover == 0:
        if leaving and proposed > c:
            out["message"] = f"{leaving} {dim['units'] if leaving > 1 else dim['unit']} finish this period, so adding {add} takes you to {netted}, which is within your cover."
        else:
            out["message"] = f"Within your cover of {c}. No extra cost now. Your next renewal counts {proposed}."
        out["action_label"] = "Add at no extra cost"
    else:
        per = "year" if interval == "annual" else "month"
        out["message"] = f"This goes {new_cover} above what you have paid for. Prorated charge now for the rest of the period, then {money(new_cover * dim['rate_cents'] * (10 if interval == 'annual' else 1))} more a {per}."
        out["action_label"] = "Pay and add capacity"
    return out


def register_coverage_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/coverage")
    async def get_coverage(current_user=Depends(get_current_user_dep)):
        owner = await owner_of(db, current_user)
        seg, tier, interval, dims = await coverage(db, owner)
        fin = is_financial(current_user)
        if not fin:
            for d in dims.values():
                d.pop("rate_cents", None)
        return {"segment": seg, "tier": tier, "interval": interval, "dimensions": dims,
                "summary": renewal_sentence(seg, tier, interval, dims) if fin else None}

    @api_router.post("/capacity/preview")
    async def capacity_preview(body: dict, current_user=Depends(get_current_user_dep)):
        owner = await owner_of(db, current_user)
        seg, tier, interval, dims = await coverage(db, owner)
        dim = dims.get(body.get("dimension") or "main")
        if not dim:
            raise HTTPException(422, {"error": "UNKNOWN_DIMENSION", "message": "This plan has no such dimension."})
        st = resolve_state(owner)
        imp = add_impact(seg, tier, interval, dim, int(body.get("add") or 0), int(body.get("remove") or 0), dim.get("leaving_this_period", 0))
        imp["trial"] = st["state"] == "trial"
        if st["state"] == "trial":
            imp["new_cover"] = 0
            imp["message"] = "Free during your trial. Your plan quote counts it when you start paying."
            imp["action_label"] = "Add at no extra cost"
        imp["can_authorise"] = is_financial(current_user)
        if imp["new_cover"] and not imp["can_authorise"]:
            imp["action_label"] = "Request additional capacity"
        if not is_financial(current_user):
            imp.pop("incremental_monthly_cents", None)
        if (owner.get("dunning") or {}).get("overdue") and imp["new_cover"]:
            imp["blocked"] = {"error": "PAYMENT_ACTION_REQUIRED", "message": "An invoice is overdue, so new paid capacity is paused. Existing capacity is unchanged."}
        return imp

    @api_router.post("/imports/preview")
    async def import_preview(body: dict, current_user=Depends(get_current_user_dep)):
        rows = body.get("rows") or []
        if not isinstance(rows, list) or len(rows) > 5000:
            raise HTTPException(422, "Send up to 5,000 rows")
        acct = account_id_for(current_user)
        existing = await db.workers.find({"$or": [{"account_id": acct}, {"user_id": acct}], "deleted_at": None}, {"_id": 0, "email": 1, "name": 1, "worker_id": 1}).to_list(20000)
        by_email = {(w.get("email") or "").lower(): w for w in existing if w.get("email")}
        by_name = {(w.get("name") or "").strip().lower(): w for w in existing}
        seen, out = set(), []
        for i, r in enumerate(rows, 1):
            name, email = str(r.get("name") or "").strip(), str(r.get("email") or "").strip().lower()
            key = email or name.lower()
            if not name:
                out.append({"row": i, "status": "error", "reason": "Name is missing"}); continue
            if key in seen:
                out.append({"row": i, "name": name, "status": "duplicate_in_file"}); continue
            seen.add(key)
            match = by_email.get(email) if email else by_name.get(name.lower())
            out.append({"row": i, "name": name, "email": email or None, "status": "matched" if match else "new", "worker_id": (match or {}).get("worker_id")})
        new = sum(1 for r in out if r["status"] == "new")
        owner = await owner_of(db, current_user)
        seg, tier, interval, dims = await coverage(db, owner)
        res = {"rows": out, "total_rows": len(rows), "new": new, "matched": sum(1 for r in out if r["status"] == "matched"),
               "duplicates": sum(1 for r in out if r["status"] == "duplicate_in_file"), "errors": sum(1 for r in out if r["status"] == "error"),
               "resulting_count": (dims["main"]["active"] or 0) + new, "impact": add_impact(seg, tier, interval, dims["main"], new, 0, dims["main"].get("leaving_this_period", 0)),
               "options": ["Approve all", "Select a fitting subset", "Cancel"], "note": "Nothing is written until you approve. Imports are never silently cut short."}
        if is_financial(current_user):
            res["resulting_recurring_cents"] = recurring(seg, tier, interval, max(res["resulting_count"], dims["main"]["covered"]))
        return res

    @api_router.post("/capacity/requests")
    async def capacity_request(body: dict, current_user=Depends(get_current_user_dep)):
        acct = account_id_for(current_user)
        doc = {"request_id": f"cap_{uuid.uuid4().hex[:10]}", "account_id": acct, "requested_by": current_user.user_id, "requested_by_name": current_user.name,
               "dimension": body.get("dimension") or "main", "quantity": max(1, int(body.get("quantity") or 1)), "reason": (body.get("reason") or "")[:500],
               "status": "pending", "created_at": now_iso()}
        await db.capacity_requests.insert_one({**doc})
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": acct, "account_id": acct, "type": "capacity_request",
                                           "title": f"{current_user.name} asked for {doc['quantity']} more place(s)", "link": "/dashboard/settings?tab=billing",
                                           "read": False, "created_at": now_iso()})
        return {"ok": True, "request": doc, "message": "Request sent to the owner. Nothing is charged until they approve."}

    @api_router.get("/capacity/requests")
    async def list_capacity_requests(current_user=Depends(get_current_user_dep)):
        return await db.capacity_requests.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("created_at", -1).to_list(100)

    @api_router.post("/capacity/declarations")
    async def declare(body: dict, current_user=Depends(get_current_user_dep)):
        if not is_financial(current_user) and group_of(current_user) != "administrator":
            raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Only the owner, an administrator or the billing manager can confirm the count."})
        qty = int(body.get("quantity") or 0)
        if qty < 1:
            raise HTTPException(422, "Enter the current count")
        acct = account_id_for(current_user)
        prev = await db.capacity_declarations.find_one({"account_id": acct, "dimension": "main"}, {"_id": 0}, sort=[("effective_at", -1)])
        doc = {"declaration_id": f"dec_{uuid.uuid4().hex[:10]}", "account_id": acct, "dimension": "main", "quantity": qty, "source": "owner_confirmed",
               "effective_at": now_iso(), "prior": (prev or {}).get("quantity"), "authoriser": current_user.user_id, "reason": body.get("reason") or "",
               "reconfirm_by": body.get("reconfirm_by")}
        await db.capacity_declarations.insert_one({**doc})
        doc.pop("_id", None)
        return doc

    @api_router.get("/billing/renewal-simulation")
    async def renewal_simulation(interval: str = "monthly", current_user=Depends(get_current_user_dep)):
        """The proof from the brief, on this account's plan: renew at 150, 30 leave, 20 join, 15 join."""
        owner = await owner_of(db, current_user)
        seg, tier, _, _ = await coverage(db, owner)
        return {"segment": seg, "tier": tier, "interval": interval, "steps": simulate(seg, tier, interval)}

    @api_router.get("/entitlements/full")
    async def ent_full(current_user=Depends(get_current_user_dep)):
        return await entitlement(db, current_user)


def simulate(seg, tier, interval, start=150, events=((-30,), (20,), (15,))):
    t = cat.SEGMENTS[seg]["tiers"][tier]
    c = max(start, t["included"])
    a = start
    steps = [{"event": f"Renews at {start}", "active": a, "covered": c, "charge_now_units": 0, "projected_renewal_cents": recurring(seg, tier, interval, c)}]
    for (delta,) in events:
        a += delta
        extra = max(0, a - c)
        c += extra
        steps.append({"event": f"{abs(delta)} {'join' if delta > 0 else 'leave'}", "active": a, "covered": c, "charge_now_units": extra,
                      "projected_renewal_cents": recurring(seg, tier, interval, max(a, t["included"]))})
    return steps
