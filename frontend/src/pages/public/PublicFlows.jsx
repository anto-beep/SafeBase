import { useEffect, useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { Link, useParams } from "react-router-dom";
import { ShieldCheck } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, errText, inputCls } from "@/lib/usePolicy";
import { DateInput } from "@/components/DateInput";
import { PasswordRules, passwordOk } from "@/components/PasswordRules";

export function PublicShell({ title, sub, children, testid }) {
  return (
    <div className="min-h-screen bg-[image:var(--gradient-wash)] py-10 px-4" data-testid={testid}>
      <div className="max-w-xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 font-display font-semibold text-[18px] text-brand-800"><ShieldCheck size={22} weight="fill" />SafeBase</Link>
        <div className="mt-6 surface-card p-6 md:p-8">
          <h1 className="font-display font-semibold text-[26px] leading-tight">{title}</h1>
          {sub && <p className="mt-2 text-[14.5px] text-ink-secondary">{sub}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

const Err = ({ msg }) => msg ? <p className="text-[13.5px] text-danger" role="alert" data-testid="public-error">{msg}</p> : null;

export function AcceptInvite() {
  const { token } = useParams();
  const [inv, setInv] = useState(null);
  const [f, setF] = useState({ name: "", password: "" });
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => { api.get(`/public/invites/${token}`).then((r) => setInv(r.data)).catch((e) => setErr(errText(e))); }, [token]);
  const go = async (e) => { e.preventDefault(); setErr(""); if (!f.name?.trim()) return setErr("Complete the required fields: Full name"); if (!passwordOk(f.password || "")) return setErr("Choose a stronger password that meets every rule listed"); try { await api.post(`/public/invites/${token}/accept`, f); setDone(true); } catch (x) { setErr(errText(x)); } };
  if (done) return <PublicShell title="Your Account Is Ready" sub={`Sign in with ${inv.email} to complete your profile and upload your credentials.`} testid="accept-invite"><Link to="/login" className="text-brand-700 font-semibold" data-testid="accept-login">Go To Sign In</Link></PublicShell>;
  return (
    <PublicShell title={inv ? `Join ${inv.business_name}` : "Accept Invite"} sub={inv && `You are invited as ${inv.group_label}. You will be able to: ${inv.permissions.join(", ").toLowerCase()}.`} testid="accept-invite">
      <Err msg={err} />
      {inv && <form onSubmit={go} className="space-y-4">
        <Field label="Email"><input className={inputCls} value={inv.email} disabled /></Field>
        <Field label="Full name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="accept-name" /></Field>
        <Field label="Password" required><PasswordInput className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="accept-password" /><PasswordRules value={f.password || ""} testid="accept-password-rules" /></Field>
        <Button type="submit" className="w-full" data-testid="accept-submit">Create Account</Button>
      </form>}
    </PublicShell>
  );
}

function CredRows({ types, creds, setCreds }) {
  const upd = (i, k, v) => setCreds(creds.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  return (
    <div className="space-y-3">
      {creds.map((c, i) => (
        <div key={i} className="grid grid-cols-3 gap-2">
          <select className={inputCls} value={c.licence_type} onChange={(e) => upd(i, "licence_type", e.target.value)} data-testid={`cred-type-${i}`}><option value="">Credential</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
          <input className={inputCls} placeholder="Number" value={c.licence_number} onChange={(e) => upd(i, "licence_number", e.target.value)} data-testid={`cred-num-${i}`} />
          <DateInput className={inputCls} value={c.expiry_date} onChange={(e) => upd(i, "expiry_date", e.target.value)} data-testid={`cred-exp-${i}`} />
        </div>
      ))}
      <button type="button" className="text-[13.5px] font-semibold text-brand-700" onClick={() => setCreds([...creds, { licence_type: "", licence_number: "", expiry_date: "" }])} data-testid="cred-add">Add Another Credential</button>
    </div>
  );
}

export function JoinSelfRegister() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [f, setF] = useState({ first_name: "", last_name: "", phone: "", email: "", site_id: "", induction_acknowledged: false });
  const [creds, setCreds] = useState([{ licence_type: "", licence_number: "", expiry_date: "" }]);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  useEffect(() => { api.get(`/public/join/${token}`).then((r) => setInfo(r.data)).catch((e) => setErr(errText(e))); }, [token]);
  const go = async (e) => { e.preventDefault(); setErr(""); try { const r = await api.post(`/public/join/${token}`, { ...f, credentials: creds }); setDone(r.data.message); } catch (x) { setErr(errText(x)); } };
  if (done) return <PublicShell title="You Are Registered" sub={done} testid="join-page" />;
  return (
    <PublicShell title={info ? `Register With ${info.business_name}` : "Register"} sub="Takes about two minutes. A manager approves you before your first shift." testid="join-page">
      <Err msg={err} />
      {info && <form onSubmit={go} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" required><input className={inputCls} value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} data-testid="join-first" /></Field>
          <Field label="Last name" required><input className={inputCls} value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} data-testid="join-last" /></Field>
        </div>
        <Field label="Mobile" required><input className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="join-phone" /></Field>
        <Field label="Email"><input className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="join-email" /></Field>
        {info.sites.length > 0 && <Field label="Site"><select className={inputCls} value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value })} data-testid="join-site"><option value="">Choose a site</option>{info.sites.map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}</select></Field>}
        <div><p className="text-[13.5px] font-medium mb-2">Your credentials</p><CredRows types={info.credential_types} creds={creds} setCreds={setCreds} /></div>
        <div className="rounded-md bg-surface-sunken p-4 text-[13.5px]">
          <p className="font-semibold">Site Induction</p>
          <p className="mt-1 text-ink-secondary">Sign in and out every day. Wear the PPE the site requires. Report every hazard and incident to your supervisor straight away. Know the assembly point and the first aiders. Stop work if it is unsafe.</p>
          <label className="mt-3 flex items-start gap-2 font-medium"><input type="checkbox" checked={f.induction_acknowledged} onChange={(e) => setF({ ...f, induction_acknowledged: e.target.checked })} data-testid="join-induction" />I have read and understood the site induction<span className="req-tag">Required</span></label>
        </div>
        <Button type="submit" className="w-full" data-testid="join-submit">Register</Button>
      </form>}
    </PublicShell>
  );
}

export function ContractorPortal() {
  const { token } = useParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [p, setP] = useState({ name: "", phone: "", role: "" });
  const [creds, setCreds] = useState([{ licence_type: "", licence_number: "", expiry_date: "" }]);
  const [doc, setDoc] = useState({ doc_type: "Public liability", insurer: "", policy_number: "", expiry_date: "" });
  const load = () => api.get(`/public/contractor/${token}`).then((r) => setD(r.data)).catch((e) => setErr(errText(e)));
  useEffect(() => { load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const addPerson = async (e) => { e.preventDefault(); setErr(""); try { await api.post(`/public/contractor/${token}/people`, { ...p, credentials: creds }); setP({ name: "", phone: "", role: "" }); setCreds([{ licence_type: "", licence_number: "", expiry_date: "" }]); load(); } catch (x) { setErr(errText(x)); } };
  const addDoc = async (e) => { e.preventDefault(); setErr(""); try { await api.post(`/public/contractor/${token}/documents`, doc); load(); } catch (x) { setErr(errText(x)); } };
  return (
    <PublicShell title={d ? `${d.business_name} Contractor Portal` : "Contractor Portal"} sub={d && `Keep your people, licences and insurances current here. ${d.head_contractor} sees them without chasing you.`} testid="contractor-portal">
      <Err msg={err} />
      {d && <div className="space-y-8">
        <section><h2 className="font-semibold">Your People ({d.people.length})</h2>
          <ul className="mt-2 text-[13.5px] space-y-1">{d.people.map((x) => <li key={x.worker_id} data-testid={`cp-person-${x.worker_id}`}>{x.name} · {x.credentials.length} credentials</li>)}</ul>
          <form onSubmit={addPerson} className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <Field label="Name" required><input className={inputCls} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} data-testid="cp-name" /></Field>
              <Field label="Mobile" required><input className={inputCls} value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} data-testid="cp-phone" /></Field>
              <Field label="Role"><input className={inputCls} value={p.role} onChange={(e) => setP({ ...p, role: e.target.value })} data-testid="cp-role" /></Field>
            </div>
            <CredRows types={["White Card", "Electrical licence", "Plumbing licence", "High risk work licence", "First aid"]} creds={creds} setCreds={setCreds} />
            <Button type="submit" data-testid="cp-add-person">Add Person</Button>
          </form>
        </section>
        <section><h2 className="font-semibold">Insurances And Documents</h2>
          <ul className="mt-2 text-[13.5px] space-y-1">{d.documents.map((x) => <li key={x.document_id}>{x.doc_type} · {x.insurer} · expires {x.expiry_date}</li>)}</ul>
          <form onSubmit={addDoc} className="mt-4 grid grid-cols-2 gap-2">
            <Field label="Document" required><select className={inputCls} value={doc.doc_type} onChange={(e) => setDoc({ ...doc, doc_type: e.target.value })} data-testid="cp-doc-type">{["Public liability", "Workers compensation", "Professional indemnity", "Contractor licence"].map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Expiry date" required><DateInput className={inputCls} value={doc.expiry_date} onChange={(e) => setDoc({ ...doc, expiry_date: e.target.value })} data-testid="cp-doc-exp" /></Field>
            <Field label="Insurer"><input className={inputCls} value={doc.insurer} onChange={(e) => setDoc({ ...doc, insurer: e.target.value })} /></Field>
            <Field label="Policy number"><input className={inputCls} value={doc.policy_number} onChange={(e) => setDoc({ ...doc, policy_number: e.target.value })} /></Field>
            <Button type="submit" className="col-span-2" data-testid="cp-add-doc">Save Document</Button>
          </form>
        </section>
      </div>}
    </PublicShell>
  );
}

function BackToApp() {
  if (localStorage.getItem("sb_embedded") !== "1") return null;
  return <button type="button" onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign("/dashboard"))} className="mb-4 h-11 px-4 rounded-md border-2 border-border-strong font-semibold" data-testid="speakup-back">Back to SafeBase</button>;
}

export function SpeakUp() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [f, setF] = useState({ level: "anonymous", report_type: "", what_happened: "", where: "", reporter_name: "", reporter_contact: "", acknowledged_regulator_notice: false, acknowledged_reread: false });
  const [err, setErr] = useState("");
  const [code, setCode] = useState(null);
  useEffect(() => { api.get(`/public/speak-up/${token}`).then((r) => setInfo(r.data)).catch((e) => setErr(errText(e))); }, [token]);
  const go = async (e) => { e.preventDefault(); setErr(""); try { const r = await api.post(`/public/speak-up/${token}`, f); setCode(r.data); } catch (x) { setErr(errText(x)); } };
  if (code) return (
    <PublicShell title="Report Received" sub={code.message} testid="speakup-done">
      <BackToApp />
      <p className="font-mono text-[28px] tracking-widest text-center bg-surface-sunken rounded-lg py-4" data-testid="speakup-code">{code.claim_code}</p>
      <p className="mt-4 text-[13.5px] text-ink-secondary">Use it at <Link className="text-brand-700 font-semibold" to="/speak-up-thread">the follow up page</Link> to read replies and add detail.</p>
    </PublicShell>
  );
  const LEVELS = [["named", "Named", "Your name is on the report."], ["confidential", "Confidential", "Only the reviewer group sees your name."], ["anonymous", "Anonymous", "No name, no account, no device details. Nobody can trace it to you."]];
  return (
    <PublicShell title={info ? `Speak Up At ${info.business_name}` : "Speak Up"} sub="Report a hazard, an incident or a behaviour. You choose how much of yourself to share." testid="speakup-page">
      <BackToApp />
      <Err msg={err} />
      {info && <form onSubmit={go} className="space-y-4">
        <fieldset><legend className="text-[13.5px] font-medium">How do you want to report?<span className="req-tag">Required</span></legend>
          <div className="mt-2 grid gap-2">{LEVELS.map(([k, l, d]) => <label key={k} className={`flex gap-3 p-3 rounded-md border cursor-pointer ${f.level === k ? "border-brand bg-brand-50" : "border-border-subtle"}`}><input type="radio" checked={f.level === k} onChange={() => setF({ ...f, level: k })} data-testid={`speakup-level-${k}`} /><span><span className="font-semibold">{l}</span><span className="block text-[13px] text-ink-secondary">{d}</span></span></label>)}</div>
        </fieldset>
        {f.level !== "anonymous" && <div className="grid grid-cols-2 gap-3">
          <Field label="Your name" required><input className={inputCls} value={f.reporter_name} onChange={(e) => setF({ ...f, reporter_name: e.target.value })} data-testid="speakup-name" /></Field>
          <Field label="Phone or email"><input className={inputCls} value={f.reporter_contact} onChange={(e) => setF({ ...f, reporter_contact: e.target.value })} /></Field>
        </div>}
        <Field label="What is it about?" required><select className={inputCls} value={f.report_type} onChange={(e) => setF({ ...f, report_type: e.target.value })} data-testid="speakup-type"><option value="">Choose</option>{info.report_types.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="What happened?" required><textarea rows={5} className={`${inputCls} h-auto py-2`} value={f.what_happened} onChange={(e) => setF({ ...f, what_happened: e.target.value })} data-testid="speakup-what" /></Field>
        <Field label="Where?"><input className={inputCls} value={f.where} onChange={(e) => setF({ ...f, where: e.target.value })} data-testid="speakup-where" /></Field>
        <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" checked={f.acknowledged_regulator_notice} onChange={(e) => setF({ ...f, acknowledged_regulator_notice: e.target.checked })} data-testid="speakup-ack-1" />I understand this does not notify the regulator. For a death, serious injury or dangerous incident call the regulator directly.<span className="req-tag">Required</span></label>
        <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" checked={f.acknowledged_reread} onChange={(e) => setF({ ...f, acknowledged_reread: e.target.checked })} data-testid="speakup-ack-2" />I have re read my words. Details like a shift, a role or a phrase can identify me.<span className="req-tag">Required</span></label>
        <Button type="submit" className="w-full" data-testid="speakup-submit">Send Report</Button>
      </form>}
    </PublicShell>
  );
}

export function SpeakUpThread() {
  const [code, setCode] = useState("");
  const [t, setT] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const open = async (e) => { e?.preventDefault(); setErr(""); try { const r = await api.post("/public/speak-up-thread", { claim_code: code }); setT(r.data); } catch (x) { setErr(errText(x)); } };
  const reply = async () => { await api.post("/public/speak-up-thread/reply", { claim_code: code, text: msg }); setMsg(""); open(); };
  return (
    <PublicShell title="Follow Up A Report" sub="Enter the code you were shown. Nobody else has it." testid="speakup-thread">
      <Err msg={err} />
      <form onSubmit={open} className="flex gap-2"><input className={`${inputCls} font-mono`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" data-testid="thread-code" /><Button type="submit" data-testid="thread-open">Open</Button></form>
      {t && <div className="mt-6 space-y-3" data-testid="thread-view">
        <p className="text-[13.5px] text-ink-muted">{t.report_type} · received {t.received_day} · {t.status}</p>
        {t.thread.map((m, i) => <p key={i} className={`rounded-md px-3 py-2 text-[14px] ${m.from === "Reviewer" ? "bg-brand-50" : "bg-surface-sunken"}`}><span className="font-semibold">{m.from}</span> · {m.day}<br />{m.text}</p>)}
        {t.thread.length === 0 && <p className="text-[14px] text-ink-secondary">No replies yet.</p>}
        <textarea rows={3} className={`${inputCls} h-auto py-2`} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Add more detail" data-testid="thread-msg" />
        <Button onClick={reply} disabled={!msg.trim()} data-testid="thread-send">Send</Button>
      </div>}
    </PublicShell>
  );
}
