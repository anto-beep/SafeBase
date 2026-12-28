import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import api from "@/lib/api";
import { StateBadge } from "@/components/siteops/TodayCards";

const card = "rounded-lg border border-border-strong bg-surface p-5";
const btn = "h-11 px-4 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover disabled:opacity-50";
const out = "h-11 px-4 rounded-md border border-border-strong font-semibold hover:bg-brand-50";
const inp = "h-11 px-3 rounded-md border border-border-strong";
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const H = ({ children }) => <h2 className="font-display text-[20px] font-semibold">{children}</h2>;

function OnSite({ site }) {
  const [d, setD] = useState(null);
  const [rc, setRc] = useState(null);
  const [att, setAtt] = useState(null);
  const load = useCallback(() => { api.get(`/siteops/sites/${site}/onsite`).then((r) => setD(r.data)); api.get(`/siteops/attendance?site_id=${site}`).then((r) => setAtt(r.data)); }, [site]);
  useEffect(() => { load(); }, [load]);
  const start = async (drill) => { try { setRc((await api.post(`/siteops/sites/${site}/evacuation`, { drill })).data); toast.success(drill ? "Drill started" : "Evacuation alert sent"); } catch (e) { err(e); } };
  const mark = async (k) => setRc((await api.post(`/siteops/rollcalls/${rc.rollcall_id}/account`, { person_key: k })).data);
  const end = async () => { const r = (await api.post(`/siteops/rollcalls/${rc.rollcall_id}/end`)).data; toast.success(`Roll-call closed: ${r.report.accounted} of ${r.report.people} accounted for in ${r.report.minutes} minutes`); setRc(null); };
  return (
    <div className="space-y-4">
      <section className={card} data-testid="onsite-register">
        <div className="flex flex-wrap items-center justify-between gap-2"><H>On Site Now: {d?.count ?? "…"}{d?.blocked ? `, ${d.blocked} not cleared` : ""}</H>
          <div className="flex gap-2"><button type="button" className={out} onClick={() => start(true)} data-testid="rollcall-drill">Start Drill</button>
            <button type="button" className="h-11 px-4 rounded-md bg-danger text-white font-bold" onClick={() => start(false)} data-testid="rollcall-evacuate">Start Evacuation</button></div></div>
        <ul className="mt-3 divide-y divide-border-subtle">{(d?.people || []).map((p) => (
          <li key={p.person_key} className="py-2 flex flex-wrap gap-3 items-center"><span className="flex-1 font-semibold">{p.name}</span><span className="text-[13px]">since {new Date(p.since).toLocaleTimeString("en-AU")}{p.provisional ? " · offline, provisional" : ""}</span>
            {p.gate_result === "blocked_recorded_present" ? <StateBadge state="blocked" label="On site, not cleared" /> : p.gate_result === "visitor" ? <span className="text-[13px] font-semibold">Visitor</span> : <StateBadge state={p.gate_result === "cleared" ? "cleared" : "cleared_with_conditions"} label={p.gate_result === "cleared" ? "Cleared" : "Conditions"} />}</li>))}</ul>
      </section>
      {rc && (
        <section className="rounded-lg border-2 border-danger bg-surface p-5" data-testid="rollcall-panel">
          <H>{rc.drill ? "Drill" : "Evacuation"} Roll-Call: {rc.people.filter((p) => !p.accounted_at).length} Unaccounted</H>
          <ul className="mt-2 space-y-2">{rc.people.map((p) => (
            <li key={p.person_key} className="flex items-center gap-3"><span className="flex-1">{p.name}</span>{p.accounted_at ? <span className="font-semibold text-[#14532d]">Accounted for</span> :
              <button type="button" className={btn} onClick={() => mark(p.person_key)} data-testid={`rollcall-mark-${p.person_key}`}>Mark Accounted For</button>}</li>))}</ul>
          <button type="button" className={`${out} mt-3`} onClick={end} data-testid="rollcall-end">End Roll-Call</button>
        </section>)}
      <section className={card} data-testid="attendance-unresolved">
        <H>Presence Unresolved</H>
        <p className="text-[14px] text-ink-secondary">People who did not sign out. SafeBase never writes a sign-out they did not make. Record your welfare check.</p>
        <ul className="mt-2">{(att?.unresolved || []).map((u) => (
          <li key={u.presence_id} className="py-2 flex items-center gap-3"><span className="flex-1">{u.person_name} at {u.site_name}, signed in {new Date(u.signed_in_at).toLocaleString("en-AU")}</span>
            <button type="button" className={out} onClick={() => { const note = window.prompt("What did you confirm?"); if (note) api.post(`/siteops/presence/${u.presence_id}/resolve`, { note }).then(load).catch(err); }} data-testid={`resolve-${u.presence_id}`}>Record Check</button></li>))}</ul>
        {!att?.unresolved?.length && <p className="mt-2">None.</p>}
      </section>
    </div>
  );
}

function Assignments({ site }) {
  const [rows, setRows] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [pick, setPick] = useState([]);
  const [dry, setDry] = useState(null);
  const load = useCallback(() => api.get(`/siteops/assignments?site_id=${site}`).then((r) => setRows(r.data)), [site]);
  useEffect(() => { load(); api.get("/workers").then((r) => setWorkers(r.data?.items || r.data || [])); }, [load]);
  const run = async (dry_run) => { try { const r = (await api.post("/siteops/assignments/bulk", { site_id: site, worker_ids: pick, dry_run })).data; if (dry_run) setDry(r); else { toast.success(`${r.created} assigned, ${r.blocked} refused`); setDry(null); setPick([]); load(); } } catch (e) { err(e); } };
  return (
    <div className="space-y-4">
      <section className={card} data-testid="bulk-assign">
        <H>Assign People</H>
        <div className="mt-2 grid sm:grid-cols-3 gap-2 max-h-56 overflow-auto">{workers.map((w) => (
          <label key={w.worker_id} className="flex items-center gap-2 min-h-[44px]"><input type="checkbox" checked={pick.includes(w.worker_id)} onChange={() => setPick(pick.includes(w.worker_id) ? pick.filter((x) => x !== w.worker_id) : [...pick, w.worker_id])} data-testid={`bulk-pick-${w.worker_id}`} />{w.name}</label>))}</div>
        <button type="button" className={`${btn} mt-3`} disabled={!pick.length} onClick={() => run(true)} data-testid="bulk-dry-run">Preview Assignment</button>
        {dry && (
          <div className="mt-3 rounded-md bg-brand-50 p-3" data-testid="bulk-preview">
            <p className="font-semibold">{dry.will_create} will be assigned. {dry.blocked} will be refused.</p>
            <ul className="text-[14px] mt-1">{dry.rows.filter((r) => r.reasons.length).map((r) => <li key={r.worker_name}>{r.worker_name}: {r.reasons.map((x) => x.label).join("; ")}</li>)}</ul>
            <button type="button" className={`${btn} mt-2`} onClick={() => run(false)} data-testid="bulk-confirm">Confirm And Assign</button>
          </div>)}
      </section>
      <section className={card} data-testid="assignment-list"><H>Assignments</H>
        <ul className="mt-2 divide-y divide-border-subtle">{rows.map((a) => (
          <li key={a.assignment_id} className="py-2 flex flex-wrap gap-3 items-center"><span className="flex-1 font-semibold">{a.worker_name}</span><span className="text-[13px]">{a.source.replace(/_/g, " ")}</span>
            {a.status === "pending" ? <button type="button" className={out} onClick={() => api.post(`/siteops/assignments/${a.assignment_id}/approve`).then(load).catch(err)} data-testid={`approve-${a.assignment_id}`}>Approve Request</button>
              : <StateBadge state={a.clearance_state} label={a.clearance_label || a.clearance_state} />}
            {a.clearance_reasons?.length > 0 && <span className="w-full text-[13px] text-ink-secondary">{a.clearance_reasons.map((r) => r.label).join("; ")}</span>}</li>))}</ul>
        {!rows.length && <p className="mt-2">No assignments yet.</p>}
      </section>
    </div>
  );
}

function Setup({ site, reloadSites }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState({});
  const [devices, setDevices] = useState([]);
  const [newTok, setNewTok] = useState(null);
  const [notice, setNotice] = useState({ title: "", body: "", kind: "bulletin" });
  const load = useCallback(() => { api.get(`/siteops/workplaces/${site}`).then((r) => { setD(r.data); setF({ ...(r.data.manager?.safety || {}) }); }); api.get(`/siteops/sites/${site}/devices`).then((r) => setDevices(r.data)); }, [site]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  const m = d.manager || {};
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { try { await api.put(`/siteops/sites/${site}/safety`, { ...f, operating_hours: { start: f.oh_start || f.operating_hours?.start, end: f.oh_end || f.operating_hours?.end } }); toast.success("Saved"); load(); } catch (e) { err(e); } };
  const origin = window.location.origin;
  return (
    <div className="space-y-4">
      <section className={card} data-testid="setup-safety"><H>Safety Essentials</H>
        <div className="mt-2 grid sm:grid-cols-2 gap-3">
          <label className="text-[14px] font-semibold">Emergency number<input className={`${inp} w-full mt-1`} value={f.emergency_number || ""} onChange={set("emergency_number")} data-testid="setup-emergency" /></label>
          <label className="text-[14px] font-semibold">Muster point<input className={`${inp} w-full mt-1`} value={f.muster_point || ""} onChange={set("muster_point")} data-testid="setup-muster" /></label>
          <label className="text-[14px] font-semibold">Operating hours start<input type="time" className={`${inp} w-full mt-1`} value={f.oh_start || f.operating_hours?.start || ""} onChange={set("oh_start")} data-testid="setup-oh-start" /></label>
          <label className="text-[14px] font-semibold">Operating hours end<input type="time" className={`${inp} w-full mt-1`} value={f.oh_end || f.operating_hours?.end || ""} onChange={set("oh_end")} data-testid="setup-oh-end" /></label>
          <label className="text-[14px] font-semibold sm:col-span-2">Site rules<textarea className="w-full mt-1 p-3 rounded-md border border-border-strong" rows={3} value={f.site_rules || ""} onChange={set("site_rules")} data-testid="setup-rules" /></label>
          <label className="flex items-center gap-2 text-[14px] font-semibold"><input type="checkbox" checked={!!f.induction_required} onChange={(e) => setF({ ...f, induction_required: e.target.checked })} data-testid="setup-induction" />Site induction required</label>
          <label className="flex items-center gap-2 text-[14px] font-semibold"><input type="checkbox" checked={!!f.lone_work} onChange={(e) => setF({ ...f, lone_work: e.target.checked })} data-testid="setup-lone" />Lone or remote work here</label>
        </div>
        <div className="mt-3 flex gap-2 flex-wrap"><button type="button" className={btn} onClick={save} data-testid="setup-save">Save</button>
          <button type="button" className={out} onClick={() => api.post(`/siteops/sites/${site}/publish`).then(() => { toast.success("Published. QR codes are ready."); load(); }).catch(err)} data-testid="setup-publish">Publish Workplace</button>
          <button type="button" className={out} onClick={() => { const name = window.prompt("Name for the new workplace"); const address = name && window.prompt("Address"); if (address) api.post(`/siteops/sites/${site}/clone`, { name, address }).then(() => { toast.success("Cloned from this workplace"); reloadSites(); }).catch(err); }} data-testid="setup-clone">Clone As Template</button></div>
        {m.published && <p className="mt-2 text-[13px] text-ink-secondary">Jurisdiction, timezone and workplace type are locked now this workplace is published.</p>}
      </section>
      {m.signin_code && (
        <section className={`${card} grid sm:grid-cols-2 gap-6`} data-testid="setup-qr">
          <div><H>Worker Sign-In QR</H><p className="text-[13px] text-ink-secondary">For inducted workers scanning with the SafeBase app.</p><div className="mt-2 bg-white inline-block p-2"><QRCodeSVG value={m.signin_code} size={140} /></div></div>
          <div><H>Visitor And Delivery QR</H><p className="text-[13px] text-ink-secondary">Static and public, so it never signs in an inducted worker.</p><div className="mt-2 bg-white inline-block p-2"><QRCodeSVG value={`${origin}/visit/${m.visitor_token}`} size={140} /></div>
            <p className="text-[12px] font-mono mt-1 break-all" data-testid="setup-visitor-link">{origin}/visit/{m.visitor_token}</p></div>
        </section>)}
      <section className={card} data-testid="setup-devices"><H>Site Devices</H>
        <p className="text-[14px] text-ink-secondary">A registered tablet at the gate. Each person signs in with their own PIN, or by scanning their card. Never a shared code.</p>
        <button type="button" className={`${btn} mt-2`} onClick={() => api.post(`/siteops/sites/${site}/devices`, { label: "Gate tablet" }).then((r) => { setNewTok(r.data.device_url_token); load(); }).catch(err)} data-testid="device-register">Register A Device</button>
        {newTok && <p className="mt-2 text-[13px] font-mono break-all" data-testid="device-link">Open on the device: {origin}/device/{newTok}</p>}
        <ul className="mt-2">{devices.map((x) => <li key={x.device_id} className="py-1 flex gap-3 items-center"><span className="flex-1">{x.label}, {x.revoked_at ? "revoked" : "active"}</span>{!x.revoked_at && <button type="button" className={out} onClick={() => api.post(`/siteops/devices/${x.device_id}/revoke`).then(load)} data-testid={`device-revoke-${x.device_id}`}>Revoke</button>}</li>)}</ul>
      </section>
      <section className={card} data-testid="setup-notices"><H>Notices And Need-To-Know Alerts</H>
        <div className="mt-2 flex flex-wrap gap-2"><input className={`${inp} flex-1`} placeholder="Title" value={notice.title} onChange={(e) => setNotice({ ...notice, title: e.target.value })} data-testid="notice-title" />
          <select className={inp} value={notice.kind} onChange={(e) => setNotice({ ...notice, kind: e.target.value })} data-testid="notice-kind"><option value="bulletin">Bulletin</option><option value="briefing">Briefing</option><option value="need_to_know">Need to know, blocks start</option></select></div>
        <textarea className="w-full mt-2 p-3 rounded-md border border-border-strong" rows={2} placeholder="Details" value={notice.body} onChange={(e) => setNotice({ ...notice, body: e.target.value })} data-testid="notice-body" />
        <button type="button" className={`${btn} mt-2`} disabled={!notice.title} onClick={() => api.post(`/siteops/sites/${site}/notices`, notice).then(() => { toast.success("Notice posted"); setNotice({ title: "", body: "", kind: "bulletin" }); }).catch(err)} data-testid="notice-post">Post Notice</button>
      </section>
      <section className={card} data-testid="setup-surveillance"><H>Location Features And Surveillance Notice</H>
        <p className="text-[14px] text-ink-secondary">In NSW and the ACT, location capture stays off for each worker until 14 days after written notice, or until they agree to a shorter period.</p>
        <div className="mt-2 flex flex-wrap gap-2"><button type="button" className={out} onClick={() => api.post(`/siteops/sites/${site}/surveillance-notice`, { kinds: ["tracking"] }).then((r) => toast.success(`Notice issued to ${r.data.receipts.length} people`)).catch(err)} data-testid="surveillance-issue">Issue Written Notice</button>
          <button type="button" className={out} onClick={() => api.put(`/siteops/sites/${site}/location-features`, { geofence_prompt: !m.location_features?.geofence_prompt }).then(() => { toast.success("Updated"); load(); }).catch(err)} data-testid="geofence-toggle">{m.location_features?.geofence_prompt ? "Turn Off Near-Site Prompt" : "Turn On Near-Site Prompt"}</button></div>
      </section>
    </div>
  );
}

function Changes() {
  const [rows, setRows] = useState([]);
  const [f, setF] = useState({ doc_type: "swms", doc_id: "", classification: "", summary: "" });
  const [docs, setDocs] = useState([]);
  const [imp, setImp] = useState(null);
  const load = () => api.get("/siteops/changes").then((r) => setRows(r.data));
  useEffect(() => { load(); api.get("/swms").then((r) => setDocs(r.data?.items || r.data || [])).catch(() => {}); }, []);
  const preview = (id) => { setF({ ...f, doc_id: id }); if (id) api.get(`/siteops/impact?doc_type=${f.doc_type}&doc_id=${id}`).then((r) => setImp(r.data)).catch(err); };
  return (
    <div className="space-y-4">
      <section className={card} data-testid="change-request"><H>Publish A Change To A SWMS</H>
        <select className={`${inp} w-full mt-2`} value={f.doc_id} onChange={(e) => preview(e.target.value)} data-testid="change-doc"><option value="">Choose a SWMS</option>{docs.map((x) => <option key={x.swms_id} value={x.swms_id}>{x.title}</option>)}</select>
        {imp && <div className="mt-3 rounded-md bg-brand-50 p-3 text-[14px]" data-testid="change-impact"><p className="font-semibold">Impact preview</p>
          <p>{imp.must_reacknowledge} workers must re-acknowledge across {imp.workplaces} workplaces. {imp.on_site_now} are on site now. {imp.assignments_to_hold_at_grace} assignments go on hold if not acknowledged by {imp.grace.toLowerCase()}.</p>
          <p>Supervisors notified: {imp.supervisors_notified.join(", ") || "none named"}</p></div>}
        <fieldset className="mt-3"><legend className="font-semibold text-[14px]">Is this change material or minor? You must choose.</legend>
          {[["material", "Material: changes what a worker must know or do. Re-acknowledgement required."], ["minor", "Minor: typing, formatting or admin. Notify only."]].map(([k, l]) => (
            <label key={k} className="flex items-center gap-2 min-h-[44px]"><input type="radio" name="cls" checked={f.classification === k} onChange={() => setF({ ...f, classification: k })} data-testid={`change-${k}`} />{l}</label>))}</fieldset>
        <input className={`${inp} w-full mt-2`} placeholder="What changed" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} data-testid="change-summary" />
        <button type="button" className={`${btn} mt-2`} disabled={!f.doc_id || !f.classification} onClick={() => api.post("/siteops/changes", f).then(() => { toast.success("Sent for approval by another manager"); load(); }).catch(err)} data-testid="change-submit">Request Publish</button>
      </section>
      <section className={card} data-testid="change-list"><H>Changes</H>
        <ul className="mt-2 divide-y divide-border-subtle">{rows.map((c) => (
          <li key={c.change_id} className="py-2 flex flex-wrap gap-3 items-center"><span className="flex-1"><b>{c.doc_title}</b> · {c.classification} · by {c.requested_by_name}</span>
            {c.status === "pending" ? <button type="button" className={btn} onClick={() => api.post(`/siteops/changes/${c.change_id}/approve`).then(() => { toast.success("Published"); load(); }).catch(err)} data-testid={`change-approve-${c.change_id}`}>Approve And Publish</button> : <span className="text-[14px] font-semibold">Published v{c.version}</span>}</li>))}</ul>
      </section>
    </div>
  );
}

function Alerts() {
  const [cat, setCat] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [nb, setNb] = useState(null);
  const load = () => { api.get("/notify/catalogue").then((r) => setCat(r.data)); api.get("/alerts").then((r) => setAlerts(r.data)); api.get("/notify/noise-budget").then((r) => setNb(r.data)); };
  useEffect(() => { load(); }, []);
  const setTier = (k, t) => api.put("/notify/policy", { tiers: { ...(cat.policy?.tiers || {}), [k]: Number(t) } }).then((r) => { setCat(r.data); toast.success("Policy saved"); }).catch(err);
  return (
    <div className="space-y-4">
      <section className={card} data-testid="alerts-list"><H>Open Alerts</H>
        <ul className="mt-2 divide-y divide-border-subtle">{alerts.slice(0, 30).map((a) => (
          <li key={a.alert_id} className="py-2 flex flex-wrap gap-3 items-center"><span className="text-[12px] font-bold px-2 py-1 rounded bg-brand-50">Tier {a.tier}</span><span className="flex-1">{a.title}{a.repeat_count ? ` (×${a.repeat_count + 1})` : ""}{a.held_until ? " · held until the shift starts" : ""}</span>
            {a.claimable && (a.claimed_by ? <span className="text-[14px]">Claimed by {a.claimed_by_name}</span> : <button type="button" className={out} onClick={() => api.post(`/alerts/${a.alert_id}/claim`).then(load).catch(err)} data-testid={`claim-${a.alert_id}`}>Claim</button>)}</li>))}</ul>
        {!alerts.length && <p className="mt-2">No alerts.</p>}
      </section>
      {nb && <section className={card} data-testid="noise-budget"><H>Noise Budget, Last 30 Days</H>
        <p className="mt-1">{nb.sent} alerts sent, {nb.actionable_pct ?? "—"}% acted on. Working target {nb.target_pct}%.</p>
        <ul className="mt-2 text-[14px]">{nb.events.map((e) => <li key={e.event}>{e.label}: {e.sent} sent, {e.actionable_pct}% acted{e.suggestion ? `. ${e.suggestion}` : ""}</li>)}</ul></section>}
      {cat && <section className={card} data-testid="notify-policy"><H>Event Catalogue And Tenant Policy</H>
        <table className="w-full mt-2 text-[14px]"><thead><tr className="text-left text-ink-secondary"><th className="py-1">Event</th><th>Tier</th><th>Recipients</th><th>Channels</th></tr></thead>
          <tbody>{cat.events.map((e) => (
            <tr key={e.key} className="border-t border-border-subtle"><td className="py-2">{e.label}</td>
              <td>{e.locked ? <span className="font-semibold">1, cannot be muted</span> : <select className="h-9 rounded border border-border-strong" value={e.tier} onChange={(x) => setTier(e.key, x.target.value)} data-testid={`tier-${e.key}`}>{[2, 3, 4].map((t) => <option key={t} value={t}>{t} {cat.tiers[t]}</option>)}</select>}</td>
              <td>{e.recipients.join(", ").replace(/_/g, " ")}</td><td>{e.channels.join(", ")}</td></tr>))}</tbody></table></section>}
    </div>
  );
}

function Officer() {
  const [p, setP] = useState(null);
  const load = () => api.get("/governance/officer-pack").then((r) => setP(r.data)).catch(() => setP(false));
  useEffect(() => { load(); }, []);
  if (p === null) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  if (p === false) return <p>The officer pack is for officers and the safety manager.</p>;
  const li = p.lead_indicators;
  return (
    <div className="space-y-4" data-testid="officer-pack">
      <section className={card}><H>Officer Due Diligence, WHS Act Section 27(5)</H>
        <ul className="mt-2 space-y-2">{p.elements.map((e) => <li key={e.key}><b>({e.key}) {e.title}</b><p className="text-[14px] text-ink-secondary">{e.evidence}</p></li>)}</ul></section>
      <section className={card} data-testid="lead-indicators"><H>Lead Indicators</H>
        <p className="mt-1 text-[15px]">Block rate {li.block_rate_pct ?? "—"}% · Override rate {li.override_rate_pct ?? "—"}% · Re-acknowledgement lag {li.reack_lag_hours_avg ?? "—"} h · Action close-out {li.action_closeout_days_avg ?? "—"} days · Alerts acted on {li.alerts_actionable_pct ?? "—"}%</p></section>
      <section className={card} data-testid="sampling"><H>Verification Sampling</H>
        <p className="text-[14px] text-ink-secondary">Each month, one SWMS, one closed action and one induction drawn at random for an officer to review personally.</p>
        <button type="button" className={`${btn} mt-2`} onClick={() => api.post("/governance/sampling/draw").then(load).catch(err)} data-testid="sampling-draw">Draw This Month's Sample</button>
        <ul className="mt-3 space-y-3">{p.samples.map((s) => (
          <li key={s.sample_id} className="rounded-md border border-border-subtle p-3"><p className="font-semibold">{s.month}: {s.items.map((i) => `${i.kind}: ${i.title}`).join("; ") || "No records to sample yet"}</p>
            {s.signed_at ? <p className="text-[14px]">Signed by {s.signed_by_name}: {s.finding}</p> :
              <button type="button" className={`${out} mt-2`} onClick={() => { const finding = window.prompt("What did you check and find?"); if (finding) api.post(`/governance/sampling/${s.sample_id}/sign`, { finding }).then(load).catch(err); }} data-testid={`sampling-sign-${s.sample_id}`}>Review And Sign</button>}</li>))}</ul></section>
      <section className={card}><H>Overrides This Period</H><ul className="mt-2 text-[14px]">{p.overrides.map((o, i) => <li key={i}>{o.worker_name}: {o.reason} ({o.granted_by_name})</li>)}</ul>{!p.overrides.length && <p>None.</p>}</section>
    </div>
  );
}

const TABS = [["onsite", "On Site And Roll-Call"], ["assignments", "Assignments"], ["setup", "Workplace Setup"], ["changes", "Changes"], ["alerts", "Alerts"], ["officer", "Officer Pack"]];

export default function SiteOps() {
  const [params, setParams] = useSearchParams();
  const [sites, setSites] = useState([]);
  const tab = params.get("tab") || "onsite";
  const site = params.get("site") || sites[0]?.site_id;
  const loadSites = useCallback(() => api.get("/sites").then((r) => setSites(r.data || [])), []);
  useEffect(() => { loadSites(); }, [loadSites]);
  const go = (k, v) => { const n = new URLSearchParams(params); n.set(k, v); setParams(n, { replace: true }); };
  const needsSite = ["onsite", "assignments", "setup"].includes(tab);
  return (
    <div className="space-y-5" data-testid="site-ops-page">
      <div className="flex flex-wrap items-end justify-between gap-3"><h1 className="font-display text-[32px] font-bold">Site Operations</h1>
        {needsSite && <select className={inp} value={site || ""} onChange={(e) => go("site", e.target.value)} data-testid="site-ops-site">{sites.map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}</select>}</div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">{TABS.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go("tab", k)} className={`h-11 px-4 rounded-full border whitespace-nowrap font-semibold shrink-0 ${tab === k ? "bg-brand text-ink-inverse border-brand" : "bg-surface border-border-strong"}`} data-testid={`site-ops-tab-${k}`}>{l}</button>))}</div>
      {needsSite && !site ? <p>Add a workplace first under Sites.</p> : (
        <>{tab === "onsite" && <OnSite site={site} />}{tab === "assignments" && <Assignments site={site} />}{tab === "setup" && <Setup site={site} reloadSites={loadSites} />}
          {tab === "changes" && <Changes />}{tab === "alerts" && <Alerts />}{tab === "officer" && <Officer />}</>)}
    </div>
  );
}
