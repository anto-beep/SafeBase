import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRinging, CalendarCheck, EnvelopeSimple } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ReadyHistory } from "@/pages/siteops/Passport";

// One tap: remind everyone with a login who has not checked in ready today.
export function CrewNudge({ crew }) {
  const [busy, setBusy] = useState(false);
  const waiting = (crew || []).filter((w) => w.has_login && !w.ready_today).length;
  const send = async () => {
    setBusy(true);
    try { const r = await api.post("/crew/nudge", {}); toast.success(r.data.message); }
    catch (e) { toast.error(e?.response?.data?.detail?.message || "Reminder not sent"); } finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={send} disabled={busy || !waiting} className="h-10 px-4 rounded-md inline-flex items-center gap-2 bg-brand text-ink-inverse text-[14px] font-semibold disabled:opacity-50" data-testid="crew-nudge-btn">
      <BellRinging size={16} aria-hidden="true" />{busy ? "Sending…" : `Remind ${waiting} Not Checked In`}</button>
  );
}

// Preview of the Monday email, with a button to send it now.
export function WeeklyReport() {
  const [r, setR] = useState(null);
  useEffect(() => { api.get("/crew/weekly-report").then((x) => setR(x.data)).catch(() => setR(false)); }, []);
  if (!r) return null;
  const send = () => api.post("/crew/weekly-report/send").then((x) => toast.success(`Sent to ${x.data.sent_to}`)).catch(() => toast.error("Email not sent"));
  return (
    <section className="bg-surface border border-border-subtle rounded-lg p-5 sm:p-6" data-testid="weekly-crew-report">
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <h2 className="font-display text-[20px] font-semibold">Weekly Crew Report</h2>
        <button type="button" onClick={send} className="h-10 px-4 rounded-md border border-border-strong inline-flex items-center gap-2 text-[14px] font-semibold" data-testid="weekly-report-send"><EnvelopeSimple size={16} aria-hidden="true" />Email Me Now</button>
      </div>
      <p className="text-[14px] text-ink-secondary mt-1">Emailed every Monday morning. Week from {r.week_from}.</p>
      <div className="mt-3 grid sm:grid-cols-3 gap-4 text-[15px]">
        <div data-testid="weekly-checkins"><p className="font-semibold">{r.checkins} check-ins</p><ul className="text-[14px] text-ink-secondary">{r.checkins_by_person.slice(0, 6).map(([n, c]) => <li key={n}>{n}: {c} days</li>)}</ul></div>
        <div data-testid="weekly-expiring"><p className="font-semibold">{r.expiring_credentials.length} credentials expired or expiring</p><ul className="text-[14px] text-ink-secondary">{r.expiring_credentials.slice(0, 6).map((e, i) => <li key={i}>{e.name}: {e.type}, {e.expiry_date}</li>)}</ul></div>
        <div data-testid="weekly-overdue"><p className="font-semibold">{r.overdue_actions.length} overdue actions</p><ul className="text-[14px] text-ink-secondary">{r.overdue_actions.slice(0, 6).map((a, i) => <li key={i}>{a.title}</li>)}</ul></div>
      </div>
    </section>
  );
}

// Supervisors open a worker's past ready-to-start check-ins from their profile card.
export function ReadyHistoryButton({ worker }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-9 w-9 inline-flex items-center justify-center rounded-md hover:bg-brand-50" aria-label={`Ready history for ${worker.name}`} title="Ready history" data-testid={`worker-ready-history-${worker.worker_id}`}><CalendarCheck size={18} /></button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl" data-testid="ready-history-dialog"><DialogTitle>{worker.name}</DialogTitle>{open && <ReadyHistory workerId={worker.worker_id} />}</DialogContent>
      </Dialog>
    </>
  );
}
