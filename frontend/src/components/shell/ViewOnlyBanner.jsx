import { useState } from "react";
import { Link } from "react-router-dom";
import { LockSimple, X } from "@phosphor-icons/react";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { VIEW_ONLY_MESSAGE } from "@/lib/api";

export default function ViewOnlyBanner() {
  const { caps } = useCapabilities();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem("sb_view_only_banner") === "1");
  if (caps?.account?.state !== "view_only" || hidden) return null;
  const dismiss = () => { sessionStorage.setItem("sb_view_only_banner", "1"); setHidden(true); };
  return (
    <div role="status" className="sticky top-14 z-20 flex items-center gap-3 px-4 lg:px-8 h-11 bg-locked-surface border-b border-locked-border text-locked-ink text-[13.5px]" data-testid="view-only-banner">
      <LockSimple size={16} aria-hidden="true" />
      <span className="flex-1">{VIEW_ONLY_MESSAGE} Everything you created is still here and can be exported.</span>
      <Link to="/dashboard/settings?tab=billing" className="font-semibold text-brand hover:underline" data-testid="view-only-choose-plan">Choose a plan</Link>
      <button type="button" onClick={dismiss} aria-label="Dismiss for this session" className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-surface-hover" data-testid="view-only-dismiss"><X size={14} /></button>
    </div>
  );
}

/** Wrap a write control: in view only it stays in place, readable, inert, and explains itself. */
export function WriteGuard({ children }) {
  const { caps } = useCapabilities();
  if (caps?.can_write !== false) return children;
  return (
    <span className="relative inline-flex group" tabIndex={0} aria-label={VIEW_ONLY_MESSAGE} data-testid="write-guard">
      <span className="pointer-events-none opacity-70" aria-hidden="true">{children}</span>
      <span role="tooltip" className="invisible group-hover:visible group-focus:visible absolute top-full right-0 mt-1 w-64 z-30 rounded-md bg-ink text-ink-inverse text-[12px] p-2 shadow-md">{VIEW_ONLY_MESSAGE}</span>
    </span>
  );
}
