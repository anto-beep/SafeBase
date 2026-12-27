/**
 * PlanRightsizer, 3-question wizard that returns the exact SafeBase plan +
 * annual cost + industry-specific ROI + one-click checkout.
 *
 * Question 1: Industry (trades/hospitality/transport/healthcare/retail)
 * Question 2: Team size
 * Question 3: Locations
 *
 * Output: recommended tier card with annual price, annual-equivalent monthly,
 * savings vs monthly, industry-specific risk anchor (ACQSC for healthcare,
 * NHVR for transport, council closure for hospitality, injury claim for
 * retail, WorkSafe fine for trades), and a "Start 14 Day Free Trial" CTA that
 * deep-links to Register pre-filled with the industry.
 */
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MarketingNav, MarketingFooter } from "@/components/marketing/Layout";
import { INDUSTRY_PRICING } from "@/data/pricing.config";
import { usePricingTick } from "@/lib/pricingService";
import { Button } from "@/components/ui/button";
import { ArrowRight, Compass, CheckCircle } from "@phosphor-icons/react";

const INDUSTRIES = [
  { slug: "trades",       label: "Trades and Construction",  blurb: "Builders, trades, construction companies." },
  { slug: "retail",       label: "Retail",                    blurb: "Single store, chain, franchise retail." },
  { slug: "hospitality",  label: "Hospitality",               blurb: "Restaurants, cafes, bars, hotels, catering." },
  { slug: "transport",    label: "Transport and Logistics",   blurb: "Heavy vehicles, freight, warehousing." },
  { slug: "healthcare",   label: "Healthcare and Aged Care",  blurb: "Allied health, aged care, NDIS, medical." },
];

/**
 * Risk anchor benchmark $ per industry, used to compute the "X% of one
 * [regulator event]" line dynamically against the actually-recommended tier
 * price. Numbers source: SafeWork avg prosecution, council FS prosecution
 * mid-range, NHVR CoR legal-defence mid-range, ACQSC/AHPRA legal mid-range,
 * retail PL claim mid-range, all kept in sync with the pricing-config ROI
 * copy (cfg.roi.body).
 */
const RISK_BENCHMARK = {
  trades:      { amount: 116979, label: "average WorkSafe prosecution" },
  retail:      { amount: 60000,  label: "typical customer slip-and-fall claim" },
  hospitality: { amount: 30000,  label: "council food-safety prosecution" },
  transport:   { amount: 125000, label: "CoR criminal defence" },
  healthcare:  { amount: 27500,  label: "AHPRA / ACQSC legal engagement" },
};

/** Compose the per-tier headline + supporting line for the "Why this plan"
 *  card. Replaces the static cfg.roi.headline (which always referenced the
 *  tier-0 price) with the *actually recommended* annual price + a fresh
 *  percentage of the industry risk benchmark. */
function whyThisPlan(industrySlug, annualNumeric) {
  const b = RISK_BENCHMARK[industrySlug];
  if (!b || !annualNumeric) return null;
  const pct = (annualNumeric / b.amount) * 100;
  const pctDisplay = pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.round(pct).toString();
  const annualStr = annualNumeric.toLocaleString("en-AU");
  return {
    headline: `A$${annualStr}/year + GST. ${pctDisplay}% of one ${b.label}.`,
    detail: `One ${b.label} on average costs A$${b.amount.toLocaleString("en-AU")}. SafeBase at A$${annualStr}/year + GST runs continuously, not when you call a consultant. Every day in compliance is risk eliminated.`,
  };
}

/**
 * Pick the right tier index (0-3) for the given industry based on team size
 * and location count.
 */
function recommendTier(industrySlug, team, locations) {
  // Normalise the location input (some industries, trades/healthcare, the
  // tier is driven more by team size; hospitality/transport/retail it's more
  // driven by locations).
  const t = Number(team) || 1;
  const l = Number(locations) || 1;

  if (industrySlug === "trades") {
    if (t <= 1) return 0;
    if (t <= 5) return 1;
    if (t <= 20) return 2;
    return 3;
  }
  if (industrySlug === "retail") {
    if (l >= 30 || t > 30) return 3;
    if (l >= 6 || t > 15) return 2;
    if (l >= 2 || t > 5) return 1;
    return 0;
  }
  if (industrySlug === "hospitality") {
    if (l >= 20 || t > 20) return 3;
    if (l >= 6 || t > 8) return 2;
    if (l >= 2 || t > 3) return 1;
    return 0;
  }
  if (industrySlug === "transport") {
    if (t > 25 || l >= 5) return 3;
    if (t > 10 || l >= 3) return 2;
    if (t > 3) return 1;
    return 0;
  }
  if (industrySlug === "healthcare") {
    if (t > 30 || l >= 5) return 3;
    if (t > 15 || l >= 3) return 2;
    if (t > 5) return 1;
    return 0;
  }
  return 0;
}

export default function PlanRightsizer() {
  usePricingTick(); // re-render once the backend pricing catalogue arrives
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [industry, setIndustry] = useState("");
  const [team, setTeam] = useState("");
  const [locations, setLocations] = useState("");
  const [showResult, setShowResult] = useState(false);

  const cfg = industry ? INDUSTRY_PRICING[industry] : null;
  const tierIdx = useMemo(() => industry ? recommendTier(industry, team, locations) : null, [industry, team, locations]);

  const onStart = () => {
    // Persist answers so if the user clicks "Start 14 Day Free Trial" the Register
    // page can pre-fill (see Register.jsx localStorage hydration).
    try {
      localStorage.setItem("safebase_rightsizer", JSON.stringify({
        industry, team, locations, savedAt: Date.now(),
      }));
    } catch (e) { /* ignore quota */ }
    setShowResult(true);
  };

  if (showResult && cfg && tierIdx !== null) {
    const annual = cfg.prices.annual[tierIdx];
    const monthly = cfg.prices.monthly[tierIdx];
    const equiv = cfg.prices.annual_equivalent_monthly?.[tierIdx];
    const saving = cfg.prices.annual_saving?.[tierIdx];
    const name = cfg.plan_names[tierIdx];
    const userLimit = cfg.user_limits[tierIdx];
    const features = cfg.features[tierIdx + 1] || [];
    // Strip thousands separators so we can do real math
    const annualNumeric = Number(String(annual).replace(/[, ]/g, ""));
    const why = whyThisPlan(industry, annualNumeric);

    const ctaToRegister = () => navigate(`/register?industry=${industry}&tier=${tierIdx}`);

    return (
      <div className="bg-background">
        <MarketingNav />
        <section className="border-b border-border" data-testid="rightsizer-result">
          <div className="max-w-6xl mx-auto px-6 lg:px-12 py-16 lg:py-24">
            <div className="label-eyebrow mb-3" style={{ color: cfg.accent }}>Recommended plan</div>
            <h1 className="font-display text-5xl lg:text-7xl font-semibold">Your right-size plan is <span style={{ background: cfg.accent }} className="px-2">{name}</span>.</h1>
            <p className="text-lg text-muted-foreground mt-4 max-w-3xl">Based on {team || "your team size"} user{Number(team) === 1 ? "" : "s"} operating across {locations || "your"} location{Number(locations) === 1 ? "" : "s"} in {cfg.label.toLowerCase()}.</p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mt-12">
              {/* Price card */}
              <div className="border-2 p-8 bg-surface border border-border-subtle rounded-lg text-ink" style={{ borderColor: cfg.accent }} data-testid="rightsizer-price-card">
                <div className="label-eyebrow text-ink-secondary">Plan</div>
                <div className="font-display font-semibold text-3xl mt-2">{name}</div>
                <div className="text-sm text-ink-secondary mt-1">{userLimit}</div>
                <div className="mt-6 border-t border-border-subtle pt-6">
                  <div className="font-display font-semibold text-6xl" style={{ color: cfg.accent }} data-testid="rightsizer-annual-price">A${annual}<span className="text-xl">/yr</span></div>
                  <div className="text-sm text-ink-secondary">+ GST · billed annually</div>
                  {equiv && <div className="text-xs text-ink-secondary mt-3">Equivalent to A${equiv}/month when billed annually</div>}
                  <div className="text-xs text-ink-secondary mt-1">A${monthly}/month + GST if paid monthly</div>
                  {saving && <div className="inline-block mt-4 text-xs font-bold px-3 py-1" style={{ background: cfg.accent, color: "var(--ink)" }}>Save A${saving} + GST annually</div>}
                </div>
                <div className="mt-6">
                  <Button onClick={ctaToRegister} className="btn-sharp h-12 w-full bg-highlight-tint text-ink hover:bg-white" data-testid="rightsizer-cta-trial">Start free trial <ArrowRight className="ml-2" /></Button>
                  <div className="text-[11px] text-ink-secondary font-mono mt-2 text-center">14-Day trial · no credit card</div>
                </div>
              </div>

              {/* Risk anchor + features */}
              <div className="border-2 border-border-strong p-8 bg-background">
                <div className="label-eyebrow mb-3">Why this plan</div>
                <h2 className="font-display font-semibold text-2xl" data-testid="rightsizer-why-headline">{why?.headline || cfg.roi.headline}</h2>
                <p className="text-sm text-muted-foreground mt-3 leading-relaxed" data-testid="rightsizer-why-detail">{why?.detail || cfg.roi.body}</p>
                <div className="mt-6 border-t border-border pt-6">
                  <div className="label-eyebrow mb-3">Included</div>
                  <ul className="space-y-2 text-sm">
                    {features.slice(0, 8).map((f) => (
                      <li key={f} className="flex items-start gap-2"><CheckCircle weight="fill" size={16} className="shrink-0 mt-0.5" style={{ color: cfg.accent }} /><span>{f}</span></li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Secondary options */}
            <div className="mt-12 flex flex-wrap gap-3 items-center">
              <button className="text-sm underline text-muted-foreground hover:text-ink" onClick={() => { setShowResult(false); setStep(0); setIndustry(""); setTeam(""); setLocations(""); }} data-testid="rightsizer-restart">← Start over</button>
              <Link to={`/pricing?industry=${industry}`} className="text-sm underline text-muted-foreground hover:text-ink" data-testid="rightsizer-see-all">See all {cfg.label.toLowerCase()} plans</Link>
              <Link to="/book-demo" className="text-sm underline text-muted-foreground hover:text-ink" data-testid="rightsizer-book-demo">Book a demo instead</Link>
            </div>
          </div>
        </section>
        <MarketingFooter />
      </div>
    );
  }

  return (
    <div className="bg-background">
      <MarketingNav />
      <section className="border-b border-border" data-testid="rightsizer-wizard">
        <div className="max-w-4xl mx-auto px-6 lg:px-12 py-16 lg:py-24">
          <div className="label-eyebrow mb-3 flex items-center gap-2"><Compass /> / Plan Right-sizer</div>
          <h1 className="font-display text-5xl lg:text-7xl font-semibold leading-[0.95]">Three questions.<br /><span className="bg-highlight-tint px-2">Your exact plan.</span></h1>
          <p className="text-lg text-muted-foreground mt-4 max-w-2xl">Skip the four-tier comparison table. Answer three questions and we'll return the right SafeBase plan for your industry, team size, and locations, with the exact annual cost and a one-click free trial.</p>

          {/* Step indicator */}
          <div className="mt-12 flex gap-2" data-testid="rightsizer-steps">
            {[0, 1, 2].map(i => (
              <div key={i} className={`flex-1 h-1 ${i <= step ? "bg-brand" : "bg-border"}`} data-testid={`rightsizer-step-${i}`} />
            ))}
          </div>
          <div className="text-xs font-mono text-muted-foreground mt-2">Step {step + 1} of 3</div>

          {/* Question 1: Industry */}
          {step === 0 && (
            <div className="mt-10" data-testid="rightsizer-q-industry">
              <h2 className="font-display font-semibold text-3xl">What Industry Are You In?</h2>
              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
                {INDUSTRIES.map(i => (
                  <button
                    key={i.slug}
                    onClick={() => { setIndustry(i.slug); setStep(1); }}
                    className={`border-2 p-5 text-left transition-colors hover:bg-brand-hover hover:text-white ${industry === i.slug ? "bg-brand text-white border-border-strong" : "border-border bg-background"}`}
                    data-testid={`rightsizer-industry-${i.slug}`}
                  >
                    <div className="font-display font-semibold text-xl">{i.label}</div>
                    <div className="text-sm opacity-70 mt-1">{i.blurb}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Question 2: Team */}
          {step === 1 && (
            <div className="mt-10" data-testid="rightsizer-q-team">
              <h2 className="font-display font-semibold text-3xl">How Many People on Your Team?</h2>
              <p className="text-sm text-muted-foreground mt-2">Owners, permanent staff, regular casuals, anyone who needs access or a compliance record.</p>
              <div className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-3">
                {["1", "2-5", "6-15", "16-30", "31+"].map((r, i) => {
                  const v = r.includes("-") ? r.split("-")[0] : (r.replace("+", ""));
                  return (
                    <button key={r} onClick={() => { setTeam(r === "31+" ? "40" : v); setStep(2); }} className={`border-2 p-5 text-center transition-colors hover:bg-brand-hover hover:text-white ${team === (r === "31+" ? "40" : v) ? "bg-brand text-white border-border-strong" : "border-border bg-background"}`} data-testid={`rightsizer-team-${i}`}>
                      <div className="font-display font-semibold text-2xl">{r}</div>
                      <div className="text-xs mt-1">users</div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6">
                <button onClick={() => setStep(0)} className="text-sm underline text-muted-foreground" data-testid="rightsizer-back-0">← Back</button>
              </div>
            </div>
          )}

          {/* Question 3: Locations */}
          {step === 2 && (
            <div className="mt-10" data-testid="rightsizer-q-locations">
              <h2 className="font-display font-semibold text-3xl">How Many Locations?</h2>
              <p className="text-sm text-muted-foreground mt-2">Sites, venues, depots, clinics or stores. Count active locations only.</p>
              <div className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-3">
                {["1", "2-5", "6-20", "21-50", "50+"].map((r, i) => {
                  const v = r.includes("-") ? r.split("-")[0] : r.replace("+", "");
                  return (
                    <button key={r} onClick={() => { setLocations(r === "50+" ? "80" : v); onStart(); }} className={`border-2 p-5 text-center transition-colors hover:bg-brand-hover hover:text-white ${locations === (r === "50+" ? "80" : v) ? "bg-brand text-white border-border-strong" : "border-border bg-background"}`} data-testid={`rightsizer-loc-${i}`}>
                      <div className="font-display font-semibold text-2xl">{r}</div>
                      <div className="text-xs mt-1">locations</div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6">
                <button onClick={() => setStep(1)} className="text-sm underline text-muted-foreground" data-testid="rightsizer-back-1">← Back</button>
              </div>
            </div>
          )}
        </div>
      </section>
      <MarketingFooter />
    </div>
  );
}
