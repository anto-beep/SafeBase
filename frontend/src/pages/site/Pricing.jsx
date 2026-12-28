import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle, Star } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { Band, Container } from "@/components/site/Primitives";
import QuotePanel from "@/components/site/QuotePanel";
import { PlanPriceChart } from "@/components/site/SiteCharts";
import Faq from "@/components/site/Faq";
import { siteCase } from "@/lib/titleCase";
import { SEGMENTS, money, priceFor, bestValue, crossoverLine, includesLine, unitWord, clampQty, isSingleLocation, nextTierPointer } from "@/lib/pricing";
import api from "@/lib/api";
import { useNavigate } from "react-router-dom";
import { TIER_COPY } from "@/data/pricing.copy";

const FAQ = [
  ["What happens when the trial ends?", "Your account stays open and everything stays readable. You can search, filter, open and export every record. You cannot create or change anything until you pick a plan. Nothing is deleted and we hold your records for twelve months."],
  ["Do I need a credit card to trial?", "No, and we do not ask for one at any point during the fourteen days."],
  ["What counts as a store, a bed or a driver?", "A store is one trading location. A bed is a serviceable bed in your contracted scope, so occupancy changes do not change your bill. A driver counts once, even across depots. The full definitions are published before you sign anything."],
  ["What if I import a spreadsheet with everyone on it?", "Importing is not purchasing. We never change your plan or bill you because a file briefly created more records."],
  ["Can I get out?", "Monthly plans cancel at renewal. You can export everything you have put in, at any time, on any plan, including while read only."],
  ["How does annual billing work?", "Annual is ten times the monthly quote, paid upfront. People added partway through the year are charged for the months left at one twelfth of the annual rate. Reductions take effect at renewal with no credit. If you cancel, you keep full access until the end of the paid year, with no refund."],
  ["Is my data in Australia?", "Yes. Details are on the security and data page."],
  ["How long until we are actually using it?", "The target is under an hour from signup to a working system with your own people and one real document in it. Nobody from SafeBase is involved unless you ask for us."],
  ["What happens to our data if we leave?", "You export everything at any time on any plan, including after a trial lapses, and including documents rather than just data. There is no retention hostage in this product."],
  ["Can we move from a spreadsheet and a shared drive?", "That is where most customers come from. Bring the spreadsheet, map the columns, see exactly what will be created before anything is created. Documents in a shared drive can be uploaded against the records they belong to."],
];
const SEG_FROM_PARAM = { healthcare: "aged_care" };

const BADGE = "Best value for your numbers";

// Keeps what the person is typing; prices update for any whole number, and blank or invalid snaps to 1 on leaving the box.
function QtyInput({ value, onCommit, className, testid }) {
  const [raw, setRaw] = useState(String(value));
  useEffect(() => { setRaw((r) => (clampQty(r) === value && r !== "" ? r : String(value))); }, [value]);
  const change = (v) => { setRaw(v); if (/^\d+$/.test(v) && parseInt(v, 10) >= 1) onCommit(parseInt(v, 10)); };
  const blur = () => { const n = clampQty(raw); setRaw(String(n)); onCommit(n); };
  return <input type="number" min="1" inputMode="numeric" value={raw} onChange={(e) => change(e.target.value)} onBlur={blur} onKeyDown={(e) => e.key === "Enter" && blur()} className={className} data-testid={testid} />;
}

function TierCard({ seg, segKey, tier, qty, sites, annual, badged }) {
  const c = TIER_COPY[tier.key];
  const p = priceFor(segKey, tier.key, qty, sites);
  const shown = annual ? p.annual : p.monthly;
  const line = crossoverLine(segKey, tier.key, qty, sites, annual);
  return (
    <article className={`relative flex flex-col rounded-[20px] p-7 bg-surface ${badged ? "border-[3px] border-brand-800 shadow-lg" : "border border-border-strong"}`} data-testid={`pricing-card-${tier.key}`} data-badged={badged ? "true" : "false"} aria-label={badged ? `${tier.name}, ${BADGE}` : tier.name}>
      <div className="h-7 mb-3" aria-hidden={!badged}>
        {badged && <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-brand-800 text-ink-inverse text-[12.5px] font-semibold" data-testid="pricing-best-value-badge"><Star size={13} weight="fill" aria-hidden="true" />{BADGE}</span>}
      </div>
      <h3 className="font-display font-semibold text-[24px]">{tier.name}</h3>
      <p className="text-[13.5px] text-ink-secondary mt-1">{c.who}</p>
      <p className="mt-5"><span className="font-mono text-[36px] leading-none">{money(tier.base)}</span><span className="text-[13.5px] text-ink-secondary"> a month</span></p>
      <p className="text-[13px] text-ink-secondary mt-1" data-testid={`pricing-includes-${tier.key}`}>{includesLine(seg, tier)}</p>
      {isSingleLocation(seg, tier) && p.eligible && <p className="text-[13px] font-semibold text-brand-800 mt-1" data-testid="pricing-single-pointer">{nextTierPointer(seg)}</p>}
      <div className="mt-4 rounded-lg p-3 bg-brand-50 min-h-[92px]" data-testid={`pricing-live-${tier.key}`}>
        {!p.eligible ? <p className="text-[13.5px] font-semibold" data-testid={`pricing-pointer-${tier.key}`}>{p.singleLocation ? nextTierPointer(seg) : `This plan does not cover ${sites} sites.`}</p> : (
          <>
            <p className="text-[14px] font-semibold">For your {qty} {unitWord(seg, qty)}: <span className="font-mono" data-testid={`pricing-total-${tier.key}`}>{money(shown)}</span> {annual ? "a year" : "a month"}</p>
            <p className="text-[12.5px] text-ink-secondary mt-0.5">{p.arithmetic}{annual ? ", times ten months" : ""}</p>
          </>
        )}
        {line && p.eligible && <p className="mt-2 text-[12.5px] font-medium text-brand-800" data-testid={`pricing-crossover-${tier.key}`}>{line}</p>}
      </div>
      <p className="mt-4 text-[14.5px]">{c.outcome}</p>
      {c.groups.map(([g, items]) => (
        <div key={g} className="mt-4">
          <p className="text-[12.5px] font-semibold text-ink-secondary">{siteCase(g)}</p>
          <ul className="mt-1.5 space-y-1.5">{items.map((i) => (
            <li key={i} className="flex gap-2 text-[14px]"><CheckCircle size={16} weight="fill" className="text-success shrink-0 mt-0.5" aria-hidden="true" />{i}{c.newKeys?.includes(i) && <span className="text-[11px] text-brand-800 font-medium ml-1">New</span>}</li>
          ))}</ul>
        </div>
      ))}
      <p className="mt-4 text-[13px] text-ink-secondary" data-testid={`pricing-limit-${tier.key}`}>{c.limit}</p>
      <div className="mt-auto pt-6">
        <TrialButton segKey={segKey} tier={tier.key} qty={qty} sites={sites} annual={annual} disabled={!p.eligible} />
        <p className="text-center text-[12px] text-ink-secondary mt-1.5">No credit card</p>
      </div>
    </article>
  );
}

// The trial link carries a server-signed quote ID, never editable plan or quantity parameters.
function TrialButton({ segKey, tier, qty, sites, annual, disabled }) {
  const navigate = useNavigate();
  const go = async () => {
    try {
      const q = (await api.post("/quotes", { segment: segKey, tier, qty, sites, interval: annual ? "annual" : "monthly" })).data;
      navigate(q.quote_id ? `/register?quote=${encodeURIComponent(q.quote_id)}` : `/register?segment=${segKey}`);
    } catch { navigate(`/register?segment=${segKey}`); }
  };
  return <button type="button" onClick={go} disabled={disabled} className="w-full flex items-center justify-center h-11 rounded-md text-[15px] font-semibold bg-brand-800 text-ink-inverse hover:bg-brand-900 disabled:opacity-50" data-testid={`pricing-start-${tier}`}>Start 14 Day Free Trial</button>;
}

function LargePanel({ seg }) {
  return (
    <div className="lg:col-span-9 rounded-[20px] border-[3px] border-brand-800 bg-surface p-8" data-testid="pricing-network-panel">
      <h3 className="font-display font-semibold text-[24px]">Above {seg.cap.toLocaleString("en-AU")} {seg.units}</h3>
      <p className="mt-3 text-[16px] leading-[26px] max-w-[60ch]">At that size Enterprise applies at its published per unit rate. Talk to us and we will confirm the figure with you before anything is charged.</p>
      <Link to="/contact" className="mt-5 inline-flex h-11 items-center px-5 rounded-md bg-brand-800 text-ink-inverse font-semibold hover:bg-brand-900" data-testid="pricing-large-link">Contact Us</Link>
    </div>
  );
}

export default function PricingPage() {
  const [params] = useSearchParams();
  const initial = SEG_FROM_PARAM[params.get("industry")] || (SEGMENTS[params.get("industry")] ? params.get("industry") : "trades");
  const [segKey, setSegKey] = useState(initial);
  const [qty, setQty] = useState(SEGMENTS[initial].tiers[1].incl + 2);
  const [sites, setSites] = useState(1);
  const [annual, setAnnual] = useState(false);
  const seg = SEGMENTS[segKey];
  const pick = (k) => { setSegKey(k); setQty(SEGMENTS[k].tiers[1].incl + 2); setSites(1); };
  const overCap = qty > seg.cap;
  const badge = overCap ? null : bestValue(segKey, qty, sites);
  const [announce, setAnnounce] = useState("");
  const prev = useRef(badge);
  useEffect(() => {
    if (badge && prev.current !== badge) setAnnounce(`${BADGE} is now ${seg.tiers.find((t) => t.key === badge).name}`);
    prev.current = badge;
  }, [badge, seg]);

  return (
    <MarketingLayout>
      <section className="bg-[image:var(--gradient-wash)]">
        <Container className="py-16 md:py-20">
          <p className="text-[13.5px] font-semibold text-brand-600">Published pricing, no sales call</p>
          <h1 className="mt-2 font-display font-semibold text-[34px] md:text-[48px] leading-[1.06] tracking-[-0.03em] [text-wrap:balance] max-w-[18ch]">Work out your own price before you talk to us.</h1>
          <p className="mt-5 text-[17px] text-ink-secondary max-w-[62ch]">Every plan is a base that includes a quantity, then a published rate above it. Pick your industry and the numbers change to the unit you already budget in. All prices in Australian dollars and exclude GST.</p>
          <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Industry">
            {Object.entries(SEGMENTS).map(([k, s]) => (
              <button key={k} type="button" role="tab" aria-selected={k === segKey} onClick={() => pick(k)} className={`h-10 px-4 rounded-full text-[14px] font-medium border ${k === segKey ? "bg-brand-800 font-semibold text-ink-inverse border-brand-700" : "bg-surface border-border-subtle hover:border-brand-300"}`} data-testid={`pricing-segment-${k}`}>{s.label}</button>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-end gap-6">
            <label className="text-[13.5px] font-medium">How many {seg.units}
              <QtyInput value={qty} onCommit={setQty} className="mt-1 block w-36 h-11 px-3 rounded-md border border-border-strong bg-surface font-mono" testid="pricing-qty" />
            </label>
            {seg.secondary && (
              <label className="text-[13.5px] font-medium">Active sites
                <QtyInput value={sites} onCommit={setSites} className="mt-1 block w-28 h-11 px-3 rounded-md border border-border-strong bg-surface font-mono" testid="pricing-sites" />
              </label>
            )}
            <div className="inline-flex items-center gap-1 p-1.5 rounded-full border-2 border-brand-800 bg-surface shadow-md" role="group" aria-label="Billing period" data-testid="pricing-cycle-toggle">
              <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)} className={`h-11 px-6 rounded-full text-[15px] font-semibold transition-[background-color,color] duration-150 ${!annual ? "bg-brand-800 text-ink-inverse shadow" : "text-ink hover:bg-surface-sunken"}`} data-testid="pricing-cycle-monthly">Monthly</button>
              <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)} className={`h-11 pl-6 pr-1.5 rounded-full text-[15px] font-semibold inline-flex items-center gap-2.5 transition-[background-color,color] duration-150 ${annual ? "bg-brand-800 text-ink-inverse shadow" : "text-ink hover:bg-surface-sunken"}`} data-testid="pricing-cycle-annual">
                Annual
                <span className={`inline-flex items-center h-8 px-3 rounded-full text-[13px] font-bold border ${annual ? "bg-white text-[#14532d] border-white" : "bg-[#14532d] text-white border-[#14532d]"}`} data-testid="pricing-annual-saving">2 months free</span>
              </button>
            </div>
          </div>
        </Container>
      </section>
      <Band testid="pricing-cards">
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {overCap ? <LargePanel seg={seg} /> : (
            <div className="lg:col-span-9" data-no-reveal>
              <div className="grid md:grid-cols-3 gap-5">
                {seg.tiers.map((t) => <TierCard key={t.key} seg={seg} segKey={segKey} tier={t} qty={qty} sites={sites} annual={annual} badged={t.key === badge} />)}
              </div>
              <p className="mt-6 text-[15px] leading-[25px] text-ink-primary rounded-lg border border-border-strong bg-surface p-4" data-testid="pricing-not-whole-question">Price is not the whole question. Essential warns about a non compliant assignment rather than blocking it, and does not run regulator clocks. If you need either, start at Professional.</p>
              <div className="mt-8"><PlanPriceChart segKey={segKey} sites={sites} qty={qty} testid="pricing-price-chart" /></div>
            </div>
          )}
          <p className="sr-only" aria-live="polite" data-testid="pricing-badge-live">{announce}</p>
          <div id="quote" className="lg:col-span-3"><QuotePanel segment={segKey} /></div>
        </div>
        <span id="compare" />
      </Band>
      <Band wash testid="pricing-not-paying">
        <div className="grid lg:grid-cols-12 gap-8">
          <h2 className="lg:col-span-5 font-display font-semibold text-[28px] md:text-[34px] leading-[1.15] tracking-[-0.02em]">What is not on this page, because you are not paying for it.</h2>
          <div className="lg:col-span-7">
            <ul className="grid sm:grid-cols-2 gap-3">
              {["No implementation fee", "No configuration workshop", "No onboarding package", "No charge to import your people", "No minimum term and no exit fee", "No charge for the API, which is on every plan including Essential"].map((t) => <li key={t} className="flex gap-2 rounded-lg bg-surface border border-border-subtle p-4 text-[15px] font-medium"><CheckCircle size={20} weight="fill" className="text-brand-600 shrink-0" aria-hidden="true" />{t}</li>)}
            </ul>
            <p className="mt-5 text-[16px] leading-[26px] text-ink-secondary">The reason is not generosity. It is that the product is supposed to configure itself, and if we were charging you for setup we would have no reason to make that work.</p>
          </div>
        </div>
      </Band>
      <Faq items={FAQ} testid="pricing-faq" />
    </MarketingLayout>
  );
}
