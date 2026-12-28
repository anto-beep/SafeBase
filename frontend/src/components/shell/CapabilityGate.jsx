import { Link } from "react-router-dom";
import { LockSimple } from "@phosphor-icons/react";

export default function CapabilityGate({ module }) {
  return (
    <div className="max-w-xl mx-auto mt-16 surface-card p-8" data-testid="capability-gate">
      <span className="inline-flex w-10 h-10 rounded-md bg-surface-sunken items-center justify-center"><LockSimple size={20} aria-hidden="true" /></span>
      {module.reason === "role" ? <>
        <h1 className="page-title mt-4">{module.label} is managed by your supervisor</h1>
        <p className="mt-2 text-ink-secondary" data-testid="capability-gate-role">Your access does not include this area. Ask your supervisor or manager if you need something from it.</p>
      </> : <>
        <h1 className="page-title mt-4">{module.label} is not part of this account</h1>
        <p className="mt-2 text-ink-secondary">{module.description}</p>
        <p className="mt-3 text-[13.5px] text-ink-muted" data-testid="capability-gate-industries">Used by: {module.industries.join(", ")}.</p>
      </>}
      <Link to="/dashboard" className="inline-flex mt-6 h-10 items-center px-4 rounded-md bg-brand text-ink-inverse text-[14px] font-medium hover:bg-brand-hover" data-testid="capability-gate-back">Back to overview</Link>
    </div>
  );
}
