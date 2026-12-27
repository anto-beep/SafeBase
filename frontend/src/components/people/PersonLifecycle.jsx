import { useState } from "react";
import { toast } from "sonner";
import { SignOut, Prohibit, Trash } from "@phosphor-icons/react";

import api from "@/lib/api";
import { errText } from "@/lib/usePolicy";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PeoplePicker } from "@/components/PeoplePicker";

const today = () => new Date().toISOString().slice(0, 10);
const detail = (e) => e?.response?.data?.detail;
const pick = (v) => (v?.user_id ? { user_id: v.user_id, name: v.display_name || v.name } : null);

function Checklist({ p }) {
  const c = p.checklist;
  const rows = [["Open corrective actions", c.actions.length], ["Open investigations", c.investigations.length], ["Credentials to archive (expiry dates kept)", c.credentials],
    ["Unfinished training", c.training], ["Regulator approvals", c.regulator_approvals]];
  return (
    <ul className="divide-y divide-border border border-border rounded-md text-[14px]" data-testid="offboard-checklist">
      {rows.map(([l, n]) => <li key={l} className="px-3 py-2 flex justify-between"><span>{l}</span><span className="font-mono font-semibold">{n}</span></li>)}
    </ul>
  );
}

// Three distinct actions, never one button: suspend a login, offboard on a date, or delete (refused for anyone on an issued record).
export function PersonLifecycle({ worker, onDone }) {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState(null);
  const [end, setEnd] = useState(today());
  const [to, setTo] = useState(null);
  const [busy, setBusy] = useState(false);
  const wid = worker.worker_id;
  const preview = async (target = to) => {
    try { setP((await api.post(`/people/${wid}/offboard-preview`, { reassign_to: pick(target) })).data); } catch (e) { toast.error(errText(e)); }
  };
  const start = () => { setOpen(true); setP(null); preview(null); };
  const offboard = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/people/${wid}/offboard`, { end_date: end, reassign_to: pick(to), fallback_queue: !pick(to) });
      toast.success(r.data.message); setOpen(false); onDone?.();
    } catch (e) { toast.error(detail(e)?.message || errText(e)); } finally { setBusy(false); }
  };
  const suspend = async () => {
    try { const r = await api.post(`/memberships/${worker.linked_user_id}/suspend`, {}); toast.success(r.data.message); onDone?.(); } catch (e) { toast.error(detail(e)?.message || errText(e)); }
  };
  const del = async () => {
    try { await api.delete(`/people/${wid}`); toast.success(`${worker.name} deleted`); onDone?.(); } catch (e) { toast.error(detail(e)?.message || errText(e)); }
  };
  const hard = (p?.blockers || []).filter((b) => !b.soft);
  const needsTarget = p && (p.checklist.actions.length || p.checklist.investigations.length);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={start} title="Offboard" aria-label={`Offboard ${worker.name}`} data-testid={`worker-offboard-${wid}`}><SignOut /></Button>
      {worker.linked_user_id && <Button variant="ghost" size="sm" onClick={suspend} title="Suspend login" aria-label={`Suspend login for ${worker.name}`} data-testid={`worker-suspend-${wid}`}><Prohibit /></Button>}
      <Button variant="ghost" size="sm" onClick={del} title="Delete person" aria-label={`Delete ${worker.name}`} data-testid={`worker-delete-${wid}`}><Trash /></Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-md max-w-lg border-border-strong" data-testid="offboard-dialog">
          <DialogHeader><DialogTitle className="font-display text-2xl">Offboard {worker.name}</DialogTitle></DialogHeader>
          {!p ? <p className="text-[14px]">Checking open work…</p> : (
            <div className="space-y-4">
              <Checklist p={p} />
              {hard.map((b) => <p key={b.code} className="rounded-md border-2 border-warning bg-warning-tint px-3 py-2 text-[14px] font-semibold text-warning" data-testid={`offboard-block-${b.code}`}>{b.message}</p>)}
              <label className="block text-[14px] font-semibold">Last day<span className="req-tag ml-1">Required</span>
                <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong font-normal" data-testid="offboard-end-date" /></label>
              {needsTarget > 0 && <div><p className="text-[14px] font-semibold mb-1">Who takes over open items</p>
                <PeoplePicker value={to} onChange={(v) => { setTo(v); preview(v); }} includeMe testId="offboard-reassign" />
                {!pick(to) && <p className="text-[13px] text-ink-secondary mt-1">Leave empty to send them to the owner's queue with an alert.</p>}</div>}
              <p className="text-[14px] text-ink-secondary" data-testid="offboard-billing">{p.billing}</p>
              <p className="text-[13px] text-ink-secondary">Access is revoked now. Names, signatures and evidence on past records stay as they are.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={offboard} disabled={busy || hard.length > 0} data-testid="offboard-confirm">Offboard Person</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Inline impact shown on the add form before save. Saving with this shown is the authorisation.
export function CapacityNotice({ impact, onRequest }) {
  if (!impact) return null;
  const extra = impact.new_cover > 0;
  return (
    <div className={`rounded-md border-2 px-3 py-2 text-[14px] ${impact.hard_limit || extra ? "border-warning bg-warning-tint" : "border-brand-100 bg-brand-50"}`} data-testid="capacity-notice">
      <p>{impact.message}</p>
      {impact.blocked && <p className="font-semibold mt-1">{impact.blocked.message}</p>}
      {extra && !impact.can_authorise && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onRequest} data-testid="capacity-request">Request Additional Capacity</Button>}
    </div>
  );
}
