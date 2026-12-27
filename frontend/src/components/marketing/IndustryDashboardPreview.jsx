/**
 * IndustryDashboardPreview, interactive industry switcher on the homepage.
 *
 * Renders a tabbed mini-mockup of each industry's dashboard so visitors can
 * see SafeBase configures itself differently per industry, before signing up.
 * Uses the same colour palette as each industry's actual dashboard.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  HardHat, ChefHat, Truck, HeartStraight, ShoppingBag,
  Sparkle, Thermometer, ShieldCheck, IdentificationBadge, Warning, ArrowRight,
} from "@phosphor-icons/react";

const INDUSTRIES = [
  {
    slug: "trades", label: "Trades", icon: HardHat, accent: "var(--accent-amber)",
    bg: "bg-[var(--brand)]", text: "text-white",
    cta: "Generate SWMS", primaryWidget: "Active SWMS",
    score: 92, scoreLabel: "Safety Compliance Score",
    subs: [
      { label: "Documents", v: 92, c: "var(--accent-amber)" }, { label: "Incidents", v: 88, c: "var(--accent-amber)" },
      { label: "Training", v: 95, c: "var(--accent-amber)" }, { label: "Licences", v: 90, c: "var(--accent-amber)" },
    ],
    alerts: [
      "White card expires in 14 days · Jamie L.",
      "SWMS revision due · Heights work, Site #4",
      "AI flagged: 2 incidents same hazard pattern",
    ],
  },
  {
    slug: "hospitality", label: "Hospitality", icon: ChefHat, accent: "var(--brand)",
    bg: "bg-[var(--ink)]", text: "text-white",
    cta: "Create HACCP plan", primaryWidget: "Food Safety + WHS",
    score: 87, scoreLabel: "Safety + Food Safety",
    subs: [
      { label: "WHS", v: 90, c: "var(--brand)" }, { label: "Food safety", v: 85, c: "var(--brand)" },
      { label: "Staff certs", v: 92, c: "var(--brand)" }, { label: "Cleaning", v: 80, c: "var(--brand)" },
    ],
    alerts: [
      "Walk-in fridge above target · 3 hours ago",
      "RSA expires in 9 days · Mike T.",
      "Council inspection due in 6 weeks",
    ],
  },
  {
    slug: "transport", label: "Transport", icon: Truck, accent: "var(--data-4)",
    bg: "bg-[var(--brand)]", text: "text-white",
    cta: "Generate CoR plan", primaryWidget: "Fleet & CoR",
    score: 81, scoreLabel: "WHS + CoR",
    subs: [
      { label: "WHS", v: 85, c: "var(--data-4)" }, { label: "Fatigue", v: 78, c: "var(--data-2)" },
      { label: "Drivers", v: 82, c: "var(--data-4)" }, { label: "Fleet", v: 80, c: "var(--data-4)" },
    ],
    alerts: [
      "Driver fatigue at limit · HC-204",
      "Pre-trip overdue · ABC-123 (truck)",
      "MC licence expires in 21 days · Dean S.",
    ],
  },
  {
    slug: "healthcare", label: "Healthcare", icon: HeartStraight, accent: "var(--data-1)",
    bg: "bg-[var(--brand)]", text: "text-white",
    cta: "Track AHPRA", primaryWidget: "Care Quality + AHPRA",
    score: 89, scoreLabel: "WHS + Care Quality",
    subs: [
      { label: "WHS", v: 90, c: "var(--data-1)" }, { label: "AHPRA", v: 95, c: "var(--success)" },
      { label: "Standards", v: 85, c: "var(--data-3)" }, { label: "Screening", v: 88, c: "var(--data-1)" },
    ],
    alerts: [
      "AHPRA expires in 28 days · Dr P. Hughes",
      "NDIS screening renewal · Riley K.",
      "Standard 4 evidence overdue",
    ],
  },
  {
    slug: "retail", label: "Retail", icon: ShoppingBag, accent: "var(--data-3)",
    bg: "bg-[var(--data-3)]", text: "text-white",
    cta: "Quick-induct casual", primaryWidget: "Inductions + Lone Worker",
    score: 84, scoreLabel: "Workplace Safety",
    subs: [
      { label: "Documents", v: 80, c: "var(--data-3)" }, { label: "Inductions", v: 75, c: "var(--ind-hospitality)" },
      { label: "Credentials", v: 90, c: "var(--data-3)" }, { label: "Lone worker", v: 100, c: "var(--data-4)" },
    ],
    alerts: [
      "3 casuals on roster not yet inducted",
      "Lone worker on shift: Sam T. · Store #2",
      "First aid expires in 12 days · Casey W.",
    ],
  },
];

export default function IndustryDashboardPreview() {
  const [active, setActive] = useState("trades");
  const ind = INDUSTRIES.find((i) => i.slug === active);

  return (
    <section className="border-b border-border" data-testid="industry-dashboard-preview">
      <div className="max-w-7xl mx-auto px-6 lg:px-12 py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* COPY */}
          <div className="lg:col-span-4">
            <div className="label-eyebrow mb-3">One platform · Five industries</div>
            <h2 className="font-display text-4xl lg:text-5xl font-semibold">
              Preview your<br />dashboard.
            </h2>
            <p className="text-base text-muted-foreground mt-5 max-w-md">
              SafeBase configures itself completely for your industry. Tap a tab, see exactly what your team will see on day one.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              {INDUSTRIES.map((i) => {
                const isActive = active === i.slug;
                return (
                  <button
                    key={i.slug}
                    onClick={() => setActive(i.slug)}
                    data-testid={`landing-preview-tab-${i.slug}`}
                    className={`flex items-center gap-3 px-4 py-3 text-left border-2 transition-all ${isActive ? "border-border-strong" : "border-transparent hover:border-border-strong/30"}`}
                    style={isActive ? { background: i.accent, color: "var(--ink)" } : {}}
                  >
                    <i.icon weight="fill" size={22} />
                    <span className="font-display font-semibold">{i.label}</span>
                    {isActive && <ArrowRight size={16} className="ml-auto" />}
                  </button>
                );
              })}
            </div>
            <Link to={`/register?industry=${active}`} className="inline-flex items-center gap-2 mt-6 font-display font-semibold underline" data-testid="landing-preview-cta">
              Try this dashboard live <ArrowRight />
            </Link>
          </div>

          {/* MOCKUP */}
          <div className="lg:col-span-8">
            <div className={`${ind.bg} ${ind.text} p-6 lg:p-8 transition-all duration-300`} style={{ borderLeft: `8px solid ${ind.accent}` }} data-testid={`landing-preview-mockup-${ind.slug}`}>
              {/* Mock top bar */}
              <div className="flex items-end justify-between flex-wrap gap-3 border-b border-border-subtle pb-4">
                <div>
                  <div className="label-eyebrow" style={{ color: ind.accent }}>{ind.label} · Today</div>
                  <div className="font-display font-semibold text-2xl mt-1">G'day, Jamie. {ind.primaryWidget} ready.</div>
                </div>
                <button className="btn-sharp h-10 px-4 text-ink-inverse font-display font-semibold text-sm flex items-center gap-2" style={{ background: ind.accent }}>
                  <Sparkle weight="fill" size={14} /> {ind.cta.toUpperCase()}
                </button>
              </div>

              {/* Mock score + sub-bars */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-6">
                <div className="md:col-span-1 bg-black/20 p-5">
                  <div className="label-eyebrow opacity-60">{ind.scoreLabel}</div>
                  <div className="font-display font-semibold text-6xl mt-1" style={{ color: ind.accent }}>{ind.score}<span className="text-2xl opacity-60">/100</span></div>
                  <div className="text-xs opacity-70 mt-1">Audit ready · live</div>
                </div>
                <div className="md:col-span-2 bg-black/20 p-5 space-y-3">
                  {ind.subs.map((s) => (
                    <div key={s.label}>
                      <div className="flex items-end justify-between text-xs">
                        <span className="opacity-80">{s.label}</span>
                        <span className="font-display font-semibold">{s.v}</span>
                      </div>
                      <div className="h-2 bg-surface-sunken mt-1 overflow-hidden">
                        <div className="h-full transition-all duration-500" style={{ width: `${s.v}%`, background: s.c }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mock AI alerts */}
              <div className="mt-5 bg-black/20 p-5">
                <div className="label-eyebrow opacity-60">AI alerts</div>
                <ul className="mt-3 space-y-2 text-sm">
                  {ind.alerts.map((a) => (
                    <li key={a} className="flex items-start gap-2 border-l-4 pl-3 py-1" style={{ borderColor: ind.accent }}>
                      <Warning size={14} className="shrink-0 mt-1 opacity-60" />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
