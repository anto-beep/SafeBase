"""Industry evidence maps: food safety and council inspection (hospitality) and the strengthened Aged Care Quality Standards (healthcare).
Each element is checked Present, Suitable, Operating and Effective against the business's own records."""
from datetime import datetime, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from routes.hva_map import evaluate, industry_only, mark_element

FS = "/dashboard/food-safety"
FOOD = [
    ("fsms", "Food safety management (Standard 3.2.2A)", [
        ("fss", "Certified food safety supervisor on the premises", "fss_register", FS, {"overdue": lambda t: {"expires_at": {"$lt": t, "$nin": [None, ""]}}, "overdue_label": "certificates expired"}),
        ("handlers", "Food handler training completed", "academy_completions", "/dashboard/training"),
        ("substantiate", "Records substantiating critical controls", "haccp_ccp_log", FS, {"overdue": lambda t: {"within_limit": False, "corrective_action": {"$in": [None, ""]}}, "overdue_label": "out-of-limit readings with no corrective action"}),
    ]),
    ("temperature", "Temperature control (Standard 3.2.2)", [
        ("temp_logs", "Cold and hot holding temperature records", "temperature_logs", FS, {"overdue": lambda t: {"in_range": False, "corrective_action": {"$in": [None, ""]}}, "overdue_label": "out-of-range readings with no corrective action"}),
        ("units", "Fridges, freezers and hot-holding units registered", "temp_units", FS),
    ]),
    ("hygiene", "Cleaning, sanitising and premises (Standards 3.2.2 and 3.2.3)", [
        ("cleaning", "Cleaning and sanitising schedule completed", "cleaning_tasks", FS),
        ("premises", "Premises, pest and equipment inspections", "safety_inspections", "/dashboard/inspections"),
    ]),
    ("supply", "Allergens and suppliers", [
        ("allergens", "Allergen register for every menu item", "allergen_register", FS),
        ("suppliers", "Approved suppliers with certificates", "suppliers", FS),
    ]),
    ("followup", "Corrective action and inspection readiness", [
        ("actions", "Corrective actions closed out", "capa_items", "/dashboard/capa"),
        ("packs", "Council inspection packs prepared", "council_inspection_packs", "/dashboard/governance/evidence-packs"),
    ]),
]

AE = "/dashboard/care-quality"


def _std(n):
    return {"filter": {"standard": n}}


AGED = [
    ("s1", "Standard 1: The Person", [
        ("evidence", "Evidence for Standard 1", "acqsc_evidence", AE, _std(1)),
        ("consult", "Consultation with older people and their families", "consultation_records", "/dashboard/consultation"),
        ("feedback", "Feedback and complaints recorded", "customer_incidents", "/dashboard/incidents"),
    ]),
    ("s2", "Standard 2: The Organisation", [
        ("evidence", "Evidence for Standard 2", "acqsc_evidence", AE, _std(2)),
        ("screening", "Worker screening checks", "worker_screening", "/dashboard/workers"),
        ("registrations", "Professional registrations current", "ahpra_register", AE, {"overdue": lambda t: {"expires_at": {"$lt": t, "$nin": [None, ""]}}, "overdue_label": "registrations expired"}),
        ("actions", "Corrective actions closed out", "capa_items", "/dashboard/capa"),
    ]),
    ("s3", "Standard 3: The Care and Services", [
        ("evidence", "Evidence for Standard 3", "acqsc_evidence", AE, _std(3)),
        ("care", "Care delivered and recorded", "care_minutes", AE),
    ]),
    ("s4", "Standard 4: The Environment", [
        ("evidence", "Evidence for Standard 4", "acqsc_evidence", AE, _std(4)),
        ("inspections", "Environment and equipment inspections", "safety_inspections", "/dashboard/inspections"),
        ("assets", "Equipment maintained, with Do Not Operate controls", "assets", "/dashboard/assets"),
    ]),
    ("s5", "Standard 5: Clinical Care", [
        ("evidence", "Evidence for Standard 5", "acqsc_evidence", AE, _std(5)),
        ("sirs", "Serious incidents reported on time", "sirs_incidents", AE, {"overdue": lambda t: {"acqsc_submitted_at": {"$in": [None, ""]}, "notify_by_24h": {"$lt": t, "$nin": [None, ""]}}, "overdue_label": "reportable incidents past their deadline"}),
        ("clinical", "Clinical records", "health_clinical", AE),
    ]),
    ("s6", "Standard 6: Food and Nutrition", [
        ("evidence", "Evidence for Standard 6", "acqsc_evidence", AE, _std(6)),
        ("temps", "Food temperature records", "temperature_logs", "/dashboard/food-safety"),
        ("allergens", "Allergen and dietary register", "allergen_register", "/dashboard/food-safety"),
    ]),
    ("s7", "Standard 7: The Residential Community", [
        ("evidence", "Evidence for Standard 7", "acqsc_evidence", AE, _std(7)),
        ("community", "Resident meetings and consultation", "meetings", "/dashboard/meetings-drills"),
    ]),
]
CATEGORIES = {
    "1": ("Category 1: Home and community services", []),
    "2": ("Category 2: Assistive technology and home modifications", []),
    "3": ("Category 3: Advisory and support services", []),
    "4": ("Category 4: Personal care and care support in the home or community", ["s1", "s2", "s3", "s4"]),
    "5": ("Category 5: Nursing and transition care", ["s1", "s2", "s3", "s4", "s5"]),
    "6": ("Category 6: Residential care", ["s1", "s2", "s3", "s4", "s5", "s6", "s7"]),
}


def _keys(outcomes, prefix):
    return {f"{prefix}{o}.{e[0]}" for o, _l, els in outcomes for e in els}


def register_evidence_map_routes(api_router, *, db, get_current_user_dep):
    @api_router.get("/evidence-maps/food")
    async def food_map(current_user=Depends(get_current_user_dep)):
        industry_only(current_user, "hospitality", "Food Safety Evidence Map")
        return {"standard": "Food Standards Code Standards 3.2.2, 3.2.2A and 3.2.3", "pack": "food", **await evaluate(db, current_user, FOOD, "food.")}

    @api_router.get("/evidence-maps/aged-care")
    async def aged_map(current_user=Depends(get_current_user_dep)):
        industry_only(current_user, "healthcare", "Aged Care Standards Map")
        cfg = await db.evidence_map_settings.find_one({"account_id": account_id_for(current_user)}, {"_id": 0}) or {}
        cat = cfg.get("aged_care_category") or "6"
        applies = CATEGORIES[cat][1]
        res = await evaluate(db, current_user, [o for o in AGED if o[0] in applies], "aged.")
        return {"standard": "Strengthened Aged Care Quality Standards", "pack": "aged_standards", "category": cat, "category_label": CATEGORIES[cat][0],
                "categories": [{"value": k, "label": v[0], "standards": len(v[1])} for k, v in CATEGORIES.items()],
                "not_applicable": [o[1] for o in AGED if o[0] not in applies], **res}

    @api_router.put("/evidence-maps/aged-care/category")
    async def aged_cat(body: dict, current_user=Depends(get_current_user_dep)):
        industry_only(current_user, "healthcare", "Aged Care Standards Map")
        cat = str(body.get("category") or "")
        if cat not in CATEGORIES:
            raise HTTPException(400, "Registration category: choose one of categories 1 to 6")
        await db.evidence_map_settings.update_one({"account_id": account_id_for(current_user)},
                                                  {"$set": {"aged_care_category": cat, "updated_by": current_user.name, "updated_at": datetime.now(timezone.utc).isoformat()}}, upsert=True)
        return {"category": cat}

    @api_router.post("/evidence-maps/{framework}/{element}")
    async def mark(framework: str, element: str, body: dict, current_user=Depends(get_current_user_dep)):
        if framework in ("food", "aged-care"):
            industry_only(current_user, "hospitality" if framework == "food" else "healthcare", "Food Safety Evidence Map" if framework == "food" else "Aged Care Standards Map")
        valid = _keys(FOOD, "food.") if framework == "food" else _keys(AGED, "aged.") if framework == "aged-care" else set()
        return await mark_element(db, current_user, element, body, valid)
