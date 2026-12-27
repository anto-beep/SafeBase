import { Link, NavLink } from "react-router-dom";
import { House, Files, Plus, Tray, UserCircle } from "@phosphor-icons/react";

const tab = (isActive) => `flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] ${isActive ? "text-brand font-semibold" : "text-ink-muted"}`;

export function MobileTabBar() {
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 bg-surface border-t border-border-subtle" aria-label="Mobile navigation" data-testid="mobile-tab-bar">
      <NavLink to="/dashboard" end className={({ isActive }) => tab(isActive)} data-testid="mtab-today"><House size={22} aria-hidden="true" />Today</NavLink>
      <NavLink to="/dashboard/incidents" className={({ isActive }) => tab(isActive)} data-testid="mtab-records"><Files size={22} aria-hidden="true" />Records</NavLink>
      <Link to="/dashboard/incidents/new" className="flex flex-col items-center justify-center -mt-4" data-testid="mtab-report">
        <span className="w-12 h-12 rounded-full bg-brand text-ink-inverse inline-flex items-center justify-center shadow-md"><Plus size={24} weight="bold" aria-hidden="true" /></span>
        <span className="text-[11px] text-ink font-semibold">Report</span>
      </Link>
      <NavLink to="/dashboard/inbox" className={({ isActive }) => tab(isActive)} data-testid="mtab-inbox"><Tray size={22} aria-hidden="true" />Inbox</NavLink>
      <NavLink to="/dashboard/settings?tab=notifications" className={({ isActive }) => tab(isActive)} data-testid="mtab-me"><UserCircle size={22} aria-hidden="true" />Me</NavLink>
    </nav>
  );
}
