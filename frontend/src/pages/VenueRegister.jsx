import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Notebook, DownloadSimple } from "@phosphor-icons/react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api from "@/lib/api";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { useAuth } from "@/context/AuthContext";

const inp = "mt-1 w-full h-11 px-3 rounded-md border border-border-strong bg-surface text-[15px]";
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const FLAG = { late_over_24h: "Entered More Than 24h After", incomplete_reportable: "Reportable Details Missing", awaiting_signatures: "Awaiting Staff Signatures" };
const IDLE_MS = 10 * 60 * 1000;

// NSW DIR requires automatic logout after 10 minutes without activity.
function useIdleLogout() {
  const { logout } = useAuth();
  const nav = useNavigate();
  const t = useRef(null);
  useEffect(() => {
    const reset = () => { clearTimeout(t.current); t.current = setTimeout(async () => { await logout(); toast.message("Signed out after 10 minutes without activity"); nav("/login"); }, IDLE_MS); };
    const ev = ["mousemove", "keydown", "touchstart", "scroll", "click"];
    ev.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { clearTimeout(t.current); ev.forEach((e) => window.removeEventListener(e, reset)); };
  }, [logout, nav]);
}

const REQ = (l) => <>{l} <span className="text-danger" aria-hidden="true">*</span></>;
const EMPTY = { state: "NSW", incident_at: "", location: "", incident_type: "", mandatory_details: "", details: "", actions: "", witnesses: "", persons_of_interest: "", police_notified: false, police_attended: false, staff_involved: [] };
const local = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

function Combo({ value, onChange, options, id, testid, placeholder }) {
  return <><input list={id} className={inp} value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} data-testid={testid} /><datalist id={id}>{options.map((o) => <option key={o} value={o} />)}</datalist></>;
}

function EntryForm({ entry, opts, people, onDone }) {
  const [f, setF] = useState(entry ? { ...EMPTY, ...entry, incident_at: local(entry.incident_at) } : EMPTY);
  const [reason, setReason] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const recorded = entry && !entry.draft;
  const send = async (draft) => {
    const body = { ...f, draft, reason, incident_at: f.incident_at ? new Date(f.incident_at).toISOString() : "" };
    try {
      if (entry) await api.put(`/venue-register/${entry.entry_id}`, recorded ? { ...body, draft: undefined } : body);
      else await api.post("/venue-register", body);
      toast.success(draft ? "Draft saved" : recorded ? "Changes saved. The earlier version is kept in history" : "Entry recorded");
      onDone();
    } catch (e) { err(e); }
  };
  const reportable = (opts?.mandatory_types || []).includes(f.incident_type);
  return (
    <section className="bg-surface border-2 border-brand rounded-lg p-5 grid sm:grid-cols-2 gap-3" data-testid="vr-form">
      <h2 className="sm:col-span-2 font-display text-[20px] font-semibold">{recorded ? `Edit ${entry.number}` : entry ? "Continue Draft" : "New Incident Entry"}</h2>
      <label className="text-[14px] font-semibold">Register<select className={inp} value={f.state} onChange={set("state")} data-testid="vr-state"><option value="NSW">NSW Incident Register</option><option value="QLD">Queensland Incident Register</option></select></label>
      <label className="text-[14px] font-semibold">{REQ("Incident Date And Time")}<input type="datetime-local" className={inp} value={f.incident_at} onChange={set("incident_at")} data-testid="vr-at" /></label>
      <label className="text-[14px] font-semibold">{REQ("Location")}<Combo id="vr-locs" value={f.location} onChange={(v) => setF({ ...f, location: v })} options={opts?.locations || []} testid="vr-location" placeholder="Pick or type a location" /></label>
      <label className="text-[14px] font-semibold">{REQ("Incident Type")}<select className={inp} value={f.incident_type} onChange={set("incident_type")} data-testid="vr-type"><option value="">Choose</option>{(opts?.types || []).map((t) => <option key={t}>{t}</option>)}</select></label>
      {reportable && <label className="sm:col-span-2 text-[14px] font-semibold">{REQ("Extra Details For Reportable Incidents")}<input className={inp} value={f.mandatory_details} onChange={set("mandatory_details")} placeholder="Description of people involved, injuries, refusal reason" data-testid="vr-mandatory" /></label>}
      <label className="sm:col-span-2 text-[14px] font-semibold">{REQ("What Happened")}<textarea rows={3} className={`${inp} h-auto py-2`} value={f.details} onChange={set("details")} data-testid="vr-details" /></label>
      <label className="text-[14px] font-semibold">{REQ("Actions Or Outcome")}<input className={inp} value={f.actions} onChange={set("actions")} data-testid="vr-actions" /></label>
      <label className="text-[14px] font-semibold">Witness<Combo id="vr-wit" value={f.witnesses} onChange={(v) => setF({ ...f, witnesses: v })} options={opts?.witnesses || []} testid="vr-witness" placeholder="Pick staff or type a name" /></label>
      <label className="text-[14px] font-semibold">Persons Of Interest<input className={inp} value={f.persons_of_interest} onChange={set("persons_of_interest")} data-testid="vr-poi" /></label>
      <div className="flex gap-4 items-end"><label className="flex gap-2 items-center"><input type="checkbox" checked={f.police_notified} onChange={set("police_notified")} />Police Notified</label><label className="flex gap-2 items-center"><input type="checkbox" checked={f.police_attended} onChange={set("police_attended")} />Police Attended</label></div>
      {f.state === "QLD" && <div className="sm:col-span-2"><p className="text-[14px] font-semibold">Staff Involved (Each Must Sign)</p><div className="flex flex-wrap gap-2 mt-1">{people.map((u) => (
        <button key={u.user_id} type="button" onClick={() => setF({ ...f, staff_involved: f.staff_involved.includes(u.user_id) ? f.staff_involved.filter((x) => x !== u.user_id) : [...f.staff_involved, u.user_id] })} className={`h-9 px-3 rounded-full border text-[14px] ${f.staff_involved.includes(u.user_id) ? "bg-brand text-white border-brand" : "border-border-strong"}`} data-testid={`vr-staff-${u.user_id}`}>{u.name || u.email}</button>))}</div></div>}
      {recorded && <label className="sm:col-span-2 text-[14px] font-semibold">Reason For The Change<input className={inp} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="vr-reason" /></label>}
      <div className="sm:col-span-2 flex flex-wrap gap-2"><button type="button" className="h-11 px-5 rounded-md bg-brand text-white font-semibold" onClick={() => send(false)} data-testid="vr-save">{recorded ? "Save Changes" : "Record Entry"}</button>
        {!recorded && <button type="button" className="h-11 px-4 rounded-md border border-border-strong font-semibold" onClick={() => send(true)} data-testid="vr-save-draft">Save As Draft</button>}
        <button type="button" className="h-11 px-4 rounded-md border border-border-strong font-semibold" onClick={onDone}>Cancel</button></div>
      <p className="sm:col-span-2 text-[12px] text-ink-secondary"><span className="text-danger">*</span> Required to record. Drafts can be saved with anything missing.</p>
    </section>
  );
}

function Stats({ s }) {
  const tile = (l, v, tone, id) => <div className={`rounded-lg p-4 border ${tone}`} data-testid={`vr-kpi-${id}`}><p className="text-[13px] font-semibold uppercase tracking-wide opacity-80">{l}</p><p className="font-display text-[32px] font-bold leading-none mt-1">{v}</p></div>;
  const chart = (title, data, id) => (
    <div className="bg-surface border border-border-subtle rounded-lg p-4" data-testid={`vr-chart-${id}`}><p className="font-semibold mb-2">{title}</p>
      <div className="h-44 min-w-0"><ResponsiveContainer width="100%" height="100%" minWidth={200}><BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} /><YAxis allowDecimals={false} width={28} /><Tooltip /><Bar dataKey="count" fill="#4338CA" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></div>);
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">{tile("Entries", s.total, "bg-brand text-white border-brand", "total")}{tile("Incomplete", s.incomplete, "bg-[#fef7e0] text-[#8a3a06] border-[#fbbf24]", "incomplete")}{tile("Entered Late", s.late, "bg-surface border-border-subtle", "late")}{tile("Police Attended", s.police, "bg-surface border-border-subtle", "police")}{tile("My Drafts", s.my_drafts, "bg-surface border-border-subtle", "drafts")}</div>
      <div className="grid lg:grid-cols-3 gap-3">{chart("By Type", s.by_type, "type")}{chart("Last 6 Months", s.by_month, "month")}{chart("By Day Of Week", s.by_day, "day")}</div>
    </>
  );
}

export default function VenueRegister() {
  useIdleLogout();
  const { user } = useAuth();
  const { caps } = useCapabilities() || {};
  const isEditor = ["owner", "administrator", "safety_manager", "site_manager"].includes(caps?.policy_group);
  const [d, setD] = useState(null);
  const [s, setS] = useState(null);
  const [opts, setOpts] = useState(null);
  const [people, setPeople] = useState([]);
  const [form, setForm] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [flt, setFlt] = useState({ start: "", end: "", type: "", flagged: "" });
  const [add, setAdd] = useState({});
  const load = useCallback(() => {
    api.get("/venue-register", { params: Object.fromEntries(Object.entries(flt).filter(([, v]) => v)) }).then((r) => setD(r.data)).catch(() => setD(false));
    api.get("/venue-register/stats").then((r) => setS(r.data)).catch(() => {});
  }, [flt]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get("/venue-register/options").then((r) => setOpts(r.data)).catch(() => {}); api.get("/policy/users").then((r) => setPeople(r.data.users)).catch(() => {}); }, []);
  const addition = async (id) => { try { await api.post(`/venue-register/${id}/addition`, { text: add[id] }); setAdd({ ...add, [id]: "" }); load(); } catch (e) { err(e); } };
  const sign = async (id) => { try { await api.post(`/venue-register/${id}/sign`); toast.success("Signed as correct"); load(); } catch (e) { err(e); } };
  const exp = async (fmt) => { try { const r = await api.get("/venue-register/export", { params: { fmt }, responseType: "blob" }); const a = document.createElement("a"); a.href = URL.createObjectURL(r.data); a.download = `incident-register.${fmt}`; a.click(); } catch (e) { err(e); } };
  const done = () => { setForm(null); load(); };
  if (d === false) return <p>You do not have access to the incident register.</p>;
  return (
    <div className="space-y-5" data-testid="venue-register-page">
      <div className="flex flex-wrap items-start gap-2"><div className="flex-1 min-w-[260px]"><h1 className="font-display text-[30px] sm:text-[34px] font-bold flex items-center gap-2"><Notebook weight="duotone" />Incident Register</h1>
        <p className="text-ink-secondary max-w-3xl">Every change keeps the earlier version. You are signed out after 10 minutes without activity on this screen.</p></div>
        <button type="button" className="h-11 px-4 rounded-md bg-brand text-white font-semibold" onClick={() => setForm({})} data-testid="vr-new-btn">New Entry</button>
        <button type="button" className="h-11 px-3 rounded-md border border-border-strong font-semibold inline-flex items-center gap-1" onClick={() => exp("csv")} data-testid="vr-export-csv"><DownloadSimple />CSV</button>
        <button type="button" className="h-11 px-3 rounded-md border border-border-strong font-semibold inline-flex items-center gap-1" onClick={() => exp("xlsx")} data-testid="vr-export-xlsx"><DownloadSimple />Excel</button></div>
      {form && <EntryForm entry={form.entry_id ? form : null} opts={opts} people={people} onDone={done} />}
      {s && <Stats s={s} />}
      <div className="flex flex-wrap gap-2 items-end bg-surface border border-border-subtle rounded-lg p-3">
        <label className="text-[13px] font-semibold">From<input type="date" className={inp} value={flt.start} onChange={(e) => setFlt({ ...flt, start: e.target.value })} /></label>
        <label className="text-[13px] font-semibold">To<input type="date" className={inp} value={flt.end} onChange={(e) => setFlt({ ...flt, end: e.target.value })} /></label>
        <label className="text-[13px] font-semibold">Type<select className={inp} value={flt.type} onChange={(e) => setFlt({ ...flt, type: e.target.value })}><option value="">Any</option>{(d?.types || []).map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="flex gap-2 items-center h-11"><input type="checkbox" checked={flt.flagged === "1"} onChange={(e) => setFlt({ ...flt, flagged: e.target.checked ? "1" : "" })} data-testid="vr-flagged" />Flagged Only</label></div>
      {!d ? <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" /> : d.entries.length === 0 ? <p className="text-ink-secondary">No entries yet. Use New Entry to record one.</p> : (
        <ul className="space-y-2" data-testid="vr-list">{d.entries.map((e) => {
          const tone = e.status === "draft" ? "border-l-ink-secondary" : e.status === "incomplete" ? "border-l-[#fbbf24]" : "border-l-brand";
          const open = openId === e.entry_id;
          return (
            <li key={e.entry_id} className={`bg-surface border border-border-subtle border-l-4 ${tone} rounded-lg`} data-testid={`vr-entry-${e.entry_id}`}>
              <button type="button" className="w-full text-left p-4 flex flex-wrap items-center gap-x-3 gap-y-1" onClick={() => setOpenId(open ? null : e.entry_id)} data-testid={`vr-toggle-${e.entry_id}`}>
                <span className="font-mono font-semibold w-24">{e.number || "Draft"}</span>
                <span className="font-semibold flex-1 min-w-[160px]">{e.incident_type || "Untitled"}{e.location ? ` · ${e.location}` : ""}</span>
                <span className="text-[14px] text-ink-secondary">{e.incident_at ? new Date(e.incident_at).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "No date"}</span>
                <span className={`text-[12px] font-semibold px-2 py-0.5 rounded ${e.status === "complete" ? "bg-brand-50 text-brand-800" : e.status === "draft" ? "bg-surface-sunken" : "bg-[#fef7e0] text-[#8a3a06]"}`} data-testid={`vr-status-${e.entry_id}`}>{e.status === "complete" ? "Complete" : e.status === "draft" ? "Draft" : "Incomplete"}</span>
              </button>
              {open && <div className="px-4 pb-4 space-y-3 border-t border-border-subtle pt-3">
                {e.flags.length > 0 && <div className="flex flex-wrap gap-1">{e.flags.map((x) => <span key={x} className="text-[12px] px-2 py-0.5 rounded bg-[#fef7e0] text-[#8a3a06] font-semibold" data-testid={`vr-flag-${x}-${e.entry_id}`}>{FLAG[x] || x}</span>)}</div>}
                <dl className="grid sm:grid-cols-3 gap-3 text-[14px]">{[["What Happened", e.details], ["Actions Or Outcome", e.actions], ["Reportable Details", e.mandatory_details], ["Witness", e.witnesses], ["Persons Of Interest", e.persons_of_interest], ["Police", `${e.police_notified ? "Notified" : "Not notified"}, ${e.police_attended ? "attended" : "did not attend"}`], ["Recorded By", `${e.created_by_name}, ${new Date(e.created_at).toLocaleString("en-AU")}`], ["Register", e.state]].map(([k, v]) => <div key={k}><dt className="text-ink-secondary text-[12px] font-semibold uppercase">{k}</dt><dd>{v || "Not recorded"}</dd></div>)}</dl>
                {(e.history || []).length + (e.additions || []).length > 0 && <div className="rounded-md bg-surface-sunken p-3 text-[13px] space-y-1" data-testid={`vr-history-${e.entry_id}`}><p className="font-semibold">History</p>
                  {(e.history || []).map((h) => <p key={`h${h.version}`}>Version {h.version}, {h.by_name}, {new Date(h.at).toLocaleString("en-AU")}: changed {Object.keys(h.changes).join(", ")}{h.reason ? ` (${h.reason})` : ""}</p>)}
                  {(e.additions || []).map((a) => <p key={`a${a.version}`}>Version {a.version}, {a.by_name}, {new Date(a.at).toLocaleString("en-AU")}: added "{a.text}"</p>)}</div>}
                {e.state === "QLD" && e.staff_involved.length > 0 && <p className="text-[13px]">Signed {e.signatures.length} of {e.staff_involved.length}{e.staff_involved.includes(user?.user_id) && !e.signatures.some((x) => x.user_id === user?.user_id) && <button type="button" className="ml-2 underline font-semibold" onClick={() => sign(e.entry_id)} data-testid={`vr-sign-${e.entry_id}`}>Sign As Correct</button>}</p>}
                <div className="flex flex-wrap gap-2">
                  {(isEditor || (e.draft && e.created_by === user?.user_id)) && <button type="button" className="h-10 px-3 rounded-md bg-brand text-white font-semibold" onClick={() => setForm(e)} data-testid={`vr-edit-${e.entry_id}`}>{e.draft ? "Continue Draft" : "Edit"}</button>}
                  {!e.draft && <><input className={`${inp} mt-0 flex-1 min-w-[200px] h-10`} placeholder="Add a note to this entry" value={add[e.entry_id] || ""} onChange={(x) => setAdd({ ...add, [e.entry_id]: x.target.value })} data-testid={`vr-add-${e.entry_id}`} />
                    <button type="button" className="h-10 px-3 rounded-md border border-border-strong font-semibold" disabled={!(add[e.entry_id] || "").trim()} onClick={() => addition(e.entry_id)} data-testid={`vr-add-save-${e.entry_id}`}>Add Note</button></>}
                </div>
              </div>}
            </li>);
        })}</ul>)}
    </div>
  );
}

function RulePacks() {
  const [p, setP] = useState(null);
  useEffect(() => { api.get("/rule-packs").then((r) => setP(r.data.packs)).catch(() => {}); }, []);
  const flip = async (k, v) => { try { const r = await api.put("/rule-packs", { [k]: v }); setP(r.data.packs); toast.success(v ? "Rule pack switched on" : "Rule pack switched off"); } catch (e) { err(e); } };
  if (!p) return null;
  return <div className="bg-surface border border-border-subtle rounded-lg p-4 space-y-2" data-testid="rule-packs">{p.map((x) => (
    <label key={x.key} className="flex items-start gap-3 min-h-[44px]"><input type="checkbox" className="mt-1 w-5 h-5" checked={x.enabled} onChange={(e) => flip(x.key, e.target.checked)} data-testid={`rule-pack-${x.key}`} /><span><b>{x.label}</b><span className="block text-[13px] text-ink-secondary">{x.note}</span></span></label>))}</div>;
}

export function RegulatoryRules() {
  const [d, setD] = useState(null);
  useEffect(() => { api.get("/rulesets").then((r) => setD(r.data)).catch(() => setD(false)); }, []);
  if (!d) return d === false ? <p>Could not load the rules.</p> : <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  return (
    <div className="space-y-3" data-testid="rulesets-page">
      <h1 className="font-display text-[32px] font-bold">Regulatory Rules</h1>
      <p className="text-ink-secondary max-w-3xl">The rules SafeBase applies to clocks, registers and reminders. Only verified rules are active. Rules marked Secondary or Unconfirmed are shown for information and are not applied. Changes need two people.</p>
      <RulePacks />
      <p className="font-semibold">{d.active} of {d.rules.length} active</p>
      <div className="overflow-x-auto"><table className="w-full text-[14px] border border-border-subtle bg-surface"><thead><tr className="bg-surface-sunken text-left">{["Rule", "Jurisdiction", "What It Does", "Source", "Effective", "Status"].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{d.rules.map((r) => <tr key={r.rule_id} className="border-t border-border-subtle" data-testid={`rule-${r.rule_key}`}><td className="p-2 font-mono">{r.rule_key}</td><td className="p-2">{r.jurisdiction}</td><td className="p-2">{r.rule}</td><td className="p-2">{r.source_name}</td><td className="p-2">{r.effective}</td>
          <td className="p-2"><span className={`font-semibold ${r.active ? "text-brand-800" : "text-ink-secondary"}`}>{r.active ? "Active" : "Not Applied"}</span> <span className="text-ink-secondary">({r.verification_status}, v{r.version})</span></td></tr>)}</tbody></table></div>
    </div>
  );
}
