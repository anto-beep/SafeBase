import { toast } from "sonner";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import api from "@/lib/api";
import { DateTimeInput, TimeInput } from "@/components/DateTimeInput";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notify, fmtDate } from "@/lib/notify";
import { Field, Tabs, errText, inputCls, usePolicy } from "@/lib/usePolicy";
import DeleteDialog from "@/components/DeleteDialog";
import { PublicShell } from "@/pages/public/PublicFlows";
import { useAuth } from "@/context/AuthContext";
import { DateInput } from "@/components/DateInput";
import PersonField from "@/components/PersonField";
import { RecordHistoryLog, RecordHistoryButton } from "@/components/RecordHistory";

const useList = (url, key) => {
  const [d, setD] = useState(null);
  const load = () => api.get(url).then((r) => setD(key ? r.data[key] : r.data)).catch(() => setD(key ? [] : {}));
  useEffect(() => { load(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load];
};
const fail = (t) => (e) => notify("gap", t, errText(e));
const useWorkers = () => { const [w, setW] = useState([]); useEffect(() => { api.get("/workers").then((r) => setW(r.data)).catch(() => {}); }, []); return w; };
const useSites = () => { const [s, setS] = useState([]); useEffect(() => { api.get("/sites").then((r) => setS(r.data)).catch(() => {}); }, []); return s; };
const Sel = ({ value, onChange, opts, empty, testid, optional, noOther }) => {
  const known = !value || opts.some(([k]) => k === value);
  const [other, setOther] = useState(!known);
  return (
    <div className="space-y-2">
      <select className={inputCls} required={!optional} value={other ? "__other" : value} onChange={(e) => { if (e.target.value === "__other") { setOther(true); onChange(""); } else { setOther(false); onChange(e.target.value); } }} data-testid={testid}>
        {empty && <option value="">{empty}</option>}{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}{!noOther && <option value="__other">Other</option>}
      </select>
      {other && <input className={inputCls} required={!optional} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type the other option" data-testid={testid ? `${testid}-other` : undefined} />}
    </div>
  );
};

/* ---------------- Injury and return to work ---------------- */
function CaseDetail({ cid, rules, onClose }) {
  const [c, setC] = useState(null);
  const [cert, setCert] = useState({ practitioner: "", issue_date: "", period_from: "", period_to: "", capacity: "partial", restrictions: {} });
  const [plan, setPlan] = useState({ duty: "", tags: "", lift_kg: "", hours: "" });
  const [est, setEst] = useState(null);
  const [sig, setSig] = useState({});
  const load = () => api.get(`/injury-cases/${cid}`).then((r) => setC(r.data)).catch(fail("Case not opened"));
  useEffect(() => { load(); }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return null;
  const addCert = () => api.post(`/injury-cases/${cid}/certificates`, cert).then(() => { notify("saved", "Certificate recorded", "Earlier certificates are kept as history."); load(); }).catch(fail("Certificate not saved"));
  const addPlan = () => api.post(`/injury-cases/${cid}/rtw-plans`, { duties: [{ duty: plan.duty, tags: plan.tags ? [plan.tags] : [], lift_kg: plan.lift_kg || 0 }], hours_by_week: plan.hours ? plan.hours.split(",").map(Number) : [] })
    .then(() => { notify("saved", "Plan saved", "Now collect the three signatures."); load(); }).catch((e) => notify("gap", "Plan refused", `${errText(e)} ${(e.response?.data?.detail?.conflicts || []).join("; ")}`));
  const sign = (p, role) => api.post(`/rtw-plans/${p.plan_id}/sign`, { role, name: sig[`${p.plan_id}-${role}`] }).then(load).catch(fail("Not signed"));
  const cur = c.certificates.find((x) => !x.superseded);
  return (
    <div className="space-y-5" data-testid="case-detail">
      <div className="flex items-center gap-2"><h2 className="font-display text-[22px] font-semibold">{c.worker_name}</h2><span className="text-[12.5px] capitalize px-2 h-6 inline-flex items-center rounded-sm bg-surface-sunken">{c.status.replace(/_/g, " ")}</span><button type="button" className="ml-auto text-[13px] text-ink-muted" onClick={onClose}>Close</button></div>
      {c.restricted_view ? <p className="text-[13px] rounded-md bg-surface-sunken px-3 py-2" data-testid="case-restricted">You see restrictions and dates only, so you can roster safely. The condition is never shown here. This view was logged.</p>
        : <dl className="grid md:grid-cols-3 gap-3 text-[13.5px]" data-testid="case-full">{[["Injury date", c.injury_date], ["Mechanism", c.mechanism], ["Body location", c.body_location], ["Diagnosis", c.diagnosis || "Not recorded"], ["Insurer", c.insurer], ["Claim", `${c.claim_status} ${c.claim_number}`], ["Scheme", c.rules?.scheme], ["Certificate name", c.rules?.certificate], ["Notify insurer within", `${c.rules?.notify_insurer_hours} hours`]].map(([k, v]) => <div key={k}><dt className="text-ink-muted">{k}</dt><dd>{v || "Not set"}</dd></div>)}</dl>}
      {!c.restricted_view && <div className="flex flex-wrap gap-2">{rules.statuses.map((s) => <Button key={s} size="sm" variant={s === c.status ? "default" : "outline"} onClick={() => api.post(`/injury-cases/${cid}/status`, { status: s }).then(load)} data-testid={`case-status-${s}`}>{s.replace(/_/g, " ")}</Button>)}</div>}
      <section className="surface-card p-4"><p className="font-semibold">Current Certificate</p>
        {cur ? <p className="text-[13.5px] mt-1" data-testid="case-current-cert">{cur.capacity} capacity, {cur.period_from} to {cur.period_to}. Restrictions: {Object.entries(cur.restrictions).map(([k, v]) => `${rules.restrictions[k]}${v === true ? "" : ` ${v}`}`).join(", ") || "none"}</p> : <p className="text-[13.5px] text-ink-muted">No certificate yet.</p>}
        {!c.restricted_view && <div className="mt-3 grid md:grid-cols-5 gap-2">
          <input className={inputCls} placeholder="Practitioner" value={cert.practitioner} onChange={(e) => setCert({ ...cert, practitioner: e.target.value })} data-testid="cert-practitioner" />
          <DateInput className={inputCls} value={cert.issue_date} onChange={(e) => setCert({ ...cert, issue_date: e.target.value })} aria-label="Issue date" data-testid="cert-issue" />
          <DateInput className={inputCls} value={cert.period_from} onChange={(e) => setCert({ ...cert, period_from: e.target.value })} aria-label="From" data-testid="cert-from" />
          <DateInput className={inputCls} value={cert.period_to} onChange={(e) => setCert({ ...cert, period_to: e.target.value })} aria-label="To" data-testid="cert-to" />
          <Sel value={cert.capacity} onChange={(v) => setCert({ ...cert, capacity: v })} opts={[["none", "No capacity"], ["partial", "Partial capacity"], ["full", "Full capacity"]]} testid="cert-capacity" />
          <div className="md:col-span-5 flex flex-wrap gap-3 text-[13px]">{["no_heights", "no_confined_space", "no_driving", "no_mobile_plant"].map((k) => <label key={k} className="inline-flex items-center gap-1"><input type="checkbox" checked={!!cert.restrictions[k]} onChange={(e) => setCert({ ...cert, restrictions: { ...cert.restrictions, [k]: e.target.checked } })} data-testid={`cert-r-${k}`} />{rules.restrictions[k]}</label>)}
            <input className={`${inputCls} w-28`} placeholder="Max lift kg" value={cert.restrictions.max_lift_kg || ""} onChange={(e) => setCert({ ...cert, restrictions: { ...cert.restrictions, max_lift_kg: e.target.value } })} data-testid="cert-r-lift" />
            <input className={`${inputCls} w-28`} placeholder="Max hours a day" value={cert.restrictions.max_hours_day || ""} onChange={(e) => setCert({ ...cert, restrictions: { ...cert.restrictions, max_hours_day: e.target.value } })} />
            <input className={`${inputCls} w-40`} placeholder="No exposure to" value={cert.restrictions.no_substance || ""} onChange={(e) => setCert({ ...cert, restrictions: { ...cert.restrictions, no_substance: e.target.value } })} />
            <Button size="sm" onClick={addCert} data-testid="cert-save">Record Certificate</Button></div>
        </div>}
      </section>
      <section className="surface-card p-4"><p className="font-semibold">Return To Work Plans</p>
        {c.rtw_plans.map((p) => <div key={p.version} className="mt-2 text-[13.5px] border-t border-border-subtle pt-2" data-testid={`rtw-plan-${p.version}`}>Version {p.version}: {p.duties.map((d) => d.duty).join(", ")} · hours by week {p.hours_by_week.join(", ") || "not set"}
          <div className="mt-1 flex flex-wrap gap-2">{["worker", "supervisor", "case_owner"].map((r) => p.signatures[r] ? <span key={r} className="text-success text-[12.5px]">{r.replace("_", " ")} signed: {p.signatures[r].name}</span> : !c.restricted_view && p.plan_id && <span key={r} className="inline-flex gap-1"><input className={`${inputCls} h-8 w-36`} placeholder={`${r.replace("_", " ")} name`} value={sig[`${p.plan_id}-${r}`] || ""} onChange={(e) => setSig({ ...sig, [`${p.plan_id}-${r}`]: e.target.value })} data-testid={`sign-name-${r}`} /><Button size="sm" variant="outline" onClick={() => sign(p, r)} data-testid={`sign-${r}`}>Sign</Button></span>)}</div></div>)}
        {!c.restricted_view && <div className="mt-3 grid md:grid-cols-5 gap-2">
          <input className={inputCls} placeholder="Suitable duty" value={plan.duty} onChange={(e) => setPlan({ ...plan, duty: e.target.value })} data-testid="plan-duty" />
          <Sel value={plan.tags} onChange={(v) => setPlan({ ...plan, tags: v })} empty="No special task" opts={[["work_at_heights", "Work at heights"], ["confined_space", "Confined space"], ["driving", "Driving"], ["mobile_plant", "Mobile plant"]]} testid="plan-tag" />
          <input className={inputCls} placeholder="Lift kg" value={plan.lift_kg} onChange={(e) => setPlan({ ...plan, lift_kg: e.target.value })} />
          <input className={inputCls} placeholder="Hours by week, e.g. 15,20,30" value={plan.hours} onChange={(e) => setPlan({ ...plan, hours: e.target.value })} data-testid="plan-hours" />
          <Button onClick={addPlan} data-testid="plan-save">Save Plan</Button></div>}
      </section>
      {!c.restricted_view && <section className="surface-card p-4" data-testid="case-estimate"><p className="font-semibold">Compensation Estimate</p>
        <div className="mt-2 flex gap-2"><input className={inputCls} placeholder="Pre injury weekly earnings" id="est-w" data-testid="est-weekly" /><input className={inputCls} placeholder="Weeks off" id="est-n" data-testid="est-weeks" /><input className={inputCls} placeholder="Medical costs" id="est-m" />
          <Button variant="outline" onClick={() => api.post(`/injury-cases/${cid}/estimate`, { pre_injury_weekly_earnings: document.getElementById("est-w").value, weeks_off: document.getElementById("est-n").value, medical_costs: document.getElementById("est-m").value }).then((r) => setEst(r.data))} data-testid="est-run">Estimate</Button></div>
        {est && <div className="mt-2 text-[13.5px]"><p className="font-semibold text-warning" data-testid="est-label">{est.label}</p>{est.lines.map((l) => <p key={l.weeks}>Weeks {l.weeks} at {l.rate}: ${l.amount.toLocaleString()}</p>)}<p>Medical ${est.inputs.medical_costs.toLocaleString()} · days lost {est.inputs.days_lost}</p><p className="font-semibold">Indicative total ${est.estimated_total.toLocaleString()}</p><p className="text-ink-muted text-[12px]">Step down source: {est.step_down_source}</p></div>}
      </section>}
      <RecordHistoryLog id={cid} />
    </div>
  );
}

const CaseSection = ({ n, title, children }) => (
  <section className="space-y-4">
    <h3 className="flex items-center gap-3 font-display font-semibold text-[19px]"><span className="w-8 h-8 rounded-full bg-brand text-white text-[14px] font-mono inline-flex items-center justify-center" aria-hidden="true">{n}</span>{title}</h3>
    {children}
  </section>
);

export function InjuryCases() {
  const [d, load] = useList("/injury-cases");
  const [rules, setRules] = useState(null);
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(null);
  const [f, setF] = useState({ worker_id: "", worker_name: "", injury_date: "", mechanism: "", body_location: "", diagnosis: "", jurisdiction: "", insurer: "", claim_number: "" });
  const workers = useWorkers();
  const pol = usePolicy();
  const [incs, setIncs] = useState(null);
  useEffect(() => { api.get("/injury-rules").then((r) => setRules(r.data)); api.get("/injury-cases/incident-options").then((r) => setIncs(r.data)).catch(() => {}); }, []);
  const create = () => (!f.worker_name ? Promise.reject({ response: { data: { detail: "Choose or enter the injured worker" } } }) : !f.body_location ? Promise.reject({ response: { data: { detail: "Choose the body location" } } }) : api.post("/injury-cases", f)).then((r) => { setOpen(false); setCur(r.data.case_id); load(); }).catch(fail("Case not created"));
  return (
    <div data-testid="injury-page">
      <PageHeader title="Injury And Return To Work" context="One case file per injury. Certificates carry structured restrictions that block unsafe assignments, and medical detail stays with the case owner." action={pol.can_edit && <Button onClick={() => setOpen(true)} data-testid="case-new">Open A Case</Button>} />
      {cur && rules ? <CaseDetail cid={cur} rules={rules} onClose={() => { setCur(null); load(); }} /> : (
        <ul className="space-y-3">{d?.cases.map((c) => <li key={c.case_id}><button type="button" onClick={() => setCur(c.case_id)} className="w-full text-left surface-card p-4 flex gap-3 hover:border-brand-300" data-testid={`case-${c.case_id}`}><span className="font-semibold">{c.worker_name}</span><span className="text-ink-muted text-[13px]">{fmtDate(c.injury_date)} · {c.jurisdiction} · owner {c.case_owner_name}</span><span className="ml-auto capitalize text-[13px]">{c.status.replace(/_/g, " ")}</span></button></li>)}
          {d?.cases.length === 0 && <li className="text-ink-muted">No injury cases.</li>}</ul>)}
      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="bg-surface max-w-4xl w-[calc(100vw-2rem)] max-h-[92vh] overflow-y-auto p-0" data-testid="case-dialog">
        <DialogHeader className="px-6 md:px-8 pt-6 pb-4 border-b border-border-subtle sticky top-0 bg-surface z-10"><DialogTitle className="font-display text-[26px]">Open An Injury Case</DialogTitle>
          <p className="text-[15px] text-ink-secondary">Link the incident to fill in what is already known, or enter the details yourself.</p></DialogHeader>
        <div className="px-6 md:px-8 py-6 space-y-8 text-[15px]">
          <CaseSection n="1" title="Linked Incident">
            <Field label="Link to an existing incident" hint="Optional. Choosing one fills in the date, injured worker, state, mechanism and body location. You can change any of them."><Sel optional value={f.incident_id || ""} onChange={(v) => {
              const inc = (incs?.incidents || []).find((i) => i.incident_id === v) || {};
              const names = (inc.people || []).map((n) => n.toLowerCase());
              const w = workers.find((x) => names.includes((x.name || "").toLowerCase()));
              setF({ ...f, incident_id: v, worker_id: w?.worker_id || "", worker_name: w?.name || (inc.people || [])[0] || f.worker_name, injury_date: inc.date || f.injury_date, jurisdiction: inc.state || f.jurisdiction,
                mechanism: inc.mechanism || f.mechanism, body_location: inc.body_location || f.body_location, diagnosis: f.diagnosis || inc.nature || "" });
            }} noOther empty="Not linked to an incident" opts={(incs?.incidents || []).map((i) => [i.incident_id, `${i.reference} · ${i.title} (${(i.date || "").split("-").reverse().join("/")})`])} testid="case-incident" /></Field>
            {f.incident_id && <p className="rounded-md bg-brand-50 border border-brand-200 px-4 py-2.5 text-[14px] text-brand-900" data-testid="case-prefilled">Details below were filled in from the linked incident. Check them before opening the case.</p>}
          </CaseSection>
          <CaseSection n="2" title="Injured Worker">
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Injured worker" required hint="Choose someone in your team or type a name. A new name is added to your workers."><PersonField value={f.worker_name || ""} onChange={(v) => setF({ ...f, worker_name: v, worker_id: (workers.find((x) => (x.name || "").toLowerCase() === (v || "").toLowerCase()) || {}).worker_id || "" })} testId="case-worker" /></Field>
              <Field label="State of employment" required><Sel value={f.jurisdiction} onChange={(v) => setF({ ...f, jurisdiction: v })} empty="Choose" opts={Object.keys(rules?.rules || {}).map((k) => [k, k])} testid="case-state" /></Field>
            </div>
          </CaseSection>
          <CaseSection n="3" title="Injury Details">
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Date of injury" required><DateInput className={inputCls} value={f.injury_date} onChange={(e) => setF({ ...f, injury_date: e.target.value })} data-testid="case-date" /></Field>
              <Field label="Work related"><Sel value={f.work_related === false ? "no" : "yes"} onChange={(v) => setF({ ...f, work_related: v === "yes" })} noOther opts={[["yes", "Yes"], ["no", "No"]]} testid="case-work-related" /></Field>
              <Field label="Mechanism of injury" required hint="How the injury happened (TOOCS)."><Sel value={f.mechanism} onChange={(v) => setF({ ...f, mechanism: v })} empty="Choose the mechanism" opts={(incs?.mechanisms || []).map((m) => [m, m])} testid="case-mechanism" /></Field>
              <Field label="Body location" required hint="Part of the body injured (TOOCS)."><Sel value={f.body_location} onChange={(v) => setF({ ...f, body_location: v })} empty="Choose the body location" opts={(incs?.body_locations || []).map((m) => [m, m])} testid="case-body-location" /></Field>
              <div className="md:col-span-2"><Field label="Diagnosis" hint="Visible only to the case owner and the injury management group."><textarea rows={3} className={`${inputCls} h-auto py-2`} value={f.diagnosis} onChange={(e) => setF({ ...f, diagnosis: e.target.value })} data-testid="case-diagnosis" /></Field></div>
            </div>
          </CaseSection>
          <CaseSection n="4" title="Claim and Treatment">
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Claim status"><Sel value={f.claim_status || "not lodged"} onChange={(v) => setF({ ...f, claim_status: v })} noOther opts={[["not lodged", "Not lodged"], ["lodged", "Lodged"], ["accepted", "Accepted"], ["declined", "Declined"]]} testid="case-claim-status" /></Field>
              <Field label="Claim number"><input className={inputCls} value={f.claim_number} onChange={(e) => setF({ ...f, claim_number: e.target.value })} data-testid="case-claim-number" /></Field>
              <Field label="Insurer"><input className={inputCls} value={f.insurer} onChange={(e) => setF({ ...f, insurer: e.target.value })} data-testid="case-insurer" /></Field>
              <Field label="Treating doctor"><input className={inputCls} value={f.treating_doctor || ""} onChange={(e) => setF({ ...f, treating_doctor: e.target.value })} data-testid="case-doctor" /></Field>
              <Field label="Return to work coordinator"><PersonField required={false} value={f.rtw_coordinator || ""} onChange={(v) => setF({ ...f, rtw_coordinator: v })} testId="case-rtw-coordinator" /></Field>
            </div>
          </CaseSection>
        </div>
        <div className="sticky bottom-0 bg-surface border-t border-border-subtle px-6 md:px-8 py-4 flex justify-end gap-3">
          <Button variant="outline" size="lg" className="h-12" onClick={() => setOpen(false)} data-testid="case-cancel">Cancel</Button>
          <Button size="lg" className="h-12 px-6" onClick={create} data-testid="case-save">Open Case</Button>
        </div></DialogContent></Dialog>
    </div>
  );
}

/* ---------------- Permits to work ---------------- */
function PermitCard({ p, types, reload, workers, me }) {
  const [w, setW] = useState("");
  const [lock, setLock] = useState({ point: "", lock: "" });
  const [atm, setAtm] = useState({ oxygen_pct: "", lel_pct: "", instrument: "", calibration_date: "" });
  const go = (to, extra = {}) => api.post(`/permits/${p.permit_id}/transition`, { to, ...extra }).then(reload).catch((e) => {
    const d = e.response?.data?.detail;
    if (d?.error === "permit_conflict") { const reason = window.prompt(`${d.message}\nReason to proceed:`); if (reason) go(to, { conflict_ack_reason: reason }); return; }
    notify("gap", "Not moved", `${errText(e)} ${(d?.pending || []).join(", ")}`);
  });
  const act = (path, body) => api.post(`/permits/${p.permit_id}/${path}`, body).then(reload).catch(fail("Not saved"));
  const NEXT = { draft: [["requested", "Request"]], requested: [["approved", "Approve"]], approved: [["active", "Issue"]], active: [["suspended", "Suspend"], ["closed", "Close"], ["extend", "Extend"]], suspended: [["active", "Resume"], ["closed", "Close"]] };
  return (
    <li className="surface-card p-5" data-testid={`permit-${p.permit_id}`}>
      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{p.title}</span><span className="text-[12px] text-ink-muted">{types[p.permit_type].label}</span>
        <span className={`ml-auto text-[12px] px-2 h-6 inline-flex items-center rounded-sm capitalize ${p.state === "active" ? "bg-success-tint text-success" : p.state === "expired" ? "bg-danger/10 text-danger" : "bg-surface-sunken"}`} data-testid={`permit-state-${p.permit_id}`}>{p.state}</span></div>
      <p className="text-[12.5px] text-ink-muted">{new Date(p.start).toLocaleString("en-AU")} to {new Date(p.end).toLocaleString("en-AU")} {p.area && `· ${p.area}`}</p>
      <div className="mt-3 grid md:grid-cols-2 gap-4 text-[13px]">
        <div><p className="font-semibold">Pre-conditions</p>{p.preconditions.map((x) => <p key={x.key} className="flex gap-2">{x.verified_by ? <span className="text-success">Verified by {x.verified_by}</span> : ["draft", "requested", "approved"].includes(p.state) ? <button type="button" className="text-brand-700 font-semibold" onClick={() => act(`preconditions/${x.key}/verify`)} data-testid={`pre-verify-${p.permit_id}-${x.key}`}>Verify</button> : <span className="text-ink-muted">Not verified</span>}<span>{x.label}</span></p>)}
          {types[p.permit_type].atmospheric && <div className="mt-2"><p className="font-semibold">Atmospheric tests ({p.atmospheric_tests.length})</p><div className="grid grid-cols-4 gap-1">{Object.keys(atm).map((k) => <input key={k} className={`${inputCls} h-8 text-[12px]`} type={k === "calibration_date" ? "date" : "text"} placeholder={k.replace("_", " ")} value={atm[k]} onChange={(e) => setAtm({ ...atm, [k]: e.target.value })} />)}</div><Button size="sm" variant="outline" className="mt-1" onClick={() => act("atmospheric", atm)} data-testid={`atm-${p.permit_id}`}>Record Test</Button></div>}
        </div>
        <div><p className="font-semibold">Signed on ({p.signed_on.length})</p>{p.signed_on.map((s) => <p key={s.worker_id}>{s.name} <button type="button" className="text-ink-muted" onClick={() => act("sign-off", { worker_id: s.worker_id })} data-testid={`signoff-${s.worker_id}`}>Sign off</button></p>)}
          {p.state === "active" && <div className="flex gap-1 mt-1"><Sel value={w} onChange={setW} empty="Worker" opts={workers.map((x) => [x.worker_id, x.name])} testid={`signon-worker-${p.permit_id}`} /><Button size="sm" variant="outline" disabled={!w} onClick={() => act("sign-on", { worker_id: w, read_conditions: true })} data-testid={`signon-${p.permit_id}`}>Sign On</Button></div>}
          <p className="font-semibold mt-2">Isolations</p>{p.isolations.map((i) => <p key={i.iso_id}>{i.point} lock {i.lock} {i.removed_at ? <span className="text-success">removed</span> : <button type="button" className="text-brand-700" onClick={() => act(`isolations/${i.iso_id}/remove`)} data-testid={`iso-remove-${i.iso_id}`}>Remove lock</button>}</p>)}
          {!["closed", "expired", "cancelled"].includes(p.state) && <div className="flex gap-1 mt-1"><input className={`${inputCls} h-8`} placeholder="Point" value={lock.point} onChange={(e) => setLock({ ...lock, point: e.target.value })} data-testid={`iso-point-${p.permit_id}`} /><input className={`${inputCls} h-8`} placeholder="Lock" value={lock.lock} onChange={(e) => setLock({ ...lock, lock: e.target.value })} data-testid={`iso-lock-${p.permit_id}`} /><Button size="sm" variant="outline" onClick={() => act("isolations", lock)} data-testid={`iso-add-${p.permit_id}`}>Add</Button></div>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 items-center">
        {(NEXT[p.state] || []).filter(([to]) => !(to === "approved" && p.requested_by === me.user_id)).map(([to, l]) => <Button key={to} size="sm" variant={to === "closed" ? "outline" : "default"} onClick={() => to === "closed" ? go("closed", { work_complete: true, area_safe: true }) : to === "extend" ? go("extend", { new_end: new Date(new Date(p.end).getTime() + 4 * 3600e3).toISOString(), reason: window.prompt("Why extend by four hours?") || "" }) : to === "suspended" ? go(to, { reason: window.prompt("Why suspend?") || "" }) : go(to)} data-testid={`permit-${to}-${p.permit_id}`}>{l}</Button>)}
        <details className="ml-auto text-[12px]"><summary className="cursor-pointer text-ink-muted">QR and history</summary><QRCodeSVG value={`${window.location.origin}/permit/${p.qr_token}`} size={96} /><Link to={`/permit/${p.qr_token}`} className="text-brand-700">Open on site view</Link>{p.history.map((h, i) => <p key={i}>{h.from || "new"} to {h.to} · {h.by} · {h.why}</p>)}</details>
      </div>
    </li>
  );
}

export function Permits() {
  const [d, load] = useList("/permits");
  const [open, setOpen] = useState(false);
  const now = new Date(); const end = new Date(now.getTime() + 8 * 3600e3);
  const loc = (x) => new Date(x.getTime() - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const [f, setF] = useState({ permit_type: "", title: "", site_id: "", area: "", conditions: "", start: loc(now), end: loc(end) });
  const workers = useWorkers(); const sites = useSites();
  const me = useAuth()?.user || {};
  const create = () => api.post("/permits", { ...f, start: new Date(f.start).toISOString(), end: new Date(f.end).toISOString() }).then(() => { setOpen(false); toast.success("Permit submitted"); load(); }).catch(fail("Permit not created"));
  return (
    <div data-testid="permits-page">
      <PageHeader title="Permits To Work" context="A permit is a live object: it moves through states, cannot be issued with an unverified pre-condition, and expires on its own." action={<Button onClick={() => setOpen(true)} data-testid="permit-new">New Permit</Button>} />
      <ul className="space-y-4">{d?.permits.map((p) => <PermitCard key={p.permit_id} p={p} types={d.types} reload={load} workers={workers} me={me} />)}{d?.permits.length === 0 && <li className="text-ink-muted">No permits yet.</li>}</ul>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="bg-surface" data-testid="permit-dialog"><DialogHeader><DialogTitle>New Permit</DialogTitle></DialogHeader>
        <Field label="Permit type" required><Sel value={f.permit_type} onChange={(v) => setF({ ...f, permit_type: v })} empty="Choose" opts={Object.entries(d?.types || {}).map(([k, t]) => [k, t.label])} testid="permit-type" /></Field>
        <Field label="Title" required><input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="permit-title" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Site"><Sel value={f.site_id} onChange={(v) => setF({ ...f, site_id: v })} empty="No site" opts={sites.map((s) => [s.site_id, s.name])} testid="permit-site" /></Field><Field label="Area"><input className={inputCls} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} data-testid="permit-area" /></Field>
          <Field label="Start" required><DateTimeInput value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} data-testid="permit-start" /></Field><Field label="End" required><DateTimeInput value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} data-testid="permit-end" /></Field></div>
        <Field label="Conditions"><textarea rows={2} className={`${inputCls} h-auto py-2`} value={f.conditions} onChange={(e) => setF({ ...f, conditions: e.target.value })} /></Field>
        <Button onClick={create} data-testid="permit-save">Submit Permit</Button></DialogContent></Dialog>
    </div>
  );
}

export function PublicPermit() {
  const { token } = useParams();
  const [p, setP] = useState(null); const [err, setErr] = useState("");
  useEffect(() => { api.get(`/public/permits/${token}`).then((r) => setP(r.data)).catch((e) => setErr(errText(e))); }, [token]);
  return <PublicShell title={p ? `${p.type_label}: ${p.title}` : "Permit"} sub={p && `State: ${p.state}. Valid until ${new Date(p.end).toLocaleString("en-AU")}.`} testid="public-permit">
    {err && <p className="text-danger">{err}</p>}
    {p && <div className="text-[14px] space-y-2"><p><b>Conditions:</b> {p.conditions || "None recorded"}</p><p><b>Issued by:</b> {p.issued_by_name || "Not issued"}</p><p><b>Signed on:</b> {p.signed_on.map((s) => s.name).join(", ") || "Nobody"}</p><p><b>Locks applied:</b> {p.isolations.filter((i) => !i.removed_at).length}</p></div>}
  </PublicShell>;
}

/* ---------------- Observations ---------------- */
export function Observations() {
  const [d, load] = useList("/observations");
  const [a, loadA] = useList("/observations/analytics");
  const sites = useSites();
  const pol = usePolicy();
  const [f, setF] = useState({ obs_type: "", what: "", site_id: "", area: "", anonymous: false, resolved_on_spot: true });
  const save = () => (!f.obs_type ? Promise.reject({ response: { data: { detail: "Observation type: choose one" } } }) : api.post("/observations", f)).then(() => { notify("saved", "Observation filed", "Thank you. It never counts as an incident."); setF({ ...f, what: "" }); load(); loadA(); }).catch(fail("Not filed"));
  const promote = (o, to) => api.post(`/observations/${o.observation_id}/promote`, { to }).then(() => { notify("saved", `Promoted to ${to}`, "Both records exist, linked, and count separately."); load(); }).catch(fail("Not promoted"));
  return (
    <div data-testid="observations-page">
      <PageHeader title="Safety Observations" context="Under thirty seconds on a phone. A leading indicator, kept apart from incidents so the incident rate stays honest." />
      <div className="grid lg:grid-cols-[1fr,1.2fr] gap-6">
        <div className="surface-card p-5 space-y-3" data-testid="obs-form">
          <div><span className="block text-[15px] font-semibold mb-1.5">Observation Type<span className="req-tag">Required</span></span>
          <div className="flex flex-wrap gap-2">{[...Object.entries(d?.types || {}), ["other", "Other"]].map(([k, l]) => <button key={k} type="button" onClick={() => setF({ ...f, obs_type: k })} aria-pressed={f.obs_type === k} className={`h-9 px-3 rounded-full text-[13px] border ${f.obs_type === k ? "bg-brand-700 text-ink-inverse border-brand-700" : "border-border-subtle"}`} data-testid={`obs-type-${k}`}>{l}</button>)}</div>
          {f.obs_type === "other" && <input className={`${inputCls} mt-2`} required value={f.obs_type_other || ""} onChange={(e) => setF({ ...f, obs_type_other: e.target.value })} placeholder="Type the other observation type" data-testid="obs-type-other" />}</div>
          <Field label="What did you see?" required><textarea rows={3} className={`${inputCls} h-auto py-2`} value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} data-testid="obs-what" /></Field>
          <div className="grid grid-cols-2 gap-2"><Sel value={f.site_id} onChange={(v) => setF({ ...f, site_id: v })} empty="Site" opts={sites.map((s) => [s.site_id, s.name])} testid="obs-site" /><input className={inputCls} placeholder="Area" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} data-testid="obs-area" /></div>
          <label className="flex gap-2 text-[13.5px]"><input type="checkbox" checked={f.resolved_on_spot} onChange={(e) => setF({ ...f, resolved_on_spot: e.target.checked })} data-testid="obs-resolved" />Sorted there and then</label>
          <label className="flex gap-2 text-[13.5px]"><input type="checkbox" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} data-testid="obs-anon" />File without my name</label>
          <Button className="w-full" onClick={save} disabled={!f.obs_type || !f.what.trim()} data-testid="obs-save">File Observation</Button>
        </div>
        {a && <div className="surface-card p-5" data-testid="obs-analytics"><p className="font-semibold">Is The Programme Alive?</p>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-[13px]">{[["This month", a.this_month], ["Per worker", a.per_worker_this_month ?? "—"], ["Workforce filing", a.participation_pct == null ? "—" : `${a.participation_pct}%`], ["Positive to negative", a.positive_to_negative], ["Total", a.total]].map(([k, v]) => <div key={k}><dt className="text-ink-muted">{k}</dt><dd className="font-mono text-[20px]">{v}</dd></div>)}</dl>
          <p className="mt-3 text-[12.5px] font-semibold">Observations against incidents</p>{a.trend.map((t) => <p key={t.month} className="text-[12.5px] font-mono">{t.month} · {t.observations} observations · {t.incidents} incidents</p>)}
          <p className="mt-2 text-[11.5px] text-ink-muted">{a.note}</p></div>}
      </div>
      <ul className="mt-6 space-y-2">{d?.observations.map((o) => <li key={o.observation_id} className="surface-card p-4 flex flex-wrap gap-2 items-center text-[13.5px]" data-testid={`obs-${o.observation_id}`}><span className="font-semibold">{d.types[o.obs_type]}</span><span>{o.what}</span><span className="text-ink-muted">{o.anonymous ? "Anonymous" : o.observer_name}</span>
        {o.promoted_to ? <span className="ml-auto text-success">Promoted to {o.promoted_to.kind}</span> : pol.can_edit && <span className="ml-auto flex gap-1"><Button size="sm" variant="outline" onClick={() => promote(o, "hazard")} data-testid={`obs-promote-hazard-${o.observation_id}`}>To Hazard</Button><Button size="sm" variant="outline" onClick={() => promote(o, "incident")}>To Incident</Button><Button size="sm" variant="ghost" onClick={() => api.post(`/observations/${o.observation_id}/action`, {}).then(() => notify("saved", "Action raised", "It is in the actions register."))}>Raise Action</Button></span>}</li>)}</ul>
    </div>
  );
}

/* ---------------- Health monitoring ---------------- */
export function HealthMonitoring() {
  const [d, load] = useList("/health-monitoring");
  const workers = useWorkers();
  const pol = usePolicy();
  const [ex, setEx] = useState({ worker_id: "", exposure: "", source: "task", reference: "" });
  const [rec, setRec] = useState(null);
  const [del, setDel] = useState(null);
  const [clin, setClin] = useState(null);
  const addEx = () => api.post("/health-monitoring/exposures", ex).then((r) => { notify("saved", r.data.message, r.data.created.map((c) => c.reason).join(". ")); load(); }).catch(fail("Not added"));
  const addRec = () => api.post("/health-monitoring/records", { ...rec, clinical: rec.clinical ? { notes: rec.clinical } : null }).then(() => { setRec(null); load(); }).catch(fail("Not saved"));
  const showClin = (r) => api.get(`/health-monitoring/records/${r.record_id}/clinical`).then((x) => setClin(x.data)).catch(fail("Restricted"));
  return (
    <div data-testid="health-page">
      <PageHeader title="Health Monitoring" context="Triggered by exposure, not job title. The business sees type, dates and fitness outcome. Clinical results stay with the worker and the health monitoring group." />
      {pol.can_edit && <div className="surface-card p-5 grid md:grid-cols-5 gap-2 items-end" data-testid="exposure-form">
        <Field label="Worker" required><Sel value={ex.worker_id} onChange={(v) => setEx({ ...ex, worker_id: v })} empty="Choose" opts={workers.map((w) => [w.worker_id, w.name])} testid="ex-worker" /></Field>
        <Field label="Exposure" required><input className={inputCls} placeholder="silica, asbestos, noise, lead" value={ex.exposure} onChange={(e) => setEx({ ...ex, exposure: e.target.value })} data-testid="ex-exposure" /></Field>
        <Field label="From"><Sel value={ex.source} onChange={(v) => setEx({ ...ex, source: v })} opts={[["task", "Task"], ["site", "Site"], ["substance", "Hazardous substance"]]} /></Field>
        <Field label="Source Record Number"><input className={inputCls} value={ex.reference} onChange={(e) => setEx({ ...ex, reference: e.target.value })} data-testid="ex-ref" /></Field>
        <Button onClick={addEx} data-testid="ex-save">Record Exposure</Button></div>}
      <h2 className="mt-6 font-semibold">Requirements</h2>
      <ul className="mt-2 space-y-2">{d?.requirements?.map((r) => <li key={r.requirement_id} className="surface-card p-4 text-[13.5px] flex flex-wrap gap-2 items-center" data-testid={`hm-req-${r.requirement_id}`}><span className="font-semibold">{r.worker_name}</span><span>{r.type_label}</span><span className="text-ink-muted">{r.reason}</span><span className={r.reminder_stage === "overdue" ? "text-danger" : ""}>due {r.next_due}{r.baseline_due && " (baseline)"}</span>
        {pol.can_edit && r.active && <Button size="sm" className="ml-auto" onClick={() => setRec({ requirement_id: r.requirement_id, provider: "", date_conducted: "", outcome: "fit", clinical: "" })} data-testid={`hm-record-${r.requirement_id}`}>Record Result</Button>}{!r.active && <span className="ml-auto text-ink-muted">Exposure ended, history kept</span>}</li>)}</ul>
      <h2 className="mt-6 font-semibold">Records</h2>
      <div className="surface-card mt-2 overflow-x-auto"><table className="w-full text-[13px]" data-testid="hm-records"><thead className="bg-surface-sunken text-left"><tr>{["Worker", "Type", "Done", "Next due", "Outcome", "Kept until", ""].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
        <tbody>{d?.records?.map((r) => <tr key={r.record_id} className="border-t border-border-subtle"><td className="px-3 py-2">{r.worker_name}</td><td className="px-3 py-2">{r.type_label}</td><td className="px-3 py-2">{r.date_conducted}</td><td className="px-3 py-2">{r.next_due}</td><td className="px-3 py-2">{r.outcome.replace(/_/g, " ")}</td><td className="px-3 py-2">{r.retention_until}</td>
          <td className="px-3 py-2 flex gap-2"><button type="button" className="text-brand-700" onClick={() => showClin(r)} data-testid={`hm-clinical-${r.record_id}`}>Clinical</button><button type="button" className="text-danger" onClick={() => setDel(r.record_id)} data-testid={`hm-delete-${r.record_id}`}>Delete</button></td></tr>)}</tbody></table></div>
      <Dialog open={!!rec} onOpenChange={() => setRec(null)}><DialogContent className="bg-surface" data-testid="hm-dialog">{rec && <><DialogHeader><DialogTitle>Record Monitoring Result</DialogTitle></DialogHeader>
        <Field label="Provider" required><input className={inputCls} value={rec.provider} onChange={(e) => setRec({ ...rec, provider: e.target.value })} data-testid="hm-provider" /></Field>
        <Field label="Date conducted" required><DateInput className={inputCls} value={rec.date_conducted} onChange={(e) => setRec({ ...rec, date_conducted: e.target.value })} data-testid="hm-date" /></Field>
        <Field label="Outcome" required><Sel value={rec.outcome} onChange={(v) => setRec({ ...rec, outcome: v })} opts={[["fit", "Fit"], ["fit_with_conditions", "Fit with conditions"], ["further_assessment", "Further assessment required"]]} testid="hm-outcome" /></Field>
        <Field label="Clinical results" hint="Stored separately. Never shown to supervisors, registers, exports or dashboards."><textarea rows={2} className={`${inputCls} h-auto py-2`} value={rec.clinical} onChange={(e) => setRec({ ...rec, clinical: e.target.value })} data-testid="hm-clinical-input" /></Field>
        <Button onClick={addRec} data-testid="hm-save">Save Result</Button></>}</DialogContent></Dialog>
      <Dialog open={!!clin} onOpenChange={() => setClin(null)}><DialogContent className="bg-surface"><DialogHeader><DialogTitle>Clinical Detail</DialogTitle></DialogHeader><pre className="text-[13px] whitespace-pre-wrap">{JSON.stringify(clin?.clinical, null, 2)}</pre><p className="text-[12px] text-ink-muted">This view was logged.</p></DialogContent></Dialog>
      <DeleteDialog type="health_record" id={del} open={!!del} onClose={() => setDel(null)} onDone={load} />
    </div>
  );
}

/* ---------------- Meetings and drills ---------------- */
export function MeetingsDrills() {
  const [tab, setTab] = useState("meetings");
  const [m, loadM] = useList("/meetings");
  const [dr, loadD] = useList("/drills");
  const [g, loadG] = useList("/preparedness/gaps");
  const [plans] = useList("/emergency-plans");
  const workers = useWorkers(); const sites = useSites();
  const [mf, setMf] = useState({ meeting_type: "hs_committee", date: new Date().toISOString().slice(0, 10), site_id: "", chair: "", agenda: "", minutes: "", attendee_ids: [], action: "" });
  const [carry, setCarry] = useState([]);
  const [df, setDf] = useState({ drill_type: "evacuation", date: new Date().toISOString().slice(0, 10), site_id: "", run_by: "", scenario: "", duration_minutes: "", headcount_expected: "", headcount_actual: "", wardens_filled: true, deficiency: "", no_deficiency_reason: "" });
  const [sch, setSch] = useState({ site_id: "", kind: "drill", type: "evacuation", interval_days: 90 });
  useEffect(() => { api.get("/meetings/carry-over", { params: { meeting_type: mf.meeting_type, site_id: mf.site_id || undefined } }).then((r) => setCarry(r.data.open_actions)); }, [mf.meeting_type, mf.site_id]);
  const saveM = () => api.post("/meetings", { ...mf, actions: mf.action ? [{ title: mf.action }] : [] }).then(() => { notify("saved", "Meeting recorded", "Actions are in the actions register."); loadM(); }).catch(fail("Not saved"));
  const saveD = () => api.post("/drills", { ...df, headcount_expected: df.headcount_expected === "" ? null : Number(df.headcount_expected), headcount_actual: df.headcount_actual === "" ? null : Number(df.headcount_actual), deficiencies: df.deficiency ? [{ text: df.deficiency }] : [] }).then(() => { notify("saved", "Drill recorded", "Raise an action for each deficiency."); loadD(); loadG(); }).catch(fail("Not saved"));
  const saveS = () => api.put("/preparedness/schedule", sch).then(() => { loadG(); notify("saved", "Schedule saved", "Missed meetings and drills now show as gaps."); }).catch(fail("Not saved"));
  return (
    <div data-testid="meetings-page">
      <PageHeader title="Meetings And Drills" context="Consultation evidence and emergency preparedness evidence, the two things auditors ask for that minutes in an inbox cannot prove." />
      {g?.gaps?.length > 0 && <div className="surface-card p-5 mb-5 border-warning" data-testid="prep-gaps"><p className="font-semibold text-[16px] text-warning">Preparedness Gaps</p>{g.gaps.map((x, i) => <p key={i} className="text-[15px] mt-1">{x.message}</p>)}</div>}
      <Tabs value={tab} onChange={setTab} testid="md-tabs" tabs={[["meetings", "Meetings"], ["drills", "Drills"], ["schedule", "Schedule"], ["plans", "Emergency Plans"]]} />
      {tab === "meetings" && <div className="grid xl:grid-cols-5 gap-6 mt-2">
        <div className="xl:col-span-3 surface-card p-6 md:p-8 space-y-5 text-[15px]" data-testid="meeting-form"><h2 className="font-display font-semibold text-[22px]">Record a Meeting</h2>
          <div className="grid sm:grid-cols-2 gap-4"><Field label="Type" required><Sel value={mf.meeting_type} onChange={(v) => setMf({ ...mf, meeting_type: v })} opts={Object.entries(m?.types || {})} testid="mtg-type" /></Field><Field label="Date" required><DateInput className={inputCls} value={mf.date} onChange={(e) => setMf({ ...mf, date: e.target.value })} data-testid="mtg-date" /></Field>
            <Field label="Site"><Sel value={mf.site_id} onChange={(v) => setMf({ ...mf, site_id: v })} empty="No site" opts={sites.map((s) => [s.site_id, s.name])} testid="mtg-site" /></Field><Field label="Chair" required><input className={inputCls} value={mf.chair} onChange={(e) => setMf({ ...mf, chair: e.target.value })} data-testid="mtg-chair" /></Field></div>
          {carry.length > 0 && <div className="rounded-md bg-surface-sunken p-4 text-[14.5px]" data-testid="mtg-carry"><p className="font-semibold">Open actions from the last meeting</p>{carry.map((a) => <p key={a.capa_id}>{a.title} · {a.owner_name} · due {fmtDate(a.due_date)}</p>)}</div>}
          <div><p className="text-[15px] font-semibold">Attendees</p><div className="flex flex-wrap gap-2 mt-2">{workers.map((w) => { const on = mf.attendee_ids.includes(w.worker_id); return <button key={w.worker_id} type="button" onClick={() => setMf({ ...mf, attendee_ids: on ? mf.attendee_ids.filter((x) => x !== w.worker_id) : [...mf.attendee_ids, w.worker_id] })} className={`h-10 px-4 text-[14px] font-medium rounded-full border transition-colors ${on ? "bg-brand text-white border-brand" : "border-border-strong hover:bg-surface-hover"}`} data-testid={`mtg-att-${w.worker_id}`}>{w.name}</button>; })}</div></div>
          <Field label="Minutes"><textarea rows={6} className={`${inputCls} h-auto py-2`} value={mf.minutes} onChange={(e) => setMf({ ...mf, minutes: e.target.value })} data-testid="mtg-minutes" /></Field>
          <Field label="Action raised"><input className={inputCls} value={mf.action} onChange={(e) => setMf({ ...mf, action: e.target.value })} data-testid="mtg-action" /></Field>
          <Button size="lg" className="h-12 px-6 text-[15px]" onClick={saveM} data-testid="mtg-save">Record Meeting</Button></div>
        <ul className="xl:col-span-2 space-y-3">{m?.meetings?.map((x) => <li key={x.meeting_id} className="surface-card p-5 text-[15px]" data-testid={`mtg-${x.meeting_id}`}><p className="font-semibold">{m.types[x.meeting_type]} · {x.date}</p><p className="text-ink-muted">Chair {x.chair} · {x.attendees.length} attended · {x.actions.length} actions · {x.carried_actions.length} carried in</p>
          {x.published ? <p className="text-success">Published, {x.acknowledged.length} acknowledged</p> : <button type="button" className="text-brand-700 font-semibold" onClick={() => api.post(`/meetings/${x.meeting_id}/publish`).then(loadM)} data-testid={`mtg-publish-${x.meeting_id}`}>Publish to attendees</button>}</li>)}</ul></div>}
      {tab === "drills" && <div className="grid xl:grid-cols-5 gap-6 mt-2">
        <div className="xl:col-span-3 surface-card p-6 md:p-8 space-y-5 text-[15px]" data-testid="drill-form"><h2 className="font-display font-semibold text-[22px]">Record a Drill</h2>
          <div className="grid sm:grid-cols-2 gap-4"><Field label="Drill type" required><Sel value={df.drill_type} onChange={(v) => setDf({ ...df, drill_type: v })} opts={Object.entries(dr?.types || {})} testid="drill-type" /></Field><Field label="Date" required><DateInput className={inputCls} value={df.date} onChange={(e) => setDf({ ...df, date: e.target.value })} data-testid="drill-date" /></Field>
            <Field label="Site" required><Sel value={df.site_id} onChange={(v) => setDf({ ...df, site_id: v })} empty="Choose" opts={sites.map((s) => [s.site_id, s.name])} testid="drill-site" /></Field><Field label="Run by" required><input className={inputCls} value={df.run_by} onChange={(e) => setDf({ ...df, run_by: e.target.value })} data-testid="drill-runby" /></Field>
            <Field label="Minutes to complete"><input className={inputCls} value={df.duration_minutes} onChange={(e) => setDf({ ...df, duration_minutes: e.target.value })} /></Field><Field label="Scenario"><input className={inputCls} value={df.scenario} onChange={(e) => setDf({ ...df, scenario: e.target.value })} /></Field>
            <Field label="Headcount expected"><input className={inputCls} value={df.headcount_expected} onChange={(e) => setDf({ ...df, headcount_expected: e.target.value })} /></Field><Field label="Headcount at assembly"><input className={inputCls} value={df.headcount_actual} onChange={(e) => setDf({ ...df, headcount_actual: e.target.value })} /></Field></div>
          <Field label="What did the drill find?" required hint="Most drills find something. Record it here."><input className={inputCls} value={df.deficiency} onChange={(e) => setDf({ ...df, deficiency: e.target.value })} data-testid="drill-deficiency" /></Field>
          {!df.deficiency && <Field label="If it truly found nothing, why"><input className={inputCls} value={df.no_deficiency_reason} onChange={(e) => setDf({ ...df, no_deficiency_reason: e.target.value })} data-testid="drill-none-reason" /></Field>}
          <Button size="lg" className="h-12 px-6 text-[15px]" onClick={saveD} data-testid="drill-save">Record Drill</Button></div>
        <ul className="xl:col-span-2 space-y-3">{dr?.drills?.map((x) => <li key={x.drill_id} className="surface-card p-5 text-[15px]" data-testid={`drill-${x.drill_id}`}><p className="font-semibold">{dr.types[x.drill_type]} · {x.date}</p><p className="text-ink-muted">Run by {x.run_by} · headcount {x.headcount_reconciled ? "reconciled" : "not reconciled"}</p>
          {x.deficiencies.map((d, i) => <p key={i}>{d.text} {d.capa_id ? <span className="text-success">action raised</span> : <button type="button" className="text-brand-700" onClick={() => api.post(`/drills/${x.drill_id}/deficiencies/${i}/action`).then(loadD)} data-testid={`drill-action-${x.drill_id}-${i}`}>Raise action</button>}</p>)}</li>)}</ul></div>}
      {tab === "schedule" && <div className="surface-card p-6 md:p-8 grid md:grid-cols-5 gap-4 items-end text-[15px]" data-testid="prep-schedule">
        <Field label="Site" required><Sel value={sch.site_id} onChange={(v) => setSch({ ...sch, site_id: v })} empty="Choose" opts={sites.map((s) => [s.site_id, s.name])} testid="sch-site" /></Field>
        <Field label="Kind" required><Sel value={sch.kind} onChange={(v) => setSch({ ...sch, kind: v, type: v === "drill" ? "evacuation" : "hs_committee" })} opts={[["drill", "Drill"], ["meeting", "Meeting"]]} testid="sch-kind" /></Field>
        <Field label="Type" required><Sel value={sch.type} onChange={(v) => setSch({ ...sch, type: v })} opts={Object.entries((sch.kind === "drill" ? dr?.types : m?.types) || {})} testid="sch-type" /></Field>
        <Field label="Every (days)" required><input className={inputCls} value={sch.interval_days} onChange={(e) => setSch({ ...sch, interval_days: e.target.value })} data-testid="sch-days" /></Field>
        <Button onClick={saveS} data-testid="sch-save">Save</Button>
        <ul className="md:col-span-5 text-[14.5px] mt-3 space-y-1">{g?.schedule?.map((x, i) => <li key={i} className={x.overdue ? "text-warning" : ""}>{x.message}</li>)}</ul></div>}
      {tab === "plans" && <div data-testid="emergency-plans">{plans?.plans?.length === 0 && <p className="text-ink-muted text-[14px]">No emergency plan document yet. Add one in Documents with “Emergency” in its title. {plans.all_drills.length} drills are on record.</p>}
        {plans?.plans?.map((p) => <div key={p.document_id} className="surface-card p-5 mb-3 text-[15px]"><p className="font-semibold">{p.title}</p><p>{p.last_tested ? `Last tested ${p.last_tested}` : "Never tested. This is a gap."}</p>{p.drills.map((d) => <p key={d.drill_id} className="text-ink-muted">{d.date} · {d.drill_type} · {d.deficiencies.map((x) => x.text).join("; ") || "no deficiencies"}</p>)}</div>)}</div>}
    </div>
  );
}
