import { useEffect, useState } from "react";
import { Plus, Trash, ArrowUp, ArrowDown, ClockCounterClockwise, CheckCircle } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { fmtDateTime } from "@/components/forms/FormFields";

const TYPES = [["text", "Short text"], ["textarea", "Long text"], ["date", "Date"], ["datetime", "Date and time"], ["select", "Drop down"], ["radio", "Single choice"], ["multi", "Multiple choice"], ["yesno", "Yes or no"], ["person", "Person"], ["files", "Files"]];
const move = (arr, i, d) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || `field_${Date.now()}`;

function FieldRow({ f, set, remove, up, down }) {
  const c = "h-9 px-2 rounded-md border border-border-strong bg-surface text-[14px]";
  return (
    <div className="grid md:grid-cols-[1fr_150px_1fr_auto] gap-2 items-center py-2 border-b border-border-subtle" data-testid={`fc-field-${f.key}`}>
      <input value={f.label} onChange={(e) => set({ ...f, label: e.target.value })} className={c} aria-label="Field name" />
      <select value={f.type} onChange={(e) => set({ ...f, type: e.target.value })} className={c} aria-label="Field type">{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <input value={(f.options || []).join(", ")} onChange={(e) => set({ ...f, options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} disabled={!["select", "radio", "multi"].includes(f.type)} placeholder="Options, separated by commas" className={c} aria-label="Options" />
      <div className="flex items-center gap-1">
        <label className="text-[13px] inline-flex items-center gap-1"><input type="checkbox" checked={!!f.required} onChange={(e) => set({ ...f, required: e.target.checked })} />Required</label>
        <label className="text-[13px] inline-flex items-center gap-1 ml-2"><input type="checkbox" checked={!!f.hidden} onChange={(e) => set({ ...f, hidden: e.target.checked })} />Hidden</label>
        <button type="button" onClick={up} aria-label="Move up" className="p-1"><ArrowUp size={14} /></button><button type="button" onClick={down} aria-label="Move down" className="p-1"><ArrowDown size={14} /></button>
        <button type="button" onClick={remove} aria-label={`Remove ${f.label}`} className="p-1 text-danger"><Trash size={14} /></button>
      </div>
    </div>
  );
}

export default function FormConfigPage() {
  const [forms, setForms] = useState([]);
  const [key, setKey] = useState("");
  const [d, setD] = useState(null);
  const [draft, setDraft] = useState(null);
  const loadList = () => api.get("/form-config").then((r) => { setForms(r.data.forms); setKey((k) => k || r.data.forms[0]?.key); }).catch((e) => toast.error(e.response?.data?.detail || "Not allowed"));
  const load = () => key && api.get(`/form-config/${key}`).then((r) => { setD(r.data); setDraft(JSON.parse(JSON.stringify(r.data.staged?.form || r.data.live))); });
  useEffect(() => { loadList(); }, []);
  useEffect(() => { load(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const setSec = (i, s) => setDraft({ ...draft, sections: draft.sections.map((x, j) => (j === i ? s : x)) });
  const stage = async () => { const r = await api.put(`/form-config/${key}/stage`, { form: draft }, { silent: true }); toast.success(r.data.retired.length ? `Staged. Removed fields keep their data as retired: ${r.data.retired.join(", ")}` : "Change staged for approval"); load(); loadList(); };
  const approve = async () => { const r = await api.post(`/form-config/${key}/approve`, null, { silent: true }); toast.success(`Approved. Version ${r.data.version} is now live everywhere this form is used`); load(); loadList(); };
  const discard = async () => { await api.delete(`/form-config/${key}/stage`, { silent: true }); toast.success("Staged change discarded"); load(); loadList(); };
  const revert = async (v) => { await api.post(`/form-config/${key}/revert/${v}`, null, { silent: true }); toast.success(`Version ${v} staged. Approve it to make it live.`); load(); };
  return (
    <div className="space-y-5" data-testid="form-config-page">
      <header><h1 className="font-display font-bold text-[30px]">Form configuration</h1><p className="text-ink-secondary">Add, remove and edit fields and sections. Changes are staged, then approved before they replace the live form. Existing answers are always kept.</p></header>
      <div className="flex flex-wrap gap-2">{forms.map((f) => <button key={f.key} type="button" onClick={() => setKey(f.key)} aria-pressed={key === f.key} className={`h-10 px-4 rounded-full text-[14px] ${key === f.key ? "bg-brand-800 text-white font-semibold" : "border border-border-strong"}`} data-testid={`fc-form-${f.key}`}>{f.label}{f.staged && " · staged"}</button>)}</div>
      {d?.staged && <div className="rounded-xl border-2 border-warning bg-warning-tint p-4 flex flex-wrap items-center gap-3" data-testid="fc-staged"><p className="font-semibold flex-1">A staged change by {d.staged.staged_by} on {fmtDateTime(d.staged.staged_at)} is waiting for approval. {d.staged.note}</p>
        <button type="button" onClick={approve} className="h-10 px-4 rounded-md bg-success text-white font-semibold inline-flex items-center gap-1" data-testid="fc-approve"><CheckCircle size={16} aria-hidden="true" />Approve and publish</button>
        <button type="button" onClick={discard} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="fc-discard">Discard</button></div>}
      {draft && (
        <div className="grid xl:grid-cols-[1fr_300px] gap-5">
          <div className="space-y-4">
            {draft.sections.map((s, i) => (
              <section key={i} className="rounded-xl border border-border-subtle bg-surface p-4" data-testid={`fc-section-${s.key}`}>
                <div className="flex gap-2 items-center"><input value={s.label} onChange={(e) => setSec(i, { ...s, label: e.target.value })} className="h-10 px-3 rounded-md border border-border-strong font-semibold flex-1" aria-label="Section name" />
                  <button type="button" onClick={() => setDraft({ ...draft, sections: move(draft.sections, i, -1) })} aria-label="Move section up"><ArrowUp size={16} /></button><button type="button" onClick={() => setDraft({ ...draft, sections: move(draft.sections, i, 1) })} aria-label="Move section down"><ArrowDown size={16} /></button>
                  <button type="button" onClick={() => setDraft({ ...draft, sections: draft.sections.filter((_, j) => j !== i) })} className="text-danger" aria-label="Remove section"><Trash size={16} /></button></div>
                {s.fields.map((f, k) => <FieldRow key={f.key + k} f={f} set={(nf) => setSec(i, { ...s, fields: s.fields.map((x, j) => (j === k ? nf : x)) })} remove={() => setSec(i, { ...s, fields: s.fields.filter((_, j) => j !== k) })} up={() => setSec(i, { ...s, fields: move(s.fields, k, -1) })} down={() => setSec(i, { ...s, fields: move(s.fields, k, 1) })} />)}
                <button type="button" onClick={() => { const label = `New field ${s.fields.length + 1}`; setSec(i, { ...s, fields: [...s.fields, { key: `${slug(label)}_${Date.now() % 10000}`, label, type: "text", required: false, options: null }] }); }} className="mt-2 h-9 px-3 rounded-md border border-border-strong text-[14px] font-semibold inline-flex items-center gap-1" data-testid={`fc-add-field-${s.key}`}><Plus size={14} aria-hidden="true" />Add field</button>
              </section>
            ))}
            <div className="flex gap-2">
              <button type="button" onClick={() => setDraft({ ...draft, sections: [...draft.sections, { key: `section_${Date.now() % 100000}`, label: "New section", fields: [] }] })} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="fc-add-section">Add section</button>
              <button type="button" onClick={stage} className="h-10 px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid="fc-stage">Stage changes for approval</button>
            </div>
          </div>
          <aside className="rounded-xl border border-border-subtle bg-surface p-4 h-fit" data-testid="fc-history"><h2 className="font-semibold flex items-center gap-2"><ClockCounterClockwise size={18} aria-hidden="true" />Change history</h2>
            {!d.history.length && <p className="text-[14px] text-ink-secondary mt-2">This form is still the SafeBase standard version.</p>}
            <ul className="mt-2 space-y-2">{d.history.map((h) => <li key={h.version} className="text-[14px] border-b border-border-subtle pb-2"><p className="font-semibold">Version {h.version} {h.status === "live" ? "(live)" : ""}</p><p className="text-ink-secondary">Approved by {h.approved_by} on {fmtDateTime(h.approved_at)}</p>{h.status !== "live" && <button type="button" onClick={() => revert(h.version)} className="text-brand-700 underline" data-testid={`fc-revert-${h.version}`}>Revert to this version</button>}</li>)}</ul>
          </aside>
        </div>
      )}
    </div>
  );
}
