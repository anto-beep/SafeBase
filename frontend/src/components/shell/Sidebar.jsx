import { useState } from "react";
import { titleCase } from "@/lib/titleCase";
import { Link, useLocation } from "react-router-dom";
import { CaretDown, CaretDoubleLeft, CaretDoubleRight, LockSimple } from "@phosphor-icons/react";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { NavIcon, slug } from "./shellUtils";

const isActive = (loc, path) => {
  const [p, q] = path.split("?");
  if (p === "/dashboard") return loc.pathname === p;
  const hit = loc.pathname === p || loc.pathname.startsWith(`${p}/`);
  if (!hit) return false;
  return q ? loc.search.includes(q) : !loc.search.includes("tab=");
};

function useAccordion() {
  const [open, setOpen] = useState(null);
  return [open, (k) => setOpen((cur) => (cur === k ? null : k))];
}

const GROUP_STYLE = {
  today: ["#4338ca", "House"], people: ["#0369a1", "UsersThree"], industry: ["#b45309", "Factory"], records: ["#047857", "Books"],
  risk: ["#be123c", "ShieldWarning"], insight: ["#7c3aed", "ChartLineUp"], settings: ["#475569", "Gear"],
};
const gs = (k) => GROUP_STYLE[k] || ["#4338ca", "Circle"];

function Tile({ icon, color, active, size = 16 }) {
  return (
    <span className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-110"
      style={{ background: active ? "rgba(255,255,255,0.18)" : `${color}1a`, color: active ? "#fff" : color }}>
      <NavIcon name={icon} size={size} weight={active ? "fill" : "duotone"} />
    </span>
  );
}

function NavItem({ item, rail, active, color }) {
  return (
    <Link
      to={item.path}
      aria-current={active ? "page" : undefined}
      title={rail ? item.label : undefined}
      data-testid={`nav-${slug(item.key)}`}
      className={`group relative flex items-center gap-2.5 min-h-[38px] rounded-md px-2 text-[14px] transition-colors duration-[80ms] ${
        active ? "bg-brand-700 text-white font-semibold shadow-sm" : "text-ink hover:bg-brand-50 hover:text-brand-800"
      } ${rail ? "justify-center px-0" : ""}`}
    >
      
      <Tile icon={item.icon} color={color} active={active} />
      {!rail && <span className="truncate">{titleCase(item.label)}</span>}
      {!rail && item.locked && <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 h-5 rounded border border-border-strong" data-testid={`nav-locked-${slug(item.key)}`}><LockSimple size={11} aria-hidden="true" />{item.locked}</span>}
      {!rail && item.badge > 0 && (
        <span className="ml-auto font-mono text-[12px] px-1.5 rounded-sm bg-danger-tint text-danger" data-testid={`nav-badge-${slug(item.key)}`}>
          {item.badge}<span className="sr-only"> need attention</span>
        </span>
      )}
    </Link>
  );
}

export function NavGroups({ rail = false, onNavigate }) {
  const { caps } = useCapabilities();
  const loc = useLocation();
  const [openKey, toggle] = useAccordion();
  return (
    <>
      {!caps && Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-9 rounded-md bg-surface-sunken animate-pulse" />)}
      {caps?.nav.map((g) => (
        <div key={g.key} data-testid={`nav-group-${g.key}`}>
          {!rail && (
            <button
              type="button"
              onClick={() => toggle(g.key)}
              aria-expanded={openKey === g.key}
              className={`w-full flex items-center gap-2.5 px-2 h-11 rounded-md text-[13.5px] font-bold tracking-[0.02em] uppercase transition-colors duration-150 ${openKey === g.key || g.items.some((it) => isActive(loc, it.path)) ? "text-brand-800 bg-brand-50" : "text-ink hover:bg-surface-hover"}`}
              data-testid={`nav-group-toggle-${g.key}`}
            >
              <span className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-white shadow-sm" style={{ background: `linear-gradient(135deg, ${gs(g.key)[0]}, ${gs(g.key)[0]}cc)` }}><NavIcon name={gs(g.key)[1]} size={17} weight="fill" /></span>
              <span className="flex-1 text-left">{titleCase(g.label)}</span>
              <CaretDown size={14} weight="bold" className={`transition-transform duration-[140ms] ${openKey === g.key ? "" : "-rotate-90"}`} aria-hidden="true" />
            </button>
          )}
          {(openKey === g.key || rail) && (
            <div className="space-y-0.5 mt-1 mb-2" onClick={onNavigate}>
              {g.items.map((it) => <NavItem key={it.key} item={it} rail={rail} color={gs(g.key)[0]} active={isActive(loc, it.path)} />)}
            </div>
          )}
        </div>
      ))}
    </>
  );
}

export default function Sidebar({ rail, onToggleRail }) {
  return (
    <aside
      className={`fixed left-0 top-14 bottom-10 hidden lg:flex flex-col bg-surface border-r border-border-subtle transition-[width] duration-200 ${rail ? "w-16" : "w-60"}`}
      data-testid="dashboard-sidebar"
      aria-label="Main navigation"
    >
      <nav className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2" data-testid="dashboard-sidebar-nav">
        <NavGroups rail={rail} />
      </nav>
      <button type="button" onClick={onToggleRail} className="h-12 m-2 flex items-center justify-center gap-2 rounded-md border border-brand-200 bg-brand-50 text-brand-800 font-semibold hover:bg-brand-100 text-[14px]" data-testid="sidebar-rail-toggle" aria-label={rail ? "Expand navigation" : "Collapse navigation"}>
        {rail ? <CaretDoubleRight size={16} /> : <><CaretDoubleLeft size={16} /> Collapse</>}
      </button>
    </aside>
  );
}
