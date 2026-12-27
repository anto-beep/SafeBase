import { useState } from "react";
import { Link } from "react-router-dom";
import { MagnifyingGlass, LockSimple } from "@phosphor-icons/react";
import SuperViewSwitcher from "./SuperViewSwitcher";
import { BrandMark, SupportButton, TrainingToggle, InboxButton } from "./HeaderExtras";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import NotificationsPanel from "./NotificationsPanel";
import ProfileMenu from "./ProfileMenu";
import MobileNavDrawer from "./MobileNavDrawer";
import IndustryChangeDialog from "./IndustryChangeDialog";

function PlanState({ account }) {
  if (!account || account.state === "paid") return null;
  if (account.state === "view_only") {
    return (
      <Link to="/dashboard/settings?tab=billing" className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-sm bg-locked-surface border border-locked-border text-locked-ink text-[13px] font-medium" data-testid="topbar-plan-locked">
        <LockSimple size={14} aria-hidden="true" /> View only · choose a plan
      </Link>
    );
  }
  if (account.days_left == null) return null;
  return (
    <Link to="/dashboard/settings?tab=billing" className="inline-flex items-center h-8 px-2.5 rounded-sm bg-brand-tint text-brand text-[13px] font-medium" data-testid="topbar-plan-trial">
      Trial · <span className="font-mono mx-1">{account.days_left}</span> {account.days_left === 1 ? "day" : "days"} left
    </Link>
  );
}

export default function TopHeader({ onSearch }) {
  const { user } = useAuth();
  const { caps } = useCapabilities();
  const [changeOpen, setChangeOpen] = useState(false);
  const industry = caps?.industry || user?.industry || "trades";
  const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);

  return (
    <header className="fixed top-0 inset-x-0 z-40 h-14 bg-surface border-b border-border-subtle flex items-center gap-3 px-3 lg:px-4" data-testid="desktop-top-bar">
      <MobileNavDrawer />
      <span className="sb-app-hide-sm contents"><BrandMark /></span>
      <button
        type="button"
        onClick={() => setChangeOpen(true)}
        className="hidden"
        data-testid="industry-switcher-button"
        aria-label={`Industry: ${caps?.industry_label || industry}. Change industry`}
      >
        <span className={`w-[3px] h-4 rounded-full bg-industry-${industry}`} aria-hidden="true" />
        {caps?.industry_label || industry}
      </button>
      <button
        type="button"
        onClick={onSearch}
        className="flex-1 max-w-md mx-auto inline-flex items-center gap-2 h-9 px-3 rounded-md border border-border-subtle bg-surface-sunken text-ink-muted text-[14px] hover:border-border-strong"
        data-testid="topbar-search"
      >
        <MagnifyingGlass size={16} aria-hidden="true" />
        <span className="truncate">Search or run an action</span>
        <kbd className="ml-auto hidden sm:inline font-mono text-[12px] px-1.5 rounded-sm border border-border-subtle bg-surface">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>
      <div className="flex items-center gap-2.5 shrink-0">
        <span className="hidden md:inline-flex"><PlanState account={caps?.account} /></span>
        <SuperViewSwitcher />
        <span className="sb-app-hide contents"><InboxButton /></span>
        <span className="sb-app-hide contents"><TrainingToggle /></span>
        <span className="sb-app-hide contents"><SupportButton /></span>
        <NotificationsPanel />
        <ProfileMenu onSwitchBusiness={() => setChangeOpen(true)} />
      </div>
      <IndustryChangeDialog open={changeOpen} onOpenChange={setChangeOpen} />
    </header>
  );
}
