import PersonField from "@/components/PersonField";
/**
 * Dynamic form renderer for Document Library doc types.
 * Reads the field schema from /api/docs/types and renders appropriate inputs
 * for each field type. Supports create + edit via URL params.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "@/lib/api";
import { DateInput } from "@/components/DateInput";
import { PeoplePicker, personLabel } from "@/components/PeoplePicker";
import { SiteInput } from "@/components/SiteInput";
import { ContractorInput, contractorDetails } from "@/components/ContractorInput";
import { DateTimeInput, TimeInput } from "@/components/DateTimeInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Plus, Trash, FloppyDisk, FilePdf, Sparkle, ArrowLeft, CheckCircle, CalendarBlank,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { fmtDate } from "@/lib/notify";
import { useAskDialog } from "@/components/AskDialog";

const STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "NT", "ACT"];

export default function DocumentForm() {
  const [dlgMain, askDlg] = useAskDialog();
  const { doc_type, doc_id } = useParams();
  const nav = useNavigate();
  const [types, setTypes] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [busyAi, setBusyAi] = useState(false);

  useEffect(() => {
    api.get("/docs/types").then((r) => setTypes(r.data));
  }, []);

  useEffect(() => {
    if (!doc_id) return;
    api.get(`/docs/${doc_id}`).then((r) => setForm(r.data));
  }, [doc_id]);

  const spec = useMemo(() => {
    if (!types) return null;
    const tId = form.doc_type || doc_type;
    const t = types.types.find((x) => x.id === tId);
    if (!t) return t;
    const OPT = /(note|comment|remark|signature|signed|rescinded|approved_at|authorised_at|photo|attachment|optional)/i;
    return { ...t, fields: (t.fields || []).map((f) => ({ ...f, required: f.required || !OPT.test(f.key || "") })) };
  }, [types, form.doc_type, doc_type]);

  useEffect(() => {
    if (doc_id || !spec) return;
    const d = Object.fromEntries((spec.fields || []).filter((f) => f.default).map((f) => [f.key, f.default]));
    if (Object.keys(d).length) setForm((f) => ({ ...d, ...f }));
  }, [spec, doc_id]);
  const patch = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const missingRequired = () => (spec?.fields || []).filter((f) => f.required && (() => { const v = f.key === "site_state" ? (form[f.key] || "NSW") : form[f.key]; return v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length); })()).map((f) => f.label);
  const save = async ({ navigate = false } = {}) => {
    if (navigate) {
      const miss = missingRequired();
      if (miss.length) { toast.error(`Complete the required fields: ${miss.slice(0, 8).join(", ")}${miss.length > 8 ? ` and ${miss.length - 8} more` : ""}`); return; }
    }
    setSaving(true);
    try {
      let res;
      const isNew = !form.doc_id;
      const form0 = (spec?.fields || []).some((f) => f.key === "site_state") && !form.site_state ? { ...form, site_state: "NSW" } : form;
      if (form.doc_id) {
        let extra = {};
        if (form.status === "final") {
          const reason = await askDlg({ title: "Amend an Issued Document", message: "This document is issued. Why are you amending it? The issued version stays on file.", input: true, confirmLabel: "Save Amendment" });
          if (!reason) { setSaving(false); return; }
          extra = { amendment_reason: reason.trim() };
        }
        res = await api.patch(`/docs/${form.doc_id}`, navigate ? { ...form0, ...extra, status: "final" } : { ...form0, ...extra });
      } else {
        res = await api.post(`/docs/${doc_type}`, navigate ? { ...form0, status: "final" } : form0);
      }
      setForm(res.data);
      toast.success(`Saved — ${res.data.reference}`);
      if (navigate) {
        nav(`/dashboard/document-library/${res.data.doc_type}`);
      } else if (isNew && res.data.doc_id) {
        // Update URL from /new -> /doc/:doc_id so refresh/back keeps the saved doc
        nav(`/dashboard/document-library/doc/${res.data.doc_id}`, { replace: true });
      }
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Save failed");
    }
    setSaving(false);
  };

  const aiDraft = async () => {
    if (!form.doc_id) { toast.error("Save first to use AI draft"); return; }
    setBusyAi(true);
    try {
      const r = await api.post(`/docs/${form.doc_id}/ai-draft`);
      setForm((f) => ({ ...f, ...(r.data || {}) }));
      toast.success("AI draft applied, review and edit");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "AI draft failed");
    }
    setBusyAi(false);
  };

  const downloadPdf = () => {
    if (!form.doc_id) { toast.error("Save first"); return; }
    const token = localStorage.getItem("st_token");
    const backend = process.env.REACT_APP_BACKEND_URL;
    fetch(`${backend}/api/docs/${form.doc_id}/pdf`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob()).then((b) => {
        const url = URL.createObjectURL(b);
        const a = document.createElement("a");
        a.href = url; a.download = `${form.reference || "document"}.pdf`; a.click();
        URL.revokeObjectURL(url);
        toast.success("PDF downloaded");
      }).catch(() => toast.error("PDF failed"));
  };

  if (!types) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!spec) return <div className="p-8 text-sm text-muted-foreground">Unknown doc type.</div>;

  const aiAvailable = !!spec.ai_prompt;

  return (
    <div className="space-y-4" data-testid="doc-form">
      {dlgMain}
      <div className="rounded-xl border border-brand-200 bg-gradient-to-br from-brand-50 to-surface p-5 flex items-end justify-between flex-wrap gap-3 shadow-xs" data-testid="doc-header">
        <div className="min-w-0">
          <div className="label-eyebrow text-brand-700"><Link to="/dashboard/document-library" className="hover:underline" data-testid="doc-crumb-library">Document Library</Link> · {spec.label}</div>
          <h1 className="font-display text-3xl font-semibold mt-1" data-testid="doc-title">
            {(() => {
              const sub = ["title", "document_title", "project_name", "project", "task_description", "job_description", "site_name", "site", "work_description", "activity", "location"].map((k) => form[k]).find((v) => typeof v === "string" && v.trim());
              return <>{form.doc_id && <span className="inline-flex items-center h-8 px-3 mr-3 rounded-md bg-brand-700 text-white font-mono text-[16px] align-middle" data-testid="doc-record-number">Record {form.reference}</span>}{spec.label}{sub ? `, ${sub}` : form.doc_id ? "" : " (New)"}</>;
            })()}
          </h1>
          <p className="text-[14px] text-ink-secondary mt-1.5">{spec.blurb}{form.doc_id && form.status ? ` · Status: ${String(form.status).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}` : ""}</p>
        </div>
        <div className="flex gap-2">
          <Button className="btn-sharp bg-brand-700 text-white hover:bg-brand-800" onClick={() => nav(-1)} data-testid="doc-back">
            <ArrowLeft className="mr-2" />Back
          </Button>
        </div>
      </div>

      <div className="bg-highlight-tint/20 border-2 border-border-strong p-3 text-xs leading-relaxed" data-testid="doc-legal-notice">
        <strong className="block label-eyebrow mb-1">Legal notice</strong>
        This document was generated by SafeBase using AI assistance. It must be reviewed and
        tailored to your specific workplace before use. SafeBase does not provide legal or
        professional advice.
      </div>

      <div className="bg-background border border-border p-4 space-y-3">
        {spec.fields.map((f) => (
          <FieldRenderer key={f.key} field={f} value={form[f.key]} onChange={(v) => patch(f.key, v)} onPatch={(o) => setForm((fm) => { const keys = new Set((spec?.fields || []).map((x) => x.key)); const n = { ...fm }; Object.entries(o).forEach(([k, v]) => { if (v && keys.has(k) && !fm[k]) n[k] = v; }); return n; })} onSite={(st) => setForm((fm) => ({ ...fm, ...(st.address ? { site_address: st.address } : {}), ...(st.state ? { site_state: st.state } : {}) }))} />
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="btn-sharp bg-brand text-white hover:bg-brand-hover" onClick={() => save()} disabled={saving} data-testid="doc-save">
          <FloppyDisk className="mr-2" weight="fill" />{saving ? "Saving…" : "Save draft"}
        </Button>
        {aiAvailable && (
          <Button variant="outline" className="btn-sharp border-border-strong" onClick={aiDraft} disabled={busyAi || !form.doc_id} data-testid="doc-ai-draft">
            <Sparkle className="mr-2" weight="fill" />{busyAi ? "Drafting…" : "AI draft"}
          </Button>
        )}
        <Button variant="outline" className="btn-sharp border-border-strong" onClick={downloadPdf} disabled={!form.doc_id} data-testid="doc-pdf">
          <FilePdf className="mr-2" weight="fill" />Download PDF
        </Button>
        <Button variant="outline" className="btn-sharp bg-highlight-tint text-ink border-border-strong" onClick={() => save({ navigate: true })} disabled={saving} data-testid="doc-finish">
          <CheckCircle className="mr-2" weight="fill" />Finish
        </Button>
      </div>
      {form.doc_id && <VersionHistory key={`${form.doc_id}-${form.version}`} docId={form.doc_id} onRestored={(d) => setForm((f) => ({ ...f, ...d }))} />}
    </div>
  );
}

// ===== FIELD RENDERERS =====
function VersionHistory({ docId, onRestored }) {
  const [rows, setRows] = useState([]);
  const [dlg, askDlg] = useAskDialog();
  useEffect(() => { api.get(`/docs/${docId}/versions`).then((r) => setRows(r.data || [])).catch(() => {}); }, [docId]);
  if (!rows.length) return null;
  const restore = async (v) => {
    if (!(await askDlg({ title: `Restore Version ${v}?`, message: "It becomes the current draft. The current version is kept in this history.", confirmLabel: "Restore" }))) return;
    try { const r = await api.post(`/docs/${docId}/versions/${v}/restore`); toast.success(`Version ${v} restored as a draft`); onRestored(r.data); } catch { toast.error("Could not restore"); }
  };
  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-5" data-testid="doc-versions">
      {dlg}
      <h2 className="font-display text-[20px] font-semibold">Version History</h2>
      <ul className="mt-2 divide-y divide-border-subtle">{rows.map((r, i) => (
        <li key={`${r.version}-${i}`} className="py-2 flex flex-wrap items-center gap-3 text-[14px]">
          <span className="font-mono font-bold">v{r.version}</span><span>{String(r.status || "draft").replace(/^./, (c) => c.toUpperCase())}</span>
          <span className="text-ink-secondary">Saved {fmtDate(r.saved_at)} by {r.saved_by}{r.reason ? `. ${r.reason}` : ""}</span>
          <button type="button" onClick={() => restore(r.version)} className="ml-auto h-8 px-3 rounded-md border border-border-strong font-semibold" data-testid={`doc-restore-v${r.version}`}>Restore</button>
        </li>))}</ul>
    </section>
  );
}

function FieldRenderer({ field, value, onChange, onSite, onPatch }) {
  const t = field.type || "text";
  if (t === "textarea") {
    return (
      <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
        <Textarea rows={3} value={value || ""} onChange={(e) => onChange(e.target.value)} className="rounded-md border-border-strong mt-1" data-testid={`field-${field.key}`} />
      </div>
    );
  }
  if (t === "state") {
    return (
      <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
        <Select value={value || "NSW"} onValueChange={onChange}>
          <SelectTrigger className="h-10 rounded-md border-border-strong mt-1 w-32" data-testid={`field-${field.key}`}><SelectValue /></SelectTrigger>
          <SelectContent>{STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    );
  }
  if (t === "date" || t === "datetime") {
    return <DateField field={field} value={value} onChange={onChange} withTime={t === "datetime"} />;
  }
  if (t === "number") {
    return (
      <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
        <Input type="number" value={value || ""} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-md border-border-strong mt-1 w-32" data-testid={`field-${field.key}`} />
      </div>
    );
  }
  if (t === "chips") {
    return <ChipsField field={field} value={value} onChange={onChange} />;
  }
  if (t === "jsa_steps") {
    return <JsaStepsField field={field} value={value} onChange={onChange} />;
  }
  if (t === "risk_items") {
    return <RiskItemsField field={field} value={value} onChange={onChange} />;
  }
  if (t === "checklist") {
    return <ChecklistField field={field} value={value} onChange={onChange} />;
  }
  // ---- Unified table field renderer ----
  // Accepts either (a) type === "table" with field.columns=[{key,label}]
  // or (b) any legacy table-type id registered in TABLE_COLS below.
  const cols = t === "table" ? (field.columns || []) : TABLE_COLS[t];
  if (cols) {
    const normalised = cols.map((c) => ({ k: c.k || c.key, l: c.l || c.label }));
    return <TableField field={field} value={value} onChange={onChange} cols={normalised} />;
  }
  if (t === "atmosphere") {
    return <AtmosphereField field={field} value={value} onChange={onChange} />;
  }
  if (t === "emergency_procs") {
    return <EmergencyProcsField field={field} value={value} onChange={onChange} />;
  }
  const k = field.key || "";
  if (/contractor/i.test(k) && !/(phone|email|abn|contact|licen|date)/i.test(k)) {
    return (
      <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
        <ContractorInput value={value} onChange={onChange} testId={`field-${k}`} className="h-10 rounded-md border-border-strong mt-1"
          onPick={(ct) => { const d = contractorDetails(ct); const base = k.replace(/_(name|business|company)$/, ""); const o = {}; Object.entries(d).forEach(([dk, v]) => { o[`${base}_${dk}`] = v; o[`${k}_${dk}`] = v; }); onPatch?.(o); }} />
      </div>
    );
  }
  if (/^(site_name|site|location|store|store_name|venue|workplace|site_location)$/i.test(k)) {
    return (
      <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
        <SiteInput value={value} onChange={onChange} onSite={onSite} testId={`field-${k}`} className="h-10 rounded-md border-border-strong mt-1" />
      </div>
    );
  }
  if (!/(signature|role|project|company|business|product|hospital|plant|equipment|phone|email|abn|address|file|document|title|chemical|vehicle|licen|number|_no$|date|_at$)/i.test(k) && /(^|_)(name|person|prepared_by|supervisor|manager|officer|contact|first_aider|warden|inspector|assessor|issued_by|issued_to|approver|approved_by|reviewer|reviewed_by|responsible|owner|worker|employee|attendee|trainer|conducted_by|completed_by|competent|signatory|authorised_by|authorized_by|inducted_by|assessed_by|signed_by|operator|removal_by|removalist|by)(_|$)/i.test(k)) {
    return (
      <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
        <div className="mt-1">
          <PeoplePicker value={value ? { display_name: value } : null} includeMe onChange={(v) => onChange(v ? (personLabel(v) === "—" ? "" : personLabel(v)) : "")} testId={`field-${field.key}`} placeholder="Add Myself, pick a person or type a name" />
        </div>
      </div>
    );
  }
  // default text
  return (
    <div><Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <Input value={value || ""} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-md border-border-strong mt-1" data-testid={`field-${field.key}`} />
    </div>
  );
}

// Legacy table-type id -> columns lookup (kept for back-compat; new types should
// use type:"table" + columns:[{key,label}] directly in the backend registry).
const TABLE_COLS = {
  chemicals: [{k:"product",l:"Product"},{k:"manufacturer",l:"Manufacturer"},{k:"sds_date",l:"SDS date"},{k:"hazard_class",l:"Hazard class"},{k:"location",l:"Location"},{k:"max_quantity",l:"Max qty"},{k:"ppe",l:"PPE"}],
  contacts: [{k:"name",l:"Name"},{k:"role",l:"Role"},{k:"phone",l:"Phone"}],
  equipment: [{k:"equipment",l:"Equipment"},{k:"location",l:"Location"}],
  attendees: [{k:"name",l:"Attendee name"}],
  responsibilities: [{k:"role",l:"Role"},{k:"responsibility",l:"Responsibility"}],
  asbestos_items: [{k:"location",l:"Location"},{k:"material",l:"Material"},{k:"friable",l:"Friable (Y/N)"},{k:"condition",l:"Condition"},{k:"risk",l:"Risk"},{k:"control",l:"Control"},{k:"accessible",l:"Accessible"}],
  test_results: [{k:"test",l:"Test"},{k:"result",l:"Result"}],
  plumbing_items: [{k:"item",l:"Item"},{k:"standard",l:"Standard"},{k:"result",l:"Result"}],
  backflow_tests: [{k:"test",l:"Test"},{k:"required",l:"Required"},{k:"actual",l:"Actual"},{k:"result",l:"Pass/Fail"}],
  tmp_signage: [{k:"device",l:"Device / sign"},{k:"location",l:"Location"},{k:"qty",l:"Qty"}],
  loto_points: [{k:"point",l:"Point / ID"},{k:"type",l:"Energy type"},{k:"device",l:"Lock/tag ID"},{k:"verified_by",l:"Verified by"}],
  mh_factors: [{k:"factor",l:"Factor"},{k:"rating",l:"Rating (L/M/H)"},{k:"detail",l:"Detail"}],
  mh_controls: [{k:"hierarchy",l:"Hierarchy"},{k:"control",l:"Control"},{k:"responsible",l:"Responsible"}],
  noise_measurements: [{k:"source",l:"Source"},{k:"location",l:"Location"},{k:"dba",l:"LAeq dB(A)"},{k:"duration",l:"Duration"},{k:"exposure",l:"8-hr exposure"}],
  silica_tasks: [{k:"task",l:"Task"},{k:"material",l:"Material"},{k:"duration",l:"Duration"},{k:"expected_exposure",l:"Est. exposure mg/m³"}],
  rpe_items: [{k:"task",l:"Task"},{k:"rpe_type",l:"RPE type"},{k:"protection_factor",l:"APF"}],
  test_tag_items: [{k:"asset_id",l:"Asset / tag ID"},{k:"description",l:"Description"},{k:"location",l:"Location"},{k:"class",l:"Class"},{k:"test_date",l:"Test date"},{k:"result",l:"Result"},{k:"next_test",l:"Next test"}],
  fire_detection: [{k:"system",l:"System"},{k:"location",l:"Location"},{k:"last_service",l:"Last service"},{k:"next_service",l:"Next service"}],
  fire_equipment: [{k:"equipment",l:"Equipment"},{k:"location",l:"Location"},{k:"qty",l:"Qty"},{k:"last_inspection",l:"Last inspection"}],
  emp_aspects: [{k:"aspect",l:"Aspect"},{k:"impact",l:"Impact"},{k:"rating",l:"Rating"},{k:"control",l:"Control"}],
  waste_streams: [{k:"stream",l:"Stream"},{k:"disposal",l:"Disposal"},{k:"contractor",l:"Contractor"}],
  emp_compliance: [{k:"requirement",l:"Requirement"},{k:"source",l:"Source"},{k:"responsible",l:"Responsible"}],
};

function DateField({ field, value, onChange, withTime }) {
  // Stored as "YYYY-MM-DD" (date) or "YYYY-MM-DDTHH:mm" (datetime); shown as DD/MM/YYYY.
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="mt-1 max-w-md">
        {withTime
          ? <DateTimeInput value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${field.key}`} />
          : <DateInput value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${field.key}`} />}
      </div>
    </div>
  );
}

function ChipsField({ field, value, onChange }) {
  const arr = Array.isArray(value) ? value : [];
  const [entry, setEntry] = useState("");
  const add = () => { if (entry.trim()) { onChange([...arr, entry.trim()]); setEntry(""); } };
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="flex gap-2 mt-1">
        <Input value={entry} onChange={(e) => setEntry(e.target.value)}
               onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
               className="h-10 rounded-md border-border-strong" placeholder="Type and press Enter or +"
               data-testid={`chip-input-${field.key}`} />
        <Button type="button" variant="outline" className="btn-sharp border-border-strong h-10" onClick={add}><Plus /></Button>
      </div>
      <div className="flex flex-wrap gap-1 mt-2" data-testid={`field-${field.key}`}>
        {arr.map((x, i) => (
          <span key={i} className="inline-flex items-center gap-1 bg-muted px-2 py-1 text-xs border border-border">
            {x}
            <button type="button" onClick={() => onChange(arr.filter((_, j) => j !== i))} className="text-destructive"><Trash size={10} /></button>
          </span>
        ))}
      </div>
    </div>
  );
}

function JsaStepsField({ field, value, onChange }) {
  const arr = Array.isArray(value) ? value : [];
  const patch = (i, k, v) => { const n = [...arr]; n[i] = { ...n[i], [k]: v }; onChange(n); };
  const patchArr = (i, k, j, v) => { const n = [...arr]; const a = [...(n[i]?.[k] || [])]; a[j] = v; n[i] = { ...n[i], [k]: a }; onChange(n); };
  const addToArr = (i, k) => { const n = [...arr]; n[i] = { ...n[i], [k]: [...(n[i]?.[k] || []), ""] }; onChange(n); };
  const add = () => onChange([...arr, { step: "", hazards: [""], controls: [""] }]);
  const rm = (i) => onChange(arr.filter((_, j) => j !== i));
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="space-y-2 mt-1" data-testid={`field-${field.key}`}>
        {arr.map((s, i) => (
          <div key={i} className="border-2 border-border-strong p-3 space-y-2">
            <div className="flex gap-2">
              <Input value={s.step || ""} onChange={(e) => patch(i, "step", e.target.value)}
                     className="h-10 rounded-md border-border-strong flex-1" placeholder={`Step ${i+1}`} />
              <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => rm(i)}><Trash /></Button>
            </div>
            <div>
              <div className="label-eyebrow">Hazards</div>
              {(s.hazards || []).map((h, j) => (
                <Input key={j} value={h} onChange={(e) => patchArr(i, "hazards", j, e.target.value)} className="h-9 rounded-md border-border-strong mt-1" />
              ))}
              <button type="button" className="text-xs underline mt-1" onClick={() => addToArr(i, "hazards")}>+ Add hazard</button>
            </div>
            <div>
              <div className="label-eyebrow">Controls</div>
              {(s.controls || []).map((c, j) => (
                <Input key={j} value={c} onChange={(e) => patchArr(i, "controls", j, e.target.value)} className="h-9 rounded-md border-border-strong mt-1" />
              ))}
              <button type="button" className="text-xs underline mt-1" onClick={() => addToArr(i, "controls")}>+ Add control</button>
            </div>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" className="btn-sharp border-border-strong mt-2" onClick={add}><Plus className="mr-1" />Add step</Button>
    </div>
  );
}

function RiskItemsField({ field, value, onChange }) {
  const arr = Array.isArray(value) ? value : [];
  const patch = (i, k, v) => { const n = [...arr]; n[i] = { ...n[i], [k]: v }; onChange(n); };
  const add = () => onChange([...arr, { hazard: "", inherent_likelihood: 3, inherent_consequence: 3, controls: "", residual_likelihood: 2, residual_consequence: 2, responsible: "" }]);
  const rm = (i) => onChange(arr.filter((_, j) => j !== i));
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="space-y-2 mt-1" data-testid={`field-${field.key}`}>
        {arr.map((it, i) => (
          <div key={i} className="border-2 border-border-strong p-3 grid grid-cols-2 md:grid-cols-4 gap-2">
            <div className="col-span-2 md:col-span-4 flex gap-2">
              <Input value={it.hazard || ""} onChange={(e) => patch(i, "hazard", e.target.value)} placeholder="Hazard" className="h-10 rounded-md border-border-strong flex-1" />
              <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => rm(i)}><Trash /></Button>
            </div>
            <InputNum label="Inherent l" value={it.inherent_likelihood} onChange={(v) => patch(i, "inherent_likelihood", v)} />
            <InputNum label="Inherent c" value={it.inherent_consequence} onChange={(v) => patch(i, "inherent_consequence", v)} />
            <InputNum label="Residual l" value={it.residual_likelihood} onChange={(v) => patch(i, "residual_likelihood", v)} />
            <InputNum label="Residual c" value={it.residual_consequence} onChange={(v) => patch(i, "residual_consequence", v)} />
            <div className="col-span-2 md:col-span-4">
              <Label className="text-xs">Controls</Label>
              <Textarea rows={2} value={it.controls || ""} onChange={(e) => patch(i, "controls", e.target.value)} className="rounded-md border-border-strong mt-1" />
            </div>
            <div className="col-span-2 md:col-span-4">
              <Label className="text-xs">Responsible</Label>
              <div className="mt-1"><PersonField value={it.responsible || ""} onChange={(v) => patch(i, "responsible", v)} testId={`doc-responsible-${i}`} required={false} /></div>
            </div>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" className="btn-sharp border-border-strong mt-2" onClick={add}><Plus className="mr-1" />Add hazard</Button>
    </div>
  );
}

function InputNum({ label, value, onChange }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="number" min="1" max="5" value={value || ""} onChange={(e) => onChange(Number(e.target.value))} className="h-9 rounded-md border-border-strong mt-1" />
    </div>
  );
}

function ChecklistField({ field, value, onChange }) {
  const arr = Array.isArray(value) ? value : [];
  const [entry, setEntry] = useState("");
  const add = () => { if (entry.trim()) { onChange([...arr, { item: entry.trim(), done: false }]); setEntry(""); } };
  const toggle = (i) => { const n = [...arr]; n[i] = { ...n[i], done: !n[i].done }; onChange(n); };
  const rm = (i) => onChange(arr.filter((_, j) => j !== i));
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="flex gap-2 mt-1">
        <Input value={entry} onChange={(e) => setEntry(e.target.value)}
               onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
               className="h-10 rounded-md border-border-strong flex-1" placeholder="Checklist item" />
        <Button type="button" variant="outline" className="btn-sharp border-border-strong h-10" onClick={add}><Plus /></Button>
      </div>
      <div className="mt-2 space-y-1" data-testid={`field-${field.key}`}>
        {arr.map((c, i) => (
          <div key={i} className="flex items-center gap-2 text-sm border border-border p-2">
            <input type="checkbox" checked={!!c.done} onChange={() => toggle(i)} />
            <span className={c.done ? "line-through text-muted-foreground flex-1" : "flex-1"}>{c.item}</span>
            <button type="button" onClick={() => rm(i)} className="text-destructive text-xs"><Trash size={12} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

function TableField({ field, value, onChange, cols }) {
  const arr = Array.isArray(value) ? value : [];
  const add = () => { const row = {}; cols.forEach((c) => row[c.k] = ""); onChange([...arr, row]); };
  const patch = (i, k, v) => { const n = [...arr]; n[i] = { ...n[i], [k]: v }; onChange(n); };
  const rm = (i) => onChange(arr.filter((_, j) => j !== i));
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="border border-border-strong overflow-x-auto mt-1" data-testid={`field-${field.key}`}>
        <table className="w-full text-xs">
          <thead className="bg-surface border border-border-subtle rounded-lg text-warning">
            <tr>
              {cols.map((c) => <th key={c.k} className="text-left p-2 label-eyebrow">{c.l}</th>)}
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody>
            {arr.length === 0 && <tr><td colSpan={cols.length + 1} className="text-center p-3 text-muted-foreground">No entries yet</td></tr>}
            {arr.map((row, i) => (
              <tr key={i} className="border-t border-border">
                {cols.map((c) => (
                  <td key={c.k} className="p-1">
                    {/(contractor|subcontractor|company|business)/i.test(c.k)
                      ? <ContractorInput value={row[c.k]} onChange={(v) => patch(i, c.k, v)} testId={`field-${field.key}-${i}-${c.k}`} className="h-8 rounded-md border-border-strong"
                          onPick={(ct) => { const d = contractorDetails(ct); const up = { [c.k]: ct.business_name || ct.name }; cols.forEach((o) => { const m = Object.keys(d).find((k) => o.k.toLowerCase().includes(k) && d[k]); if (m && o.k !== c.k && !row[o.k]) up[o.k] = d[m]; }); const n = [...arr]; n[i] = { ...n[i], ...up }; onChange(n); }} />
                      : <Input value={row[c.k] || ""} onChange={(e) => patch(i, c.k, e.target.value)} className="h-8 rounded-md border-border-strong" />}
                  </td>
                ))}
                <td><button type="button" onClick={() => rm(i)} className="text-destructive p-1"><Trash size={12} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button type="button" variant="outline" size="sm" className="btn-sharp border-border-strong mt-2" onClick={add}><Plus className="mr-1" />Add row</Button>
    </div>
  );
}

function AtmosphereField({ field, value, onChange }) {
  const v = value || {};
  const patch = (k, val) => onChange({ ...v, [k]: val });
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 border border-border-strong p-3 mt-1" data-testid={`field-${field.key}`}>
        <div><Label className="text-xs">Oxygen %</Label><Input value={v.oxygen || ""} onChange={(e) => patch("oxygen", e.target.value)} className="h-9 rounded-md border-border-strong mt-1" /></div>
        <div><Label className="text-xs">LEL %</Label><Input value={v.lel || ""} onChange={(e) => patch("lel", e.target.value)} className="h-9 rounded-md border-border-strong mt-1" /></div>
        <div><Label className="text-xs">Toxic gases (ppm)</Label><Input value={v.toxic_gases || ""} onChange={(e) => patch("toxic_gases", e.target.value)} className="h-9 rounded-md border-border-strong mt-1" /></div>
        <div><Label className="text-xs">Tested by</Label><Input value={v.tested_by || ""} onChange={(e) => patch("tested_by", e.target.value)} className="h-9 rounded-md border-border-strong mt-1" /></div>
        <div><Label className="text-xs">Test time</Label><DateTimeInput value={v.tested_at || ""} onChange={(e) => patch("tested_at", e.target.value)} className="h-9 rounded-md border-border-strong mt-1" /></div>
      </div>
    </div>
  );
}

function EmergencyProcsField({ field, value, onChange }) {
  const v = value || {};
  const patch = (k, val) => onChange({ ...v, [k]: val });
  const types = [
    ["fire", "Fire"], ["medical", "Medical emergency"], ["chemical_spill", "Chemical spill"],
    ["electric_shock", "Electric shock"], ["fall_from_height", "Fall from height"],
    ["structural_collapse", "Structural collapse"], ["flood", "Flood / water ingress"],
  ];
  return (
    <div>
      <Label className="label-eyebrow">{field.label}{field.required && <span className="req-tag">Required</span>}</Label>
      <div className="space-y-2 mt-1" data-testid={`field-${field.key}`}>
        {types.map(([k, l]) => (
          <div key={k}>
            <Label className="text-xs">{l}</Label>
            <Textarea rows={2} value={v[k] || ""} onChange={(e) => patch(k, e.target.value)} className="rounded-md border-border-strong mt-1" />
          </div>
        ))}
      </div>
    </div>
  );
}
