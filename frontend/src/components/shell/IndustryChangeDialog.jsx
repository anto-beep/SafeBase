import { useEffect, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const INDUSTRIES = [
  ["trades", "Trades and Construction"], ["hospitality", "Hospitality"], ["transport", "Transport and Logistics"],
  ["healthcare", "Healthcare and Aged Care"], ["retail", "Retail"],
];

function DiffList({ title, items }) {
  if (!items?.length) return null;
  return (
    <div>
      <h4 className="text-[13.5px] font-medium">{title}</h4>
      <ul className="mt-1 text-[13.5px] text-ink-secondary list-disc pl-5">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

export default function IndustryChangeDialog({ open, onOpenChange }) {
  const { user } = useAuth();
  const { caps } = useCapabilities();
  const current = caps?.industry || user?.industry;
  const [target, setTarget] = useState(null);
  const [diff, setDiff] = useState(null);
  const [busy, setBusy] = useState(false);
  const canChange = user?.is_super || user?.super_training || ["owner", "admin", "manager", "safety_lead"].includes(user?.role_variant || "owner");

  useEffect(() => { if (!open) { setTarget(null); setDiff(null); } }, [open]);
  useEffect(() => {
    if (!target) return;
    setDiff(null);
    api.get("/capabilities/industry-change", { params: { to: target } }).then((r) => setDiff(r.data)).catch(() => {});
  }, [target]);

  const confirm = async () => {
    setBusy(true);
    try {
      await api.patch("/auth/me/industry", { industry: target });
      window.location.assign("/dashboard");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="industry-change-dialog">
        <DialogHeader>
          <DialogTitle>Change the account's industry</DialogTitle>
          <DialogDescription>Industry decides which modules exist, which documents generate, which credentials are tracked and which regulator clocks run.</DialogDescription>
        </DialogHeader>
        {!canChange && <p className="text-[13.5px]">Only the owner or a manager can change the industry.</p>}
        {canChange && (
          <div className="grid grid-cols-1 gap-1" role="radiogroup" aria-label="Industry">
            {INDUSTRIES.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={target === k} disabled={k === current}
                onClick={() => setTarget(k)}
                className={`flex items-center gap-2 h-10 px-3 rounded-md border text-left text-[14px] ${target === k ? "border-brand bg-brand-tint" : "border-border-subtle hover:bg-surface-hover"} disabled:opacity-60`}
                data-testid={`industry-option-${k}`}>
                <span className={`w-[3px] h-5 rounded-full bg-industry-${k}`} aria-hidden="true" />
                {label}{k === current && <span className="ml-auto text-[12px] text-ink-muted">Current</span>}
              </button>
            ))}
          </div>
        )}
        {diff && (
          <div className="space-y-3 rounded-lg bg-surface-sunken p-4" data-testid="industry-change-diff">
            <p className="text-[13.5px] font-medium">From {diff.from} to {diff.to}, this will change:</p>
            <DiffList title="Modules added" items={diff.modules_added} />
            <DiffList title="Modules removed from the menu" items={diff.modules_removed} />
            <DiffList title="Documents you can generate" items={diff.documents_added} />
            <DiffList title="Credentials tracked" items={diff.credentials_tracked} />
            <DiffList title="Regulator clocks" items={diff.pipelines} />
            <p className="text-[12px] text-ink-muted">{diff.note}</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="industry-change-cancel">Keep {caps?.industry_label || "current industry"}</Button>
          <Button disabled={!diff || busy} onClick={confirm} data-testid="industry-change-confirm">{busy ? "Changing…" : diff ? `Change to ${diff.to}` : "Choose an industry"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
