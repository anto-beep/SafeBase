import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import * as P from "@phosphor-icons/react";
import { titleCase } from "@/lib/titleCase";
import { INDUSTRY_NAV, PLATFORM_NAV } from "@/data/site.copy";

const navBtn = "inline-flex items-center gap-1 h-11 px-3.5 rounded-md text-[16.5px] font-medium text-ink hover:text-brand-800 hover:bg-surface-hover transition-colors duration-[80ms]";

const INDUSTRY_LOOK = {
  trades: ["HardHat", "#b45309", "SWMS, credentials, plant and site inductions"],
  hospitality: ["ForkKnife", "#be123c", "Food safety, RSA, temperature logs and venues"],
  transport: ["Truck", "#0369a1", "Chain of responsibility, fatigue and HVA readiness"],
  healthcare: ["FirstAidKit", "#047857", "SIRS clocks, AHPRA and NDIS reportable incidents"],
  retail: ["Storefront", "#7c3aed", "Lone workers, store inductions and multi store rollups"],
};
const PLATFORM_ICON = {
  "Platform overview": ["SquaresFour", "#4338ca"], "For workers": ["DeviceMobile", "#0369a1"], "Projects and site operations": ["HardHat", "#9a3412"], "Inductions": ["Certificate", "#065f46"],
  "Risk management": ["Warning", "#8a3a06"], "Incidents and reporting": ["FirstAid", "#9d174d"], "Integrations": ["PlugsConnected", "#5b21b6"], "Security and data": ["ShieldCheck", "#1e40af"], "Analytics and reporting": ["ChartLineUp", "#7c3aed"],
  "Documents and SWMS": ["FileText", "#4338ca"], "Credentials and expiry": ["IdentificationBadge", "#0369a1"], "Incidents and regulators": ["Warning", "#be123c"],
  "Risk register": ["ShieldWarning", "#b45309"], Inspections: ["ClipboardText", "#047857"], Analytics: ["ChartLineUp", "#7c3aed"],
  "Regulator pipelines": ["Timer", "#be123c"], "API and webhooks": ["Plugs", "#475569"],
};
const icon = (n) => P[n] || P.Circle;

function useHoverMenu() {
  const [open, setOpen] = useState(false);
  const t = useRef(null);
  const { pathname, hash } = useLocation();
  useEffect(() => setOpen(false), [pathname, hash]);
  const enter = () => { clearTimeout(t.current); setOpen(true); };
  const leave = () => { t.current = setTimeout(() => setOpen(false), 140); };
  return { open, setOpen, enter, leave };
}

function Tile({ name, color, size = 22 }) {
  const I = icon(name);
  return <span className="w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3" style={{ background: `linear-gradient(135deg, ${color}26, ${color}12)`, color }}><I size={size} weight="duotone" aria-hidden="true" /></span>;
}

function Panel({ label, testid, width, children }) {
  const m = useHoverMenu();
  return (
    <div className="relative" onMouseEnter={m.enter} onMouseLeave={m.leave}>
      <button type="button" className={navBtn} aria-expanded={m.open} onClick={() => m.setOpen(!m.open)} onKeyDown={(e) => e.key === "Escape" && m.setOpen(false)} data-testid={testid}>
        {label}<P.CaretDown size={12} className={`transition-transform duration-200 ${m.open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {m.open && (
        <div className={`absolute left-0 top-full pt-3 z-50 ${width}`} data-testid={`${testid}-panel`}>
          <div className="mega-in rounded-2xl border border-border-subtle bg-white shadow-[0_24px_64px_-20px_rgba(30,27,75,0.35)] p-3">{children}</div>
        </div>
      )}
    </div>
  );
}

export function IndustriesMega() {
  return (
    <Panel label="Industries" testid="nav-industries" width="w-[720px]">
      <div className="grid grid-cols-[1fr_220px] gap-3">
        <ul className="grid grid-cols-1 gap-1">
          {INDUSTRY_NAV.map((i) => {
            const [ic, c, blurb] = INDUSTRY_LOOK[i.slug] || ["Buildings", "#4338ca", ""];
            return (
              <li key={i.slug}><Link to={`/industries/${i.slug}`} className="group flex items-center gap-3 rounded-xl p-2.5 hover:bg-brand-50 transition-colors" data-testid={`nav-industry-${i.slug}`}>
                <Tile name={ic} color={c} /><span><span className="block font-semibold text-[15px]">{titleCase(i.name)}</span><span className="block text-[13px] text-ink-secondary">{blurb}</span></span>
                <P.ArrowRight size={16} className="ml-auto opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-[opacity,transform] duration-200 text-brand-700" aria-hidden="true" />
              </Link></li>
            );
          })}
        </ul>
        <Link to="/pricing" className="rounded-xl p-5 bg-gradient-to-br from-brand-700 to-brand-900 text-white flex flex-col" data-testid="nav-industries-feature">
          <P.Sparkle size={26} weight="fill" aria-hidden="true" />
          <span className="mt-3 font-display font-semibold text-[18px] leading-snug">Built for your industry from day one</span>
          <span className="mt-2 text-[14px] text-brand-100">Registers, documents and regulator clocks set up for the work you do.</span>
          <span className="mt-auto pt-4 inline-flex items-center gap-1 text-[14px] font-semibold">See Pricing by Industry <P.ArrowRight size={14} aria-hidden="true" /></span>
        </Link>
      </div>
    </Panel>
  );
}

export function PlatformMega() {
  return (
    <Panel label="Platform" testid="nav-platform" width="w-[760px]">
      <div className="grid grid-cols-2 gap-4 p-1">
        {PLATFORM_NAV.map((g) => (
          <div key={g.group}>
            <p className="px-2.5 pb-2 mb-1 border-b border-brand-100 text-[14px] font-bold uppercase tracking-[0.06em] text-brand-800">{titleCase(g.group)}</p>
            <ul className="space-y-0.5">{g.items.map((it) => {
              const [ic, c] = PLATFORM_ICON[it.label] || ["Cube", "#4338ca"];
              return <li key={it.to}><Link to={it.to} className="group flex items-center gap-3 rounded-xl p-2 hover:bg-brand-50 transition-colors" data-testid={`nav-platform-${it.label.toLowerCase().replace(/[^a-z]+/g, "-")}`}><Tile name={ic} color={c} size={20} /><span className="font-semibold text-[15px]">{titleCase(it.label)}</span></Link></li>;
            })}</ul>
          </div>
        ))}
      </div>
      <Link to="/platform" className="mt-2 flex items-center justify-between rounded-xl bg-brand-50 px-4 h-12 text-[14px] font-semibold text-brand-800 hover:bg-brand-100" data-testid="nav-platform-all">See the Whole Platform<P.ArrowRight size={16} aria-hidden="true" /></Link>
    </Panel>
  );
}
