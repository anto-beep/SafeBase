import { Link, NavLink } from "react-router-dom";
import { House, Files, Plus, Tray, UserCircle } from "@phosphor-icons/react";
import { useCapabilities } from "@/context/CapabilitiesContext";

export function AppFooter() {
  const { caps } = useCapabilities();
  const plan = caps?.account?.state === "paid" ? caps.account.plan : caps?.account?.state === "view_only" ? "view only" : "trial";
  return (
    <footer className="hidden lg:flex fixed bottom-0 inset-x-0 h-10 z-30 items-center gap-4 px-4 bg-surface border-t border-border-subtle text-[12px] text-ink-muted" data-testid="app-footer">
      <span>{caps?.business_name || "Your business"} · {plan}</span>
      <Link to="/resources" className="hover:text-ink" data-testid="footer-changes">What changed this month</Link>
      <a href="/security" className="hover:text-ink" data-testid="footer-status">Status</a>
      <Link to="/resources" className="ml-auto mr-[34rem] hover:text-ink" data-testid="footer-help">Help</Link>
    </footer>
  );
}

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
