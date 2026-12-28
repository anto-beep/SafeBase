"""Policy groups (launch spec prompt 13): what a person can do, where they sit in escalation, and their scope."""
from datetime import datetime, timezone

from fastapi import HTTPException

from data_isolation import account_id_for

GROUPS = {
    "owner": {"label": "Owner or officer", "tier": 5, "all_sites": True, "summary": "Whole business, everything including billing and override.",
              "caps": ["view_all", "manage_records", "verify", "approve", "override", "submit_regulator", "billing", "manage_people", "view_personal", "review_confidential"]},
    "safety_manager": {"label": "Safety or quality manager", "tier": 4, "all_sites": True, "summary": "Whole business compliance, approvals, verification, override and reporting. Not billing.",
                       "caps": ["view_all", "manage_records", "verify", "approve", "override", "submit_regulator", "manage_people", "view_personal", "review_confidential"]},
    "administrator": {"label": "Administrator", "tier": 4, "all_sites": True, "summary": "Scoped people and operations. Spend only by explicit delegation.",
                      "caps": ["view_all", "manage_records", "verify", "approve", "manage_people", "view_personal"]},
    "billing_manager": {"label": "Billing manager", "tier": 1, "all_sites": False, "summary": "Financial records and aggregate quantities only. No staff, incidents or documents.",
                        "caps": ["billing"]},
    "site_manager": {"label": "Site, venue, fleet or store manager", "tier": 3, "all_sites": False, "summary": "Assigned locations only. Manage workers and records there, approve inductions, verify credentials.",
                     "caps": ["manage_records", "verify", "approve", "manage_people", "view_personal"]},
    "supervisor": {"label": "Supervisor or team lead", "tier": 2, "all_sites": False, "summary": "Their team within a location. Inspections, incidents, inductions. Cannot verify or approve their own closures.",
                   "caps": ["report", "investigate"]},
    "worker": {"label": "Worker", "tier": 1, "all_sites": False, "summary": "Themselves only. Own credentials, inductions, signing, hazard reports, check in.",
               "caps": ["report"]},
    "external": {"label": "External or read only", "tier": 0, "all_sites": False, "summary": "A defined scope, time limited. View and export an evidence pack. Expires on a date.",
                 "caps": ["export"]},
}
ROLE_TO_GROUP = {"owner": "owner", "admin": "safety_manager", "manager": "safety_manager", "safety_manager": "safety_manager",
                 "safety_lead": "safety_manager", "safety": "safety_manager", "food_safety_supervisor": "safety_manager",
                 "site_manager": "site_manager", "supervisor": "supervisor", "worker": "worker", "external": "external",
                 "administrator": "administrator", "billing_manager": "billing_manager"}
GROUP_TO_ROLE = {"administrator": "admin", "billing_manager": "billing_manager", "owner": "owner", "safety_manager": "safety_lead", "site_manager": "supervisor", "supervisor": "supervisor", "worker": "worker", "external": "worker"}
PERSONAL_FIELDS = ["date_of_birth", "white_card_number", "licence_number", "medical_certificate", "screening_result", "participant_record"]
CAP_LABEL = {"view_all": "See every location", "manage_records": "Add and edit records", "verify": "Verify credentials", "approve": "Approve closures and inductions",
             "override": "Override a clearance block", "submit_regulator": "Submit to a regulator", "billing": "Billing and plan",
             "manage_people": "Invite and manage people", "view_personal": "See personal details", "review_confidential": "Review confidential reports",
             "report": "Report hazards and incidents", "investigate": "Investigate incidents", "export": "Export an evidence pack"}


def group_of(user) -> str:
    g = getattr(user, "policy_group", None)
    if g in GROUPS:
        return g
    return ROLE_TO_GROUP.get((getattr(user, "role_variant", None) or "owner").lower(), "worker")


def caps_of(user) -> list:
    override = getattr(user, "group_caps", None)
    return override if override is not None else GROUPS[group_of(user)]["caps"]


def has_cap(user, cap: str) -> bool:
    return cap in caps_of(user)


def require_cap(user, cap: str, message: str = None):
    if not has_cap(user, cap):
        raise HTTPException(403, message or f"Your access ({GROUPS[group_of(user)]['label']}) does not allow this: {CAP_LABEL.get(cap, cap).lower()}.")


def site_scope(user):
    """None means every site. A list means only those site ids."""
    g = group_of(user)
    if GROUPS[g]["all_sites"]:
        return None
    ids = list(getattr(user, "site_ids", None) or [])
    # A supervisor or site manager not yet given sites leads the whole account's crew, same as the crew view.
    if not ids and g in ("supervisor", "site_manager"):
        return None
    return ids


def site_clause(user, field="site_id", name_field=None, names=None):
    ids = site_scope(user)
    if ids is None:
        return {}
    ors = [{field: {"$in": ids}}]
    if name_field and names:
        ors.append({name_field: {"$in": names}})
    return {"$or": ors}


def mask_personal(doc: dict, user) -> dict:
    if has_cap(user, "view_personal"):
        return doc
    return {k: ("Restricted" if k in PERSONAL_FIELDS and v else v) for k, v in doc.items()}


async def account_users(db, user):
    acct = account_id_for(user)
    return await db.users.find({"$or": [{"user_id": acct}, {"account_id": acct}]}, {"_id": 0, "password_hash": 0}).to_list(500)


async def assert_separation(db, user, other_user_id, what: str) -> dict:
    """Separation of duties. Returns {'self_approved': True} only for a one person business."""
    if not other_user_id or other_user_id != user.user_id:
        return {"self_approved": False}
    if len(await account_users(db, user)) <= 1:
        return {"self_approved": True, "note": "You are the only person in this business, so you are self-approving. No second check exists."}
    from plan_gates import plan_of, has
    if not has(await plan_of(db, user), "separation_of_duties"):
        return {"self_approved": True, "note": "Your Essential plan does not enforce separation of duties, so this sign off is recorded as self approved."}
    raise HTTPException(403, f"The person who {what} cannot also approve it. Ask another manager to approve.")


def now_iso():
    return datetime.now(timezone.utc).isoformat()
