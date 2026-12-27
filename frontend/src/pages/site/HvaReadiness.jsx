import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle, WarningCircle, XCircle } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { Band, Container } from "@/components/site/Primitives";

const COMPONENTS = [
  ["Leadership and commitment", ["Is a named person accountable for safety across the whole transport operation?", "Is there a written safety policy signed by an executive within the last twelve months?", "Do directors record the due diligence steps they take on transport safety?", "Is there a budget or resource line for safety improvements?"]],
  ["Risk management", ["Do you hold a current register of transport hazards and their controls?", "Are incidents and near misses recorded and investigated with actions closed out?", "Is load restraint and mass checked and recorded before a vehicle leaves?", "Are pre-start and defect records kept for every vehicle in service?"]],
  ["People", ["Do you check every driver's licence class and medical before allocation?", "Is fitness to drive declared or checked at the start of each shift?", "Do drivers and schedulers hold recorded training for their role?", "Is there a way for drivers to raise fatigue or safety concerns that gets answered?"]],
  ["Assurance, monitoring and improvement", ["Do you set and review safety targets or indicators at least quarterly?", "Has anyone checked in the last year that your controls are actually being used?", "Are internal reviews or audits recorded with findings and follow-up?", "Can you show a change you made because something did not work?"]],
  ["Safety systems", ["Is your fatigue scheme recorded against each driver?", "Is maintenance scheduled and evidenced for every vehicle and trailer?", "Do scheduling and dispatch check fatigue and defects before a run is confirmed?", "Are your safety documents held in one place with version control?"]],
];
const ANS = [["yes", "Yes"], ["partly", "Partly"], ["no", "No"]];
const SCORE = { yes: 2, partly: 1, no: 0 };

function Verdict({ pct }) {
  if (pct >= 75) return <span className="inline-flex items-center gap-1.5 text-success font-semibold"><CheckCircle size={18} weight="fill" aria-hidden="true" />Present</span>;
  if (pct >= 40) return <span className="inline-flex items-center gap-1.5 text-warning font-semibold"><WarningCircle size={18} weight="fill" aria-hidden="true" />Thin</span>;
  return <span className="inline-flex items-center gap-1.5 text-danger font-semibold"><XCircle size={18} weight="fill" aria-hidden="true" />Missing</span>;
}

export default function HvaReadiness() {
  const [a, setA] = useState({});
  const [done, setDone] = useState(false);
  const total = COMPONENTS.reduce((n, [, q]) => n + q.length, 0);
  const answered = Object.keys(a).length;
  const results = COMPONENTS.map(([name, qs], ci) => {
    const pts = qs.reduce((n, _, qi) => n + (SCORE[a[`${ci}-${qi}`]] ?? 0), 0);
    return [name, Math.round((pts / (qs.length * 2)) * 100)];
  });
  return (
    <MarketingLayout>
      <section className="bg-[image:var(--gradient-wash)]" data-testid="hva-readiness-page">
        <Container className="py-16 md:py-20">
          <p className="text-[14px] font-semibold text-brand-600">Free, no account, no email</p>
          <h1 className="mt-2 font-display font-semibold text-[34px] md:text-[46px] leading-[1.06] tracking-[-0.03em] max-w-[22ch]">HVA readiness check.</h1>
          <p className="mt-5 text-[17px] text-ink-secondary max-w-[62ch]">Answer twenty questions about your operation and see where you stand against the five components of the Safety Management System Standard 2026. This is a self-assessment to show you where to look, not an audit result.</p>
        </Container>
      </section>
      <Band testid="hva-questions">
        {!done ? (
          <div className="space-y-10 max-w-[880px]">
            {COMPONENTS.map(([name, qs], ci) => (
              <fieldset key={name} className="rounded-2xl border border-border-subtle bg-surface p-6 md:p-8">
                <legend className="px-2 font-display font-semibold text-[22px]">{ci + 1}. {name}</legend>
                <ol className="mt-2 space-y-5">
                  {qs.map((q, qi) => (
                    <li key={q} className="grid md:grid-cols-[1fr_auto] gap-3 items-center">
                      <p className="text-[16px]">{q}</p>
                      <div className="inline-flex rounded-md border border-border-subtle p-1" role="radiogroup" aria-label={q}>
                        {ANS.map(([v, l]) => (
                          <button key={v} type="button" role="radio" aria-checked={a[`${ci}-${qi}`] === v} onClick={() => setA({ ...a, [`${ci}-${qi}`]: v })}
                            className={`h-10 px-4 rounded-sm text-[15px] font-medium transition-colors duration-150 ${a[`${ci}-${qi}`] === v ? "bg-brand text-ink-inverse" : "text-ink-secondary hover:bg-brand-50"}`} data-testid={`hva-q-${ci}-${qi}-${v}`}>{l}</button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ol>
              </fieldset>
            ))}
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" disabled={answered < total} onClick={() => setDone(true)} className="h-12 px-6 rounded-md bg-brand text-ink-inverse text-[16px] font-semibold disabled:opacity-50 hover:bg-brand-hover" data-testid="hva-see-results">See where I stand</button>
              <p className="text-[15px] text-ink-secondary" data-testid="hva-progress">{answered} of {total} answered</p>
            </div>
          </div>
        ) : (
          <div className="max-w-[880px]" data-testid="hva-results">
            <h2 className="font-display font-semibold text-[28px]">Where you stand</h2>
            <ul className="mt-6 space-y-4">
              {results.map(([name, pct]) => (
                <li key={name} className="rounded-xl border border-border-subtle bg-surface p-5" data-testid={`hva-result-${name.split(" ")[0].toLowerCase()}`}>
                  <div className="flex items-center justify-between gap-4"><p className="font-semibold text-[17px]">{name}</p><Verdict pct={pct} /></div>
                  <div className="mt-3 h-3 rounded-full bg-surface-sunken overflow-hidden"><div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-[15px] text-ink-secondary">Auditors assess each element as Present, Suitable, Operating and Effective. A document alone answers the first of those four. SafeBase loads the safety management system structured to the standard, attaches your evidence and names the gaps.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/register?industry=transport" className="inline-flex items-center gap-2 h-12 px-6 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover" data-testid="hva-start-trial">Load this into SafeBase <ArrowRight size={16} aria-hidden="true" /></Link>
              <button type="button" onClick={() => { setA({}); setDone(false); }} className="h-12 px-6 rounded-md border border-border-strong font-semibold" data-testid="hva-restart">Start again</button>
            </div>
            <p className="mt-6 text-[14px] text-ink-muted">Structure checked against the NHVR's published Safety Management System Standard 2026 material on 7 December 2026.</p>
          </div>
        )}
      </Band>
    </MarketingLayout>
  );
}
