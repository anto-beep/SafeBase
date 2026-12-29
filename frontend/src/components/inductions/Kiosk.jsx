import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { CheckCircle, HardHat, PlayCircle } from "@phosphor-icons/react";
import { SignaturePad } from "@/components/siteops/SignaturePad";

const API = process.env.REACT_APP_BACKEND_URL;
const btn = "h-14 px-6 rounded-lg bg-brand text-ink-inverse text-[17px] font-semibold disabled:opacity-50";
const out = "h-14 px-6 rounded-lg border-2 border-border-strong text-[17px] font-semibold";
const inp = "mt-1 w-full h-14 px-4 rounded-lg border-2 border-border-strong text-[17px]";
const embed = (u) => { const m = (u || "").match(/(?:youtu\.be\/|v=)([\w-]{11})/); return m ? `https://www.youtube.com/embed/${m[1]}` : null; };
const TYPES = [["visitor", "Visitor"], ["subcontractor", "Subcontractor"], ["contractor", "Contractor"], ["worker", "New Worker"], ["delivery", "Delivery Driver"]];

// Public QR / kiosk flow: no account needed. Details, steps, quiz, acknowledgements, typed name and signature.
export default function Kiosk({ program: p, code }) {
  const [who, setWho] = useState({ worker_name: "", worker_email: "", worker_phone: "", company: "", visitor_type: "visitor" });
  const [i, setI] = useState(-1);
  const [ans, setAns] = useState([]);
  const [acks, setAcks] = useState([]);
  const [name, setName] = useState("");
  const [sig, setSig] = useState("");
  const [res, setRes] = useState(null);
  const steps = p.sections.length;
  const total = steps + (p.quiz.length ? 1 : 0) + 2;
  const stage = i < 0 ? "who" : i < steps ? "read" : i === steps && p.quiz.length ? "quiz" : "sign";
  const okWho = who.worker_name.trim().split(/\s+/).length >= 2 && /@/.test(who.worker_email);
  const submit = async () => {
    try {
      const r = await axios.post(`${API}/api/tradeinduct/public/${code}/submit`, { ...who, quiz_answers: ans, acks, typed_name: name, signature: sig });
      setRes(r.data); if (!r.data.passed) setI(steps);
    } catch (e) { toast.error(e?.response?.data?.detail || "Submission failed"); }
  };
  const restart = () => { setWho({ worker_name: "", worker_email: "", worker_phone: "", company: "", visitor_type: "visitor" }); setI(-1); setAns([]); setAcks([]); setName(""); setSig(""); setRes(null); };
  if (res?.passed) return (
    <div className="min-h-screen grid place-items-center p-6 bg-background" data-testid="kiosk-done">
      <div className="max-w-lg text-center space-y-3"><CheckCircle size={64} weight="fill" className="mx-auto text-brand" />
        <h1 className="font-display text-[34px] font-bold">You Are Inducted</h1>
        <p className="text-[18px]">{res.worker_name} completed {res.program_title}{res.score != null ? ` with ${res.score}%` : ""}.</p>
        <p className="font-mono text-[14px] text-ink-secondary" data-testid="kiosk-cert">Certificate {res.certificate_id}</p>
        <p className="text-[15px] text-ink-secondary">Show this screen to the site supervisor.</p>
        <button type="button" className={out} onClick={restart} data-testid="kiosk-next-person">Next Person</button></div>
    </div>);
  return (
    <div className="min-h-screen bg-background px-4 py-6 sm:py-10" data-testid="kiosk-page">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center gap-3"><span className="w-12 h-12 rounded-xl bg-brand text-white grid place-items-center"><HardHat size={26} weight="duotone" /></span>
          <div><h1 className="font-display text-[26px] font-bold leading-tight">{p.title}</h1>{p.site && <p className="text-ink-secondary">{p.site}</p>}</div></div>
        <div className="h-2 rounded-full bg-surface-sunken"><div className="h-2 rounded-full bg-brand transition-[width]" style={{ width: `${(100 * (i + 2)) / total}%` }} /></div>
        {res && !res.passed && <div className="rounded-lg border-2 border-[#fbbf24] bg-[#fef7e0] p-4 text-[16px]" data-testid="kiosk-failed">You scored {res.score}%. You need {res.pass_mark}%. {res.attempts_left > 0 ? `Check the highlighted questions and try again (${res.attempts_left} left).` : "Please see the site supervisor."}</div>}
        <section className="bg-surface rounded-xl border border-border-subtle p-5 sm:p-7 space-y-4">
          {stage === "who" && <>
            <h2 className="font-display text-[22px] font-semibold">About You</h2>
            <div className="flex flex-wrap gap-2">{TYPES.map(([k, l]) => <button key={k} type="button" onClick={() => setWho({ ...who, visitor_type: k })} className={`h-12 px-4 rounded-full border-2 text-[16px] ${who.visitor_type === k ? "bg-brand text-white border-brand" : "border-border-strong"}`} data-testid={`kiosk-type-${k}`}>{l}</button>)}</div>
            <label className="block font-semibold">Full Name<input className={inp} value={who.worker_name} onChange={(e) => setWho({ ...who, worker_name: e.target.value })} autoComplete="name" data-testid="kiosk-name" /></label>
            <label className="block font-semibold">Email<input type="email" className={inp} value={who.worker_email} onChange={(e) => setWho({ ...who, worker_email: e.target.value })} autoComplete="email" data-testid="kiosk-email" /></label>
            <div className="grid sm:grid-cols-2 gap-3"><label className="block font-semibold">Mobile (Optional)<input className={inp} value={who.worker_phone} onChange={(e) => setWho({ ...who, worker_phone: e.target.value })} data-testid="kiosk-phone" /></label>
              <label className="block font-semibold">Company (Optional)<input className={inp} value={who.company} onChange={(e) => setWho({ ...who, company: e.target.value })} data-testid="kiosk-company" /></label></div></>}
          {stage === "read" && <div className="space-y-3" data-testid="kiosk-step"><h2 className="font-display text-[24px] font-semibold">{p.sections[i].title}</h2><p className="text-[18px] leading-8 whitespace-pre-wrap">{p.sections[i].body}</p>
            {p.sections[i].image_url && <img src={p.sections[i].image_url} alt={p.sections[i].title} className="rounded-lg max-h-96 object-contain" />}
            {p.sections[i].video_url && (embed(p.sections[i].video_url) ? <iframe title={p.sections[i].title} src={embed(p.sections[i].video_url)} className="w-full aspect-video rounded-lg" allowFullScreen /> : <a href={p.sections[i].video_url} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1 text-[17px]"><PlayCircle />Watch The Video</a>)}
            {p.sections[i].doc_url && <a href={p.sections[i].doc_url} target="_blank" rel="noreferrer" className="underline block text-[17px]">Open The Document</a>}</div>}
          {stage === "quiz" && <div className="space-y-4" data-testid="kiosk-quiz"><h2 className="font-display text-[22px] font-semibold">Quick Check</h2>{p.quiz.map((q, k) => (
            <fieldset key={k} className={`rounded-lg p-4 ${res?.wrong?.includes(k) ? "border-2 border-danger" : "border border-border-subtle"}`}><legend className="font-semibold text-[17px] px-1">{k + 1}. {q.q}</legend>
              {q.options.map((o, m) => <label key={m} className="flex items-center gap-3 min-h-[48px] text-[17px]"><input type="radio" className="w-5 h-5" name={`k${k}`} checked={ans[k] === m} onChange={() => { const a = [...ans]; a[k] = m; setAns(a); }} data-testid={`kiosk-q${k}-${m}`} />{o}</label>)}</fieldset>))}</div>}
          {stage === "sign" && <div className="space-y-4" data-testid="kiosk-sign"><h2 className="font-display text-[22px] font-semibold">Confirm And Sign</h2>
            {p.acknowledgements.map((a, k) => <label key={k} className="flex items-start gap-3 min-h-[48px] text-[17px]"><input type="checkbox" className="w-5 h-5 mt-1" checked={!!acks[k]} onChange={() => { const x = [...acks]; x[k] = !x[k]; setAcks(x); }} data-testid={`kiosk-ack-${k}`} />{a}</label>)}
            <label className="block font-semibold">Type Your Full Name<input className={inp} value={name} onChange={(e) => setName(e.target.value)} placeholder={who.worker_name} data-testid="kiosk-typed-name" /></label>
            <div><p className="font-semibold mb-1">Draw Your Signature</p><SignaturePad onChange={setSig} testid="kiosk-sig" /></div></div>}
        </section>
        <div className="flex gap-3">
          {i > -1 && <button type="button" className={out} onClick={() => setI(i - 1)} data-testid="kiosk-back">Back</button>}
          {stage !== "sign" ? <button type="button" className={`${btn} flex-1`} disabled={(stage === "who" && !okWho) || (stage === "quiz" && p.quiz.some((_, k) => ans[k] == null))} onClick={() => setI(i + 1)} data-testid="kiosk-next">Next</button>
            : <button type="button" className={`${btn} flex-1`} disabled={!sig || !name.trim() || acks.filter(Boolean).length < p.acknowledgements.length || (res && res.attempts_left <= 0)} onClick={submit} data-testid="kiosk-submit">Finish Induction</button>}
        </div>
      </div>
    </div>
  );
}
