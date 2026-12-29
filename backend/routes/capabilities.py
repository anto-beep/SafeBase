"""Capability registry: one server-side answer for what an account can see and do.

GET /api/capabilities resolves industry + plan tier + account state + role into
modules, document types, credential types, regulator pipelines and the 7-group
nav tree. The same FEATURE_REGISTRY backs `require_feature` 403s, so nav and API
can never disagree.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

from features_registry import FEATURE_REGISTRY, compute_features
from data_isolation import account_id_for, role_tier

INDUSTRY_GROUP = {
    "trades": "Site work",
    "hospitality": "Food safety",
    "transport": "Fleet and fatigue",
    "healthcare": "Care quality",
    "retail": "Store operations",
}
INDUSTRY_LABEL = {
    "trades": "Trades and Construction", "hospitality": "Hospitality",
    "transport": "Transport and Logistics", "healthcare": "Healthcare and Aged Care",
    "retail": "Retail",
}
CREDENTIAL_TYPES = {
    "trades": ["White Card", "High risk work licence", "Electrical licence", "Plumbing licence", "First aid", "Working at heights"],
    "hospitality": ["Food Safety Supervisor certificate", "RSA", "RCG", "Food handler training", "First aid"],
    "transport": ["Heavy vehicle licence", "Medical fitness certificate", "Dangerous goods licence", "Forklift licence", "BFM / AFM training"],
    "healthcare": ["AHPRA registration", "NDIS worker screening", "Working with children check", "CPR", "Manual handling", "Police check"],
    "retail": ["RSA", "Tobacco and vaping licence", "First aid", "Forklift licence", "Working alone induction"],
}
PIPELINES = {
    "trades": ["Notifiable incident to the state regulator (immediate, 48 hour written)"],
    "hospitality": ["Council food safety notification", "Notifiable incident to the state regulator"],
    "transport": ["NHVR notification", "HVA audit readiness", "Notifiable incident to the state regulator"],
    "healthcare": ["SIRS priority 1 (24 hours)", "SIRS priority 2 (30 days)", "NDIS reportable incident (24 hours / 5 days)"],
    "retail": ["Notifiable incident to the state regulator", "Lone worker missed check-in escalation"],
}

# Module catalogue. visibility: always | first_use | opt_in.
# rule keys refer to counts computed in _usage_counts.
M = lambda key, label, path, icon, group, feature=None, visibility="always", rule=None, desc="", industries=None, roles_min=0: {  # noqa: E731
    "key": key, "label": label, "path": path, "icon": icon, "group": group, "feature": feature,
    "visibility": visibility, "rule": rule, "description": desc, "industries": industries, "min_tier": roles_min,
}
MODULES = [
    M("overview", "Overview", "/dashboard", "House", "today", desc="Your compliance position today and what needs attention."),
    M("inbox", "Inbox", "/dashboard/inbox", "Tray", "today", desc="Tasks, approvals and acknowledgements waiting on you."),
    M("my_work", "My work", "/dashboard/my-work", "MapPin", "today", desc="Where you are working, and whether you are cleared to start."),
    M("passport", "My passport", "/dashboard/passport", "IdentificationCard", "today", desc="Your photo, QR identity code and credentials, ready to show at a gate."),
    M("my_inductions", "My Inductions", "/dashboard/my-inductions", "Certificate", "today", desc="Inductions assigned to you, with your certificates."),
    M("site_ops", "Site operations", "/dashboard/site-ops", "Broadcast", "today", desc="Who is on site, roll-call, assignments, changes, alerts and the officer pack.", roles_min=1),
    M("workers", "Workers", "/dashboard/workers", "Users", "people", "workers", desc="Everyone who works for you, with their clearance to start."),
    M("import", "Import people", "/dashboard/import", "UploadSimple", "hidden", "workers", desc="Add workers from a spreadsheet or a pasted table."),
    M("credentials", "Credentials", "/dashboard/licences", "IdentificationBadge", "people", "credential_tracking", desc="Every licence and certificate your team holds, with alerts before they lapse."),
    M("inductions", "Inductions", "/dashboard/tradeinduct", "QrCode", "people", "site_inductions", desc="QR inductions for workers, contractors and visitors.", industries=["trades", "hospitality", "transport", "healthcare"]),
    M("inductions_retail", "Inductions", "/dashboard/inductions", "QrCode", "people", "inductions_module", desc="Three-minute store inductions and lone worker check-ins.", industries=["retail"]),
    M("competency", "Competency matrix", "/dashboard/competency-matrix", "GraduationCap", "people", "training", "first_use", {"workers": 5}, "Who is trained and competent for which task."),
    # industry modules
    M("swms", "SWMS", "/dashboard/swms", "FileText", "industry", "swms_generator", desc="Safe work method statements for high risk construction work.", industries=["trades"]),
    M("hva_map", "HVA Evidence Map", "/dashboard/hva-map", "MapTrifold", "industry", None, desc="Safety Management System Standard 2026 outcomes checked Present, Suitable, Operating and Effective.", industries=["transport"]),
    M("food_map", "Food Safety Evidence Map", "/dashboard/food-safety-map", "MapTrifold", "industry", None, desc="Food Standards Code requirements checked against your own records, with a ready inspector pack.", industries=["hospitality"]),
    M("aged_map", "Aged Care Standards Map", "/dashboard/aged-care-map", "MapTrifold", "industry", None, desc="The strengthened Aged Care Quality Standards for your registration category, with gaps flagged.", industries=["healthcare"]),
    M("assets", "Assets and Plant", "/dashboard/assets", "Wrench", "industry", None, desc="Plant, vehicles and equipment with pre-starts, defects and Do Not Operate tags."),
    M("consultation", "Consultation Records", "/dashboard/consultation", "UsersThree", "people", None, desc="Signed records of consulting workers, built from toolbox talks and meetings."),
    M("toolbox", "Toolbox talks", "/dashboard/toolbox-talks", "ChatCircleText", "industry", "toolbox_talks", desc="Record pre-start and toolbox talks with attendance.", industries=["trades"]),
    M("plant", "Plant", "/dashboard/plant", "Truck", "industry", "plant_register", "first_use", {"plant": 1}, "Plant and equipment register with inspection dates.", industries=["trades"]),
    M("substances", "Substances", "/dashboard/substances", "Flask", "industry", "hazardous_substances", "first_use", {"substances": 1}, "Hazardous chemicals register with SDS.", industries=["trades"]),
    M("food_safety", "Food safety", "/dashboard/food-safety", "ClipboardText", "industry", "food_safety_module", desc="Temperature logs, HACCP, cleaning and council readiness.", industries=["hospitality"]),
    M("cor", "Chain of responsibility", "/dashboard/cor", "Truck", "industry", "cor_module", desc="Fleet, fatigue, pre-trip checks and HVA readiness.", industries=["transport"]),
    M("care_quality", "Care quality", "/dashboard/care-quality", "FirstAidKit", "industry", "care_quality_module", desc="SIRS clocks, AHPRA registrations and quality standards.", industries=["healthcare"]),
    M("store_ops", "Lone worker", "/dashboard/inductions?tab=lone-worker", "Storefront", "industry", "lone_worker_module", desc="Check-ins for anyone opening or closing alone.", industries=["retail"]),
    M("inspections", "Inspections", "/dashboard/inspections", "ClipboardText", "industry", "inspection_checklists", "first_use", {"inspections": 1}, "Workplace inspection checklists."),
    # records
    M("incidents", "Incidents", "/dashboard/incidents", "Warning", "records", "incident_management", desc="Every incident and near miss, from report to close-out."),
    M("public_incidents", "Public Incidents", "/dashboard/public-incidents", "Globe", "records", desc="Reports from people without a login, reviewed before they join Incidents."),
    M("documents", "Documents", "/dashboard/document-library", "FileText", "records", "document_library", desc="Policies, plans and generated documents with version history."),
    M("venue_register", "Incident Register", "/dashboard/venue-register", "Notebook", "industry", desc="NSW and Queensland venue incident register. Additions only, never edits.", industries=["hospitality"]),
    M("rulesets", "Regulatory Rules", "/dashboard/regulatory-rules", "Scales", "insight", desc="The rules SafeBase applies, with source and verification status.", roles_min=1),
    M("doc_catalogue", "Document Catalogue", "/dashboard/doc-catalogue", "Books", "records", desc="Every core, contractor, incident and industry document for your industry, with legal status and a starter draft.", roles_min=1),
    M("registers", "Registers", "/dashboard/registers", "Books", "records", desc="Every register your industry requires, in one place."),
    M("sites", "Sites", "/dashboard/sites", "Buildings", "records", "sites", "always", None, "Each site or venue, with its own contacts and obligations."),
    # risk
    M("risk_register", "Risk register", "/dashboard/risk-register", "ShieldWarning", "risk", "risk_register", desc="Hazards, ratings and controls, reviewed on schedule."),
    M("risk_hazards", "Hazards", "/dashboard/risk-library/hazard", "Warning", "risk", "risk_register", desc="Every hazard identified across your risks."),
    M("risk_controls", "Controls", "/dashboard/risk-library/control", "ShieldCheck", "risk", "risk_register", desc="Controls in place or planned, by hierarchy level."),
    M("risk_tasks", "Tasks", "/dashboard/risk-library/task", "ListBullets", "risk", "risk_register", desc="Tasks assessed in your risk register."),
    M("risk_activities", "Activities", "/dashboard/risk-library/activity", "TreeStructure", "risk", "risk_register", desc="Work activities and the processes they belong to."),
    M("actions", "Actions", "/dashboard/capa", "ListChecks", "risk", "corrective_actions", desc="Corrective actions with owners and due dates."),
    # insight
    M("ask_safebase", "Ask SafeBase", "/dashboard/ask", "ChatCircleText", "insight", None, desc="Ask a question about your records. Every number links to the records behind it."),
    M("reports", "Reports", "/dashboard/report-register", "FileText", "insight", "reports", desc="Generated reports and audit packs."),
    M("analytics", "Analytics", "/dashboard/reports", "ChartLineUp", "insight", "reports", desc="Trends, comparisons and drill-down across your records."),
    M("measures", "Measures", "/dashboard/measures", "Ruler", "insight", "reports", desc="Every number defined once, with its formula and denominator."),
    M("custom_dashboards", "Custom dashboards", "/dashboard/custom-dashboards", "ChartPieSlice", "insight", desc="Charts across any register and field, shared with the roles you choose."),
    M("exports", "Export records", "/dashboard/exports", "DownloadSimple", "insight", desc="Download any registers together as Excel or CSV."),
    M("form_config", "Form configuration", "/dashboard/form-config", "Sliders", "settings", desc="Admins add, edit and remove form fields with approval and history.", roles_min=3),
    M("system_logs", "System logs", "/dashboard/system-logs", "ListMagnifyingGlass", "settings", desc="Every email, notification, SMS and system event.", roles_min=2),
    M("support", "Support", "/dashboard/support", "Lifebuoy", "hidden", desc="Raise and follow support tickets with the SafeBase team."),
    M("my_dashboards", "My dashboards", "/dashboard/my-dashboards", "SquaresFour", "insight", desc="Dashboards you build from the measure library."),
    M("contractor_manager", "Contractor manager", "/dashboard/contractors?tab=manager", "HardHat", "people", desc="Contractor records, pre-qualification and verification.", roles_min=2),
    M("contractor_documents", "Contractor documents", "/dashboard/contractors?tab=documents", "Files", "people", desc="Insurances and licences from each contractor.", roles_min=2),
    M("contractor_review", "Contractor review", "/dashboard/contractors?tab=review", "Star", "people", desc="Performance reviews with ratings.", roles_min=2),
    M("observations", "Observations", "/dashboard/observations", "Eye", "records", desc="Thirty second safety observations, kept apart from incidents."),
    M("permits", "Permits to work", "/dashboard/permits", "Key", "records", desc="Live permits with states, pre-conditions, sign-on and enforced closure."),
    M("injury", "Injury and return to work", "/dashboard/injury-cases", "FirstAid", "records", desc="Case files, certificates, restrictions and return to work plans.", roles_min=2),
    M("health_monitoring", "Health monitoring", "/dashboard/health-monitoring", "Heartbeat", "people", desc="Exposure triggered monitoring with 30 year retention."),
    M("meetings", "Meetings and drills", "/dashboard/meetings-drills", "UsersThree", "records", desc="Consultation and emergency preparedness evidence."),
    M("events", "Events", "/dashboard/events", "Lightning", "records", desc="Group the records one storm, outbreak or failure caused."),
    M("psychosocial", "Psychosocial risk", "/dashboard/governance/psychosocial", "Brain", "risk", desc="Surveys by work group, consultation records and work design controls."),
    M("enterprise_risk", "Enterprise risk", "/dashboard/governance/enterprise-risk", "ChartPieSlice", "risk", desc="Corporate risks with appetite and treatment, linked to operational evidence.", roles_min=2),
    M("evidence_packs", "Evidence packs", "/dashboard/governance/evidence-packs", "Package", "insight", desc="Dated, sealed packs for a builder, council, auditor, insurer or board."),
    M("board_pack", "Board pack", "/dashboard/governance/board-pack", "PresentationChart", "insight", desc="The measures a board actually asks for, generated from your records.", roles_min=2),
    M("law_changes", "What changed", "/dashboard/governance/law-changes", "Scales", "insight", desc="Legislative changes, what they mean for you and what SafeBase updated."),
    M("environment", "Environment", "/dashboard/governance/environment", "Leaf", "records", desc="Aspects, licence conditions, waste and scope one and two emissions."),
    M("quality", "Quality", "/dashboard/governance/quality", "SealWarning", "records", desc="Non-conformances and customer complaints with containment and root cause."),
    M("visitors", "Visitors", "/dashboard/governance/visitors", "IdentificationCard", "people", desc="Visitor sign-in, induction, host alerts and the evacuation list."),
    M("ai_log", "AI decision log", "/dashboard/governance/ai-log", "Robot", "settings", desc="Every AI assisted output with its inputs, model and review.", roles_min=2),
    M("speak_up", "Confidential reports", "/dashboard/confidential-reports", "ChatCircleDots", "records", desc="Named, confidential and anonymous reports.", roles_min=3),
    # settings (owner + safety manager only)
    M("my_details", "My details", "/dashboard/settings?tab=profile", "UserCircle", "settings", desc="Your name, contact details and password."),
    M("setup", "Business profile", "/dashboard/settings?tab=business", "Buildings", "settings", "settings_business", desc="Business details, logo, industry and contacts in one place.", roles_min=2),
    M("team", "Team", "/dashboard/settings?tab=team", "Users", "settings", "settings_users", desc="Invite people and set their roles.", roles_min=2),
    M("people_access", "People access", "/dashboard/people-access", "UserPlus", "settings", desc="Invite by email, QR self registration, contractors and overrides.", roles_min=2),
    M("policy_groups", "Access and alerts", "/dashboard/policy-groups", "LockKey", "settings", desc="Policy groups, site scope, alert routing and escalation."),
    M("security_alerts", "Security alerts", "/dashboard/security-alerts", "ShieldWarning", "settings", desc="Failed sign-in floods, locked accounts and sign-in activity for your people.", roles_min=2),
    M("site_policies", "Site policies", "/dashboard/site-policies", "TreeStructure", "settings", desc="Business policies, site overrides with reasons, site managers.", roles_min=2),
    M("billing", "Billing", "/dashboard/settings?tab=billing", "CreditCard", "settings", "settings_billing", desc="Plan, invoices and payment method.", roles_min=2),
    M("capabilities", "Capabilities", "/dashboard/capabilities", "Plug", "settings", desc="Turn on optional capabilities for your account.", roles_min=2),
    # opt-in, listed under Settings → Capabilities
    M("partner", "Partner portal", "/dashboard/partner", "Briefcase", "settings", visibility="opt_in", desc="Manage several client businesses from one login."),
    M("webhooks", "Webhooks", "/dashboard/webhooks", "Lightning", "settings", visibility="opt_in", desc="Send record events to your own systems."),
    M("api_keys", "API keys", "/dashboard/settings?tab=api", "Key", "settings", "api_access", "opt_in", desc="Programmatic access to your records."),
    M("automations", "Automations", "/dashboard/automations", "MagicWand", "settings", visibility="opt_in", desc="If this, then that rules across your records."),
    M("white_label", "White-label branding", "/dashboard/partner/branding", "PaintBrush", "settings", "white_label", "opt_in", desc="Your logo and colours on the app and generated documents."),
    # reachable by URL and search, not in the nav
    M("ai_docs", "AI documents", "/dashboard/ai-docs", "MagicWand", "hidden", "document_engine", desc="Generate industry documents with AI."),
    M("alerts", "Alerts", "/dashboard/notifications", "Bell", "hidden", "notifications", desc="Every alert sent to you."),
    M("hazards", "Hazard library", "/dashboard/hazards", "Warning", "hidden", "risk_register", desc="Reusable hazards and controls."),
    M("first_aid", "First aid and PPE", "/dashboard/first-aid-ppe", "FirstAidKit", "hidden", "first_aid_register", desc="First aid kits, officers and PPE issue."),
    M("swms_revisions", "SWMS revisions", "/dashboard/swms-revisions", "FileText", "hidden", "swms_generator", desc="SWMS waiting on review.", industries=["trades"]),
    M("compliance_inbox", "Compliance inbox", "/dashboard/compliance-inbox", "Bell", "hidden", "compliance_dashboard", desc="Regulatory changes that affect you."),
    M("academy", "Academy", "/dashboard/academy-app", "GraduationCap", "hidden", "safebase_academy", desc="Awareness training modules (not nationally accredited units)."),
    M("tradecheck", "Contractor check", "/dashboard/tradecheck", "ShieldCheck", "hidden", "safecheck", desc="Verify contractor licences and insurance."),
    M("regulator_cases", "Regulator cases", "/dashboard/regulator-cases", "Shield", "hidden", desc="Regulator notifications with live clocks.", roles_min=3),
]
MODULE_BY_KEY = {m["key"]: m for m in MODULES}
GROUPS = [("today", "Today"), ("people", "People"), ("industry", None), ("records", "Records"),
          ("risk", "Risk Management"), ("insight", "Insight"), ("settings", "Settings")]
FEATURE_INDUSTRY_LABELS = {k: v for k, v in INDUSTRY_LABEL.items()}


def _scope(acct: str) -> dict:
    return {"$or": [{"account_id": acct}, {"account_id": {"$exists": False}, "user_id": acct}]}


async def _count(db, names, acct) -> int:
    total = 0
    for n in names:
        total += await db[n].count_documents(_scope(acct))
    return total


async def _usage_counts(db, acct) -> dict:
    return {
        "workers": await _count(db, ["workers"], acct),
        "sites": await _count(db, ["sites"], acct),
        "plant": await _count(db, ["plant", "safety_plant"], acct),
        "substances": await _count(db, ["substances", "safety_substances"], acct),
        "inspections": await _count(db, ["inspections", "safety_inspections"], acct),
    }


def account_state(user_doc: dict) -> dict:
    from entitlements import resolve_state
    st = resolve_state(user_doc)
    if st["state"] in ("read_only", "access_ended"):
        return {"state": "view_only", "plan": user_doc.get("tier") or user_doc.get("subscription_tier"), "days_left": 0, "trial_ended_at": st["trial_ends_at"],
                "access_ends_at": st["access_ends_at"], "non_owner_ends_at": st["non_owner_ends_at"]}
    if st["state"] == "trial":
        secs = (datetime.fromisoformat(st["trial_ends_at"]) - datetime.now(timezone.utc)).total_seconds()
        return {"state": "trial", "plan": user_doc.get("tier"), "days_left": int(secs // 86400) + 1, "hours_left": int(secs // 3600), "trial_ends_at": st["trial_ends_at"]}
    if st["state"] == "active" and user_doc.get("tier"):
        return {"state": "paid", "plan": user_doc.get("tier"), "days_left": None}
    if user_doc.get("subscription_tier") and user_doc.get("subscription_status") == "active":
        return {"state": "paid", "plan": user_doc.get("subscription_tier"), "days_left": None}
    ends = user_doc.get("trial_ends_at")
    if not ends:
        return {"state": "trial", "plan": user_doc.get("subscription_tier"), "days_left": None}
    try:
        end_dt = datetime.fromisoformat(ends.replace("Z", "+00:00"))
        if end_dt.tzinfo is None:
            end_dt = end_dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return {"state": "trial", "plan": None, "days_left": None}
    secs = (end_dt - datetime.now(timezone.utc)).total_seconds()
    if secs <= 0:
        return {"state": "view_only", "plan": user_doc.get("subscription_tier"), "days_left": 0, "trial_ended_at": ends}
    return {"state": "trial", "plan": user_doc.get("subscription_tier"), "days_left": int(secs // 86400) + 1, "trial_ends_at": ends}


ALT_FEATURE = {"swms_generator": "swms_signoff"}  # workers open SWMS to read and sign them
WORKER_HIDDEN_GROUPS = {"people", "risk"}
WORKER_SETTINGS = {"my_details"}


def module_allowed(mod: dict, industry: str, enabled: set, tier: int) -> bool:
    if mod["industries"] and industry not in mod["industries"]:
        return False
    if mod["feature"] and mod["feature"] not in enabled and ALT_FEATURE.get(mod["feature"]) not in enabled:
        return False
    return tier >= mod["min_tier"]


def _module_industries(mod: dict) -> list:
    if mod["industries"]:
        return mod["industries"]
    spec = FEATURE_REGISTRY.get(mod["feature"] or "", {})
    inds = spec.get("industries", "ALL")
    return sorted(INDUSTRY_LABEL) if inds == "ALL" else sorted(inds)


SITES_IN_INDUSTRY = {"trades", "retail", "hospitality"}
WORKER_HIDDEN_KEYS = {"public_incidents"}
GROUP_HIDDEN_KEYS = {"administrator": {"billing"}}


def resolve(industry, enabled, tier, usage, opted_in, badges, worker=False, group=None):
    nav, modules, search_items = [], [], []
    site_labels = {"trades": "Sites", "hospitality": "Venues", "transport": "Depots and Facilities", "healthcare": "Facilities", "retail": "Stores"}
    for mod in MODULES:
        allowed = module_allowed(mod, industry, enabled, tier)
        role_blocked = (worker and (mod["group"] in WORKER_HIDDEN_GROUPS or mod["key"] in WORKER_HIDDEN_KEYS or (mod["group"] == "settings" and mod["key"] not in WORKER_SETTINGS))) \
            or mod["key"] in GROUP_HIDDEN_KEYS.get(group, set())
        if not worker and mod["key"] in WORKER_SETTINGS:
            allowed = False
        if role_blocked and allowed:
            allowed = False
        if mod["key"] == "sites":
            mod = {**mod, "label": site_labels.get(industry, "Sites"), "group": "industry" if industry in SITES_IN_INDUSTRY else mod["group"]}
        info = {"key": mod["key"], "label": mod["label"], "path": mod["path"], "allowed": allowed,
                "description": mod["description"], "group": mod["group"],
                "industries": [INDUSTRY_LABEL[i] for i in _module_industries(mod)], "reason": "role" if role_blocked else None}
        modules.append(info)
        if not allowed:
            continue
        search_items.append({"key": mod["key"], "label": mod["label"], "path": mod["path"], "icon": mod["icon"]})
        visible = mod["group"] != "hidden"
        if mod["visibility"] == "first_use":
            visible = visible and all(usage.get(k, 0) >= v for k, v in (mod["rule"] or {}).items())
        if mod["visibility"] == "opt_in":
            visible = mod["key"] in opted_in
        if visible:
            nav.append({**search_items[-1], "group": mod["group"], "badge": badges.get(mod["key"]) or None})
    tree = []
    for gkey, glabel in GROUPS:
        items = [n for n in nav if n["group"] == gkey]
        if items:
            tree.append({"key": gkey, "label": glabel or INDUSTRY_GROUP[industry], "items": items})
    return tree, modules, search_items


def register_capabilities_routes(api_router, *, db, get_current_user_dep, ai_doc_registry, resolve_plan):
    async def build(current_user) -> dict:
        user_doc = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0, "password_hash": 0}) or {}
        industry = (user_doc.get("industry") or "trades").lower()
        role = (user_doc.get("role_variant") or "owner").lower()
        plan = await resolve_plan(current_user.user_id, db)
        enabled = compute_features(industry, role, plan)
        tier = role_tier(current_user)
        acct = account_id_for(current_user)
        usage = await _usage_counts(db, acct)
        owner_doc = user_doc if acct == current_user.user_id else (await db.users.find_one({"user_id": acct}, {"_id": 0, "subscription_tier": 1, "subscription_status": 1, "trial_ends_at": 1, "company_name": 1, "business_name": 1}) or user_doc)
        state = {"state": "paid", "plan": "enterprise", "days_left": None} if user_doc.get("is_super") else account_state(owner_doc)
        badges = await _badges(acct, current_user)
        opted = set(user_doc.get("opted_in_capabilities") or [])
        if user_doc.get("is_sample"):
            opted |= {m["key"] for m in MODULES if m["visibility"] == "opt_in"}
        from policy import group_of
        worker = group_of(current_user) == "worker" and not user_doc.get("is_super")
        tree, modules, search_items = resolve(industry, enabled, tier, usage, opted, badges, worker, group_of(current_user))
        from plan_gates import plan_of, has, MODULE_FEATURE, FEATURES, PLAN_LABEL
        acct_plan = await plan_of(db, current_user)
        for grp in tree:
            for it in grp["items"]:
                f = MODULE_FEATURE.get(it["key"])
                if f and not has(acct_plan, f):
                    it["locked"] = PLAN_LABEL[FEATURES[f][0]]
        optional = [{"key": m["key"], "label": m["label"], "description": m["description"], "on": m["key"] in opted,
                     "available": module_allowed(m, industry, enabled, tier)}
                    for m in MODULES if m["visibility"] == "opt_in"]
        return {
            "industry": industry, "industry_label": INDUSTRY_LABEL[industry],
            "industry_group": INDUSTRY_GROUP[industry], "role": role, "plan": plan, "account_plan": acct_plan, "account_plan_label": PLAN_LABEL[acct_plan],
            "account": state, "business_name": user_doc.get("business_name") or user_doc.get("company_name") or owner_doc.get("business_name") or owner_doc.get("company_name"),
            "enabled_features": sorted(enabled), "nav": tree, "modules": modules,
            "search_items": search_items, "optional": optional, "usage": usage,
            "document_types": [{"doc_type": k, "label": v["label"]} for k, v in ai_doc_registry.get(industry, {}).items()],
            "credential_types": CREDENTIAL_TYPES[industry], "pipelines": PIPELINES[industry],
            "can_write": state["state"] != "view_only", "is_worker": worker, "industry_locked": True, "policy_group": group_of(current_user),
        }

    async def _badges(acct, current_user) -> dict:
        today = datetime.now(timezone.utc).date().isoformat()
        overdue = await db.licences.count_documents({**_scope(acct), "expiry_date": {"$lt": today}})
        unread = await db.notifications.count_documents({"user_id": current_user.user_id, "read": {"$ne": True}})
        return {"credentials": overdue, "inbox": unread}

    @api_router.put("/account/signup-profile")
    async def save_signup_profile(body: dict, current_user=Depends(get_current_user_dep)):
        allowed = {k: body.get(k) for k in ("size", "plan", "segment", "billing_cycle", "state", "role_label") if k in body}
        plan_set = {}
        # The plan is fixed by the server-validated quote at registration; a later profile call cannot change it.
        if False:
            plan_set = {"plan": body["plan"].lower(), "trial_plan": body["plan"].lower()}
        if body.get("state") and body["state"] not in ("NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"):
            raise HTTPException(400, "Choose an Australian state or territory")
        await db.users.update_one({"user_id": current_user.user_id}, {"$set": {
            "signup_profile": allowed, "primary_state": body.get("state"),
            "selected_plan": body.get("plan"), "onboarding_complete": True, **plan_set}})
        return {"saved": True, **allowed}

    @api_router.get("/capabilities")
    async def get_capabilities(current_user=Depends(get_current_user_dep)):
        from entitlements import entitlement
        out = await build(current_user)
        out["entitlement"] = await entitlement(db, current_user)
        from routes.site_ops import VOCAB
        acct = account_id_for(current_user)
        own = await db.users.find_one({"user_id": acct}, {"_id": 0, "industry": 1, "vocabulary_overrides": 1}) or {}
        voc = {**VOCAB.get(own.get("industry") or "trades", VOCAB["trades"]), **(own.get("vocabulary_overrides") or {})}
        worker = out.get("is_worker")
        reporting = "incident_management" in set(out.get("enabled_features") or [])
        tabs = [{"id": "today", "label": "Today" if worker else "Dashboard", "icon": "home", "badge": "blocking_items"},
                {"id": "my_work", "label": "My work", "icon": "list", "badge": "new_assignments"}]
        if reporting:
            tabs.append({"id": "report", "label": "Report", "icon": "alert", "style": "raised_centre"})
        tabs.append({"id": "me", "label": "Me", "icon": "person", "badge": "expiring_credentials"})
        out["shell"] = {"tabs": tabs, "vocabulary": voc, "language": getattr(current_user, "language", None) or "en",
                        "home_cards": [{"type": t, "priority": i + 1, **({"hide_when_empty": True} if t in ("before_you_start", "credentials") else {})}
                                       for i, t in enumerate(["context", "primary_action", "before_you_start", "report", "credentials", "notices"])] if worker else [],
                        "actions": {"assignment.cleared": ["sign_in", "navigate", "call_supervisor"], "assignment.cleared_with_conditions": ["sign_in", "view_conditions", "call_supervisor"],
                                    "assignment.on_hold": ["view_reason", "fix_now", "call_supervisor"], "assignment.blocked": ["view_reason", "fix_now", "call_supervisor"]},
                        "features": {"geofence_prompt": False, "geofence_blocked_reason": "surveillance_notice_pending"}}
        return out

    @api_router.get("/entitlements")
    async def get_entitlements(current_user=Depends(get_current_user_dep)):
        from entitlements import entitlement
        return await entitlement(db, current_user)

    @api_router.put("/capabilities/optional/{key}")
    async def toggle_optional(key: str, body: dict, current_user=Depends(get_current_user_dep)):
        mod = MODULE_BY_KEY.get(key)
        if not mod or mod["visibility"] != "opt_in":
            raise HTTPException(404, "Unknown optional capability")
        if role_tier(current_user) < 2:
            raise HTTPException(403, "Only the owner or safety manager can change capabilities")
        op = "$addToSet" if body.get("on") else "$pull"
        await db.users.update_one({"user_id": current_user.user_id}, {op: {"opted_in_capabilities": key}})
        return await build(current_user)

    @api_router.get("/capabilities/industry-change")
    async def preview_industry_change(to: str, current_user=Depends(get_current_user_dep)):
        raise HTTPException(403, "The industry is fixed for this account. To use SafeBase for another industry, sign up again with a different email.")

    SEARCH = [
        ("workers", "Workers", ["workers"], ["name", "email", "role", "trade"], "name", "worker_id", "/dashboard/workers", "workers"),
        ("credentials", "Credentials", ["licences"], ["licence_type", "licence_number", "worker_name"], "licence_type", "licence_id", "/dashboard/licences", "credential_tracking"),
        ("documents", "Documents", ["compliance_docs"], ["label", "reference", "task", "title"], "label", "doc_id", "/dashboard/document-library/doc/{id}", "document_library"),
        ("incidents", "Incidents", ["incident_workflow", "incidents"], ["title", "reference", "description"], "title", "incident_id", "/dashboard/incidents/{id}", "incident_management"),
        ("risks", "Risks", ["risks"], ["title", "hazard_description", "primary_hazard", "activity_name"], "hazard_description", "risk_id", "/dashboard/risk-register/{id}", "risk_register"),
        ("sites", "Sites", ["sites"], ["name", "address"], "name", "site_id", "/dashboard/sites", "sites"),
        ("vehicles", "Vehicles", ["vehicles", "fleet_vehicles"], ["rego", "registration", "name", "make", "model"], "rego", "vehicle_id", "/dashboard/cor", "fleet_register"),
        ("participants", "Participants", ["ndis_participants", "participants"], ["name", "ndis_number"], "name", "participant_id", "/dashboard/care-quality", "ndis_practice_standards"),
    ]
    ACTIONS = [
        ("generate SWMS", "/dashboard/swms/new", "swms_generator"),
        ("log incident", "/dashboard/incidents/new", "incident_management"),
        ("add worker", "/dashboard/workers?new=1", "workers"),
        ("add credential", "/dashboard/licences?new=1", "credential_tracking"),
        ("export audit pack", "/dashboard/report-register", "audit_pack"),
        ("generate document", "/dashboard/ai-docs", "document_engine"),
        ("add risk", "/dashboard/risk-register/new", "risk_register"),
    ]


    @api_router.get("/search")
    async def command_search(q: str = "", current_user=Depends(get_current_user_dep)):
        # Scope is enforced BEFORE anything is returned: account + role visibility + feature gate.
        caps = await build(current_user)
        enabled = set(caps["enabled_features"])
        acct = account_id_for(current_user)
        q = q.strip()
        groups = []
        paths_ok = {m["path"].split("?")[0] for m in caps["modules"] if m["allowed"]}
        worker_ok = lambda p: not caps["is_worker"] or any(p.startswith(x) for x in paths_ok)  # noqa: E731
        actions = [{"label": a[0][0].upper() + a[0][1:], "path": a[1]} for a in ACTIONS
                   if a[2] in enabled and worker_ok(a[1]) and (not q or q.lower() in a[0])]
        if actions:
            groups.append({"type": "actions", "label": "Actions", "items": actions[:6]})
        pages = [{"label": s["label"], "path": s["path"]} for s in caps["search_items"]
                 if q and q.lower() in s["label"].lower()]
        if pages:
            groups.append({"type": "pages", "label": "Pages", "items": pages[:6]})
        if len(q) < 2:
            return {"query": q, "groups": groups}
        rx = {"$regex": re.escape(q), "$options": "i"}
        from data_isolation import visibility_filter
        for key, label, colls, fields, title_f, id_f, path, feature in SEARCH:
            if feature not in enabled or not worker_ok(path):
                continue
            items = []
            for c in colls:
                base = {"$and": [_scope(acct), visibility_filter(current_user, c), {"$or": [{f: rx} for f in fields]}]}
                if c == "compliance_docs":
                    from docs_module import allowed_doc_types
                    base["$and"].append({"doc_type": {"$in": allowed_doc_types(current_user.industry or "trades")}})
                async for d in db[c].find(base, {"_id": 0}).limit(5):
                    rid = d.get(id_f) or ""
                    title = d.get(title_f) or d.get(fields[0]) or d.get(fields[1]) or "Untitled"
                    sub = d.get("reference") or d.get("licence_number") or d.get("email") or ""
                    items.append({"label": str(title)[:80], "sub": str(sub)[:60], "path": path.replace("{id}", str(rid))})
            if items:
                groups.append({"type": key, "label": label, "items": items[:5]})
        return {"query": q, "groups": groups}
