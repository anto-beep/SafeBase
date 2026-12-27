import { useEffect, useState } from "react";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notify } from "@/lib/notify";
import { Field, errText, inputCls, usePolicy } from "@/lib/usePolicy";
import { DateInput } from "@/components/DateInput";

function EventCard({ e, reload, incidents }) {
  const [pick, setPick] = useState("");
  const pol = usePolicy();
  const attach = async () => { try { await api.post(`/events/${e.event_id}/attach`, { kind: "incident", id: pick }); setPick(""); reload(); } catch (x) { notify("gap", "Not attached", errText(x)); } };
  const detach = async (r) => { await api.post(`/events/${e.event_id}/detach`, { kind: r.kind, id: r.id }); reload(); };
  const close = async () => { await api.patch(`/events/${e.event_id}`, { status: "closed" }); reload(); };
  const t = e.totals;
  return (
    <li className="surface-card p-5" data-testid={`event-${e.event_id}`}>
      <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[12px] text-ink-muted">{e.reference}</span><span className="font-semibold text-[16px]">{e.name}</span><span className="text-[12px] px-2 h-6 inline-flex items-center rounded-sm bg-surface-sunken capitalize">{e.event_type}</span><span className="ml-auto text-[12.5px] capitalize">{e.status}</span></div>
      <dl className="mt-3 grid grid-cols-3 md:grid-cols-6 gap-3 text-[12.5px]" data-testid={`event-totals-${e.event_id}`}>
        {[["Incidents", t.incidents], ["Notifiable", t.notifiable], ["Days lost", t.days_lost], ["People", t.people_affected], ["Sites", t.sites_affected], ["Cost", `$${t.cost.toLocaleString()}`]].map(([k, v]) => <div key={k}><dt className="text-ink-muted">{k}</dt><dd className="font-mono text-[18px]">{v}</dd></div>)}
      </dl>
      <ul className="mt-3 text-[13px] space-y-1">{e.records.map((r) => <li key={r.id} className="flex gap-2"><span className="capitalize text-ink-muted">{r.kind.replace("_", " ")}</span>{r.title}{r.regulator_clock && <span className="text-warning">· {r.regulator_clock}</span>}{pol.can_edit && <button type="button" className="ml-auto text-ink-muted" onClick={() => detach(r)}>Detach</button>}</li>)}</ul>
      {pol.can_edit && e.status !== "closed" && <div className="mt-3 flex gap-2">
        <select className={inputCls} value={pick} onChange={(x) => setPick(x.target.value)} data-testid={`event-pick-${e.event_id}`}><option value="">Attach an incident</option>{incidents.filter((i) => !i.event_id).map((i) => <option key={i.incident_id} value={i.incident_id}>{i.title}</option>)}</select>
        <Button variant="outline" disabled={!pick} onClick={attach} data-testid={`event-attach-${e.event_id}`}>Attach</Button>
        <Button variant="ghost" onClick={close} data-testid={`event-close-${e.event_id}`}>Close Event</Button>
      </div>}
    </li>
  );
}

export default function EventsPage() {
  const [d, setD] = useState(null);
  const [sugg, setSugg] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", event_type: "", start: new Date().toISOString().slice(0, 10), narrative: "" });
  const pol = usePolicy();
  const load = () => { api.get("/events").then((r) => setD(r.data)); api.get("/events-suggestions").then((r) => setSugg(r.data.suggestions)); api.get("/incidents").then((r) => setIncidents(r.data)); };
  useEffect(() => { load(); }, []);
  const create = async (extra = {}) => { try { await api.post("/events", { ...f, ...extra }); setOpen(false); notify("saved", "Event created", "Attach the records it caused."); load(); } catch (e) { notify("gap", "Not created", errText(e)); } };
  const fromSugg = (s) => { setF({ name: `${s.location} ${String(s.incident_type || "incidents").replace("_", " ")}`, event_type: "other", start: s.from, narrative: s.reason, incident_ids: s.incidents.map((i) => i.incident_id) }); setOpen(true); };
  const dismiss = async (s) => { await api.post("/events-suggestions/dismiss", { key: s.key }); load(); };
  return (
    <div data-testid="events-page">
      <PageHeader title="Events" context="One storm, one outbreak, one plant failure. Group the records it caused, see the totals, and keep each regulator clock on its own." action={pol.can_edit && <Button onClick={() => setOpen(true)} data-testid="event-new">New Event</Button>} />
      {sugg.length > 0 && <div className="surface-card p-5 mb-6" data-testid="event-suggestions">
        <p className="font-semibold">Possible Events</p>
        <ul className="mt-2 space-y-2 text-[13.5px]">{sugg.map((s) => <li key={s.key} className="flex flex-wrap items-center gap-2">{s.reason} ({s.from} to {s.to})<Button size="sm" variant="outline" className="ml-auto" onClick={() => fromSugg(s)} data-testid={`sugg-create-${s.key.slice(0, 12)}`}>Group Them</Button><Button size="sm" variant="ghost" onClick={() => dismiss(s)}>Not Related</Button></li>)}</ul>
      </div>}
      <ul className="space-y-4">{d?.events.map((e) => <EventCard key={e.event_id} e={e} reload={load} incidents={incidents} />)}</ul>
      {d?.events.length === 0 && <p className="text-ink-muted">No events yet.</p>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-surface" data-testid="event-dialog">
          <DialogHeader><DialogTitle>New Event</DialogTitle></DialogHeader>
          <Field label="Name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="event-name" /></Field>
          <Field label="Event type" required><select className={inputCls} value={f.event_type} onChange={(e) => setF({ ...f, event_type: e.target.value })} data-testid="event-type"><option value="">Choose</option>{d?.types.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
          <Field label="Started" required><DateInput className={inputCls} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} data-testid="event-start" /></Field>
          <Field label="What happened"><textarea rows={3} className={`${inputCls} h-auto py-2`} value={f.narrative} onChange={(e) => setF({ ...f, narrative: e.target.value })} /></Field>
          <Button onClick={() => create()} data-testid="event-save">Create Event</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
