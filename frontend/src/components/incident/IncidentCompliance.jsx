import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Scales, ShieldWarning } from "@phosphor-icons/react";
import api from "@/lib/api";
import { fmtDateTime } from "@/lib/tz";

const err = (e, d) => { const x = e?.response?.data?.detail; return typeof x === "string" ? x : d; };
const box = "rounded-xl border border-border-subtle bg-surface p-5";

function YesNo({ value, onChange, testid }) {
  return (
    <div className="flex gap-2" role="radiogroup">
      {[[true, "Yes"], [false, "No"]].map(([v, l]) => (
        <button key={l} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`h-10 px-5 rounded-md border font-semibold ${value === v ? "bg-brand-700 text-white border-brand-700" : "border-border-strong"}`} data-testid={`${testid}-${l.toLowerCase()}`}>{l}</button>
      ))}
    </div>
  );
}

function Outcome({ d, onConfirm }) {
  const [name, setName] = useState("");
  const o = d.outcome;
  return (
    <div className={`rounded-xl border-2 p-5 ${o.notifiable ? "border-danger bg-red-50" : "border-success bg-emerald-50"}`} data-testid={`triage-outcome-${d.determination_id}`}>
      <p className="font-display text-[20px] font-semibold">{o.notifiable ? `This is likely notifiable to ${o.regulator}` : "This is likely not notifiable"}</p>
      <ul className="mt-2 list-disc pl-5 text-[15px]">{o.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      {o.timing && <p className="mt-2 text-[15px]"><strong>Timing:</strong> {o.timing}</p>}
      {o.notifiable && <p className="mt-1 text-[15px]"><strong>How:</strong> phone {o.phone} or <a className="underline" href={o.url} target="_blank" rel="noreferrer">notify online</a></p>}
      <p className="mt-1 text-[13px] text-ink-secondary">{o.basis} · Rules {d.rule_version} · {d.state} · Run by {d.created_by} {fmtDateTime(d.created_at)}</p>
      {o.notifiable && <ol className="mt-3 space-y-1 text-[14px]">{o.actions.map((a) => <li key={a.title}><strong>{a.title}.</strong> {a.detail}</li>)}</ol>}
      {d.confirmed_at ? (
        <p className="mt-3 font-semibold" data-testid="triage-confirmed">Confirmed by {d.confirmed_by} on {fmtDateTime(d.confirmed_at)}. This determination is locked.</p>
      ) : (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="text-[14px] font-semibold">Your full name to confirm<span className="req-tag">Required</span>
            <input className="mt-1 block h-10 w-72 px-3 rounded-md border border-border-strong bg-white" value={name} onChange={(e) => setName(e.target.value)} data-testid="triage-confirm-name" />
          </label>
          <button type="button" onClick={() => onConfirm(d, name)} className="h-10 px-5 rounded-md bg-ink text-white font-semibold" data-testid="triage-confirm">Confirm Determination</button>
          <span className="text-[13px] text-ink-secondary">Decision support only. SafeBase never notifies a regulator for you.</span>
        </div>
      )}
    </div>
  );
}

export function NotifiableTriage({ incidentId, defaultState, onConfirmed }) {
  const [state, setState] = useState(defaultState || "NSW");
  const [qs, setQs] = useState(null);
  const [a, setA] = useState({ serious: [], dangerous: [] });
  const [hist, setHist] = useState([]);
  const load = () => api.get(`/incidents/${incidentId}/triage`).then((r) => setHist(r.data)).catch(() => {});
  useEffect(() => { api.get("/triage/questions", { params: { state } }).then((r) => setQs(r.data)).catch(() => {}); }, [state]);
  useEffect(() => { load(); }, [incidentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = () => api.post(`/incidents/${incidentId}/triage`, { state, answers: a }).then(() => { toast.success("Outcome recorded. Confirm it below."); load(); }).catch((e) => toast.error(err(e, "Could not run the check")));
  const confirm = (d, name) => api.post(`/incidents/${incidentId}/triage/${d.determination_id}/confirm`, { confirmed_name: name }).then(() => { toast.success("Determination confirmed and actions created"); load(); onConfirmed?.(); }).catch((e) => toast.error(err(e, "Not confirmed")));
  const toggle = (k, v) => setA((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  return (
    <div className="space-y-5" data-testid="notifiable-triage">
      <div className={box}>
        <h3 className="font-display text-[20px] font-semibold flex items-center gap-2"><Scales size={22} />Is This Notifiable?</h3>
        <p className="text-[14px] text-ink-secondary mt-1">Answer in order. The outcome follows fixed rules for the state or territory where it happened.</p>
        <label className="block mt-4 text-[14px] font-semibold">State or territory<span className="req-tag">Required</span>
          <select className="mt-1 block h-10 px-3 rounded-md border border-border-strong" value={state} onChange={(e) => setState(e.target.value)} data-testid="triage-state">{(qs?.states || ["NSW"]).map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        {qs && (
          <ol className="mt-4 space-y-4">
            {qs.questions.filter((q) => !q.show_if || a[q.show_if]?.length).map((q, i) => (
              <li key={q.key} data-testid={`triage-q-${q.key}`}>
                <p className="font-semibold text-[15px]">{i + 1}. {q.text}{q.type === "yesno" ? <span className="req-tag ml-1">Required</span> : <span className="ml-1 text-[13px] font-normal text-ink-secondary">(tick any that apply)</span>}</p>
                <div className="mt-2">
                  {q.type === "yesno" ? <YesNo value={a[q.key]} onChange={(v) => setA((x) => ({ ...x, [q.key]: v }))} testid={`triage-${q.key}`} /> : (
                    <div className="grid md:grid-cols-2 gap-1.5">{q.options.map((o, j) => (
                      <label key={o} className="flex items-start gap-2 text-[14px] rounded-md border border-border-subtle p-2 cursor-pointer hover:bg-brand-50">
                        <input type="checkbox" checked={a[q.key].includes(o)} onChange={() => toggle(q.key, o)} className="mt-1" data-testid={`triage-${q.key}-${j}`} />{o}
                      </label>))}
                      <p className="text-[13px] text-ink-secondary md:col-span-2">Leave all unticked if none apply.</p>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        <button type="button" onClick={run} className="mt-5 h-11 px-6 rounded-md bg-brand text-white font-semibold" data-testid="triage-run">Show the Outcome</button>
      </div>
      {hist.map((d) => <Outcome key={d.determination_id} d={d} onConfirm={confirm} />)}
    </div>
  );
}

export function FailedControls({ incidentId, onSaved }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const load = () => api.get(`/incidents/${incidentId}/controls`).then((r) => setD(r.data)).catch(() => setD({ risks: [], failures: [], modes: {} }));
  useEffect(() => { load(); }, [incidentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => api.post(`/incidents/${incidentId}/control-failures`, f).then(() => { toast.success("Failed control recorded and a corrective action raised"); setF(null); load(); onSaved?.(); }).catch((e) => toast.error(err(e, "Not saved")));
  if (!d) return null;
  return (
    <div className="space-y-5" data-testid="failed-controls">
      <div className={box}>
        <h3 className="font-display text-[20px] font-semibold flex items-center gap-2"><ShieldWarning size={22} />Which Control Failed?</h3>
        <p className="text-[14px] text-ink-secondary mt-1">These are the controls your risk register says should have been in place for the hazards behind this incident. Mark any that failed.</p>
        {!d.risks.length && <p className="mt-3 text-[15px]" data-testid="failed-controls-none">No matching risks found. <Link className="underline" to="/dashboard/risk-register/new">Add the risk</Link> so its controls can be checked.</p>}
        <div className="mt-4 space-y-3">{d.risks.map((r) => (
          <div key={r.risk_id} className="rounded-lg border border-border-subtle p-3">
            <Link to={`/dashboard/risk-register/${r.risk_id}`} className="font-semibold hover:underline"><span className="font-mono text-[12px] text-brand-800 mr-2">{r.reference}</span>{r.title}</Link>
            <ul className="mt-2 space-y-1">{r.controls.map((c) => (
              <li key={c.name} className="flex flex-wrap items-center gap-2 text-[14px]"><span className="flex-1">{c.name} <span className="text-ink-secondary">({c.hierarchy_level || "level not set"})</span></span>
                <button type="button" onClick={() => setF({ risk_id: r.risk_id, control: c.name, mode: "", why: "", action: "" })} className="h-8 px-3 rounded-md border border-danger text-danger font-semibold" data-testid={`mark-failed-${r.risk_id}-${c.name}`}>Mark as Failed</button></li>))}
              {!r.controls.length && <li className="text-[14px] text-danger">No controls recorded on this risk.</li>}</ul>
          </div>))}</div>
      </div>
      {f && (
        <div className={`${box} border-2 border-danger`} data-testid="failed-control-form">
          <p className="font-semibold">Control: {f.control}</p>
          <div className="grid md:grid-cols-3 gap-2 mt-3">{Object.entries(d.modes).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={f.mode === k} onClick={() => setF({ ...f, mode: k })} className={`text-left rounded-md border p-2 text-[14px] ${f.mode === k ? "border-danger bg-red-50 font-semibold" : "border-border-subtle"}`} data-testid={`fail-mode-${k}`}>{l}</button>))}</div>
          <label className="block mt-3 text-[14px] font-semibold">Why it failed<span className="req-tag">Required</span><textarea className="mt-1 w-full h-20 p-2 rounded-md border border-border-strong" value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} data-testid="fail-why" /></label>
          <label className="block mt-3 text-[14px] font-semibold">Corrective action on this control<span className="req-tag">Required</span><input className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} data-testid="fail-action" /></label>
          <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setF(null)} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="fail-cancel">Cancel</button><button type="button" onClick={save} className="h-10 px-5 rounded-md bg-danger text-white font-semibold" data-testid="fail-save">Record Failed Control</button></div>
        </div>
      )}
      {d.failures.length > 0 && (
        <div className={box} data-testid="failed-controls-history">
          <h4 className="font-semibold">Recorded Control Failures</h4>
          <ul className="mt-2 space-y-1 text-[14px]">{d.failures.map((x) => <li key={x.failure_id}><strong>{x.control}</strong>: {d.modes[x.mode]?.split(",")[0]}. {x.why} <Link className="underline" to="/dashboard/capa">Action raised</Link></li>)}</ul>
        </div>
      )}
    </div>
  );
}
