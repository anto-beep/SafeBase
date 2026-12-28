import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const msg = (e) => e?.response?.data?.detail?.message || e?.response?.data?.detail || "That did not work. Try again.";
const big = "w-full min-h-[64px] rounded-lg text-[20px] font-bold";
const inp = "w-full h-14 px-4 rounded-md border border-border-strong text-[17px]";

function Shell({ children, testid }) {
  return <main className="min-h-screen bg-surface-sunken p-4 sm:p-8 text-ink" data-testid={testid}><div className="max-w-xl mx-auto space-y-4">{children}</div></main>;
}

export function VisitPage() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [f, setF] = useState({ name: "", company: "", host: "", type: "visitor", vehicle: "", consignment: "", briefing_ack: false });
  const [visit, setVisit] = useState(() => JSON.parse(sessionStorage.getItem(`sb_visit_${token}`) || "null"));
  const [error, setError] = useState("");
  useEffect(() => { axios.get(`${API}/public/visit/${token}`).then((r) => setInfo(r.data)).catch(() => setInfo(false)); }, [token]);
  const signIn = async () => { try { const r = await axios.post(`${API}/public/visit/${token}/in`, f); setVisit(r.data); sessionStorage.setItem(`sb_visit_${token}`, JSON.stringify(r.data)); setError(""); } catch (e) { setError(msg(e)); } };
  const signOut = async () => { try { await axios.post(`${API}/public/visit/${token}/out`, { visit_id: visit.visit_id }); sessionStorage.removeItem(`sb_visit_${token}`); setVisit(null); setError("Signed out. Thank you."); } catch (e) { setError(msg(e)); } };
  if (info === null) return <Shell testid="visit-page"><p>Loading…</p></Shell>;
  if (info === false) return <Shell testid="visit-page"><p data-testid="visit-invalid">This visitor code is not active.</p></Shell>;
  return (
    <Shell testid="visit-page">
      <h1 className="font-display text-[30px] font-bold">Visitor Sign-In: {info.site_name}</h1>
      {error && <p className="font-semibold" role="status" data-testid="visit-message">{error}</p>}
      {visit ? (
        <section className="rounded-lg bg-surface p-5 border border-border-strong space-y-3" data-testid="visit-signed-in">
          <p className="text-[18px]">Signed in as <b>{visit.name}</b> at {new Date(visit.in_at).toLocaleTimeString("en-AU")}.</p>
          <button type="button" onClick={signOut} className={`${big} border-2 border-brand text-brand`} data-testid="visit-sign-out">Sign Out</button>
        </section>
      ) : (
        <section className="rounded-lg bg-surface p-5 border border-border-strong space-y-3">
          <div className="flex gap-2">{["visitor", "delivery"].map((t) => <button key={t} type="button" onClick={() => setF({ ...f, type: t })} className={`flex-1 h-12 rounded-md border font-semibold capitalize ${f.type === t ? "bg-brand text-ink-inverse" : ""}`} data-testid={`visit-type-${t}`}>{t}</button>)}</div>
          <input className={inp} placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="visit-name" />
          <input className={inp} placeholder="Company" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} data-testid="visit-company" />
          <input className={inp} placeholder="Who are you here to see" list="hosts" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} data-testid="visit-host" />
          <datalist id="hosts">{info.hosts.map((h) => <option key={h} value={h} />)}</datalist>
          {f.type === "delivery" && <><input className={inp} placeholder="Vehicle registration" value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })} data-testid="visit-vehicle" />
            <input className={inp} placeholder="Consignment or docket number" value={f.consignment} onChange={(e) => setF({ ...f, consignment: e.target.value })} data-testid="visit-consignment" /></>}
          <div className="rounded-md bg-warning-tint p-3 text-[16px]" data-testid="visit-briefing"><b>Site briefing.</b> {info.briefing}{info.rules ? ` ${info.rules}` : ""}</div>
          <label className="flex items-center gap-3 min-h-[48px] text-[16px]"><input type="checkbox" className="w-6 h-6" checked={f.briefing_ack} onChange={(e) => setF({ ...f, briefing_ack: e.target.checked })} data-testid="visit-ack" />I have read the briefing</label>
          <button type="button" onClick={signIn} disabled={!f.name || !f.briefing_ack} className={`${big} bg-brand text-ink-inverse disabled:opacity-50`} data-testid="visit-sign-in">Sign In</button>
        </section>
      )}
    </Shell>
  );
}

// A registered site device. Each person signs in with their own PIN or by scanning their own card. Never a shared code.
export function DevicePage() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [who, setWho] = useState(null);
  const [pin, setPin] = useState("");
  const [qr, setQr] = useState("");
  const [res, setRes] = useState(null);
  useEffect(() => { axios.get(`${API}/public/device/${token}`).then((r) => setInfo(r.data)).catch(() => setInfo(false)); }, [token]);
  const done = (r) => { setRes(r); setWho(null); setPin(""); setQr(""); setTimeout(() => setRes(null), 12000); };
  const viaPin = async (direction) => { try { done((await axios.post(`${API}/public/device/${token}/pin-signin`, { worker_id: who.worker_id, pin, direction })).data); } catch (e) { setRes({ error: msg(e) }); } };
  const viaScan = async () => { try { done((await axios.post(`${API}/public/device/${token}/scan`, { qr_code: qr.trim() })).data); } catch (e) { setRes({ error: msg(e) }); } };
  if (info === null) return <Shell testid="device-page"><p>Loading…</p></Shell>;
  if (info === false) return <Shell testid="device-page"><p data-testid="device-invalid">This device is not registered. Ask the site manager.</p></Shell>;
  const v = info.vocabulary || {};
  return (
    <Shell testid="device-page">
      <h1 className="font-display text-[30px] font-bold">{info.site_name}</h1>
      <p className="text-ink-secondary">{info.device_label}</p>
      {res && (res.error ? <p className="rounded-lg bg-[#fee2e2] p-4 text-[18px] font-semibold" data-testid="device-error">{res.error}</p> : (
        <section className={`rounded-lg p-5 text-[18px] ${res.result === "blocked_recorded_present" ? "bg-[#fee2e2]" : "bg-[#dcfce7]"}`} data-testid="device-result">
          <p className="font-bold text-[22px]">{res.direction === "out" ? `${res.name}, signed out` : res.result === "blocked_recorded_present" ? `${res.name}: on site, not cleared to start` : `${res.name}: ${res.result === "cleared" ? "Cleared" : "Cleared with conditions"}`}</p>
          {res.failures?.map((x) => <p key={x}>{x}</p>)}{res.conditions?.map((x) => <p key={x}>{x}</p>)}
          {res.result === "blocked_recorded_present" && <p className="mt-2">You are on the evacuation list. Call your supervisor to fix the items above.</p>}
        </section>))}
      {!who ? (
        <section className="rounded-lg bg-surface p-5 border border-border-strong">
          <p className="font-semibold text-[18px]">Tap your name</p>
          <div className="mt-3 grid grid-cols-2 gap-2">{info.people.map((p) => <button key={p.worker_id} type="button" onClick={() => setWho(p)} disabled={!p.has_pin} className="min-h-[64px] rounded-md border border-border-strong text-[17px] font-semibold disabled:opacity-40" data-testid={`device-person-${p.worker_id}`}>{p.label}{!p.has_pin ? " (no PIN)" : ""}</button>)}</div>
          <p className="mt-4 font-semibold">Or scan your card</p>
          <div className="mt-2 flex gap-2"><input className={inp} placeholder="Card code" value={qr} onChange={(e) => setQr(e.target.value)} data-testid="device-qr-input" /><button type="button" onClick={viaScan} disabled={!qr} className="h-14 px-5 rounded-md bg-brand text-ink-inverse font-semibold" data-testid="device-qr-submit">Go</button></div>
        </section>
      ) : (
        <section className="rounded-lg bg-surface p-5 border border-border-strong space-y-3">
          <p className="text-[20px] font-semibold">{who.label}, enter your PIN</p>
          <input type="password" inputMode="numeric" maxLength={6} autoFocus className={`${inp} font-mono text-center text-[28px]`} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} data-testid="device-pin" />
          <button type="button" onClick={() => viaPin("in")} disabled={pin.length < 4} className={`${big} bg-brand text-ink-inverse min-h-[80px] disabled:opacity-50`} data-testid="device-sign-in">{v.sign_in || "Sign in"}</button>
          <button type="button" onClick={() => viaPin("out")} disabled={pin.length < 4} className={`${big} border-2 border-brand text-brand`} data-testid="device-sign-out">{v.sign_out || "Sign out"}</button>
          <button type="button" onClick={() => setWho(null)} className="w-full h-12 font-semibold" data-testid="device-back">Not Me</button>
        </section>
      )}
    </Shell>
  );
}
