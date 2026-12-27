import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle, Circle, X } from "@phosphor-icons/react";
import { useCapabilities } from "@/context/CapabilitiesContext";

const STEPS = [
  ["workers", "Add your first worker", "30 seconds", "/dashboard/workers?new=1"],
  ["credential", "Upload a credential", "1 minute", "/dashboard/licences?new=1"],
  ["document", "Generate your first document", "1 minute", "/dashboard/ai-docs"],
  ["invite", "Invite your safety manager", "30 seconds", "/dashboard/settings?tab=team"],
];

export default function SetupChecklist() {
  const { caps } = useCapabilities();
  const [hidden, setHidden] = useState(() => localStorage.getItem("sb_setup_dismissed") === "1");
  const [open, setOpen] = useState(() => localStorage.getItem("sb_setup_min") === "0");
  if (hidden || !caps || caps.account?.state === "view_only") return null;
  const done = { workers: (caps.usage?.workers || 0) > 0 };
  const count = STEPS.filter(([k]) => done[k]).length;
  if (!open) return (
    <button type="button" onClick={() => { localStorage.setItem("sb_setup_min", "0"); setOpen(true); }} className="hidden lg:inline-flex fixed right-[23rem] bottom-1 z-40 h-8 px-3 items-center gap-2 rounded-full bg-surface border border-border-strong shadow-md text-[13px] font-semibold" aria-expanded="false" data-testid="setup-checklist-pill">
      <CheckCircle size={15} aria-hidden="true" />Get set up {count}/{STEPS.length}
    </button>
  );
  return (
    <aside className="hidden md:block fixed right-4 bottom-32 z-30 w-72 bg-surface border border-border-subtle rounded-lg shadow-md p-4" aria-label="Setup checklist" data-testid="setup-checklist">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-[14px] flex-1">Get set up</p>
        <button type="button" onClick={() => { localStorage.setItem("sb_setup_min", "1"); setOpen(false); }} className="h-8 px-2 rounded-md hover:bg-surface-hover text-[12.5px] font-semibold" aria-label="Minimise setup checklist" data-testid="setup-minimise">Minimise</button>
        <button type="button" onClick={() => { localStorage.setItem("sb_setup_dismissed", "1"); setHidden(true); }} aria-label="Dismiss setup checklist" className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-surface-hover" data-testid="setup-dismiss"><X size={14} /></button>
      </div>
      <ul className="mt-2 space-y-1">
        {STEPS.map(([k, label, time, to]) => (
          <li key={k}>
            <Link to={to} className="flex items-center gap-2 h-9 px-1 rounded-md hover:bg-surface-hover text-[13.5px]" data-testid={`setup-step-${k}`}>
              {done[k] ? <CheckCircle size={16} weight="fill" className="text-success" aria-label="Done" /> : <Circle size={16} className="text-ink-muted" aria-hidden="true" />}
              <span className="flex-1">{label}</span><span className="text-[12px] text-ink-muted">{time}</span>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
