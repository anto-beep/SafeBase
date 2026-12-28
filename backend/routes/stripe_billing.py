"""Brief phase 5 to 7 on Stripe: graduated prices, Checkout, webhooks, previews from Stripe, scheduled reductions, portal, invoices, dunning and reconciliation.
SafeBase owns entitlement, Stripe owns money. A success redirect never unlocks access; only verified Stripe state does."""
import hashlib
import json
import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import stripe
from fastapi import Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

import catalogue as cat
from coverage import coverage, is_financial, money, plan_of, recurring
from data_isolation import account_id_for
from entitlements import owner_of, resolve_state
from policy import now_iso
from routes.email_util import send_email

log = logging.getLogger("stripe_billing")
TAX_CODE = "txcd_10103001"  # SaaS
QUOTE_TTL = timedelta(minutes=10)
DUNNING_DAYS = (0, 2, 5, 7)


def ready():
    key = os.environ.get("STRIPE_SECRET_KEY")
    if not key:
        raise HTTPException(503, "Payments are not configured yet")
    stripe.api_key = key


def _ts(v):
    return datetime.fromtimestamp(v, timezone.utc).isoformat() if v else None


def lookup(seg, tier, interval, kind="plan"):
    return f"sb_{cat.VERSION}_{seg}_{tier}_{interval}_{kind}".replace(".", "_")


def _ensure_price(seg, tier, interval, kind="plan"):
    """One product per tier per segment, one graduated tiered AUD price per catalogue version and interval."""
    key = lookup(seg, tier, interval, kind)
    found = stripe.Price.list(lookup_keys=[key], active=True, limit=1).data
    if found:
        return found[0]
    mult = cat.ANNUAL_MULTIPLIER if interval == "annual" else 1
    label = f"{tier.title()}, {cat.SEGMENTS[seg]['label']}" + (", extra sites" if kind == "sites" else "")
    pid = f"sb_{seg}_{tier}_{kind}"
    prods = stripe.Product.search(query=f"metadata['sb_product']:'{pid}'").data
    product = prods[0] if prods else stripe.Product.create(name=label, tax_code=TAX_CODE, metadata={"sb_product": pid, "managed_by": "emergent"})
    if kind == "sites":
        s = cat.SITES[tier]
        tiers = [{"up_to": s["included"], "flat_amount": 0, "unit_amount": 0}, {"up_to": "inf", "unit_amount": (s["rate_cents"] or 0) * mult}]
    else:
        t = cat.SEGMENTS[seg]["tiers"][tier]
        tiers = [{"up_to": t["included"], "flat_amount": t["base_cents"] * mult, "unit_amount": 0}, {"up_to": "inf", "unit_amount": t["rate_cents"] * mult}]
    return stripe.Price.create(product=product.id, currency="aud", recurring={"interval": "year" if interval == "annual" else "month"},
                               billing_scheme="tiered", tiers_mode="graduated", tiers=tiers, tax_behavior="exclusive", lookup_key=key,
                               transfer_lookup_key=True, metadata={"catalogue_version": cat.VERSION, "segment": seg, "tier": tier, "interval": interval, "kind": kind})


def _tax_on():
    try:
        return stripe.tax.Settings.retrieve().status == "active"
    except stripe.StripeError:
        return False


def _items(seg, tier, interval, qty, sites):
    items = [{"price": _ensure_price(seg, tier, interval).id, "quantity": max(1, qty)}]
    if seg == "trades" and tier == "professional":
        items.append({"price": _ensure_price(seg, tier, interval, "sites").id, "quantity": max(1, sites)})
    return items


def _host(request):
    return (request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.hostname or "").split(",")[0].split(":")[0].strip()


def _err(status, code, message, **extra):
    raise HTTPException(status, {"error": code, "message": message, "correlation_id": uuid.uuid4().hex[:12], **extra})


def register_stripe_billing_routes(api_router, *, db, get_current_user_dep):
    async def need_financial(user):
        if not is_financial(user):
            _err(403, "ROLE_DENIED", "Only the owner or billing manager can see pricing and payments.")

    async def change_record(acct, actor, kind, prev, new, quote=None, status="pending", **extra):
        doc = {"change_id": f"chg_{uuid.uuid4().hex[:10]}", "account_id": acct, "actor": actor.user_id, "actor_name": actor.name, "kind": kind,
               "previous": prev, "new": new, "quote": quote, "status": status, "created_at": now_iso(), **extra}
        await db.subscription_changes.insert_one({**doc})
        return doc

    async def sync_from_subscription(acct, sub):
        """Mirror verified Stripe state. Cover (C) comes from the live item quantity, which is never lowered mid-period."""
        sub = sub if isinstance(sub, dict) else sub.to_dict()
        items = sub.get("items", {}).get("data", [])
        main = next((i for i in items if (i.get("price") or {}).get("metadata", {}).get("kind") != "sites"), None)
        site = next((i for i in items if (i.get("price") or {}).get("metadata", {}).get("kind") == "sites"), None)
        meta = (main or {}).get("price", {}).get("metadata", {})
        pe = (main or {}).get("current_period_end") or sub.get("current_period_end")
        ps = (main or {}).get("current_period_start") or sub.get("current_period_start")
        status = sub.get("status")
        upd = {"stripe_subscription_id": sub["id"], "stripe_customer_id": sub.get("customer"), "stripe_status": status,
               "period_start": _ts(ps), "period_end": _ts(pe), "cancel_at_period_end": bool(sub.get("cancel_at_period_end")),
               "stripe_schedule_id": sub.get("schedule"), "billing_synced_at": now_iso()}
        if status in ("active", "past_due"):
            upd.update({"subscription_status": "active", "account_state": "active", "paid_quantity": (main or {}).get("quantity") or 0,
                        "paid_sites": (site or {}).get("quantity") or 0})
            if meta.get("tier") in cat.PLANS:
                upd.update({"tier": meta["tier"], "plan": meta["tier"], "billing_interval": meta.get("interval") or "monthly"})
        elif status in ("canceled", "unpaid", "incomplete_expired"):
            upd.update({"subscription_status": "cancelled", "account_state": "read_only", "billing_restricted": True, "restricted_reason": "subscription_ended"})
        await db.users.update_one({"user_id": acct}, {"$set": upd, "$inc": {"access_revision": 1}})

    async def customer_for(owner):
        if owner.get("stripe_customer_id"):
            return owner["stripe_customer_id"]
        c = await run_in_threadpool(stripe.Customer.create, email=owner.get("email"), name=owner.get("company_name") or owner.get("name"),
                                    metadata={"account_id": owner["user_id"]}, idempotency_key=f"cust-{owner['user_id']}")
        await db.users.update_one({"user_id": owner["user_id"]}, {"$set": {"stripe_customer_id": c.id}})
        return c.id

    # ---------- first payment: server-created Checkout bound to the plan and counts ----------
    @api_router.post("/billing/subscription/checkout")
    async def checkout(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        origin = body.get("origin_url") or ""
        if urlparse(origin).hostname != _host(request):
            _err(422, "INVALID_ORIGIN", "Invalid return address")
        ready()
        owner = await owner_of(db, current_user)
        if owner.get("stripe_subscription_id") and owner.get("stripe_status") in ("active", "past_due", "trialing"):
            _err(409, "CHANGE_PENDING", "This business already has a subscription. Use change plan instead.")
        seg, tier, _, dims = await coverage(db, owner)
        interval = body.get("interval") if body.get("interval") in ("monthly", "annual") else "monthly"
        if body.get("tier") in cat.PLANS:
            tier = body["tier"]
        qty = max(dims["main"]["active"] or 0, cat.SEGMENTS[seg]["tiers"][tier]["included"])
        sites = (dims.get("site") or {}).get("active") or 1
        q = cat.quote(seg, tier, qty, sites, interval)
        if not q["eligible"]:
            _err(422, q["reason_code"], q["reason"])
        acct = owner["user_id"]
        sig = hashlib.sha256(json.dumps([acct, seg, tier, interval, qty, sites, cat.VERSION]).encode()).hexdigest()[:24]
        live = await db.billing_checkouts.find_one({"account_id": acct, "sig": sig, "status": "open", "expires_at": {"$gt": now_iso()}}, {"_id": 0})
        if live:
            return {"checkout_url": live["url"], "session_id": live["session_id"], "reused": True}
        cust = await customer_for(owner)
        items = await run_in_threadpool(_items, seg, tier, interval, qty, sites)
        kw = dict(mode="subscription", customer=cust, line_items=items, client_reference_id=acct,
                  success_url=f"{origin}/dashboard/settings?tab=billing&checkout={{CHECKOUT_SESSION_ID}}", cancel_url=f"{origin}/dashboard/settings?tab=billing&checkout=cancelled",
                  subscription_data={"metadata": {"account_id": acct, "catalogue_version": cat.VERSION, "quote_sig": sig}, "billing_mode": {"type": "flexible"}},
                  metadata={"account_id": acct, "quote_sig": sig}, tax_id_collection={"enabled": True}, customer_update={"name": "auto", "address": "auto"},
                  billing_address_collection="required", adaptive_pricing={"enabled": False}, expires_at=int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp()))
        if await run_in_threadpool(_tax_on):
            kw["automatic_tax"] = {"enabled": True}
        try:
            s = await run_in_threadpool(lambda: stripe.checkout.Session.create(**kw, payment_method_types=["card", "au_becs_debit"]))
        except stripe.InvalidRequestError:
            s = await run_in_threadpool(lambda: stripe.checkout.Session.create(**kw))
        await db.billing_checkouts.insert_one({"session_id": s.id, "account_id": acct, "sig": sig, "url": s.url, "status": "open", "quote": q,
                                               "actor": current_user.user_id, "created_at": now_iso(), "expires_at": _ts(s.expires_at)})
        return {"checkout_url": s.url, "session_id": s.id, "quote": q}

    @api_router.get("/billing/subscription/status")
    async def sub_status(current_user=Depends(get_current_user_dep)):
        """What Stripe has verified. The page polls this after returning from Checkout."""
        owner = await owner_of(db, current_user)
        return {"subscription_status": owner.get("subscription_status"), "stripe_status": owner.get("stripe_status"), "account_state": resolve_state(owner)["state"]}

    # ---------- preview and confirm: the only way a paid plan changes ----------
    async def build_preview(user, body):
        owner = await owner_of(db, user)
        seg, tier, interval, dims = await coverage(db, owner)
        target_tier = body.get("tier") or tier
        target_interval = body.get("interval") or interval
        if target_tier not in cat.PLANS:
            _err(422, "UNKNOWN_TIER", "Choose Essential, Professional or Enterprise")
        main = dims["main"]
        qty = int(body.get("quantity") or max(main["covered"], main["active"] or 0))
        sites = int(body.get("sites") or max((dims.get("site") or {}).get("active") or 0, 1))
        q = cat.quote(seg, target_tier, max(qty, cat.SEGMENTS[seg]["tiers"][target_tier]["included"]), sites, target_interval)
        if not q["eligible"]:
            _err(422, q["reason_code"], q["reason"])
        up = cat.PLANS.index(target_tier) > cat.PLANS.index(tier) or qty > main["covered"]
        down = cat.PLANS.index(target_tier) < cat.PLANS.index(tier) or qty < main["covered"] or (target_interval != interval)
        lost = [cat.CAP_LABELS[c] for c in cat.CAPABILITIES[tier] if c not in cat.CAPABILITIES[target_tier]]
        gained = [cat.CAP_LABELS[c] for c in cat.CAPABILITIES[target_tier] if c not in cat.CAPABILITIES[tier]]
        blockers = await downgrade_checks(owner, seg, tier, target_tier, dims, sites) if cat.PLANS.index(target_tier) < cat.PLANS.index(tier) else []
        out = {"current": {"tier": tier, "interval": interval, "covered": main["covered"], "active": main["active"]},
               "target": {"tier": target_tier, "interval": target_interval, "quantity": qty, "sites": sites},
               "features_gained": gained, "features_lost": lost, "blockers": blockers, "recurring_cents": q["total_cents"], "lines": q["lines"],
               "direction": "up" if up and not down else "down" if down and not up else "mixed", "source": "catalogue"}
        if up and not down:
            out["effective"] = "Immediately after the payment settles"
            out["action_label"] = "Pay and change plan"
        else:
            out["effective"] = f"At renewal on {str(owner.get('period_end') or '')[:10] or 'your next billing date'}"
            out["action_label"] = f"Schedule change for {str(owner.get('period_end') or '')[:10] or 'renewal'}"
            out["note"] = "No credit and no refund for the rest of this period."
        sub_id = owner.get("stripe_subscription_id")
        if up and not down and interval == "annual" and target_interval == "annual":
            old = recurring(seg, tier, "annual", main["covered"], (dims.get("site") or {}).get("covered") or 1) or 0
            due, months = annual_charge(owner, old, q["total_cents"])
            out.update({"source": "annual_terms", "due_now_cents": due, "months_left": months, "tax_cents": 0,
                        "annual_rule": f"Charged for {months} remaining month(s) at one twelfth of the annual rate. GST is added on the invoice."})
        elif sub_id and up and not down:
            ready()
            proration = int(datetime.now(timezone.utc).timestamp())
            sub = (await run_in_threadpool(stripe.Subscription.retrieve, sub_id)).to_dict()
            items = await run_in_threadpool(_items, seg, target_tier, target_interval, qty, sites)
            cur = sub["items"]["data"]
            upd = [{"id": cur[i]["id"], **items[i]} if i < len(cur) else items[i] for i in range(len(items))]
            inv = await run_in_threadpool(lambda: stripe.Invoice.create_preview(customer=sub["customer"], subscription=sub_id,
                                                                                 subscription_details={"items": upd, "proration_behavior": "always_invoice", "proration_date": proration}))
            out.update({"source": "stripe", "proration_date": proration, "due_now_cents": inv.amount_due, "tax_cents": sum(t.get("amount", 0) for t in (inv.to_dict().get("total_taxes") or [])) or (inv.to_dict().get("tax") or 0),
                        "subtotal_cents": inv.subtotal, "total_cents": inv.total, "items": [{k: v for k, v in i.items() if k in ("id", "price", "quantity")} for i in upd]})
        qid = f"bq_{uuid.uuid4().hex[:14]}"
        rev = owner.get("access_revision", 1)
        await db.billing_quotes.insert_one({"quote_id": qid, "account_id": owner["user_id"], "actor": user.user_id, "catalogue_version": cat.VERSION,
                                            "usage_revision": rev, "subscription_id": sub_id, "preview": out, "expires_at": (datetime.now(timezone.utc) + QUOTE_TTL).isoformat(),
                                            "created_at": now_iso(), "used": False})
        out["quote_id"] = qid
        out["expires_at"] = (datetime.now(timezone.utc) + QUOTE_TTL).isoformat()
        return out

    async def downgrade_checks(owner, seg, tier, target_tier, dims, sites):
        """Every conflict a downgrade creates. Hard items block until resolved; soft items need an explicit acknowledgement."""
        acct, out = owner["user_id"], []
        lost = [c for c in cat.CAPABILITIES[tier] if c not in cat.CAPABILITIES[target_tier]]
        if "regulator_clocks" in lost and await db.regulator_cases.count_documents({"account_id": acct, "status": {"$in": ["draft", "ready", "submitted"]}}):
            out.append({"code": "REGULATOR_CASE", "message": "An active regulator case relies on regulator clocks. Close it first.", "resolve": "/dashboard/regulator"})
        if "sso" in lost and owner.get("sso_enabled"):
            out.append({"code": "SSO_STRANDED", "message": "Single sign-on is on. Set up a verified owner password or Google login first.", "resolve": "/dashboard/settings?tab=security"})
        if "api" in lost and await db.api_keys.count_documents({"account_id": acct, "revoked_at": None}):
            out.append({"code": "INTEGRATION_BREAK", "message": "Live API keys would stop working. Revoke them or move the integration first.", "resolve": "/dashboard/settings?tab=api"})
        if "separation_of_duties" in lost and await db.risk_reviews.count_documents({"account_id": acct, "status": "pending_approval", "deleted_at": None}):
            out.append({"code": "APPROVER_MISSING", "message": "Risk reviews are waiting for a separate approver. Approve or return them first.", "resolve": "/dashboard/risk-register"})
        if dims.get("site") and cat.SITES[target_tier]["hard_max"] is not None and dims["site"]["active"] > cat.SITES[target_tier]["hard_max"]:
            out.append({"code": "HARD_LIMIT", "message": f"You have {dims['site']['active']} active sites and {target_tier.title()} allows {cat.SITES[target_tier]['hard_max']}. Close sites first. People and records are never archived to fit a cheaper plan.", "resolve": "/dashboard/sites"})
        for c in lost:
            out.append({"code": f"LOSES_{c.upper()}", "message": f"You lose {cat.CAP_LABELS[c]}. Records made with it stay readable.", "soft": True, "ack": True})
        cur_m, new_m = recurring(seg, tier, "monthly", dims["main"]["covered"], sites), recurring(seg, target_tier, "monthly", max(dims["main"]["active"] or 0, 1), sites)
        if cur_m and new_m and new_m > cur_m:
            out.append({"code": "COSTS_MORE", "message": f"At your count this downgrade costs more: {money(new_m)} instead of {money(cur_m)} a month.", "soft": True, "ack": True})
        return out

    def annual_charge(owner, old_cents, new_cents):
        """Annual terms: additions prorate at one twelfth of the annual rate per remaining month, part months rounded up."""
        end = owner.get("period_end")
        if not end or new_cents <= old_cents:
            return 0, 0
        days = (datetime.fromisoformat(end) - datetime.now(timezone.utc)).days
        months = max(1, min(12, -(-days // 30)))
        return -(-(new_cents - old_cents) * months // 12), months

    @api_router.post("/billing/downgrade-check")
    async def downgrade_check(body: dict, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        owner = await owner_of(db, current_user)
        seg, tier, interval, dims = await coverage(db, owner)
        target = body.get("tier")
        if target not in cat.PLANS or cat.PLANS.index(target) >= cat.PLANS.index(tier):
            _err(422, "NOT_A_DOWNGRADE", "Choose a lower plan to check.")
        sites = max((dims.get("site") or {}).get("active") or 0, 1)
        items = await downgrade_checks(owner, seg, tier, target, dims, sites)
        return {"current": tier, "target": target, "items": items, "hard": [i for i in items if not i.get("soft")],
                "effective": owner.get("period_end"), "checked_at": now_iso()}

    @api_router.post("/billing/preview")
    async def preview(body: dict, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        return await build_preview(current_user, body)

    @api_router.post("/billing/confirm")
    async def confirm(body: dict, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        if body.get("accept") is not True:
            _err(422, "ACCEPT_REQUIRED", "Tick to accept the change shown")
        acct = account_id_for(current_user)
        bq = await db.billing_quotes.find_one({"quote_id": body.get("quote_id"), "account_id": acct}, {"_id": 0})
        owner = await owner_of(db, current_user)
        if not bq or bq["expires_at"] < now_iso() or bq["catalogue_version"] != cat.VERSION or bq["usage_revision"] != owner.get("access_revision", 1):
            _err(409, "QUOTE_STALE", "The price shown is out of date. Review the fresh figures and confirm again.")
        if bq["used"]:
            prior = await db.subscription_changes.find_one({"quote_id": bq["quote_id"]}, {"_id": 0})
            return {"ok": True, "change": prior, "duplicate": True}
        if (owner.get("dunning") or {}).get("overdue") and bq["preview"]["direction"] == "up":
            _err(409, "PAYMENT_ACTION_REQUIRED", "An invoice is overdue, so new paid capacity is paused. Pay the invoice first.")
        p = bq["preview"]
        if p["direction"] == "up" and owner.get("scheduled_change") and body.get("scheduled_reduction") not in ("revise", "cancel"):
            _err(409, "SCHEDULED_REDUCTION_CONFLICT", "A reduction is already scheduled. Choose to revise it to the new figure or cancel it before adding.",
                 scheduled=owner["scheduled_change"])
        if p["direction"] != "up" and cat.PLANS.index(p["target"]["tier"]) < cat.PLANS.index(p["current"]["tier"]):
            seg0, _, _, dims0 = await coverage(db, owner)
            fresh = await downgrade_checks(owner, seg0, p["current"]["tier"], p["target"]["tier"], dims0, p["target"].get("sites") or 1)
            hard = [b for b in fresh if not b.get("soft")]
            if hard:
                _err(409, hard[0]["code"], hard[0]["message"], blockers=hard)
            missing = [b["code"] for b in fresh if b.get("ack") and b["code"] not in (body.get("acknowledged") or [])]
            if missing:
                _err(422, "ACK_REQUIRED", "Tick each item on the downgrade checklist first.", missing=missing)
        if body.get("scheduled_reduction") == "cancel":
            await db.users.update_one({"user_id": acct}, {"$set": {"scheduled_change": None}})
            await db.subscription_changes.update_many({"account_id": acct, "status": "scheduled", "kind": "down"}, {"$set": {"status": "cancelled_by_addition"}})
            owner["scheduled_change"] = None
        await db.billing_quotes.update_one({"quote_id": bq["quote_id"], "used": False}, {"$set": {"used": True}})
        prev = p["current"]
        sub_id = owner.get("stripe_subscription_id")
        if not sub_id:
            # Manual invoice accounts (founding customers, test accounts): record the agreed terms; no card is charged here.
            upd = {"paid_quantity": max(p["target"]["quantity"], int(owner.get("paid_quantity") or 0)) if p["direction"] == "up" else owner.get("paid_quantity"),
                   "tier": p["target"]["tier"] if p["direction"] == "up" else owner.get("tier"), "billing_interval": p["target"]["interval"]}
            if p["direction"] != "up":
                upd["scheduled_change"] = p["target"]
            await db.users.update_one({"user_id": acct}, {"$set": upd, "$inc": {"access_revision": 1}})
            ch = await change_record(acct, current_user, p["direction"], prev, p["target"], p, "applied" if p["direction"] == "up" else "scheduled", quote_id=bq["quote_id"], method="manual_invoice")
            return {"ok": True, "change": ch}
        ready()
        key = f"{acct}:{current_user.user_id}:{bq['quote_id']}"
        if p["direction"] == "up" and p.get("source") == "annual_terms":
            # Settle first, then apply: the item changes only when this invoice is paid.
            await run_in_threadpool(lambda: stripe.InvoiceItem.create(customer=owner["stripe_customer_id"], currency="aud", amount=p["due_now_cents"],
                                                                      description=f"Mid-term addition, {p.get('months_left')} month(s) remaining", tax_behavior="exclusive",
                                                                      idempotency_key=f"{key}:item"))
            inv = await run_in_threadpool(lambda: stripe.Invoice.create(customer=owner["stripe_customer_id"], auto_advance=True, pending_invoice_items_behavior="include",
                                                                         metadata={"change_quote": bq["quote_id"], "account_id": acct}, idempotency_key=f"{key}:inv"))
            ch = await change_record(acct, current_user, "up", prev, p["target"], p, "awaiting_settlement", quote_id=bq["quote_id"], invoice_id=inv.id, apply_on_paid=True)
            try:
                await run_in_threadpool(lambda: stripe.Invoice.pay(inv.id))
            except stripe.StripeError as e:
                log.info("annual addition invoice not paid yet: %s", e)
            return {"ok": True, "change": ch, "message": "Invoice raised. The new capacity unlocks as soon as it is paid."}
        if p["direction"] == "up":
            if owner.get("stripe_schedule_id"):
                await run_in_threadpool(stripe.SubscriptionSchedule.release, owner["stripe_schedule_id"])
            sub = await run_in_threadpool(lambda: stripe.Subscription.modify(sub_id, items=[{k: v for k, v in i.items() if k in ("id", "price", "quantity")} for i in p["items"]], proration_behavior="always_invoice", proration_date=p["proration_date"], payment_behavior="pending_if_incomplete",
                                                                                 metadata={"change_quote": bq["quote_id"]}, idempotency_key=key))
            ch = await change_record(acct, current_user, "up", prev, p["target"], p, "awaiting_settlement", quote_id=bq["quote_id"], invoice_id=sub.latest_invoice)
            if owner.get("scheduled_change") and body.get("scheduled_reduction") == "revise":
                revised = {**owner["scheduled_change"], "quantity": max(owner["scheduled_change"]["quantity"], p["target"]["quantity"])}
                await stage_reduction(acct, sub_id, revised)
                await db.users.update_one({"user_id": acct}, {"$set": {"scheduled_change": revised}})
            return {"ok": True, "change": ch, "message": "Change sent. The new capacity unlocks as soon as the payment settles."}
        await stage_reduction(acct, sub_id, p["target"])
        ch = await change_record(acct, current_user, "down", prev, p["target"], p, "scheduled", quote_id=bq["quote_id"], effective=owner.get("period_end"))
        await db.users.update_one({"user_id": acct}, {"$set": {"scheduled_change": p["target"]}})
        return {"ok": True, "change": ch, "message": f"Scheduled for {str(owner.get('period_end') or '')[:10]}. No credit for the rest of this period."}

    async def stage_reduction(acct, sub_id, target):
        """Reductions are a schedule phase starting at the exact period boundary. The live quantity is never lowered early."""
        owner = await db.users.find_one({"user_id": acct}, {"_id": 0})
        seg, _, _ = plan_of(owner)
        sub = (await run_in_threadpool(stripe.Subscription.retrieve, sub_id)).to_dict()
        sched_id = sub.get("schedule") or (await run_in_threadpool(lambda: stripe.SubscriptionSchedule.create(from_subscription=sub_id))).id
        sched = (await run_in_threadpool(stripe.SubscriptionSchedule.retrieve, sched_id)).to_dict()
        cur = sched["phases"][0]
        nxt_items = await run_in_threadpool(_items, seg, target["tier"], target["interval"], target["quantity"], target.get("sites") or 1)
        await run_in_threadpool(lambda: stripe.SubscriptionSchedule.modify(sched_id, end_behavior="release", phases=[
            {"items": [{"price": i["price"]["id"] if isinstance(i["price"], dict) else i["price"], "quantity": i.get("quantity")} for i in cur["items"]],
             "start_date": cur["start_date"], "end_date": cur["end_date"], "proration_behavior": "none"},
            {"items": nxt_items, "proration_behavior": "none"}]))
        await db.users.update_one({"user_id": acct}, {"$set": {"stripe_schedule_id": sched_id}})

    @api_router.get("/billing/changes")
    async def changes(current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        return await db.subscription_changes.find({"account_id": account_id_for(current_user)}, {"_id": 0}).sort("created_at", -1).to_list(200)

    @api_router.post("/billing/changes/{change_id}/withdraw")
    async def withdraw(change_id: str, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        acct = account_id_for(current_user)
        ch = await db.subscription_changes.find_one({"change_id": change_id, "account_id": acct, "status": "scheduled"}, {"_id": 0})
        if not ch:
            _err(409, "CHANGE_PENDING", "Only a scheduled change that has not started can be withdrawn.")
        owner = await owner_of(db, current_user)
        if owner.get("stripe_schedule_id"):
            ready()
            await run_in_threadpool(stripe.SubscriptionSchedule.release, owner["stripe_schedule_id"])
        await db.users.update_one({"user_id": acct}, {"$set": {"scheduled_change": None, "stripe_schedule_id": None}})
        await db.subscription_changes.update_one({"change_id": change_id}, {"$set": {"status": "withdrawn", "withdrawn_at": now_iso()}})
        return {"ok": True}

    @api_router.post("/billing/portal")
    async def portal(body: dict, request: Request, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        origin = body.get("origin_url") or ""
        if urlparse(origin).hostname != _host(request):
            _err(422, "INVALID_ORIGIN", "Invalid return address")
        owner = await owner_of(db, current_user)
        if not owner.get("stripe_customer_id"):
            _err(409, "NO_CUSTOMER", "There is no payment account yet. Start a paid plan first.")
        ready()
        cfg = await db.billing_settings.find_one({"key": "portal_config"}, {"_id": 0})
        if not cfg:
            c = await run_in_threadpool(lambda: stripe.billing_portal.Configuration.create(
                business_profile={"headline": "SafeBase billing"},
                features={"payment_method_update": {"enabled": True}, "invoice_history": {"enabled": True},
                          "customer_update": {"enabled": True, "allowed_updates": ["name", "address", "tax_id", "email"]},
                          "subscription_cancel": {"enabled": False}, "subscription_update": {"enabled": False}}))
            cfg = {"key": "portal_config", "id": c.id}
            await db.billing_settings.insert_one({**cfg})
        s = await run_in_threadpool(lambda: stripe.billing_portal.Session.create(customer=owner["stripe_customer_id"], configuration=cfg["id"],
                                                                                 return_url=f"{origin}/dashboard/settings?tab=billing"))
        return {"url": s.url}

    @api_router.get("/billing/invoices")
    async def invoices(current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        owner = await owner_of(db, current_user)
        if not owner.get("stripe_customer_id"):
            return []
        ready()
        rows = await run_in_threadpool(lambda: stripe.Invoice.list(customer=owner["stripe_customer_id"], limit=24).data)
        return [{"number": i.number, "date": _ts(i.created), "currency": i.currency.upper(), "amount_cents": i.total, "tax_cents": i.total - (i.total_excluding_tax or i.total),
                 "status": i.status, "hosted_url": i.hosted_invoice_url, "pdf": i.invoice_pdf} for i in rows]

    @api_router.post("/billing/cancellation")
    async def cancellation(body: dict, current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        owner = await owner_of(db, current_user)
        end = str(owner.get("period_end") or "")[:10]
        if not body.get("confirm"):
            return {"preview": True, "ends": end, "message": f"Your plan stays active until {end or 'the end of this period'}. There is no refund for the rest of the {'year' if owner.get('billing_interval') == 'annual' else 'period'}. After that the account is read only: nothing is deleted and you can still export everything."}
        if owner.get("cancel_at_period_end"):
            _err(409, "CHANGE_PENDING", "Cancellation is already scheduled.")
        if owner.get("stripe_subscription_id"):
            ready()
            await run_in_threadpool(lambda: stripe.Subscription.modify(owner["stripe_subscription_id"], cancel_at_period_end=True))
        await db.users.update_one({"user_id": owner["user_id"]}, {"$set": {"cancel_at_period_end": True}})
        ch = await change_record(owner["user_id"], current_user, "cancel", {"tier": owner.get("tier")}, {"ends": end}, None, "scheduled")
        return {"ok": True, "change": ch}

    @api_router.get("/billing/summary")
    async def summary(current_user=Depends(get_current_user_dep)):
        await need_financial(current_user)
        owner = await owner_of(db, current_user)
        seg, tier, interval, dims = await coverage(db, owner)
        st = resolve_state(owner)
        sites = (dims.get("site") or {}).get("covered") or (dims.get("site") or {}).get("active") or 1
        q = cat.quote(seg, tier, max(dims["main"]["covered"], 1), sites, interval)
        compare = []
        for p in cat.PLANS:
            cq = cat.quote(seg, p, max(dims["main"]["active"] or 1, 1), (dims.get("site") or {}).get("active") or 1, interval)
            compare.append({"tier": p, "eligible": cq["eligible"], "reason": cq.get("reason"), "total_cents": cq.get("total_cents"), "lines": cq.get("lines"),
                            "gains": [cat.CAP_LABELS[c] for c in cat.CAPABILITIES[p] if c not in cat.CAPABILITIES[tier]],
                            "loses": [cat.CAP_LABELS[c] for c in cat.CAPABILITIES[tier] if c not in cat.CAPABILITIES[p]], "current": p == tier})
        pm = None
        if owner.get("stripe_customer_id") and os.environ.get("STRIPE_SECRET_KEY"):
            try:
                ready()
                c = await run_in_threadpool(lambda: stripe.Customer.retrieve(owner["stripe_customer_id"], expand=["invoice_settings.default_payment_method", "tax_ids"]).to_dict())
                m = (c.get("invoice_settings") or {}).get("default_payment_method")
                if m:
                    card, becs = m.get("card"), m.get("au_becs_debit")
                    pm = {"type": m["type"], "label": f"{card['brand'].title()} ending {card['last4']}" if card else f"Bank account ending {becs['last4']}" if becs else m["type"],
                          "expiry": f"{card['exp_month']:02d}/{card['exp_year']}" if card else None}
                abn = next((t["value"] for t in (c.get("tax_ids") or {}).get("data", []) if t["type"] == "au_abn"), None)
                pm = {**(pm or {}), "billing_contact": c.get("email"), "business_name": c.get("name"), "address": c.get("address"), "abn": abn}
            except stripe.StripeError as e:
                log.warning("customer fetch failed: %s", e)
        return {"status": {"business": owner.get("company_name") or owner.get("business_name"), "segment": cat.SEGMENTS[seg]["label"], "tier": tier, "interval": interval,
                           "state": "sample" if owner.get("demo") else st["state"], "stripe_status": owner.get("stripe_status"),
                           "auto_renew": bool(owner.get("stripe_subscription_id")) and not owner.get("cancel_at_period_end"), "next_billing_date": owner.get("period_end"),
                           "cancel_at_period_end": bool(owner.get("cancel_at_period_end")), "restricted": bool(owner.get("billing_restricted")),
                           "dunning": owner.get("dunning"), "has_subscription": bool(owner.get("stripe_subscription_id")), "scheduled_change": owner.get("scheduled_change")},
                "capacity": dims, "financial": {"lines": q.get("lines"), "subtotal_cents": q.get("total_cents"), "gst_note": "GST is added by Stripe on the invoice at 10 per cent."},
                "payment": pm, "compare": compare, "stripe_mode": os.environ.get("STRIPE_MODE"), "api_version": stripe.api_version}

    # ---------- webhooks: verify, store, dedupe, re-fetch, act ----------
    @api_router.post("/stripe/webhook")
    async def stripe_webhook(request: Request):
        ready()
        payload, secret = await request.body(), os.environ.get("STRIPE_WEBHOOK_SECRET")
        try:
            if secret:
                event = stripe.Webhook.construct_event(payload, request.headers.get("stripe-signature", ""), secret, tolerance=300)
            else:
                event = await run_in_threadpool(stripe.Event.retrieve, json.loads(payload)["id"])
        except (ValueError, KeyError, TypeError, stripe.SignatureVerificationError, stripe.InvalidRequestError):
            raise HTTPException(400, "Invalid event")
        ev = event.to_dict()
        r = await db.billing_events.update_one({"event_id": ev["id"]}, {"$setOnInsert": {"event_id": ev["id"], "type": ev["type"], "mode": "live" if ev.get("livemode") else "test",
                                                                                       "status": "received", "attempts": 0, "created_at": now_iso()}}, upsert=True)
        if not r.upserted_id:
            prior = await db.billing_events.find_one({"event_id": ev["id"]}, {"_id": 0, "status": 1})
            if (prior or {}).get("status") != "failed":
                return {"received": True, "duplicate": True}
        try:
            await process_event(ev)
            await db.billing_events.update_one({"event_id": ev["id"]}, {"$set": {"status": "processed", "processed_at": now_iso()}})
        except Exception as e:  # keep the event for retry, never fail Stripe's delivery on our bug
            log.exception("stripe event %s failed", ev["id"])
            await db.billing_events.update_one({"event_id": ev["id"]}, {"$set": {"status": "failed", "failure": str(e)[:300]}, "$inc": {"attempts": 1}})
        return {"received": True}

    async def acct_for_customer(cust):
        u = await db.users.find_one({"stripe_customer_id": cust}, {"_id": 0, "user_id": 1})
        return (u or {}).get("user_id")

    async def process_event(ev):
        t, obj = ev["type"], ev["data"]["object"]
        cust = obj.get("customer")
        acct = await acct_for_customer(cust) if cust else None
        if t.startswith("checkout.session."):
            s = (await run_in_threadpool(stripe.checkout.Session.retrieve, obj["id"])).to_dict()
            await db.billing_checkouts.update_one({"session_id": s["id"]}, {"$set": {"status": s["status"]}})
            acct = acct or (s.get("metadata") or {}).get("account_id")
            if t == "checkout.session.completed" and s.get("subscription") and acct:
                if s.get("client_reference_id") != acct:
                    log.error("checkout account mismatch %s", s["id"])
                    return
                sub = await run_in_threadpool(lambda: stripe.Subscription.retrieve(s["subscription"], expand=["items.data.price"]))
                if sub.status == "active":
                    await sync_from_subscription(acct, sub)
                else:
                    await db.users.update_one({"user_id": acct}, {"$set": {"stripe_subscription_id": sub.id, "stripe_status": sub.status}})
            return
        if not acct:
            log.info("ignored %s: no matching account", t)
            return
        if t.startswith("customer.subscription.") or t.startswith("subscription_schedule."):
            sid = obj["id"] if t.startswith("customer.subscription.") else obj.get("subscription")
            if sid:
                sub = await run_in_threadpool(lambda: stripe.Subscription.retrieve(sid, expand=["items.data.price"]))
                await sync_from_subscription(acct, sub)
            if t == "subscription_schedule.released" or t == "subscription_schedule.completed":
                await db.users.update_one({"user_id": acct}, {"$set": {"stripe_schedule_id": None}})
            return
        if t.startswith("invoice."):
            inv = (await run_in_threadpool(stripe.Invoice.retrieve, obj["id"])).to_dict()
            if t == "invoice.paid":
                sid = (inv.get("parent") or {}).get("subscription_details", {}).get("subscription") or inv.get("subscription")
                if sid:
                    sub = await run_in_threadpool(lambda: stripe.Subscription.retrieve(sid, expand=["items.data.price"]))
                    await sync_from_subscription(acct, sub)
                await db.users.update_one({"user_id": acct}, {"$set": {"dunning": None, "billing_restricted": False, "restricted_reason": None}})
                async for ch in db.subscription_changes.find({"account_id": acct, "invoice_id": inv["id"], "status": "awaiting_settlement", "apply_on_paid": True}, {"_id": 0}):
                    o = await db.users.find_one({"user_id": acct}, {"_id": 0})
                    items = [{k: v for k, v in i.items() if k in ("id", "price", "quantity")} for i in ch["quote"].get("items") or []]
                    if not items:
                        seg2, _, _ = plan_of(o)
                        sub = (await run_in_threadpool(stripe.Subscription.retrieve, o["stripe_subscription_id"])).to_dict()
                        new = await run_in_threadpool(_items, seg2, ch["new"]["tier"], "annual", ch["new"]["quantity"], ch["new"].get("sites") or 1)
                        items = [{"id": sub["items"]["data"][i]["id"], **new[i]} if i < len(sub["items"]["data"]) else new[i] for i in range(len(new))]
                    await run_in_threadpool(lambda: stripe.Subscription.modify(o["stripe_subscription_id"], items=items, proration_behavior="none", idempotency_key=f"apply-{ch['change_id']}"))
                await db.subscription_changes.update_many({"account_id": acct, "invoice_id": inv["id"], "status": "awaiting_settlement"},
                                                          {"$set": {"status": "applied", "settled_at": now_iso()}})
                await db.offline_replay.insert_one({"account_id": acct, "at": now_iso(), "reason": "payment_restored"})
            elif t in ("invoice.payment_failed", "invoice.payment_action_required"):
                owner = await db.users.find_one({"user_id": acct}, {"_id": 0})
                d = owner.get("dunning") or {}
                if d.get("invoice_id") != inv["id"]:
                    pm_type = ((inv.get("payment_settings") or {}).get("payment_method_types") or ["card"])[0]
                    d = {"invoice_id": inv["id"], "started_at": now_iso(), "method": pm_type, "overdue": True, "steps_sent": [],
                         "amount_cents": inv.get("amount_due"), "action_required": t.endswith("action_required"), "hosted_url": inv.get("hosted_invoice_url")}
                    await db.users.update_one({"user_id": acct}, {"$set": {"dunning": d}})
                    await dunning_step(owner | {"dunning": d}, 0)
            elif t == "invoice.finalization_failed":
                await db.billing_reviews.insert_one({"account_id": acct, "invoice_id": inv["id"], "reason": "finalization_failed", "created_at": now_iso()})
            return
        if t.startswith("charge.dispute."):
            await db.billing_disputes.update_one({"dispute_id": obj["id"]}, {"$set": {"account_id": acct, "status": obj.get("status"), "amount_cents": obj.get("amount"),
                                                                                    "reason": obj.get("reason"), "updated_at": now_iso()}}, upsert=True)
            return
        log.info("unhandled stripe event %s", t)

    async def dunning_step(owner, day):
        d = owner["dunning"]
        if day in d.get("steps_sent", []):
            return
        acct = owner["user_id"]
        restrict = day == 7
        text = {0: "A payment for SafeBase failed. Nothing has changed yet and Stripe will retry automatically.",
                2: "Reminder: a SafeBase payment is still outstanding.",
                5: f"Warning: if the payment is not made, SafeBase becomes read only on {(datetime.fromisoformat(d['started_at']) + timedelta(days=7 + (2 if d.get('method') == 'au_becs_debit' else 0))).strftime('%d %b %Y')}.",
                7: "SafeBase is now read only because the payment was not made. Nothing is deleted, exports still work, and paying restores access immediately."}[day]
        targets = [owner] + [u async for u in db.users.find({"account_id": acct, "policy_group": "billing_manager"}, {"_id": 0, "user_id": 1, "email": 1})]
        for u in targets:
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": u["user_id"], "account_id": acct, "type": "dunning",
                                               "title": text, "link": "/dashboard/settings?tab=billing", "read": False, "created_at": now_iso()})
            if u.get("email"):
                await send_email(to=u["email"], subject="SafeBase payment" if day < 7 else "SafeBase is read only", html=f"<p>{text}</p><p><a href='{d.get('hosted_url') or ''}'>Pay the invoice</a></p>")
        upd = {"dunning.steps_sent": d.get("steps_sent", []) + [day]}
        if restrict:
            upd.update({"billing_restricted": True, "restricted_reason": "payment_overdue"})
        if day == 5 and (d.get("amount_cents") or 0) > 50000:
            await db.billing_reviews.insert_one({"account_id": acct, "reason": "phone_call_due", "invoice_id": d["invoice_id"], "created_at": now_iso()})
        await db.users.update_one({"user_id": acct}, {"$set": upd})

    async def run_dunning():
        n = 0
        async for o in db.users.find({"dunning.overdue": True}, {"_id": 0}):
            d = o["dunning"]
            extra = 2 if d.get("method") == "au_becs_debit" else 0
            days = (datetime.now(timezone.utc) - datetime.fromisoformat(d["started_at"])).days
            for step in DUNNING_DAYS[1:]:
                if days >= step + (extra if step else 0) and step not in d.get("steps_sent", []):
                    await dunning_step(o, step)
                    d = (await db.users.find_one({"user_id": o["user_id"]}, {"_id": 0, "dunning": 1}))["dunning"]
                    n += 1
        return n

    async def reconcile():
        """Nightly: the Stripe item quantity equals C. Mismatches stop for review; never silently rebill."""
        if not os.environ.get("STRIPE_SECRET_KEY"):
            return 0
        ready()
        bad = 0
        async for o in db.users.find({"stripe_subscription_id": {"$ne": None}, "account_id": None}, {"_id": 0}):
            try:
                sub = (await run_in_threadpool(lambda: stripe.Subscription.retrieve(o["stripe_subscription_id"], expand=["items.data.price"]))).to_dict()
            except stripe.StripeError:
                continue
            q = next((i["quantity"] for i in sub["items"]["data"] if (i["price"].get("metadata") or {}).get("kind") != "sites"), None)
            if q is not None and q != int(o.get("paid_quantity") or 0):
                bad += 1
                await db.billing_reviews.insert_one({"account_id": o["user_id"], "reason": "quantity_mismatch", "stripe": q, "safebase": o.get("paid_quantity"), "created_at": now_iso()})
        return bad

    async def notify_financial(acct, title, html, kind):
        targets = [u async for u in db.users.find({"$or": [{"user_id": acct}, {"account_id": acct, "policy_group": "billing_manager", "suspended": {"$ne": True}}]}, {"_id": 0, "user_id": 1, "email": 1})]
        for u in targets:
            await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": u["user_id"], "account_id": acct, "type": kind, "title": title,
                                               "link": "/dashboard/settings?tab=billing", "read": False, "created_at": now_iso()})
            if u.get("email"):
                await send_email(to=u["email"], subject=title, html=html)
        return len(targets)

    async def renewal_heads_up():
        """10 days before renewal: if usage is above what is paid, tell the owner and billing managers the new figure. Informational, once per period."""
        now = datetime.now(timezone.utc)
        lo, hi = (now + timedelta(days=9)).isoformat(), (now + timedelta(days=10, hours=23)).isoformat()
        sent = 0
        async for o in db.users.find({"subscription_status": "active", "period_end": {"$gte": lo, "$lte": hi}, "account_id": None}, {"_id": 0}):
            if (o.get("renewal_alerted") or "") == o["period_end"]:
                continue
            seg, tier, interval, dims = await coverage(db, o)
            m = dims["main"]
            if m["active"] is None or m["next_renewal"] <= m["covered"]:
                continue
            sites = (dims.get("site") or {}).get("active") or 1
            old_c, new_c = recurring(seg, tier, interval, m["covered"], sites), recurring(seg, tier, interval, m["next_renewal"], sites)
            per = "year" if interval == "annual" else "month"
            day = str(o["period_end"])[:10]
            title = f"Your SafeBase renewal on {day} will be {money(new_c)} a {per}"
            html = (f"<p>You have {m['next_renewal']} {m['units']} active and have paid for {m['covered']}.</p>"
                    f"<p>At renewal on {day} your subscription moves from {money(old_c)} to <strong>{money(new_c)}</strong> a {per}, plus GST.</p>"
                    "<p>This is for information only. Nothing changes until renewal, and you can offboard people or change plan before then.</p>")
            await notify_financial(o["user_id"], title, html, "renewal_heads_up")
            await db.users.update_one({"user_id": o["user_id"]}, {"$set": {"renewal_alerted": o["period_end"]}})
            sent += 1
        return sent

    async def recheck_scheduled():
        """Recheck a scheduled downgrade right before it starts. A new hard blocker withdraws it and tells the owner."""
        soon = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
        n = 0
        async for o in db.users.find({"scheduled_change": {"$ne": None}, "period_end": {"$lte": soon}}, {"_id": 0}):
            sc = o["scheduled_change"]
            seg, tier, _, dims = await coverage(db, o)
            if cat.PLANS.index(sc["tier"]) >= cat.PLANS.index(tier):
                continue
            hard = [b for b in await downgrade_checks(o, seg, tier, sc["tier"], dims, sc.get("sites") or 1) if not b.get("soft")]
            if not hard:
                continue
            if o.get("stripe_schedule_id") and os.environ.get("STRIPE_SECRET_KEY"):
                ready()
                await run_in_threadpool(stripe.SubscriptionSchedule.release, o["stripe_schedule_id"])
            await db.users.update_one({"user_id": o["user_id"]}, {"$set": {"scheduled_change": None, "stripe_schedule_id": None}})
            await db.subscription_changes.update_many({"account_id": o["user_id"], "status": "scheduled", "kind": "down"}, {"$set": {"status": "blocked_at_recheck", "blockers": hard}})
            await notify_financial(o["user_id"], "Your scheduled plan change was paused", f"<p>{hard[0]['message']}</p><p>Your current plan continues. Resolve this and schedule the change again.</p>", "downgrade_blocked")
            n += 1
        return n

    async def run_all():
        return {"dunning": await run_dunning(), "heads_up": await renewal_heads_up(), "recheck": await recheck_scheduled(), "reconcile": await reconcile()}

    return {"run_dunning": run_dunning, "reconcile": reconcile, "renewal_heads_up": renewal_heads_up, "recheck_scheduled": recheck_scheduled, "run_all": run_all}
