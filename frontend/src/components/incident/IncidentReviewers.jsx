import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Stethoscope, Trash, Plus } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const sel = "h-11 w-full px-3 rounded-md border border-border-strong bg-surface text-[15px]";

// Care industries: who receives and investigates incidents reported by others.
export default function IncidentReviewers() {
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [sites, setSites] = useState([]);
  useEffect(() => {
    api.get("/incident-reviewers").then((r) => { setD(r.data); setRows(r.data.reviewers); }).catch(() => setD(false));
    api.get("/sites").then((r) => setSites(r.data || [])).catch(() => {});
  }, []);
  if (!d) return null;
  const set = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = () => api.put("/incident-reviewers", { reviewers: rows.filter((r) => r.user_id) })
    .then((r) => { setD({ ...d, reviewers: r.data.reviewers }); setRows(r.data.reviewers); setOpen(false); toast.success("Incident reviewers saved"); })
    .catch((e) => toast.error(e?.response?.data?.detail || "Not saved"));
  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 flex flex-wrap items-center gap-4" data-testid="incident-reviewers">
      <span className="w-11 h-11 rounded-xl bg-brand-50 text-brand-700 inline-flex items-center justify-center"><Stethoscope size={22} weight="duotone" aria-hidden="true" /></span>
      <div className="flex-1 min-w-[220px]"><h2 className="font-display text-[20px] font-semibold">Incident Reviewers</h2>
        <p className="text-[14.5px] text-ink-secondary">{d.reviewers.length ? d.reviewers.map((r) => `${r.name} (${r.title})`).join(", ") : "No one named yet. Reports go to the Team Leaders assigned to each site."}</p></div>
      {d.can_edit && <Button variant="outline" className="h-11" onClick={() => { setRows(d.reviewers); setOpen(true); }} data-testid="incident-reviewers-edit">Choose Reviewers</Button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-surface max-w-3xl w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto" data-testid="incident-reviewers-dialog">
          <DialogHeader><DialogTitle className="font-display text-[24px]">Incident Reviewers</DialogTitle>
            <DialogDescription className="text-[15px]">Give Registered Nurses, Team Leaders or investigators access to incidents reported at their sites. Any worker can still report. Each new report is sent to the matching reviewers and site Team Leaders, and the first named reviewer becomes the investigator for reports made by workers. Confidential reports are never routed.</DialogDescription></DialogHeader>
          <ul className="space-y-3 mt-2">
            {rows.map((r, i) => (
              <li key={i} className="grid md:grid-cols-[1fr_200px_1fr_auto] gap-3 items-start rounded-xl border border-border-subtle p-3" data-testid={`reviewer-row-${i}`}>
                <select className={sel} value={r.user_id || ""} onChange={(e) => set(i, "user_id", e.target.value)} aria-label="Person" data-testid={`reviewer-person-${i}`}>
                  <option value="">Choose a person</option>{d.people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}</select>
                <select className={sel} value={r.title || "Registered Nurse"} onChange={(e) => set(i, "title", e.target.value)} aria-label="Title" data-testid={`reviewer-title-${i}`}>
                  {d.titles.map((t) => <option key={t}>{t}</option>)}</select>
                <select multiple className={`${sel} h-24 py-1`} value={r.site_ids || []} onChange={(e) => set(i, "site_ids", [...e.target.selectedOptions].map((o) => o.value))} aria-label="Sites (none selected means all sites)" data-testid={`reviewer-sites-${i}`}>
                  {sites.map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}</select>
                <Button variant="ghost" className="h-11" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove reviewer" data-testid={`reviewer-remove-${i}`}><Trash size={18} /></Button>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-ink-secondary">Leave sites empty to cover every site. Hold Ctrl or Command to choose several.</p>
          <div className="flex justify-between gap-3 mt-2">
            <Button variant="outline" className="h-11" onClick={() => setRows([...rows, { user_id: "", title: "Registered Nurse", site_ids: [] }])} data-testid="reviewer-add"><Plus size={16} className="mr-2" />Add Reviewer</Button>
            <Button className="h-11 px-6" onClick={save} data-testid="incident-reviewers-save">Save Reviewers</Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
