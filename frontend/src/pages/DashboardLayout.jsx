import { usePolicy } from "@/lib/usePolicy";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { LockSimple } from "@phosphor-icons/react";
import { CapabilitiesProvider, findModule, useCapabilities } from "@/context/CapabilitiesContext";
import SetupChecklist from "@/components/shell/SetupChecklist";
import Sidebar from "@/components/shell/Sidebar";
import TopHeader from "@/components/shell/TopHeader";
import CommandPalette, { useCommandPalette } from "@/components/shell/CommandPalette";
import CapabilityGate from "@/components/shell/CapabilityGate";
import { AppFooter, MobileTabBar } from "@/components/shell/AppFooter";
import ViewOnlyBanner from "@/components/shell/ViewOnlyBanner";
import ScreenInsights from "@/components/shell/ScreenInsights";
import { TrainingBanner } from "@/components/shell/HeaderExtras";
import { PageDrafts } from "@/components/drafts/DraftsList";
import useStartOfForm from "@/lib/useStartOfForm";

function PlanLocked({ item, current }) {
  return (
    <section className="max-w-2xl rounded-2xl border-[3px] border-brand-800 bg-surface p-8" data-testid="plan-locked">
      <span className="w-12 h-12 rounded-xl bg-brand-50 text-brand-800 inline-flex items-center justify-center"><LockSimple size={26} weight="fill" aria-hidden="true" /></span>
      <h1 className="mt-4 font-display font-bold text-[28px]">{item.label} is part of the {item.locked} plan</h1>
      <p className="mt-2 text-[16px] text-ink-secondary">You are on {current}. Change plan to use {item.label.toLowerCase()}. Everything you already have stays exactly as it is.</p>
      <Link to="/dashboard/settings?tab=billing" className="mt-6 inline-flex h-11 items-center px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid="plan-locked-cta">Compare plans</Link>
    </section>
  );
}

function GatedOutlet() {
  const { caps } = useCapabilities();
  const { pathname } = useLocation();
  if (!caps) return <div className="space-y-3" aria-busy="true" data-testid="page-loading">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-lg bg-surface-sunken animate-pulse" />)}</div>;
  const mod = findModule(caps, pathname);
  if (mod && !mod.allowed && mod.group !== "settings") return <CapabilityGate module={mod} />;
  const locked = caps.nav.flatMap((g) => g.items).find((i) => i.locked && (pathname === i.path.split("?")[0] || pathname.startsWith(`${i.path.split("?")[0]}/`)));
  if (locked) return <PlanLocked item={locked} current={caps.account_plan_label} />;
  return <Outlet />;
}

function Shell() {
  const pol = usePolicy();
  const [paletteOpen, setPaletteOpen] = useCommandPalette();
  const [rail, setRail] = useState(() => localStorage.getItem("sb_nav_rail") === "1");
  const toggleRail = () => { localStorage.setItem("sb_nav_rail", rail ? "0" : "1"); setRail(!rail); };
  const { caps } = useCapabilities();
  const { pathname } = useLocation();
  const readOnly = caps?.account?.state === "view_only" && !pathname.startsWith("/dashboard/settings");
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useStartOfForm();

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-surface px-3 py-2 rounded-md">Skip to content</a>
      <TopHeader onSearch={() => setPaletteOpen(true)} />
      <Sidebar rail={rail} onToggleRail={toggleRail} />
      <main id="main" data-readonly={readOnly ? "true" : undefined} className={`pt-14 min-h-screen transition-[margin] duration-200 ${rail ? "lg:ml-16" : "lg:ml-60"}`}>
        <TrainingBanner />
        <ViewOnlyBanner />
        <div className="px-4 lg:px-8 2xl:px-12 py-6 pb-28 lg:pb-16 w-full">
          <ScreenInsights />
          <PageDrafts pathname={pathname} />
          <GatedOutlet />
        </div>
      </main>
      {pol.can_edit && <SetupChecklist />}
      <AppFooter />
      <MobileTabBar />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

export default function DashboardLayout() {
  return (
    <CapabilitiesProvider>
      <Shell />
    </CapabilitiesProvider>
  );
}
