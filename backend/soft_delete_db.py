"""Hide soft-deleted records from every read on register collections, so they never count in lists, totals or charts."""
from registers import REGISTERS

FILTERED = {c for _l, c, *_r in REGISTERS.values()} | {
    "safety_first_aid", "safety_ppe", "safety_risks", "safety_inspections", "safety_plant", "safety_substances", "safety_toolbox_talks",
    "incidents", "incident_workflow", "inspection_templates", "risk_register", "drills", "meetings", "quick_inducts", "lone_worker_shifts", "worker_checkins",
    "haccp_ccp_log", "fss_register", "liquor_certs", "suppliers", "psy_controls", "env_conditions", "env_emissions", "acqsc_evidence",
    "care_minutes", "medical_certificates", "rtw_plans", "load_restraint", "mass_declarations", "fitness_for_duty", "cor_due_diligence",
    "worker_screening", "council_inspection_packs", "assets", "consultation_records", "evidence_packs", "contractor_documents", "customer_incidents",
}
LIVE = {"deleted_at": None, "is_deleted": {"$ne": True}}


def _mentions_deleted(f):
    if isinstance(f, dict):
        return any(k in ("deleted_at", "is_deleted") or _mentions_deleted(v) for k, v in f.items())
    if isinstance(f, (list, tuple)):
        return any(_mentions_deleted(x) for x in f)
    return False


def _live(f):
    f = f or {}
    if _mentions_deleted(f):
        return f
    return {"$and": [f, LIVE]} if f else dict(LIVE)


class _Coll:
    def __init__(self, coll):
        self._c = coll

    def __getattr__(self, name):
        return getattr(self._c, name)

    def find(self, filter=None, *a, **kw):
        return self._c.find(_live(filter), *a, **kw)

    def find_one(self, filter=None, *a, **kw):
        return self._c.find_one(_live(filter), *a, **kw)

    def count_documents(self, filter, *a, **kw):
        return self._c.count_documents(_live(filter), *a, **kw)

    def distinct(self, key, filter=None, *a, **kw):
        return self._c.distinct(key, _live(filter), *a, **kw)

    def aggregate(self, pipeline, *a, **kw):
        if pipeline and _mentions_deleted(pipeline[0].get("$match")):
            return self._c.aggregate(pipeline, *a, **kw)
        return self._c.aggregate([{"$match": LIVE}, *pipeline], *a, **kw)


class SoftDeleteDB:
    def __init__(self, db):
        self._db = db

    def __getattr__(self, name):
        if name.startswith("_"):
            return getattr(self._db, name)
        return self[name]

    def __getitem__(self, name):
        c = self._db[name]
        return _Coll(c) if name in FILTERED else c

    def get_collection(self, name, *a, **kw):
        c = self._db.get_collection(name, *a, **kw)
        return _Coll(c) if name in FILTERED else c

    def list_collection_names(self, *a, **kw):
        return self._db.list_collection_names(*a, **kw)

    def command(self, *a, **kw):
        return self._db.command(*a, **kw)
