import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Notebook, DownloadSimple } from "@phosphor-icons/react";
import api from "@/lib/api";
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

function NewEntry({ types, people, onSaved }) {
  const [f, setF] = useState({ state: "NSW", incident_at: "", location: "", incident_type: "", mandatory_details: "", details: "", actions: "", witnesses: "", persons_of_interest: "", police_notified: false, police_attended: false, staff_involved: [] });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const save = async () => { try { await api.post("/venue-register", f); toast.success("Entry recorded"); onSaved(); } catch (e) { err(e); } };
  return (
    <section className="bg-surface border border-border-subtle rounded-lg p-5 grid sm:grid-cols-2 gap-3" data-testid="vr-new">
      <label className="text-[14px] font-semibold">Register<select className={inp} value={f.state} onChange={set("state")} data-testid="vr-state"><option value="NSW">NSW Incident Register</option><option value="QLD">Queensland Incident Register</option></select></label>
      <label className="text-[14px] font-semibold">Incident Date And Time (Required)<input type="datetime-local" className={inp} value={f.incident_at} onChange={set("incident_at")} data-testid="vr-at" /></label>
      <label className="text-[14px] font-semibold">Location<input className={inp} value={f.location} onChange={set("location")} data-testid="vr-location" /></label>
      <label className="text-[14px] font-semibold">Incident Type (Required)<select className={inp} value={f.incident_type} onChange={set("incident_type")} data-testid="vr-type"><option value="">Choose</option>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="sm:col-span-2 text-[14px] font-semibold">Extra Details For Reportable Types<input className={inp} value={f.mandatory_details} onChange={set("mandatory_details")} data-testid="vr-mandatory" /></label>
      <label className="sm:col-span-2 text-[14px] font-semibold">What Happened (Required)<textarea rows={3} className={`${inp} h-auto py-2`} value={f.details} onChange={set("details")} data-testid="vr-details" /></label>
      <label className="text-[14px] font-semibold">Actions Or Outcome<input className={inp} value={f.actions} onChange={set("actions")} /></label>
      <label className="text-[14px] font-semibold">Witnesses<input className={inp} value={f.witnesses} onChange={set("witnesses")} /></label>
      <label className="text-[14px] font-semibold">Persons Of Interest<input className={inp} value={f.persons_of_interest} onChange={set("persons_of_interest")} data-testid="vr-poi" /></label>
      <div className="flex gap-4 items-end"><label className="flex gap-2 items-center"><input type="checkbox" checked={f.police_notified} onChange={set("police_notified")} />Police Notified</label><label className="flex gap-2 items-center"><input type="checkbox" checked={f.police_attended} onChange={set("police_attended")} />Police Attended</label></div>
      {f.state === "QLD" && <div className="sm:col-span-2"><p className="text-[14px] font-semibold">Staff Involved (Each Must Sign)</p><div className="flex flex-wrap gap-2 mt-1">{people.map((u) => (
        <button key={u.user_id} type="button" onClick={() => setF({ ...f, staff_involved: f.staff_involved.includes(u.user_id) ? f.staff_involved.filter((x) => x !== u.user_id) : [...f.staff_involved, u.user_id] })} className={`h-9 px-3 rounded-full border text-[14px] ${f.staff_involved.includes(u.user_id) ? "bg-brand text-white border-brand" : "border-border-strong"}`} data-testid={`vr-staff-${u.user_id}`}>{u.name || u.email}</button>))}</div></div>}
      <div className="sm:col-span-2"><button type="button" className="h-11 px-5 rounded-md bg-brand text-white font-semibold" onClick={save} data-testid="vr-save">Record Entry</button></div>
    </section>
  );
}

export default function VenueRegister() {
  useIdleLogout();
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [people, setPeople] = useState([]);
  const [adding, setAdding] = useState(false);
  const [flt, setFlt] = useState({ start: "", end: "", type: "", flagged: "" });
  const [add, setAdd] = useState({});
  const load = useCallback(() => api.get("/venue-register", { params: Object.fromEntries(Object.entries(flt).filter(([, v]) => v)) }).then((r) => setD(r.data)).catch(() => setD(false)), [flt]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get("/policy/users").then((r) => setPeople(r.data.users)).catch(() => {}); }, []);
  const addition = async (id) => { try { await api.post(`/venue-register/${id}/addition`, { text: add[id] }); setAdd({ ...add, [id]: "" }); load(); } catch (e) { err(e); } };
  const sign = async (id) => { try { await api.post(`/venue-register/${id}/sign`); toast.success("Signed as correct"); load(); } catch (e) { err(e); } };
  const exp = async (fmt) => { try { const r = await api.get("/venue-register/export", { params: { fmt }, responseType: "blob" }); const a = document.createElement("a"); a.href = URL.createObjectURL(r.data); a.download = `incident-register.${fmt}`; a.click(); } catch (e) { err(e); } };
  if (d === false) return <p>You do not have access to the incident register.</p>;
  return (
    <div className="space-y-4" data-testid="venue-register-page">
      <div className="flex flex-wrap items-start gap-3"><div className="flex-1"><h1 className="font-display text-[32px] font-bold flex items-center gap-2"><Notebook weight="duotone" />Incident Register</h1>
        <p className="text-ink-secondary max-w-3xl">Entries cannot be edited or deleted. Add an addition and every version stays viewable. You are signed out after 10 minutes without activity.</p></div>
        <button type="button" className="h-11 px-4 rounded-md bg-brand text-white font-semibold" onClick={() => setAdding(!adding)} data-testid="vr-new-btn">{adding ? "Close" : "New Entry"}</button>
        <button type="button" className="h-11 px-3 rounded-md border border-border-strong font-semibold inline-flex items-center gap-1" onClick={() => exp("csv")} data-testid="vr-export-csv"><DownloadSimple />CSV</button>
        <button type="button" className="h-11 px-3 rounded-md border border-border-strong font-semibold inline-flex items-center gap-1" onClick={() => exp("xlsx")} data-testid="vr-export-xlsx"><DownloadSimple />Excel</button></div>
      {adding && d && <NewEntry types={d.types} people={people} onSaved={() => { setAdding(false); load(); }} />}
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-[13px] font-semibold">From<input type="date" className={inp} value={flt.start} onChange={(e) => setFlt({ ...flt, start: e.target.value })} /></label>
        <label className="text-[13px] font-semibold">To<input type="date" className={inp} value={flt.end} onChange={(e) => setFlt({ ...flt, end: e.target.value })} /></label>
        <label className="text-[13px] font-semibold">Type<select className={inp} value={flt.type} onChange={(e) => setFlt({ ...flt, type: e.target.value })}><option value="">Any</option>{(d?.types || []).map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="flex gap-2 items-center h-11"><input type="checkbox" checked={flt.flagged === "1"} onChange={(e) => setFlt({ ...flt, flagged: e.target.checked ? "1" : "" })} data-testid="vr-flagged" />Flagged Only</label></div>
      {!d ? <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" /> : d.entries.length === 0 ? <p className="text-ink-secondary">No entries.</p> : d.entries.map((e) => (
        <article key={e.entry_id} className="bg-surface border border-border-subtle rounded-lg p-4 space-y-2" data-testid={`vr-entry-${e.entry_id}`}>
          <div className="flex flex-wrap gap-2 items-center"><span className="font-mono font-semibold">{e.number}</span><span className="font-semibold">{e.incident_type}</span><span className="text-ink-secondary text-[14px]">{new Date(e.incident_at).toLocaleString("en-AU")} · {e.state} · recorded by {e.created_by_name} {new Date(e.created_at).toLocaleString("en-AU")}</span>
            <span className={`ml-auto text-[13px] font-semibold ${e.status === "complete" ? "text-brand-800" : "text-[#8a3a06]"}`} data-testid={`vr-status-${e.entry_id}`}>{e.status === "complete" ? "Complete" : "Incomplete"}</span></div>
          {e.flags.length > 0 && <div className="flex flex-wrap gap-1">{e.flags.map((f) => <span key={f} className="text-[12px] px-2 py-0.5 rounded bg-[#fef7e0] text-[#8a3a06] font-semibold" data-testid={`vr-flag-${f}-${e.entry_id}`}>{FLAG[f] || f}</span>)}</div>}
          <p className="text-[15px]">{e.details}</p>
          {e.additions.map((a) => <p key={a.version} className="text-[14px] border-l-4 border-brand-100 pl-3">Version {a.version}, {a.by_name}, {new Date(a.at).toLocaleString("en-AU")}: {a.text}</p>)}
          {e.state === "QLD" && e.staff_involved.length > 0 && <p className="text-[13px]">Signed {e.signatures.length} of {e.staff_involved.length}{e.staff_involved.includes(user?.user_id) && !e.signatures.some((s) => s.user_id === user?.user_id) && <button type="button" className="ml-2 underline font-semibold" onClick={() => sign(e.entry_id)} data-testid={`vr-sign-${e.entry_id}`}>Sign As Correct</button>}</p>}
          <div className="flex gap-2"><input className={`${inp} mt-0 flex-1`} placeholder="Add an addition (the original stays unchanged)" value={add[e.entry_id] || ""} onChange={(x) => setAdd({ ...add, [e.entry_id]: x.target.value })} data-testid={`vr-add-${e.entry_id}`} />
            <button type="button" className="h-11 px-3 rounded-md border border-border-strong font-semibold" disabled={!(add[e.entry_id] || "").trim()} onClick={() => addition(e.entry_id)} data-testid={`vr-add-save-${e.entry_id}`}>Add</button></div>
        </article>))}
    </div>
  );
}

export function RegulatoryRules() {
  const [d, setD] = useState(null);
  useEffect(() => { api.get("/rulesets").then((r) => setD(r.data)).catch(() => setD(false)); }, []);
  if (!d) return d === false ? <p>Could not load the rules.</p> : <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  return (
    <div className="space-y-3" data-testid="rulesets-page">
      <h1 className="font-display text-[32px] font-bold">Regulatory Rules</h1>
      <p className="text-ink-secondary max-w-3xl">The rules SafeBase applies to clocks, registers and reminders. Only verified rules are active. Rules marked Secondary or Unconfirmed are shown for information and are not applied. Changes need two people.</p>
      <p className="font-semibold">{d.active} of {d.rules.length} active</p>
      <div className="overflow-x-auto"><table className="w-full text-[14px] border border-border-subtle bg-surface"><thead><tr className="bg-surface-sunken text-left">{["Rule", "Jurisdiction", "What It Does", "Source", "Effective", "Status"].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{d.rules.map((r) => <tr key={r.rule_id} className="border-t border-border-subtle" data-testid={`rule-${r.rule_key}`}><td className="p-2 font-mono">{r.rule_key}</td><td className="p-2">{r.jurisdiction}</td><td className="p-2">{r.rule}</td><td className="p-2">{r.source_name}</td><td className="p-2">{r.effective}</td>
          <td className="p-2"><span className={`font-semibold ${r.active ? "text-brand-800" : "text-ink-secondary"}`}>{r.active ? "Active" : "Not Applied"}</span> <span className="text-ink-secondary">({r.verification_status}, v{r.version})</span></td></tr>)}</tbody></table></div>
    </div>
  );
}
