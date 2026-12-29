"""Registers every master catalogue document as a Document Library type, so it opens like JSA: same form, same PDF, same AI fill."""
import json
import os
import re

from docs_pdf import _esc, _render_common, _section
from docs_registry import DOC_TYPES, register_doc_type

APP_INDUSTRY = {"trades": "trades", "retail": "retail", "hospitality": "hospitality", "transport": "transport", "aged_care": "healthcare", "ndis": "healthcare", "allied": "healthcare"}
CAT = {"core": "safety", "contractor": "contractor", "incident": "incident"}
SECTIONS = [("purpose", "Purpose"), ("scope", "Scope"), ("legal_basis", "Legal basis and source"), ("responsibilities", "Responsibilities"),
            ("procedure", "What to do or record"), ("consultation", "Consultation"), ("review", "Review")]


def _norm(s):
    return re.sub(r"[^a-z]", "", (s or "").lower())


def _render(doc):
    spec = DOC_TYPES.get(doc.get("doc_type")) or {}
    body = _section("Details", "".join(f"<p><b>{_esc(k)}:</b> {_esc(doc.get(f))}</p>" for f, k in (("site", "Site or business"), ("prepared_by", "Prepared by"), ("work_date", "Date")) if doc.get(f)))
    for key, title in SECTIONS:
        if doc.get(key):
            body += _section(title, f"<p style='white-space:pre-wrap'>{_esc(doc.get(key))}</p>")
    return _render_common(doc, spec.get("label", "Document"), spec.get("blurb", ""), body, spec.get("label", "Document"))


def register_catalogue_types():
    data = json.load(open(os.path.join(os.path.dirname(__file__), "data", "doc_catalogue.json")))
    existing = {_norm(t["label"]) for t in DOC_TYPES.values()}
    for c in data:
        if _norm(c["name"]) in existing:
            continue
        inds = sorted({APP_INDUSTRY[i] for i in c["industries"] if i in APP_INDUSTRY})
        src = " ".join(x for x in (c.get("status"), c.get("notes")) if x)
        register_doc_type({
            "id": c["id"], "category": CAT.get(c["set"], "trade"), "label": c["name"], "blurb": c.get("purpose") or c.get("type") or "",
            "counter_prefix": "DOC", "industries": None if len(inds) >= 5 else inds, "catalogue": True,
            "fields": [
                {"key": "site", "label": "Site or business", "type": "text", "required": True},
                {"key": "prepared_by", "label": "Prepared by", "type": "text", "required": True},
                {"key": "work_date", "label": "Date", "type": "date", "required": True},
                {"key": "purpose", "label": "Purpose", "type": "textarea", "required": True, "default": c.get("purpose") or ""},
                {"key": "scope", "label": "Scope (who, where and which work)", "type": "textarea", "required": True},
                {"key": "legal_basis", "label": "Legal basis and source", "type": "textarea", "default": src},
                {"key": "responsibilities", "label": "Responsibilities", "type": "textarea", "required": True},
                {"key": "procedure", "label": "What to do or record", "type": "textarea", "required": True},
                {"key": "consultation", "label": "Consultation (workers and HSRs)", "type": "textarea"},
                {"key": "review", "label": "Review", "type": "textarea", "default": "Review at least every 12 months, after an incident, or when the work or law changes."},
            ],
            "ai_prompt": (f"Write the {c['name']} for an Australian business. Purpose: {c.get('purpose') or '-'}. Legal notes: {src or '-'}. "
                          "Return JSON {purpose, scope, legal_basis, responsibilities, procedure, consultation, review} as plain text strings. "
                          "Never invent regulation numbers; write [Check source] when unsure."),
            "pdf": _render,
        })
