import { Textarea } from "@/components/ui/textarea";
import DeleteDialog from "@/components/DeleteDialog";
import { CredentialReview } from "@/components/worker/WorkerTools";
import { usePolicy, errText } from "@/lib/usePolicy";
import { notify, fmtDate } from "@/lib/notify";
import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { IdentificationBadge, Plus, Trash, Warning } from "@phosphor-icons/react";
import { toast } from "sonner";
import { EditRecordButton, RecordHistoryButton } from "@/components/RecordHistory";
import { DateInput } from "@/components/DateInput";

const LIC_TYPES = [
  { v: "white_card", l: "White Card" },
  { v: "electrical_licence", l: "Electrical Licence" },
  { v: "plumbing_licence", l: "Plumbing Licence" },
  { v: "high_risk_work", l: "High-Risk Work Licence" },
  { v: "first_aid", l: "First Aid Certificate" },
  { v: "working_at_heights", l: "Working at Heights" },
  { v: "confined_space", l: "Confined Space Entry" },
  { v: "asbestos_removal", l: "Asbestos Removal" },
  { v: "other", l: "Other" },
];

const statusBadge = (s) => ({
  expired: "bg-red-600 text-white",
  expiring_soon: "bg-highlight-tint text-ink",
  active: "bg-emerald-600 text-white",
}[s] || "bg-muted");

export default function Licences() {
  const [items, setItems] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ worker_id: "", licence_type: "white_card", licence_number: "", issuing_authority: "", expiry_date: "" });

  const load = async () => {
    const [a, b] = await Promise.all([api.get("/licences"), api.get("/workers")]);
    setItems(a.data); setWorkers(b.data);
  };
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.worker_id) { toast.error("Pick a worker first"); return; }
    try {
      await api.post("/licences", form);
      toast.success("Licence added");
      setOpen(false);
      setForm({ worker_id: "", licence_type: "white_card", licence_number: "", issuing_authority: "", expiry_date: "" });
      load();
    } catch { toast.error("Failed"); }
  };

  const [del, setDel] = useState(null);
  const [rej, setRej] = useState(null);
  const pol = usePolicy();
  const canVerify = pol.caps.includes("verify");
  const verify = async (l, decision) => {
    if (decision === "rejected" && !rej) { setRej({ l, note: "" }); return; }
    const note = decision === "rejected" ? rej.note : "";
    setRej(null);
    try { await api.post(`/licences/${l.licence_id}/verify`, { decision, note }); notify("edited", `Credential ${decision}`, `${workerName(l.worker_id)}: ${l.licence_type} is now ${decision}.`); load(); }
    catch (e) { notify("gap", "Not changed", errText(e)); }
  };
  const workerName = (id) => workers.find((w) => w.worker_id === id)?.name || "—";
  const sorted = [...items].sort((a, b) => (a.days_until_expiry ?? 1e9) - (b.days_until_expiry ?? 1e9));

  return (
    <div className="space-y-6" data-testid="licences-page">
      <DeleteDialog type="credential" id={del} open={!!del} onClose={() => setDel(null)} onDone={load} />
      <Dialog open={!!rej} onOpenChange={(v) => !v && setRej(null)}>
        <DialogContent className="bg-surface max-w-md" data-testid="reject-dialog">
          <DialogHeader><DialogTitle>Reject This Credential</DialogTitle></DialogHeader>
          <label className="block text-[13.5px] font-medium">Why is it rejected?<span className="req-tag">Required</span>
            <Textarea rows={3} className="mt-1.5" value={rej?.note || ""} onChange={(e) => setRej({ ...rej, note: e.target.value })} data-testid="reject-note" /></label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setRej(null)}>Cancel</Button><Button disabled={!rej?.note?.trim()} onClick={() => verify(rej.l, "rejected")} data-testid="reject-confirm">Reject</Button></div>
        </DialogContent>
      </Dialog>
      <CredentialReview />
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-border pb-6">
        <div>
<h1 className="font-display text-4xl font-semibold mt-1">Licence Register</h1>
          <p className="text-muted-foreground mt-2 max-w-xl">Every ticket tracked. Auto-alerts before expiry.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          {pol.can_edit && <DialogTrigger asChild>
            <Button className="btn-sharp h-12 bg-brand text-white hover:bg-brand-hover" disabled={workers.length === 0} data-testid="open-licence-dialog"><Plus className="mr-2" weight="bold" />Add Credential</Button>
          </DialogTrigger>}
          <DialogContent className="rounded-md max-w-md border-border-strong">
            <DialogHeader><DialogTitle className="font-display text-2xl">Add licence</DialogTitle></DialogHeader>
            <form onSubmit={submit} className="space-y-3">
              <div><Label className="label-eyebrow">Worker <span className="req-tag">Required</span></Label>
                <Select value={form.worker_id} onValueChange={(v) => setForm({ ...form, worker_id: v })}>
                  <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="lic-worker"><SelectValue placeholder="Select worker" /></SelectTrigger>
                  <SelectContent>{workers.map((w) => <SelectItem key={w.worker_id} value={w.worker_id}>{w.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label className="label-eyebrow">Licence type <span className="req-tag">Required</span></Label>
                <Select value={form.licence_type} onValueChange={(v) => setForm({ ...form, licence_type: v })}>
                  <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="lic-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{LIC_TYPES.map((t) => <SelectItem key={t.v} value={t.v}>{t.l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label className="label-eyebrow">Licence number <span className="req-tag">Required</span></Label><Input data-testid="lic-num" required value={form.licence_number} onChange={(e) => setForm({ ...form, licence_number: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
              <div><Label className="label-eyebrow">Issuing authority <span className="req-tag">Required</span></Label><Input data-testid="lic-auth" required value={form.issuing_authority} onChange={(e) => setForm({ ...form, issuing_authority: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
              <div><Label className="label-eyebrow">Expiry date <span className="req-tag">Required</span></Label><DateInput data-testid="lic-exp" required value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" className="btn-sharp border-border-strong" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" className="btn-sharp bg-brand text-white hover:bg-brand-hover" data-testid="lic-submit">Submit</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {workers.length === 0 && (
        <div className="bg-highlight-tint border border-border-strong p-4 flex items-center gap-3">
          <Warning weight="fill" /> <span className="text-sm font-bold">Add workers first before tracking their licences.</span>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="border-2 border-dashed border-border p-16 text-center">
          <IdentificationBadge size={48} weight="duotone" className="mx-auto opacity-40" />
          <div className="font-display text-xl font-bold mt-4">No licences tracked</div>
        </div>
      ) : (
        <div className="bg-background border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface border border-border-subtle rounded-lg text-ink">
              <tr>
                {["Worker", "Licence", "Number", "Authority", "Expiry", "Status", ""].map((h) => (
                  <th key={h} className="text-left px-4 py-3 label-eyebrow text-warning">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((l) => (
                <tr key={l.licence_id} className="border-t border-border" data-testid={`licence-${l.licence_id}`}>
                  <td className="px-4 py-3 font-bold">{workerName(l.worker_id)}</td>
                  <td className="px-4 py-3">{(LIC_TYPES.find((t) => t.v === l.licence_type) || { l: l.licence_type }).l}</td>
                  <td className="px-4 py-3 font-mono text-xs">{l.licence_number}</td>
                  <td className="px-4 py-3 text-muted-foreground">{l.issuing_authority || "—"}</td>
                  <td className="px-4 py-3">{fmtDate(l.expiry_date)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block px-2 py-1 text-[10px] font-bold ${statusBadge(l.status)}`}>
                      {l.days_until_expiry === 0 ? "EXPIRES TODAY" : (l.status || "active").replace(/_/g, ' ').toUpperCase()}
                    </span>
                    {l.days_until_expiry != null && (
                      <div className="text-[14px] text-ink-secondary mt-1">{l.days_until_expiry < 0 ? `Expired ${-l.days_until_expiry} ${l.days_until_expiry === -1 ? "day" : "days"} ago` : l.days_until_expiry === 0 ? "Expires today" : `${l.days_until_expiry} ${l.days_until_expiry === 1 ? "day" : "days"} left`}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className={`inline-flex items-center h-6 px-2 mr-2 rounded-sm text-[11px] font-semibold ${l.verification_status === "verified" ? "bg-success-tint text-success" : l.verification_status === "rejected" ? "bg-danger/10 text-danger" : "bg-warning-tint text-warning"}`} data-testid={`licence-verif-${l.licence_id}`}>{l.verification_status === "verified" ? "Verified" : l.verification_status === "rejected" ? "Rejected" : "Not verified"}</span>
                    {canVerify && l.verification_status !== "verified" && <Button variant="outline" size="sm" className="mr-1" onClick={() => verify(l, "verified")} data-testid={`licence-verify-${l.licence_id}`}>Verify</Button>}
                    {canVerify && l.verification_status !== "rejected" && <Button variant="ghost" size="sm" className="mr-1" onClick={() => verify(l, "rejected")} data-testid={`licence-reject-${l.licence_id}`}>Reject</Button>}
                    {pol.can_edit && <EditRecordButton type="credential" record={l} idKey="licence_id" onSaved={load} fields={[["licence_type", "Credential type"], ["licence_number", "Number"], ["issue_date", "Issue date", "date"], ["expiry_date", "Expiry date", "date"]]} />}
                    <RecordHistoryButton type="credential" id={l.licence_id} onChanged={load} />
                    {pol.can_edit && <Button variant="ghost" size="sm" onClick={() => setDel(l.licence_id)} className="text-destructive" aria-label="Remove credential" data-testid={`licence-del-${l.licence_id}`}><Trash /></Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
