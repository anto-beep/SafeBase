import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash, ArrowUp, ArrowDown } from "@phosphor-icons/react";
import api from "@/lib/api";

const inp = "mt-1 w-full px-3 py-2 rounded-md border border-border-strong bg-surface text-[15px]";
const btn = "h-11 px-4 rounded-md bg-brand text-ink-inverse font-semibold disabled:opacity-50";
const out = "h-10 px-3 rounded-md border border-border-strong font-semibold text-[14px]";
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const move = (arr, i, d) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

function Steps({ v, set }) {
  const up = (i, k, x) => set(v.map((s, j) => (j === i ? { ...s, [k]: x } : s)));
  return (
    <div className="space-y-3" data-testid="ind-steps">
      {v.map((s, i) => (
        <div key={i} className="rounded-md border border-border-subtle p-3 space-y-2" data-testid={`ind-step-${i}`}>
          <div className="flex gap-2 items-center"><span className="font-mono text-[13px] text-ink-secondary">Step {i + 1}</span>
            <input className={`${inp} mt-0 flex-1`} value={s.title} onChange={(e) => up(i, "title", e.target.value)} placeholder="Step title, e.g. Site Rules And Emergency Exits" data-testid={`ind-step-title-${i}`} />
            <button type="button" onClick={() => set(move(v, i, -1))} aria-label="Move up"><ArrowUp /></button><button type="button" onClick={() => set(move(v, i, 1))} aria-label="Move down"><ArrowDown /></button>
            <button type="button" onClick={() => set(v.filter((_, j) => j !== i))} className="text-danger" aria-label="Remove step"><Trash /></button></div>
          <textarea rows={4} className={inp} value={s.body} onChange={(e) => up(i, "body", e.target.value)} placeholder="What the person needs to know" data-testid={`ind-step-body-${i}`} />
          <div className="grid sm:grid-cols-3 gap-2">
            <input className={inp} value={s.image_url} onChange={(e) => up(i, "image_url", e.target.value)} placeholder="Photo link (optional)" />
            <input className={inp} value={s.video_url} onChange={(e) => up(i, "video_url", e.target.value)} placeholder="Video link, e.g. YouTube (optional)" />
            <input className={inp} value={s.doc_url} onChange={(e) => up(i, "doc_url", e.target.value)} placeholder="Document link (optional)" />
          </div>
        </div>))}
      <button type="button" className={out} onClick={() => set([...v, { title: "", body: "", image_url: "", video_url: "", doc_url: "" }])} data-testid="ind-add-step"><Plus className="inline mr-1" />Add Step</button>
    </div>
  );
}

function Quiz({ v, set }) {
  const up = (i, patch) => set(v.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  return (
    <div className="space-y-3" data-testid="ind-quiz">
      {v.map((q, i) => (
        <div key={i} className="rounded-md border border-border-subtle p-3 space-y-2">
          <div className="flex gap-2"><input className={`${inp} mt-0 flex-1`} value={q.q} onChange={(e) => up(i, { q: e.target.value })} placeholder={`Question ${i + 1}`} data-testid={`ind-q-${i}`} />
            <button type="button" onClick={() => set(v.filter((_, j) => j !== i))} className="text-danger" aria-label="Remove question"><Trash /></button></div>
          {q.options.map((o, k) => (
            <label key={k} className="flex items-center gap-2"><input type="radio" name={`ans-${i}`} checked={q.answer === k} onChange={() => up(i, { answer: k })} aria-label="Correct answer" data-testid={`ind-q-${i}-correct-${k}`} />
              <input className={`${inp} mt-0 flex-1`} value={o} onChange={(e) => up(i, { options: q.options.map((x, m) => (m === k ? e.target.value : x)) })} placeholder={`Answer ${k + 1}`} data-testid={`ind-q-${i}-opt-${k}`} /></label>))}
          <div className="flex gap-2 text-[13px]"><button type="button" className="underline" onClick={() => up(i, { options: [...q.options, ""] })}>Add Answer</button><span className="text-ink-secondary">Tick the correct answer.</span></div>
        </div>))}
      <button type="button" className={out} onClick={() => set([...v, { q: "", options: ["", ""], answer: 0 }])} data-testid="ind-add-q"><Plus className="inline mr-1" />Add Question</button>
    </div>
  );
}

export function InductionEditor({ p, onSaved, onClose }) {
  const [f, setF] = useState({ title: p.title, sections: p.sections || [], quiz: p.quiz || [], acknowledgements: p.acknowledgements || [], pass_mark: p.pass_mark || 80,
    max_attempts: p.max_attempts || 3, refresher_months: p.refresher_months ?? 12, due_days: p.due_days || 7 });
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { const r = await api.put(`/tradeinduct/programs/${p.program_id}`, f); toast.success("Induction saved"); onSaved(r.data); } catch (e) { err(e); } finally { setBusy(false); } };
  const num = (k, lab, min, max) => <label className="text-[14px] font-semibold">{lab}<input type="number" min={min} max={max} className={inp} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} data-testid={`ind-${k}`} /></label>;
  return (
    <div className="space-y-5" data-testid="induction-editor">
      <section><h3 className="font-display text-[18px] font-semibold">1. Steps To Read</h3><p className="text-[14px] text-ink-secondary">Each step is one screen. Keep it short and add a photo or video where it helps.</p><div className="mt-2"><Steps v={f.sections} set={(x) => setF({ ...f, sections: x })} /></div></section>
      <section><h3 className="font-display text-[18px] font-semibold">2. Questions</h3><p className="text-[14px] text-ink-secondary">Check they understood. People must reach the pass mark.</p><div className="mt-2"><Quiz v={f.quiz} set={(x) => setF({ ...f, quiz: x })} /></div></section>
      <section><h3 className="font-display text-[18px] font-semibold">3. Acknowledgements</h3>
        {f.acknowledgements.map((a, i) => <div key={i} className="flex gap-2 mt-2"><input className={`${inp} mt-0 flex-1`} value={a} onChange={(e) => setF({ ...f, acknowledgements: f.acknowledgements.map((x, j) => (j === i ? e.target.value : x)) })} data-testid={`ind-ack-${i}`} /><button type="button" className="text-danger" onClick={() => setF({ ...f, acknowledgements: f.acknowledgements.filter((_, j) => j !== i) })} aria-label="Remove"><Trash /></button></div>)}
        <button type="button" className={`${out} mt-2`} onClick={() => setF({ ...f, acknowledgements: [...f.acknowledgements, "I have read and understood the site rules"] })} data-testid="ind-add-ack"><Plus className="inline mr-1" />Add Acknowledgement</button>
        <p className="text-[13px] text-ink-secondary mt-2">Everyone also types their full name and draws a signature.</p></section>
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3"><h3 className="col-span-full font-display text-[18px] font-semibold">4. Rules</h3>
        {num("pass_mark", "Pass Mark (%)", 50, 100)}{num("max_attempts", "Attempts Allowed", 1, 10)}{num("due_days", "Days To Complete", 1, 90)}{num("refresher_months", "Refresher Every (Months, 0 = Never)", 0, 60)}</section>
      <div className="flex gap-2 sticky bottom-0 bg-surface py-3"><button type="button" className={btn} onClick={save} disabled={busy} data-testid="ind-save">{busy ? "Saving…" : "Save Induction"}</button><button type="button" className={out} onClick={onClose}>Close</button></div>
    </div>
  );
}

const GROUPS = [["worker", "Workers"], ["supervisor", "Supervisors"], ["site_manager", "Site Managers"], ["safety_manager", "Safety Managers"], ["administrator", "Administrators"]];

export function AssignPanel({ p }) {
  const [people, setPeople] = useState([]);
  const [sites, setSites] = useState([]);
  const [a, setA] = useState({ user_ids: [], groups: [], site_ids: [], due_date: "" });
  useEffect(() => { api.get("/policy/users").then((r) => setPeople(r.data.users)).catch(() => {}); api.get("/sites").then((r) => setSites(r.data)).catch(() => {}); }, []);
  const tog = (k, v) => setA({ ...a, [k]: a[k].includes(v) ? a[k].filter((x) => x !== v) : [...a[k], v] });
  const chip = (k, v, l) => <button key={v} type="button" onClick={() => tog(k, v)} className={`h-9 px-3 rounded-full border text-[14px] ${a[k].includes(v) ? "bg-brand-50 border-brand text-brand-800 font-semibold" : "border-border-subtle"}`} data-testid={`ind-assign-${k}-${v}`}>{l}</button>;
  const go = async () => { try { const r = await api.post(`/tradeinduct/programs/${p.program_id}/assign`, a); toast.success(`Assigned to ${r.data.assigned} ${r.data.assigned === 1 ? "person" : "people"}. They get an in-app message and email`); setA({ user_ids: [], groups: [], site_ids: [], due_date: "" }); } catch (e) { err(e); } };
  return (
    <div className="space-y-3" data-testid="induction-assign">
      <p className="text-[14px] font-semibold">Roles</p><div className="flex flex-wrap gap-2">{GROUPS.map(([v, l]) => chip("groups", v, l))}</div>
      <p className="text-[14px] font-semibold">Sites</p><div className="flex flex-wrap gap-2">{sites.map((s) => chip("site_ids", s.site_id, s.name))}</div>
      <p className="text-[14px] font-semibold">People</p><div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">{people.map((u) => chip("user_ids", u.user_id, u.name || u.email))}</div>
      <label className="block text-[14px] font-semibold">Due Date (Optional)<input type="date" className={`${inp} max-w-[220px]`} value={a.due_date} onChange={(e) => setA({ ...a, due_date: e.target.value })} data-testid="ind-assign-due" /></label>
      <button type="button" className={btn} disabled={!a.user_ids.length && !a.groups.length && !a.site_ids.length} onClick={go} data-testid="ind-assign-go">Assign Induction</button>
    </div>
  );
}

export function ProgressPanel({ p }) {
  const [rows, setRows] = useState(null);
  const load = () => api.get(`/tradeinduct/programs/${p.program_id}/progress`).then((r) => setRows(r.data)).catch(() => setRows([]));
  useEffect(() => { load(); }, [p.program_id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows) return <div className="h-20 rounded-md bg-surface-sunken animate-pulse" />;
  const done = rows.filter((r) => r.status === "completed").length;
  return (
    <div data-testid="induction-progress">
      <p className="text-[15px]"><b>{done}</b> of {rows.length} complete · {rows.filter((r) => r.overdue).length} overdue</p>
      <ul className="mt-2 divide-y divide-border-subtle">{rows.map((r) => (
        <li key={r.assignment_id} className="py-2 flex flex-wrap gap-2 items-center text-[14px]" data-testid={`ind-progress-${r.assignment_id}`}>
          <span className="flex-1 font-semibold">{r.name || r.email}</span>
          <span className={r.status === "completed" ? "text-brand-800 font-semibold" : r.overdue ? "text-danger font-semibold" : "text-[#8a3a06]"}>{r.status === "completed" ? `Complete, ${r.score}%` : r.overdue ? `Overdue since ${r.due_date}` : `Due ${r.due_date}`}</span>
          <span className="text-ink-secondary">{r.attempt_count} {r.attempt_count === 1 ? "attempt" : "attempts"}</span>
          {r.status !== "completed" && r.attempt_count > 0 && <button type="button" className="underline" onClick={() => api.post(`/tradeinduct/assignments/${r.assignment_id}/reset`).then(() => { toast.success("Attempts reset"); load(); }).catch(err)}>Reset Attempts</button>}
        </li>))}</ul>
      {!rows.length && <p className="text-ink-secondary mt-2">Not assigned to anyone yet.</p>}
    </div>
  );
}
