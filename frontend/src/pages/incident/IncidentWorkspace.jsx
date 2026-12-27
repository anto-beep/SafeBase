import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle, Circle, WarningCircle, LockSimple, FloppyDisk, ArrowLeft, Clock } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";
import { useAuth } from "@/context/AuthContext";
import { Field, Gauge, showValue, fmtDateTime } from "@/components/forms/FormFields";
import { RecordHistoryLog } from "@/components/RecordHistory";
import Attachments from "@/components/Attachments";
import { NotifiableTriage, FailedControls } from "@/components/incident/IncidentCompliance";

const days = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000)) : null);

function Stepper({ stages, sel, onPick }) {
  return (
    <ol className="flex flex-wrap items-center gap-y-2 px-5 py-3 border-b border-border-subtle bg-surface" data-testid="incident-stepper">
      {stages.map((s, i) => (
        <li key={s.key} className="flex items-center">
          <button type="button" onClick={() => onPick(s.key)} aria-current={sel === s.key ? "step" : undefined}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-[14px] font-semibold transition-colors ${sel === s.key ? "bg-brand-800 text-white" : "hover:bg-brand-50"}`} data-testid={`stage-${s.key}`}>
            {s.done ? <CheckCircle size={18} weight="fill" className={sel === s.key ? "text-white" : "text-success"} aria-hidden="true" /> : s.current ? <Clock size={18} weight="bold" aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
            {s.label}<span className="sr-only">{s.done ? " (complete)" : s.current ? " (current)" : ""}</span>
          </button>
          {i < stages.length - 1 && <span className="w-6 md:w-10 h-px bg-border-strong mx-1" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

function ReadOnly({ form, data }) {
  return form.sections.map((s) => (
    <section key={s.key} id={`sec-${s.key}`} className="py-5 border-b border-border-subtle last:border-0">
      <h3 className="font-display font-semibold text-[18px] mb-3">{s.label}</h3>
      <dl className="grid md:grid-cols-2 gap-x-8 gap-y-3">{s.fields.filter((f) => f.type !== "files").map((f) => (
        <div key={f.key}><dt className="text-[13px] font-semibold text-ink-secondary">{f.label}</dt><dd className="text-[15px]">{showValue(data[f.key])}{data[`${f.key}_other`] ? `: ${data[`${f.key}_other`]}` : ""}</dd>{f.key === "severity" && <Gauge value={data.severity} />}</div>))}</dl>
    </section>
  ));
}

function Lodgement({ inc }) {
  const s = inc.submission || {};
  const rows = [["Who was involved", s.involved_type === "me" ? "The reporter" : s.involved_type === "other" ? (s.involved_people || []).map((p) => p.name).join(", ") || "Someone else" : s.involved_type],
    ["What happened", s.description], ["Category", s.category], ["When", [s.date, s.time].filter(Boolean).join(" ")], ["Where", s.site || s.map_address || s.site_location],
    ["Was anyone hurt", s.was_hurt], ["Treatment", (s.treatments || []).join(", ") + (s.treatment_other ? `: ${s.treatment_other}` : "")], ["Witnesses", (s.witnesses || []).map((w) => w.name).filter(Boolean).join(", ")]];
  return (
    <section className="py-5"><h3 className="font-display font-semibold text-[18px] mb-3">Lodgement details</h3>
      <dl className="grid md:grid-cols-2 gap-x-8 gap-y-3">{rows.map(([k, v]) => <div key={k}><dt className="text-[13px] font-semibold text-ink-secondary">{k}</dt><dd className="text-[15px] whitespace-pre-wrap">{v || "Not answered"}</dd></div>)}</dl>
    </section>
  );
}

function LodgementEdit({ inc, onSaved }) {
  const [desc, setDesc] = useState(inc.submission?.description || "");
  const [other, setOther] = useState(inc.submission?.other_info || "");
  const save = async () => { await api.put(`/incident-workflow/${inc.incident_id}/stage/lodgement`, { data: { description: desc, other_info: other } }, { silent: true }); toast.success("Your report was updated"); onSaved(); };
  return (
    <section className="rounded-xl border-2 border-brand-200 bg-brand-50/40 p-4 space-y-3" data-testid="lodgement-edit">
      <p className="font-semibold">You can change your report until triage is complete.</p>
      <textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} className="w-full rounded-md border border-border-strong p-3" data-testid="lodgement-edit-description" />
      <textarea rows={2} value={other} onChange={(e) => setOther(e.target.value)} placeholder="Anything else to add" className="w-full rounded-md border border-border-strong p-3" />
      <button type="button" onClick={save} className="h-10 px-4 rounded-md bg-brand-800 text-white font-semibold" data-testid="lodgement-edit-save">Save changes</button>
    </section>
  );
}

function Lifecycle({ inc }) {
  const t = { lodgement: inc.created_at, ...(Object.fromEntries(Object.entries(inc.stages_v2 || {}).map(([k, v]) => [k, v.completed_at]))) };
  const pairs = [["Lodgement and triage", "lodgement", "triage"], ["Triage and manager response", "triage", "manager_response"], ["Manager response and WHS response", "manager_response", "whs_response"], ["WHS response and close out", "whs_response", "close_out"], ["Lodgement and close out", "lodgement", "close_out"]];
  return (
    <section className="py-5" data-testid="incident-lifecycle"><h3 className="font-display font-semibold text-[18px] mb-3">Incident life cycle</h3>
      <dl className="grid md:grid-cols-2 gap-3">{pairs.map(([l, a, b]) => <div key={l} className="rounded-lg bg-surface-sunken p-3"><dt className="text-[13px] font-semibold">Days between {l}</dt><dd className="font-mono text-[20px]">{days(t[a], t[b]) ?? "Not yet"}</dd></div>)}</dl>
    </section>
  );
}

export default function IncidentWorkspace() {
  const { incident_id } = useParams();
  const { user } = useAuth();
  const [ws, setWs] = useState(null);
  const [sel, setSel] = useState(null);
  const [data, setData] = useState({});
  const [editing, setEditing] = useState(false);
  const [people, setPeople] = useState([]);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("workflow");
  const load = () => api.get(`/incident-workflow/${incident_id}/workspace`).then((r) => { setWs(r.data); setSel((s) => s || r.data.current || "lodgement"); }).catch((e) => setErr(e.response?.data?.detail || "Incident not found"));
  useEffect(() => { load(); api.get("/people-directory").then((r) => setPeople(r.data.people)).catch(() => {}); }, [incident_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ws && sel) { setData(ws.incident.stages_v2?.[sel]?.data || {}); setEditing(false); } }, [sel, ws]);
  if (err) return <p className="text-danger font-semibold" data-testid="incident-ws-error">{err}</p>;
  if (!ws) return <p className="text-ink-secondary">Loading incident…</p>;
  const inc = ws.incident;
  const stage = ws.stages.find((s) => s.key === sel);
  const form = ws.forms[sel];
  const done = stage?.done;
  const save = async (complete) => {
    try {
      await api.put(`/incident-workflow/${incident_id}/stage/${sel}`, { data, complete }, { silent: true });
      toast.success(complete ? `${stage.label} complete` : "Progress saved");
      if (complete) setSel(null);
      load();
    } catch (e) { toast.error(e.response?.data?.detail || "Could not save"); }
  };
  const tags = [inc.restricted_to?.length ? ["Restricted", LockSimple] : ["Not restricted", null], inc.notifiable ? ["Notifiable", WarningCircle] : ["Not notifiable", null], inc.severity_label && [`Severity: ${inc.severity_label}`, null], inc.source === "public" && ["Public report", null]].filter(Boolean);
  return (
    <div className="space-y-4" data-testid="incident-workspace">
      <Link to="/dashboard/incidents" className="inline-flex items-center gap-1 text-[14px] font-semibold text-brand-700" data-testid="incident-ws-back"><ArrowLeft size={14} aria-hidden="true" />Incidents</Link>
      <div className="rounded-2xl border border-border-subtle overflow-hidden bg-surface shadow-sm">
        <header className="flex bg-[#1e1b4b] text-white">
          <span className="w-14 shrink-0 bg-[#f59e0b] flex items-center justify-center"><WarningCircle size={26} weight="fill" className="text-[#1e1b4b]" aria-hidden="true" /></span>
          <div className="p-5 flex-1 min-w-0">
            <h1 className="font-display font-bold text-[26px] leading-tight truncate" data-testid="incident-ws-title">{inc.title}</h1>
            <p className="text-[14px] text-brand-100 mt-1"><span className="font-mono font-semibold">{inc.reference}</span> · Reported by {inc.created_by_name || "Unknown"} · {fmtDateTime(inc.created_at)}</p>
          </div>
        </header>
        <Stepper stages={ws.stages} sel={sel} onPick={(k) => { setSel(k); setTab("workflow"); }} />
        <div className="flex flex-wrap gap-2 px-5 py-2.5 border-b border-border-subtle">{tags.map(([l, I]) => <span key={l} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-border-strong text-[12.5px] font-semibold">{I && <I size={13} aria-hidden="true" />}{l}</span>)}
          <div className="ml-auto flex gap-1" role="tablist">{[["workflow", "Workflow"], ["notifiable", "Notifiable Check"], ["controls", "Failed Controls"], ["files", "Files"], ["history", "History"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-8 px-3 rounded-md text-[13.5px] font-semibold ${tab === k ? "bg-brand-50 text-brand-800 border border-brand-200" : "text-ink-secondary"}`} data-testid={`incident-tab-${k}`}>{l}</button>)}
            <Link to={`/dashboard/incidents/${incident_id}/classic`} className="h-8 px-3 rounded-md text-[13.5px] font-semibold text-ink-secondary inline-flex items-center" data-testid="incident-ws-classic">Classic view</Link></div>
        </div>
        {tab === "files" && <div className="p-6"><Attachments recordType="incident" recordId={incident_id} label="All photos and files on this incident" testid="incident-ws-files" /></div>}
        {tab === "history" && <div className="p-6"><RecordHistoryLog type="incident" id={incident_id} /></div>}
        {tab === "notifiable" && <div className="p-6"><NotifiableTriage incidentId={incident_id} defaultState={ws?.incident?.state || ws?.incident?.site_state} /></div>}
        {tab === "controls" && <div className="p-6"><FailedControls incidentId={incident_id} /></div>}
        {tab === "workflow" && (
          <div className="grid lg:grid-cols-[220px_1fr]">
            <nav className="hidden lg:block border-r border-border-subtle p-4" aria-label="Sections">
              <p className="font-semibold text-[14px] mb-2">{stage?.label}</p>
              <ul className="space-y-1 text-[13.5px]">{(form?.sections || [{ key: "lodgement", label: "Lodgement details" }]).map((s) => <li key={s.key}><a href={`#sec-${s.key}`} className="block border-l-2 border-border-subtle pl-3 py-1 hover:border-brand-700 hover:text-brand-800">{s.label}</a></li>)}</ul>
            </nav>
            <div className="p-5 md:p-7">
              {form?.intro && <p className="text-[14.5px] font-semibold mb-2">{form.intro}</p>}
              {sel === "lodgement" && <>{ws.can_edit_lodgement && <LodgementEdit inc={inc} onSaved={load} />}<Lodgement inc={inc} /></>}
              {sel === "coding" && <details className="mb-4 rounded-xl border border-border-subtle p-4" open data-testid="coding-overview"><summary className="font-semibold cursor-pointer">Overview of every stage</summary><Lodgement inc={inc} />{["triage", "manager_response", "whs_response", "close_out"].map((k) => ws.forms[k] && inc.stages_v2?.[k] && <ReadOnly key={k} form={ws.forms[k]} data={inc.stages_v2[k].data || {}} />)}</details>}
              {sel !== "lodgement" && form && (done && !editing ? (
                <><p className="text-[14px] text-ink-secondary" data-testid="stage-done-note">Completed by {inc.stages_v2?.[sel]?.completed_by} on {fmtDateTime(inc.stages_v2?.[sel]?.completed_at)}</p><ReadOnly form={form} data={data} />
                  {ws.can_respond && <button type="button" onClick={() => setEditing(true)} className="mt-3 h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="stage-edit">Edit this stage</button>}</>
              ) : !done && !stage?.current ? <p className="rounded-lg bg-surface-sunken p-4" data-testid="stage-locked">{stage?.label} opens once {ws.stages.find((x) => x.current)?.label || "the earlier stages"} is complete. Stages are completed in order.</p> : !ws.can_respond ? <p className="rounded-lg bg-surface-sunken p-4" data-testid="stage-waiting">{stage?.label} is with the responder. You will be told when it moves on.</p> : (
                <div className="space-y-2">
                  {form.sections.map((s) => (
                    <section key={s.key} id={`sec-${s.key}`} className="py-5 border-b border-border-subtle space-y-4"><h3 className="sb-section-title font-display">{titleCase(s.label)}</h3>
                      {s.fields.filter((f) => !f.hidden).map((f) => <Field key={f.key} f={f} data={data} set={setData} people={people} me={user || {}} recordId={incident_id} />)}</section>))}
                  {sel === "close_out" && <Lifecycle inc={inc} />}
                  <div className="sticky bottom-0 bg-surface/95 py-3 flex flex-wrap gap-2 border-t border-border-subtle">
                    <button type="button" onClick={() => save(false)} className="h-11 px-4 rounded-md border-2 border-border-strong font-semibold inline-flex items-center gap-2" data-testid="stage-save-progress"><FloppyDisk size={18} aria-hidden="true" />Save Progress</button>
                    <button type="button" onClick={() => save(true)} className="h-11 px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid="stage-complete">Complete {titleCase(stage?.label || "")}</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
