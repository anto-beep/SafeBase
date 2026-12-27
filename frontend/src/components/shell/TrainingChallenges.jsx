import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Trophy, CheckCircle, Circle, Medal, X } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";

export default function TrainingChallenges() {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(null);
  const load = () => api.get("/training/challenges").then((r) => {
    setD(r.data);
    r.data.new_badges.forEach((b) => toast.success(`Badge earned: ${b}`, { duration: 6000 }));
  }).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
  if (!d) return null;
  return (
    <>
      <button type="button" onClick={() => { load(); setOpen(true); }} className="h-9 px-3 rounded-md bg-surface border border-border-strong text-[14px] font-semibold inline-flex items-center gap-1.5" data-testid="training-challenges-open">
        <Trophy size={15} weight="fill" aria-hidden="true" />Challenges {d.completed}/{d.total}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/40 flex justify-end" onClick={() => setOpen(false)} data-testid="training-challenges-panel">
          <aside role="dialog" aria-label="Practice challenges" className="w-full max-w-md h-full bg-surface p-6 overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center"><h2 className="font-display font-semibold text-[22px] flex-1">Practice challenges</h2>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="h-9 w-9 inline-flex items-center justify-center rounded-md hover:bg-surface-hover" data-testid="training-challenges-close"><X size={18} /></button></div>
            <p className="text-[14px] text-ink-secondary mt-1">Work through each task in the practice business. Each one ticks off when SafeBase sees you have done it.</p>
            <div className="mt-4 h-2.5 rounded-full bg-surface-sunken overflow-hidden" role="progressbar" aria-valuenow={d.completed} aria-valuemin={0} aria-valuemax={d.total} aria-label="Challenges completed">
              <div className="h-full bg-brand-700 transition-[width] duration-500" style={{ width: `${(d.completed * 100) / d.total}%` }} /></div>
            <p className="text-[13px] mt-1" data-testid="training-challenges-progress">{d.completed} of {d.total} complete</p>
            <h3 className="font-semibold mt-5">Badges</h3>
            <ul className="mt-2 grid grid-cols-3 gap-2">{d.badges.map((b) => (
              <li key={b.key} className={`rounded-xl border-2 p-3 text-center ${b.earned ? "border-warning bg-warning-tint" : "border-dashed border-border-strong"}`} data-testid={`training-badge-${b.key}`}>
                <Medal size={28} weight={b.earned ? "fill" : "regular"} className="mx-auto" aria-hidden="true" />
                <p className="text-[13px] font-semibold mt-1">{b.label}</p>
                <p className="text-[12px] text-ink-secondary">{b.earned ? "Earned" : `${b.need} task${b.need === 1 ? "" : "s"}`}</p></li>))}</ul>
            <h3 className="font-semibold mt-5">Tasks</h3>
            <ul className="mt-2 space-y-2">{d.challenges.map((c) => (
              <li key={c.key} className="rounded-lg border border-border-subtle p-3 flex gap-3" data-testid={`training-challenge-${c.key}`}>
                {c.done ? <CheckCircle size={22} weight="fill" className="text-success shrink-0" aria-hidden="true" /> : <Circle size={22} className="shrink-0" aria-hidden="true" />}
                <div className="flex-1"><p className="font-semibold">{c.title} <span className="sr-only">{c.done ? "done" : "not done"}</span>{c.done && <span className="text-[12px] font-semibold text-success ml-1">Done</span>}</p>
                  <p className="text-[13px] text-ink-secondary">{c.description}</p>
                  {!c.done && <Link to={c.link} onClick={() => setOpen(false)} className="text-[13px] font-semibold underline" data-testid={`training-challenge-go-${c.key}`}>Start this task</Link>}</div>
              </li>))}</ul>
          </aside>
        </div>, document.body
      )}
    </>
  );
}
