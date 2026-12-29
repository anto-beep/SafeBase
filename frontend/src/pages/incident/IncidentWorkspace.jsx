import { PeoplePicker } from "@/components/PeoplePicker";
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
import { ReportingSchemes } from "./IncidentDetail";

const days = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000)) : null);

// Workflow stages plus the investigation checks and records, all as numbered steps so nothing is hidden.
function buildSteps(ws) {
  const by = Object.fromEntries(ws.stages.map((x) => [x.key, x]));
  const out = [];
  ws.stages.forEach((st) => {
    out.push({ ...st, kind: "stage", hint: st.key === "lodgement" ? "Reporter" : "Investigator" });
    if (st.key === "triage") out.push({ key: "notifiable", label: "Notifiable Check", kind: "check", done: ws.checks?.notifiable?.done, open: by.triage?.done, after: "Triage", hint: "Investigator" });
    if (st.key === "manager_response") out.push({ key: "controls", label: "Failed Controls", kind: "check", done: ws.checks?.controls?.done, open: by.manager_response?.done, after: "Manager Response", hint: "Investigator" });
  });
  out.push({ key: "files", label: "Files and Photos", kind: "record", hint: "Anyone" }, { key: "history", label: "History", kind: "record", hint: "Anyone" });
  return out;
}

function Stepper({ steps, sel, onPick }) {
  return (
    <nav aria-label="Incident steps" className="px-3 md:px-5 py-3 border-b border-border-subtle bg-surface" data-testid="incident-stepper">
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {steps.map((s, i) => {
          const on = sel === s.key;
          const status = s.kind === "record" ? "Open any time" : s.done ? "Complete" : (s.current || (s.kind === "check" && s.open)) ? "To do now" : "Not started";
          return (
            <li key={s.key} className="shrink-0">
              <button type="button" onClick={() => onPick(s.key)} aria-current={on ? "step" : undefined}
                className={`min-h-[56px] pl-2 pr-3 rounded-lg border-2 flex items-center gap-2 text-left transition-colors ${on ? "border-brand-800 bg-brand-50" : "border-border hover:border-border-strong"}`} data-testid={`stage-${s.key}`}>
                <span className={`w-8 h-8 shrink-0 rounded-full grid place-items-center text-[14px] font-bold ${s.done ? "bg-emerald-600 text-white" : on ? "bg-brand-800 text-white" : status === "To do now" ? "bg-amber-400 text-ink" : "bg-surface-sunken text-ink"}`}>{s.done ? <CheckCircle size={18} weight="fill" aria-hidden="true" /> : i + 1}</span>
                <span>
                  <span className="block text-[14px] font-semibold leading-tight whitespace-nowrap">{s.label}</span>
                  <span className={`block text-[12px] whitespace-nowrap ${s.done ? "text-emerald-700" : status === "To do now" ? "text-warning font-semibold" : "text-ink-secondary"}`}>{status} · {s.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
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

function Investigator({ ws, incidentId, onSaved }) {
  const inv = ws.incident?.investigator;
  const save = (v) => v?.user_id && api.put(`/incident-workflow/${incidentId}/investigator`, { investigator: v })
    .then(() => { toast.success(`${v.display_name} is now the investigator and has been told in their inbox`); onSaved(); })
    .catch((e) => toast.error(e?.response?.data?.detail || "Investigator not saved"));
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-border-subtle bg-amber-50/60" data-testid="incident-investigator">
      <span className="text-[14.5px] font-semibold">Investigator</span>
      {ws.can_assign ? (
        <div className="min-w-[260px] max-w-sm flex-1"><PeoplePicker value={inv ? { user_id: inv.user_id, display_name: inv.display_name, source_type: "user" } : null} onChange={save} includeMe placeholder="Name who investigates this incident…" testId="picker-investigator" /></div>
      ) : <span className="text-[14.5px]" data-testid="investigator-name">{inv?.display_name || "Not named yet"}</span>}
      <span className="text-[13px] text-ink-secondary">{inv ? `Named by ${inv.assigned_by}. Every step after Lodgement lands in their inbox.` : "Name a person so the steps after Lodgement land in their inbox."}</span>
    </div>
  );
}

function CheckStep({ step, ws, incidentId, onDone, next }) {
  const c = ws.checks?.[step.key] || {};
  if (!step.open) return <p className="m-6 rounded-lg bg-surface-sunken p-4" data-testid="stage-locked">{step.label} opens once {step.after} is submitted.</p>;
  if (!ws.can_respond) return <p className="m-6 rounded-lg bg-surface-sunken p-4" data-testid="stage-waiting">{step.label} is completed by the person investigating this incident.</p>;
  const noneFailed = () => api.post(`/incident-workflow/${incidentId}/controls-reviewed`).then(() => { toast.success("Recorded: no controls failed"); onDone(); });
  return (
    <div className="p-5 md:p-7 space-y-4" data-testid={`check-${step.key}`}>
      <div className={`rounded-xl border-2 p-4 ${c.done ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`} data-testid={`check-${step.key}-status`}>
        <p className="font-semibold">{c.done ? `${step.label} complete${c.by ? ` · ${c.by}` : ""}` : step.key === "notifiable" ? "Required: run the check and confirm the outcome before Manager Response can be submitted." : "Required: mark any failed controls, or confirm none failed, before WHS Response can be submitted."}</p>
      </div>
      {step.key === "notifiable" && <ReportingSchemes doc={{ ...(ws.incident || {}), incident_id: incidentId, classifications: ws.classifications || ws.incident?.classifications }} onChange={onDone} />}
      {step.key === "notifiable" ? <NotifiableTriage incidentId={incidentId} defaultState={ws.incident?.state || ws.incident?.submission?.state} onConfirmed={onDone} /> : <FailedControls incidentId={incidentId} onSaved={onDone} />}
      {step.key === "controls" && !c.failures && <button type="button" onClick={noneFailed} className="h-11 px-4 rounded-md border-2 border-border-strong font-semibold" data-testid="controls-none-failed">No Controls Failed</button>}
      {c.done && <button type="button" onClick={next} className="h-11 px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid={`check-${step.key}-next`}>Go to the Next Step</button>}
    </div>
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
  const load = () => api.get(`/incident-workflow/${incident_id}/workspace`).then((r) => { setWs(r.data); setSel((s) => s || r.data.current || "lodgement"); }).catch((e) => setErr(e.response?.data?.detail || "Incident not found"));
  useEffect(() => { load(); api.get("/people-directory").then((r) => setPeople(r.data.people)).catch(() => {}); }, [incident_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ws && sel) { setData(ws.incident.stages_v2?.[sel]?.data || {}); setEditing(false); } }, [sel, ws]);
  if (err) return <p className="text-danger font-semibold" data-testid="incident-ws-error">{err}</p>;
  if (!ws) return <p className="text-ink-secondary">Loading incident…</p>;
  const inc = ws.incident;
  const steps = buildSteps(ws);
  const step = steps.find((x) => x.key === sel);
  const tab = step?.kind === "stage" || !step ? "workflow" : sel;
  const stage = ws.stages.find((s) => s.key === sel);
  const form = ws.forms[sel];
  const done = stage?.done;
  const save = async (complete) => {
    try {
      await api.put(`/incident-workflow/${incident_id}/stage/${sel}`, { data, complete }, { silent: true });
      toast.success(complete ? `${stage.label} submitted` : "Progress saved");
      if (complete) { const nx = steps[steps.findIndex((x) => x.key === sel) + 1]; setSel(nx && nx.kind !== "record" ? nx.key : null); }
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
        <Stepper steps={steps} sel={sel} onPick={setSel} />
        <Investigator ws={ws} incidentId={incident_id} onSaved={load} />
        <div className="flex flex-wrap gap-2 px-5 py-2.5 border-b border-border-subtle">{tags.map(([l, I]) => <span key={l} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-border-strong text-[12.5px] font-semibold">{I && <I size={13} aria-hidden="true" />}{l}</span>)}
        </div>
        {tab === "files" && <div className="p-6"><Attachments recordType="incident" recordId={incident_id} label="All photos and files on this incident" testid="incident-ws-files" /></div>}
        {tab === "history" && <div className="p-6 space-y-3"><RecordHistoryLog type="incident" id={incident_id} /><Link to={`/dashboard/incidents/${incident_id}/classic`} className="inline-flex h-10 px-4 items-center rounded-md border border-border-strong font-semibold" data-testid="incident-ws-classic">Open the Full Incident Record</Link></div>}
        {(tab === "notifiable" || tab === "controls") && <CheckStep step={step} ws={ws} incidentId={incident_id} onDone={load} next={() => setSel(steps[steps.findIndex((x) => x.key === sel) + 1]?.key)} />}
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
                    <button type="button" onClick={() => save(true)} className="h-11 px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid="stage-complete">Submit {titleCase(stage?.label || "")}</button>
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
