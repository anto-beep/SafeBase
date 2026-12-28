import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CaretDown, MapPin, NavigationArrow, Phone } from "@phosphor-icons/react";
import api from "@/lib/api";
import { BeforeYouStart, StateBadge } from "@/components/siteops/TodayCards";

const card = "rounded-lg border border-border-strong bg-surface p-5";

function Section({ title, open: start, children, testid }) {
  const [open, setOpen] = useState(!!start);
  return (
    <section className={card} data-testid={testid}>
      <button type="button" onClick={() => setOpen(!open)} className="w-full min-h-[48px] flex items-center justify-between font-display text-[19px] font-semibold" aria-expanded={open} data-testid={`${testid}-toggle`}>
        {title}<CaretDown size={18} className={open ? "rotate-180" : ""} aria-hidden="true" /></button>
      {open && <div className="mt-2 text-[15px]">{children}</div>}
    </section>
  );
}

const Person = ({ p }) => (
  <li className="flex items-center gap-3 py-2"><span className="flex-1"><b>{p.name}</b>{p.role ? ` · ${p.role}` : ""}</span>
    {p.phone && <a href={`tel:${p.phone}`} className="h-12 px-4 inline-flex items-center gap-2 rounded-md border border-border-strong font-semibold"><Phone size={16} aria-hidden="true" />Call</a>}</li>
);

function Detail({ siteId }) {
  const [d, setD] = useState(null);
  const load = useCallback(() => api.get(`/siteops/workplaces/${siteId}`).then((r) => setD(r.data)).catch(() => setD(false)), [siteId]);
  useEffect(() => { load(); }, [load]);
  if (d === null) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  if (d === false) return <p data-testid="workplace-error">This workplace could not be loaded.</p>;
  const s = d.safety;
  return (
    <div className="space-y-4" data-testid="workplace-detail">
      <header className={card}>
        <Link to="/dashboard/my-work" className="text-[14px] font-semibold text-brand-700">Back To My Work</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="font-display text-[28px] font-bold" data-testid="workplace-name">{d.name}</h1>
            <p className="text-ink-secondary flex items-center gap-1.5"><MapPin size={16} aria-hidden="true" />{d.address}{d.client ? ` · ${d.client}` : ""}</p></div>
          <StateBadge state={d.clearance.state} label={d.clearance.label} testid="workplace-state" />
        </div>
        <a href={d.navigate_url} target="_blank" rel="noreferrer" className="mt-3 h-12 px-4 inline-flex items-center gap-2 rounded-md border border-border-strong font-semibold" data-testid="workplace-navigate"><NavigationArrow size={18} aria-hidden="true" />Navigate</a>
      </header>
      <BeforeYouStart items={d.clearance.reasons} siteId={siteId} reload={load} />
      <Section title="Safety Essentials" open testid="wp-safety">
        <p>Emergency: <a className="font-bold text-danger" href={`tel:${s.emergency_number}`}>{s.emergency_number}</a></p>
        <p>Muster point: <b>{s.muster_point || "Ask your supervisor"}</b></p>
        <p className="mt-2 font-semibold">First aid officers</p><ul>{s.first_aiders.length ? s.first_aiders.map((p, i) => <Person key={i} p={p} />) : <li>None recorded</li>}</ul>
        <p className="mt-2 font-semibold">Fire wardens</p><ul>{s.wardens.length ? s.wardens.map((p, i) => <Person key={i} p={p} />) : <li>None recorded</li>}</ul>
      </Section>
      <Section title="People" testid="wp-people"><ul>{d.people.length ? d.people.map((p, i) => <Person key={i} p={p} />) : <li>No contacts recorded yet.</li>}</ul></Section>
      <Section title="What I Need To Do" testid="wp-todo">
        {d.todo.induction_required && <p>Site induction required.</p>}
        <ul>{d.todo.swms.map((x) => <li key={x.swms_id} className="py-1"><Link to={`/dashboard/swms/${x.swms_id}`} className="font-semibold text-brand-700">{x.title}</Link> · {x.signed ? "Signed" : "Not signed"}</li>)}</ul>
        {!d.todo.swms.length && !d.todo.induction_required && <p>Nothing outstanding.</p>}
      </Section>
      <Section title="Site Rules And Hazards" testid="wp-rules">
        <p className="whitespace-pre-wrap">{d.rules || "No site rules recorded."}</p>
        <ul className="mt-2">{d.hazards.map((h) => <li key={h.hazard_id}>{h.title}</li>)}</ul>
      </Section>
      <Section title="Notices" testid="wp-notices"><ul className="space-y-2">{d.notices.map((n) => <li key={n.notice_id}><b>{n.read ? "" : "Unread · "}{n.title}</b><p className="text-ink-secondary">{n.body}</p></li>)}</ul>{!d.notices.length && <p>No notices.</p>}</Section>
      <Section title="My Shifts Here" testid="wp-shifts"><ul>{d.my_shifts.map((e) => <li key={e.event_id} className="py-1">{new Date(e.occurred_at).toLocaleString("en-AU")} · {e.direction === "in" ? "Signed in" : "Signed out"}{e.provisional ? " (offline, provisional)" : ""}</li>)}</ul>{!d.my_shifts.length && <p>No attendance yet.</p>}</Section>
    </div>
  );
}

export default function MyWork() {
  const { siteId } = useParams();
  const [d, setD] = useState(null);
  useEffect(() => { if (!siteId) api.get("/siteops/my-work").then((r) => setD(r.data)).catch(() => setD(false)); }, [siteId]);
  if (siteId) return <Detail siteId={siteId} />;
  const v = d?.vocabulary || {};
  return (
    <div className="space-y-5" data-testid="my-work-page">
      <h1 className="font-display text-[32px] font-bold">My Work</h1>
      {d === null ? <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" /> : d === false ? <p>Could not load your work.</p> : (
        ["today", "upcoming", "recent"].map((g) => (
          <section key={g} data-testid={`my-work-${g}`}>
            <h2 className="font-display text-[20px] font-semibold capitalize">{g}</h2>
            {d.groups[g].length === 0 ? <p className="text-ink-secondary mt-1">{g === "today" ? `No ${String(v.workplace || "workplace").toLowerCase()} scheduled today.` : "Nothing here."}</p> : (
              <ul className="mt-2 space-y-2">{d.groups[g].map((r) => (
                <li key={`${r.site_id}-${r.assignment_id}`}><Link to={`/dashboard/my-work/${r.site_id}`} className={`${card} flex flex-wrap items-center gap-3 hover:shadow-md`} data-testid={`my-work-row-${r.site_id}`}>
                  <div className="flex-1 min-w-[200px]"><p className="font-semibold text-[17px]">{r.name}</p><p className="text-[14px] text-ink-secondary">{[r.client, r.address].filter(Boolean).join(" · ")}</p></div>
                  {r.status === "pending" ? <span className="text-[14px] font-semibold">Waiting for approval</span> : <StateBadge state={r.state} label={r.state_label} />}
                </Link></li>))}</ul>)}
          </section>)))}
    </div>
  );
}
