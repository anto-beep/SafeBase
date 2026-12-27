import { usePolicy } from "@/lib/usePolicy";
import { useEffect, useState } from "react";
import { LockSimple, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import { DateInput } from "@/components/DateInput";
import { notify } from "@/lib/notify";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";

const STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"];
const KIND = { creation: "Required to save", before_use: "Required before use", progressive: "Asked when needed" };

function FieldInput({ f, value, onChange, hrcw }) {
  const cls = "mt-1 w-full h-10 px-3 rounded-md border border-border-strong bg-surface text-[14px]";
  if (f.type === "state") return <select className={cls} value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${f.key}`}><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>;
  if (f.type === "select") return <select className={cls} value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${f.key}`}><option value="">Choose</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>;
  if (f.type === "textarea") return <textarea className={`${cls} h-20 py-2`} value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${f.key}`} />;
  if (f.type === "multiselect") {
    const v = Array.isArray(value) ? value : [];
    return (
      <div className="mt-1 grid sm:grid-cols-2 gap-1" data-testid={`field-${f.key}`}>{hrcw.map((h) => (
        <label key={h} className="flex items-start gap-2 text-[13px] py-1"><input type="checkbox" className="mt-0.5" checked={v.includes(h)} onChange={() => onChange(v.includes(h) ? v.filter((x) => x !== h) : [...v, h])} />{h}</label>
      ))}</div>
    );
  }
  if (f.type === "date") return <DateInput className={cls} value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${f.key}`} />;
  return <input type={f.type === "number" ? "number" : "text"} className={cls} value={value || ""} onChange={(e) => onChange(e.target.value)} data-testid={`field-${f.key}`} />;
}

function FieldGroup({ fields, data, set, hrcw, testid, readOnly }) {
  return ["creation", "before_use", "progressive"].map((k) => {
    const list = fields.filter((f) => f.kind === k);
    if (!list.length) return null;
    return (
      <fieldset key={k} disabled={readOnly} className="mt-5 disabled:opacity-80" data-testid={`${testid}-${k}`}>
        <legend className="sidebar-group-header">{KIND[k]}</legend>
        <div className="mt-2 grid md:grid-cols-2 gap-4">{list.map((f) => (
          <label key={f.key} className={`block text-[13.5px] font-medium ${f.type === "multiselect" ? "md:col-span-2" : ""}`}>{f.label}{f.kind === "creation" && <span className="req-tag">Required</span>}{f.kind === "before_use" && <span className="req-tag">Required before use</span>}
            {f.reason && <span className="block text-[12px] font-normal text-ink-muted">{f.reason}</span>}
            <FieldInput f={f} value={data[f.key]} onChange={(v) => set(f.key, v)} hrcw={hrcw} />
          </label>
        ))}</div>
      </fieldset>
    );
  });
}

function SiteCard({ site, dict, reload, canEdit }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(() => ({ state: site.state || "", site_type: site.site_type || "", status: site.status || "" }));
  const save = async () => {
    const r = await api.patch(`/sites/${site.site_id}/fields`, data);
    notify(r.data.operational ? "saved" : "gap", `${site.name} saved`, r.data.operational ? "Site is ready to operate." : `Still blocked by: ${r.data.blocked_by.map((b) => b.label).join(", ")}.`);
    setOpen(false); reload();
  };
  return (
    <li className="surface-card p-5" data-testid={`site-readiness-${site.site_id}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold">{site.name}</span>
        {site.operational ? <span className="inline-flex items-center gap-1 text-[12px] px-2 h-6 rounded-sm bg-success-tint text-success"><CheckCircle size={12} weight="bold" />Operational</span>
          : <span className="inline-flex items-center gap-1 text-[12px] px-2 h-6 rounded-sm bg-locked-surface text-locked-ink border border-locked-border"><LockSimple size={12} />Blocked</span>}
        {site.whs_management_plan_required && <span className="text-[12px] px-2 h-6 inline-flex items-center rounded-sm bg-warning-tint text-warning" data-testid="whsmp-required">WHS management plan required</span>}
        {canEdit && <Button size="sm" variant="outline" className="ml-auto" onClick={() => setOpen(!open)} data-testid={`site-edit-${site.site_id}`}>{open ? "Close" : "Complete Site"}</Button>}
      </div>
      {!site.operational && <ul className="mt-2 text-[13px] text-ink-secondary list-disc pl-5">{site.blocked_by.map((b) => <li key={b.key}><span className="font-medium text-ink">{b.label}.</span> {b.reason}</li>)}</ul>}
      <p className="mt-2 text-[12px] text-ink-muted">{site.threshold_note}</p>
      {open && <><FieldGroup fields={dict.filter((f) => !["name", "address"].includes(f.key))} data={data} set={(k, v) => setData({ ...data, [k]: v })} hrcw={site.hrcw_options} testid={`site-${site.site_id}`} /><Button className="mt-4" onClick={save} data-testid={`site-save-${site.site_id}`}>Save Site</Button></>}
    </li>
  );
}

export default function TradesSetup() {
  const pol = usePolicy();
  const [dict, setDict] = useState(null);
  const [biz, setBiz] = useState(null);
  const [form, setForm] = useState({});
  const [sites, setSites] = useState([]);
  const [workers, setWorkers] = useState([]);
  const load = () => {
    api.get("/business-profile").then((r) => { setBiz(r.data); setForm(r.data.profile); });
    api.get("/sites-readiness").then((r) => setSites(r.data.sites));
    api.get("/workers-completeness").then((r) => setWorkers(r.data.workers));
  };
  useEffect(() => { api.get("/fields").then((r) => setDict(r.data)); load(); }, []);
  const saveBiz = async () => {
    const r = await api.put("/business-profile", form);
    setBiz(r.data);
    notify(r.data.blocked_for_documents.length ? "gap" : "saved", "Business profile saved", r.data.blocked_for_documents.length ? `Documents stay blocked until you add: ${r.data.blocked_for_documents.map((b) => b.label).join(", ")}.` : "Every field documents need is in place.");
  };
  if (!dict || !biz) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  return (
    <div data-testid="trades-setup-page">
      <PageHeader title="Business Profile" context="What SafeBase needs about your business, sites and crew, and why each field matters." />
      <section className="surface-card p-6" data-testid="business-profile-section">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display font-semibold text-[20px]">Business</h2>
          {biz.blocked_for_documents.length ? <span className="inline-flex items-center gap-1 text-[12px] px-2 h-6 rounded-sm bg-warning-tint text-warning" data-testid="business-blocked"><WarningCircle size={12} weight="bold" />Documents blocked: {biz.blocked_for_documents.length} fields missing</span> : <span className="text-[12px] px-2 h-6 inline-flex items-center rounded-sm bg-success-tint text-success">Ready for documents</span>}
        </div>
        <FieldGroup fields={dict.levels.business.filter((f) => f.key !== "industry")} data={form} set={(k, v) => setForm({ ...form, [k]: v })} hrcw={[]} testid="business" readOnly={!pol.can_edit} />
        {pol.can_edit ? <Button className="mt-5" onClick={saveBiz} data-testid="business-save">Save Business Profile</Button> : <p className="mt-5 text-[13.5px] text-ink-muted" data-testid="business-readonly">Your access lets you view the business profile but not change it.</p>}
      </section>
      <section className="mt-8" data-testid="sites-readiness-section">
        <h2 className="font-display font-semibold text-[20px]">Sites</h2>
        <p className="context-line">A site saves with its name and address. It cannot be used until the fields below are in place.</p>
        <ul className="mt-3 space-y-3">{sites.map((s) => <SiteCard key={s.site_id} site={s} dict={dict.levels.site} reload={load} canEdit={pol.can_edit} />)}</ul>
        {!sites.length && <p className="mt-3 text-[13.5px] text-ink-muted">No sites yet. Add one from Sites.</p>}
      </section>
      <section className="mt-8" data-testid="workers-completeness-section">
        <h2 className="font-display font-semibold text-[20px]">Crew</h2>
        <p className="context-line">Six fields save a worker. Anything still missing is listed here with its reason.</p>
        <ul className="mt-3 surface-card divide-y divide-border-subtle">{workers.map((w) => (
          <li key={w.worker_id} className="p-4 flex flex-wrap gap-3 items-start" data-testid={`worker-complete-${w.worker_id}`}>
            <span className="font-semibold w-48">{w.name}</span>
            <span className="flex-1 text-[13px] text-ink-secondary">
              {w.incomplete.length ? <>Incomplete: {w.incomplete.map((f) => f.label).join(", ")}</> : "Ready to start"}
              {w.flags.map((f) => <span key={f} className="block text-danger">{f}</span>)}
            </span>
          </li>
        ))}</ul>
      </section>
    </div>
  );
}
