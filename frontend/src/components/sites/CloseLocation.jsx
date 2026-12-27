import { useState } from "react";
import { toast } from "sonner";
import { Storefront } from "@phosphor-icons/react";

import api from "@/lib/api";
import { errText } from "@/lib/usePolicy";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PeoplePicker } from "@/components/PeoplePicker";

const LABELS = [["workers", "assigned workers and contractors"], ["corrective_actions", "incomplete corrective actions"], ["open_incidents", "unresolved incidents"],
  ["open_investigations", "open investigations"], ["assets", "registered assets"], ["scheduled_inspections", "scheduled inspections"], ["automations", "recurring automations"],
  ["regulator_cases", "open regulator submissions (stay completable)"]];

// Closing a location is its own workflow: see every open item, decide where it goes, see the money and the date, then close.
export function CloseLocation({ site, sites, onDone }) {
  const [p, setP] = useState(null);
  const [f, setF] = useState({ mode: "permanent", effective_date: new Date().toISOString().slice(0, 10), reassign_workers_to: "", release_workers: false, to: null });
  const [busy, setBusy] = useState(false);
  const closed = ["closed", "paused"].includes(site.status) || site.closure_scheduled;
  const open = async () => {
    try { setP((await api.post(`/locations/${site.site_id}/closure-preview`)).data); } catch (e) { toast.error(errText(e)); }
  };
  const reopen = async () => {
    try {
      const pv = (await api.post(`/locations/${site.site_id}/reopen`, {})).data;
      if (!window.confirm(pv.message)) return;
      await api.post(`/locations/${site.site_id}/reopen`, { confirm: true }); toast.success(`${site.name} reopened`); onDone?.();
    } catch (e) { toast.error(e?.response?.data?.detail?.message || errText(e)); }
  };
  const close = async () => {
    setBusy(true);
    try {
      const to = f.to?.user_id ? { user_id: f.to.user_id, name: f.to.display_name || f.to.name } : undefined;
      const r = await api.post(`/locations/${site.site_id}/closure`, { mode: f.mode, effective_date: f.effective_date, reassign_workers_to: f.reassign_workers_to || undefined, release_workers: f.release_workers, transfer_actions_to: to });
      toast.success(r.data.message); setP(null); onDone?.();
    } catch (e) { toast.error(e?.response?.data?.detail?.message || errText(e)); } finally { setBusy(false); }
  };
  if (closed) return <button onClick={reopen} className="p-2 rounded hover:bg-muted text-[13px] font-semibold text-brand-700" data-testid={`reopen-site-${site.site_id}`}>Reopen</button>;
  const imp = p?.impact || {};
  const needsPerson = imp.corrective_actions || imp.open_investigations;
  return (
    <>
      <button onClick={open} className="p-2 rounded hover:bg-muted" aria-label={`Close ${site.name}`} title="Close location" data-testid={`close-site-${site.site_id}`}><Storefront size={16} /></button>
      <Dialog open={!!p} onOpenChange={(o) => !o && setP(null)}>
        <DialogContent className="rounded-md max-w-lg border-border-strong" data-testid="close-site-dialog">
          <DialogHeader><DialogTitle className="font-display text-2xl">Close {site.name}?</DialogTitle></DialogHeader>
          {p && <div className="space-y-3 text-[14px]">
            <p className="font-semibold" data-testid="close-site-impact">{LABELS.filter(([k]) => imp[k]).map(([k, l]) => `${imp[k]} ${l}`).join(" · ") || "Nothing open at this location."}</p>
            <p>Choose how to handle these before closing.</p>
            <div className="grid grid-cols-2 gap-2">
              {[["permanent", "Close permanently"], ["temporary", "Pause temporarily"]].map(([v, l]) => (
                <label key={v} className={`border-2 rounded-md px-3 py-2 cursor-pointer ${f.mode === v ? "border-brand bg-brand-50" : "border-border"}`}>
                  <input type="radio" className="mr-2" checked={f.mode === v} onChange={() => setF({ ...f, mode: v })} data-testid={`close-mode-${v}`} />{l}</label>
              ))}
            </div>
            <label className="block font-semibold">Effective date<span className="req-tag ml-1">Required</span>
              <input type="date" value={f.effective_date} onChange={(e) => setF({ ...f, effective_date: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong font-normal" data-testid="close-effective" /></label>
            {imp.workers > 0 && <label className="block font-semibold">Reassign workers to
              <select value={f.reassign_workers_to} onChange={(e) => setF({ ...f, reassign_workers_to: e.target.value, release_workers: !e.target.value && f.release_workers })} className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong font-normal" data-testid="close-reassign-site">
                <option value="">Choose a location</option>{sites.filter((s) => s.site_id !== site.site_id).map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}</select>
              <span className="flex items-center gap-2 mt-1 font-normal"><input type="checkbox" checked={f.release_workers} onChange={(e) => setF({ ...f, release_workers: e.target.checked })} data-testid="close-release" />Release them without a new location</span></label>}
            {needsPerson > 0 && <div><p className="font-semibold mb-1">Transfer outstanding actions to<span className="req-tag ml-1">Required</span></p><PeoplePicker value={f.to} onChange={(v) => setF({ ...f, to: v })} testId="close-transfer" /></div>}
            {p.financial_effect && <p className="rounded-md bg-surface-sunken px-3 py-2" data-testid="close-financial">{p.financial_effect}</p>}
            <ul className="text-[13px] text-ink-secondary list-disc pl-5">{p.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setP(null)}>Cancel</Button>
              <Button onClick={close} disabled={busy} data-testid="close-site-confirm">{f.mode === "permanent" ? "Close Location" : "Pause Location"}</Button></div>
          </div>}
        </DialogContent>
      </Dialog>
    </>
  );
}
