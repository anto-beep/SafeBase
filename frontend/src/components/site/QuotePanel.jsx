import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { SEGMENTS, money, priceFor, recommendTier } from "@/lib/pricing";
import { TIER_COPY } from "@/data/pricing.copy";

const KEY = "sb_quote_answers";
const Q = [
  { k: "segment", q: "Which best describes your business?", type: "choice", opts: Object.entries(SEGMENTS).map(([v, s]) => [v, s.label]) },
  { k: "qty", q: (a) => `How many ${SEGMENTS[a.segment || "trades"].units}?`, type: "number" },
  { k: "sites", q: "How many sites, and which states are they in?", type: "sites" },
  { k: "subs", q: "Do you use subcontractors or external providers? Roughly how many businesses?", type: "number", optional: true },
  { k: "accreditation", q: "Any accreditation or registration you hold or need?", type: "choice", opts: [["none", "None"], ["hva", "HVA or NHVAS"], ["ndis", "NDIS registration"], ["acqsc", "Aged care approval"], ["iso", "ISO 45001"], ["other", "Something else"]] },
  { k: "regulator", q: "Do you have to notify a regulator within a deadline?", type: "choice", opts: [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]] },
  { k: "owner", q: "Does anyone's job include compliance?", type: "choice", opts: [["dedicated", "Yes, a dedicated person"], ["part", "Part of someone's job"], ["no", "No one"]] },
  { k: "current", q: "What do you use now?", type: "choice", opts: [["paper", "Paper"], ["sheets", "Spreadsheets"], ["platform", "Another platform"], ["consultant", "A consultant on retainer"]] },
  { k: "trigger", q: "What made you look today?", type: "choice", opts: [["audit", "An audit"], ["incident", "An incident"], ["client", "A client requirement"], ["renewal", "A renewal"], ["planning", "Planning ahead"]] },
  { k: "modules", q: "What do you need in the first 90 days?", type: "multi", opts: [["documents", "Documents"], ["credentials", "Credentials"], ["incidents", "Incidents"], ["blocking", "Blocking uncleared workers"], ["clocks", "Regulator clocks"], ["boardpacks", "Board packs"]] },
];
const REPLACE = { paper: 0, sheets: 0, platform: 450, consultant: 1800 };
const STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"];

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };

const fresh = (segment) => ({ segment, qty: SEGMENTS[segment].tiers[1].incl + 2, sites: 1, states: [], modules: [] });

export default function QuotePanel({ segment }) {
  const [a, setA] = useState(() => { const saved = load(); return segment && saved.segment !== segment ? fresh(segment) : { ...fresh(segment || "trades"), ...saved }; });
  const [step, setStep] = useState(() => (a.done ? Q.length : 0));
  const savedRef = useRef(false);
  const navigate = useNavigate();
  const restart = (seg) => { localStorage.removeItem(KEY); savedRef.current = false; setA(fresh(seg || a.segment)); setStep(0); };
  useEffect(() => { if (segment && segment !== a.segment) restart(segment); }, [segment]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(a)); }, [a]);
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }));
  const cur = Q[step];
  useEffect(() => {
    if (step < Q.length || savedRef.current) return;
    savedRef.current = true;
    const fp = JSON.stringify({ ...a, done: undefined });
    if (localStorage.getItem(`${KEY}:saved`) === fp) return;
    localStorage.setItem(`${KEY}:saved`, fp);
    const needs = { blocking: a.modules.includes("blocking") || a.regulator === "yes", regulatorClocks: a.modules.includes("clocks"), boardPacks: a.modules.includes("boardpacks") };
    const tier = recommendTier(a.segment, a.qty, a.sites, needs);
    const p = tier === "network" ? null : priceFor(a.segment, tier, a.qty, a.sites);
    api.post("/pricing/quotes", { answers: a, tier, monthly: p?.monthly }).catch(() => {});
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  if (step >= Q.length) {
    const needs = { blocking: a.modules.includes("blocking") || a.regulator === "yes", regulatorClocks: a.modules.includes("clocks"), boardPacks: a.modules.includes("boardpacks") };
    const tier = recommendTier(a.segment, a.qty, a.sites, needs);
    const seg = SEGMENTS[a.segment];
    const p = tier === "network" ? null : priceFor(a.segment, tier, a.qty, a.sites);
    return (
      <section className="bg-surface border border-border-subtle rounded-pricing p-6" data-testid="quote-result">
        <div className="flex items-start gap-2"><h3 className="font-display font-semibold text-[20px] flex-1">Here is what SafeBase would cost you, and what you would get.</h3>
          <button type="button" onClick={() => restart()} className="h-9 px-3 rounded-md border border-border-strong text-[13px] font-semibold shrink-0" data-testid="quote-restart">Start Again</button></div>
        <p className="text-[12.5px] text-ink-muted mt-1">These numbers come from what you told us, so change an answer and the quote changes with it.</p>
        <p className="mt-4 text-[14px]">Recommended: <span className="font-semibold">{seg.tiers.find((t) => t.key === tier)?.name || "Enterprise"}</span></p>
        {p && <p className="font-mono text-[26px] mt-1" data-testid="quote-monthly">{money(p.monthly)}<span className="font-sans text-[13px] text-ink-muted"> a month</span></p>}
        {p && <p className="text-[12.5px] text-ink-muted">{p.arithmetic}. Annual {money(p.annual)}.</p>}
        <p className="mt-3 text-[13.5px] text-ink-secondary">Scope: {(a.modules.length ? a.modules : ["documents", "credentials", "incidents"]).join(", ")} for {a.qty} {seg.units} across {a.sites} {a.sites === 1 ? "site" : "sites"}{a.states.length ? ` in ${a.states.join(", ")}` : ""}.</p>
        {tier !== "network" && <p className="mt-1 text-[13px] text-ink-muted">{TIER_COPY[tier].limit}</p>}
        {REPLACE[a.current] > 0 && p && <p className="mt-3 text-[13.5px]" data-testid="quote-replacement">Against a typical {a.current === "consultant" ? "consultant retainer" : "platform"} of {money(REPLACE[a.current])} a month, that is a difference of {money(REPLACE[a.current] - p.monthly)} a month.</p>}
        <button type="button" onClick={() => api.post("/quotes", { segment: a.segment, tier: tier === "network" ? "enterprise" : tier, qty: a.qty, sites: a.sites }).then((r) => navigate(r.data.quote_id ? `/register?quote=${encodeURIComponent(r.data.quote_id)}` : `/register?segment=${a.segment}`)).catch(() => navigate(`/register?segment=${a.segment}`))} className="mt-5 w-full flex items-center justify-center h-11 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover" data-testid="quote-start-trial">Start 14 Day Free Trial</button>
        <button type="button" onClick={() => { set("done", false); savedRef.current = false; setStep(0); }} className="mt-2 w-full text-[13px] text-brand hover:underline" data-testid="quote-edit">Change my answers</button>
      </section>
    );
  }

  const text = typeof cur.q === "function" ? cur.q(a) : cur.q;
  const next = () => { if (step === Q.length - 1) set("done", true); setStep(step + 1); };
  return (
    <section className="bg-surface border border-border-subtle rounded-pricing p-6" data-testid="quote-panel" aria-live="polite">
      <div className="flex items-start gap-2"><h3 className="font-display font-semibold text-[20px] flex-1">Not sure which one</h3>
        {step > 0 && <button type="button" onClick={() => restart()} className="h-8 px-3 rounded-md border border-border-strong text-[13px] font-semibold" data-testid="quote-restart-early">Start Again</button>}</div>
      <p className="text-[13px] text-ink-secondary mt-1">Ten questions. No email until the end.</p>
      <p className="mt-4 text-[12px] text-ink-muted font-mono" data-testid="quote-progress">Question {step + 1} of 10 · about {Math.max(10, (Q.length - step) * 12)} seconds left</p>
      <p className="mt-2 font-semibold text-[15px]">{text}</p>
      <div className="mt-3 space-y-1.5">
        {cur.type === "choice" && cur.opts.map(([v, l]) => (
          <button key={v} type="button" onClick={() => { set(cur.k, v); setStep(step + 1); }} className={`w-full text-left h-10 px-3 rounded-md border text-[14px] ${a[cur.k] === v ? "border-brand bg-brand-tint" : "border-border-subtle hover:bg-surface-hover"}`} data-testid={`quote-opt-${cur.k}-${v}`}>{l}</button>
        ))}
        {cur.type === "number" && <input type="number" min="0" aria-label={text} value={a[cur.k] ?? ""} onChange={(e) => set(cur.k, Math.max(0, parseInt(e.target.value || "0", 10)))} className="w-full h-11 px-3 rounded-md border border-border-strong font-mono" data-testid={`quote-input-${cur.k}`} />}
        {cur.type === "sites" && (
          <>
            <input type="number" min="1" aria-label="Number of sites" value={a.sites} onChange={(e) => set("sites", Math.max(1, parseInt(e.target.value || "1", 10)))} className="w-full h-11 px-3 rounded-md border border-border-strong font-mono" data-testid="quote-input-sites" />
            <div className="flex flex-wrap gap-1.5 pt-1">{STATES.map((s) => (
              <button key={s} type="button" aria-pressed={a.states.includes(s)} onClick={() => set("states", a.states.includes(s) ? a.states.filter((x) => x !== s) : [...a.states, s])} className={`h-8 px-2.5 rounded-sm border text-[13px] ${a.states.includes(s) ? "border-brand bg-brand-tint" : "border-border-subtle"}`}>{s}</button>
            ))}</div>
          </>
        )}
        {cur.type === "multi" && cur.opts.map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 h-9 text-[14px]"><input type="checkbox" checked={a.modules.includes(v)} onChange={() => set("modules", a.modules.includes(v) ? a.modules.filter((x) => x !== v) : [...a.modules, v])} data-testid={`quote-mod-${v}`} />{l}</label>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-10 px-3 rounded-md border border-border-subtle text-[14px]" data-testid="quote-back">Back</button>}
        {cur.type !== "choice" && <button type="button" onClick={next} className="flex-1 h-10 rounded-md bg-brand text-ink-inverse text-[14px] font-semibold hover:bg-brand-hover" data-testid="quote-next">{step === Q.length - 1 ? "Show my quote" : "Next"}</button>}
      </div>
    </section>
  );
}
