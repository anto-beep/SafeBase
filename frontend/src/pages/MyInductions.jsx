import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Certificate, CheckCircle, PlayCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { SignaturePad } from "@/components/siteops/SignaturePad";

const card = "bg-surface border border-border-subtle rounded-lg p-5 sm:p-6";
const btn = "h-12 px-5 rounded-md bg-brand text-ink-inverse font-semibold disabled:opacity-50";
const out = "h-12 px-5 rounded-md border border-border-strong font-semibold";
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const embed = (u) => { const m = (u || "").match(/(?:youtu\.be\/|v=)([\w-]{11})/); return m ? `https://www.youtube.com/embed/${m[1]}` : null; };

function Step({ s }) {
  return (
    <div className="space-y-3" data-testid="ind-take-step">
      <h2 className="font-display text-[24px] font-semibold">{s.title}</h2>
      <p className="text-[17px] leading-7 whitespace-pre-wrap">{s.body}</p>
      {s.image_url && <img src={s.image_url} alt={s.title} className="rounded-md max-h-80 object-contain" />}
      {s.video_url && (embed(s.video_url) ? <iframe title={s.title} src={embed(s.video_url)} className="w-full aspect-video rounded-md" allowFullScreen /> : <a href={s.video_url} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1"><PlayCircle />Watch The Video</a>)}
      {s.doc_url && <a href={s.doc_url} target="_blank" rel="noreferrer" className="underline block">Open The Document</a>}
    </div>
  );
}

export function TakeInduction() {
  const { aid } = useParams();
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [i, setI] = useState(0);
  const [ans, setAns] = useState([]);
  const [acks, setAcks] = useState([]);
  const [name, setName] = useState("");
  const [sig, setSig] = useState("");
  const [res, setRes] = useState(null);
  const load = () => api.get(`/inductions/mine/${aid}`).then((r) => setD(r.data)).catch(() => setD(false));
  useEffect(() => { load(); }, [aid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (d === false) return <p>Induction not found.</p>;
  if (!d) return <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" />;
  const p = d.program;
  const steps = p.sections.length;
  const stage = i < steps ? "read" : i === steps && p.quiz.length ? "quiz" : "sign";
  const total = steps + (p.quiz.length ? 1 : 0) + 1;
  const submit = async () => {
    try { const r = await api.post(`/inductions/mine/${aid}/submit`, { answers: ans, acks, typed_name: name, signature: sig }); setRes(r.data); if (!r.data.passed) { setI(steps); } } catch (e) { err(e); }
  };
  if (d.assignment.status === "completed" || res?.passed) return (
    <div className={card} data-testid="ind-take-done"><CheckCircle size={40} weight="fill" className="text-brand" /><h1 className="font-display text-[28px] font-bold mt-2">Induction Complete</h1>
      <p className="mt-1">{p.title}{res?.score != null ? `, scored ${res.score}%` : ""}.</p><Link to={`/dashboard/my-inductions/${aid}/certificate`} className={`${btn} inline-flex items-center gap-2 mt-4`} data-testid="ind-take-cert"><Certificate />View Certificate</Link></div>);
  return (
    <div className="max-w-3xl space-y-4" data-testid="ind-take-page">
      <p className="text-[14px] text-ink-secondary">{p.title} · Part {Math.min(i + 1, total)} of {total}</p>
      <div className="h-2 rounded-full bg-surface-sunken"><div className="h-2 rounded-full bg-brand" style={{ width: `${(100 * Math.min(i + 1, total)) / total}%` }} /></div>
      {res && !res.passed && <div className="rounded-md border-2 border-[#fbbf24] bg-[#fef7e0] p-4" data-testid="ind-take-failed">You scored {res.score}%. The pass mark is {res.pass_mark}%. {res.attempts_left > 0 ? `Check the highlighted questions and try again. ${res.attempts_left} ${res.attempts_left === 1 ? "attempt" : "attempts"} left.` : "No attempts left. Your supervisor can reset it."}</div>}
      <section className={card}>
        {stage === "read" && <Step s={p.sections[i]} />}
        {stage === "quiz" && <div className="space-y-5" data-testid="ind-take-quiz"><h2 className="font-display text-[24px] font-semibold">Check Your Understanding</h2>{p.quiz.map((q, k) => (
          <fieldset key={k} className={`rounded-md p-3 ${res?.wrong?.includes(k) ? "border-2 border-danger" : "border border-border-subtle"}`}><legend className="font-semibold text-[16px] px-1">{k + 1}. {q.q}</legend>
            {q.options.map((o, m) => <label key={m} className="flex items-center gap-3 min-h-[44px]"><input type="radio" name={`q${k}`} checked={ans[k] === m} onChange={() => { const a = [...ans]; a[k] = m; setAns(a); }} data-testid={`ind-take-q${k}-${m}`} />{o}</label>)}</fieldset>))}</div>}
        {stage === "sign" && <div className="space-y-4" data-testid="ind-take-sign"><h2 className="font-display text-[24px] font-semibold">Confirm And Sign</h2>
          {p.acknowledgements.map((a, k) => <label key={k} className="flex items-start gap-3 min-h-[44px]"><input type="checkbox" className="mt-1" checked={!!acks[k]} onChange={() => { const x = [...acks]; x[k] = !x[k]; setAcks(x); }} data-testid={`ind-take-ack-${k}`} />{a}</label>)}
          <label className="block font-semibold">Type Your Full Name ({user?.name})<input className="mt-1 w-full h-12 px-3 rounded-md border border-border-strong" value={name} onChange={(e) => setName(e.target.value)} data-testid="ind-take-name" /></label>
          <div><p className="font-semibold mb-1">Draw Your Signature</p><SignaturePad onChange={setSig} testid="ind-take-sig" /></div></div>}
      </section>
      <div className="flex gap-2">
        {i > 0 && <button type="button" className={out} onClick={() => setI(i - 1)} data-testid="ind-take-back">Back</button>}
        {stage !== "sign" ? <button type="button" className={btn} onClick={() => setI(i + 1)} disabled={stage === "quiz" && p.quiz.some((_, k) => ans[k] == null)} data-testid="ind-take-next">Next</button>
          : <button type="button" className={btn} onClick={submit} disabled={!sig || !name.trim() || acks.filter(Boolean).length < p.acknowledgements.length || (res && res.attempts_left <= 0)} data-testid="ind-take-submit">Submit Induction</button>}
      </div>
    </div>
  );
}

export function InductionCertificate() {
  const { aid } = useParams();
  const [c, setC] = useState(null);
  useEffect(() => { api.get(`/inductions/certificate/${aid}`).then((r) => setC(r.data)).catch(() => setC(false)); }, [aid]);
  if (c === false) return <p>Certificate not found.</p>;
  if (!c) return null;
  return (
    <div className="max-w-2xl">
      <div className="border-4 border-brand rounded-xl p-8 bg-surface text-center space-y-3" data-testid="ind-certificate">
        <Certificate size={48} weight="duotone" className="mx-auto text-brand" />
        <p className="uppercase tracking-widest text-[13px] text-ink-secondary">Certificate Of Induction</p>
        <h1 className="font-display text-[30px] font-bold">{c.name}</h1>
        <p className="text-[17px]">completed <b>{c.program_title}</b>{c.business ? ` for ${c.business}` : ""}</p>
        <p>Score {c.score}% · {new Date(c.completed_at).toLocaleDateString("en-AU")}{c.expires_at ? ` · Refresher due ${new Date(c.expires_at).toLocaleDateString("en-AU")}` : ""}</p>
        {c.signature && <img src={c.signature} alt="Signature" className="h-16 mx-auto" />}
        <p className="font-mono text-[12px] text-ink-secondary">{c.certificate_id}</p>
      </div>
      <button type="button" onClick={() => window.print()} className={`${out} mt-4`} data-testid="ind-cert-print">Print Or Save As PDF</button>
    </div>
  );
}

export default function MyInductions() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get("/inductions/mine").then((r) => setRows(r.data)).catch(() => setRows([])); }, []);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-4 max-w-3xl" data-testid="my-inductions-page">
      <h1 className="font-display text-[32px] font-bold">My Inductions</h1>
      {rows === null ? <div className="h-32 rounded-lg bg-surface-sunken animate-pulse" /> : rows.length === 0 ? <p className={card}>Nothing to complete right now.</p> : rows.map((r) => (
        <div key={r.assignment_id} className={`${card} flex flex-wrap items-center gap-3`} data-testid={`my-ind-${r.assignment_id}`}>
          <div className="flex-1 min-w-[200px]"><p className="font-display text-[19px] font-semibold">{r.program_title}</p>
            <p className={`text-[14px] ${r.status === "completed" ? "text-brand-800" : r.due_date < today ? "text-danger font-semibold" : "text-ink-secondary"}`}>{r.status === "completed" ? `Complete${r.expires_at ? `, refresher due ${r.expires_at}` : ""}` : `${r.due_date < today ? "Overdue, was due" : "Due"} ${r.due_date}`}</p></div>
          {r.status === "completed" ? <Link to={`/dashboard/my-inductions/${r.assignment_id}/certificate`} className={`${out} inline-flex items-center`} data-testid={`my-ind-cert-${r.assignment_id}`}>Certificate</Link>
            : <Link to={`/dashboard/my-inductions/${r.assignment_id}`} className={`${btn} inline-flex items-center`} data-testid={`my-ind-start-${r.assignment_id}`}>{r.attempts_left < 3 ? "Continue" : "Start"}</Link>}
        </div>))}
    </div>
  );
}
