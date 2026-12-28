import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle, IdentificationBadge, ListChecks, Sparkle, UsersThree, Warning } from "@phosphor-icons/react";

import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { CredentialReview, ReadyCheck } from "@/components/worker/WorkerTools";
import { CrewNudge, WeeklyReport } from "@/components/worker/CrewTools";

const card = "bg-surface border border-border-subtle rounded-lg p-5 sm:p-6 shadow-xs";
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function Kpi({ icon: Icon, label, value, note, to, testid, shade, alert }) {
  return (
    <Link to={to} className={`sb-tile sb-tile-${shade} rounded-lg p-4 sm:p-5 flex flex-col hover:shadow-md transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5`} data-testid={testid}>
      <span className="flex items-center gap-2 text-[14px] font-semibold text-ink-secondary"><Icon size={18} className="text-brand-700" aria-hidden="true" />{titleCase(label)}</span>
      <span className={`font-mono font-semibold text-[32px] sm:text-[36px] leading-none mt-3 ${alert ? "text-danger" : "text-ink"}`}>{value}</span>
      {note && <span className="text-[14px] text-ink-secondary mt-2">{note}</span>}
    </Link>
  );
}

function CrewRow({ w }) {
  return (
    <li className="py-3 flex flex-wrap items-center gap-3" data-testid={`crew-row-${w.worker_id}`}>
      <span className="w-9 h-9 rounded-full bg-brand-50 text-brand-800 font-semibold flex items-center justify-center text-[14px]" aria-hidden="true">{w.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
      <div className="flex-1 min-w-[140px]"><p className="font-semibold text-[15px]">{w.name}</p><p className="text-[13px] text-ink-secondary">{[w.role, ...w.sites].filter(Boolean).join(" · ")}</p></div>
      {w.expired.length > 0 && <span className="text-[13px] font-semibold px-2.5 py-1 rounded-full bg-danger text-white">{w.expired.length} expired</span>}
      <span className={`text-[13px] font-semibold px-2.5 py-1 rounded-full ${w.ready_today ? "bg-success-tint text-success" : "bg-surface-sunken text-ink-secondary"}`}>{w.ready_today ? "Ready" : w.has_login ? "Not checked in" : "No login"}</span>
    </li>
  );
}

// Same visual language as the owner overview, focused on the supervisor's crew and sites.
export default function SupervisorDashboard() {
  const { user } = useAuth();
  const { caps } = useCapabilities() || {};
  const [d, setD] = useState(null);
  useEffect(() => { api.get("/crew/overview").then((r) => setD(r.data)).catch(() => setD(false)); }, []);
  const notReady = d ? d.with_login - d.ready_today : 0;
  const summary = !d ? "Checking your crew…" : [
    d.with_login ? (d.ready_today ? `${d.ready_today} of ${d.with_login} checked in ready today` : "Nobody has checked in ready yet today") : null,
    d.credentials_expired && `${pl(d.credentials_expired, "credential has", "credentials have")} expired`,
    d.overdue_actions && `${pl(d.overdue_actions, "action is", "actions are")} overdue`,
    d.pending_credentials && `${pl(d.pending_credentials, "upload is", "uploads are")} waiting for your approval`,
  ].filter(Boolean).join(", ") + ".";
  return (
    <div className="space-y-6 sm:space-y-8 text-ink" data-testid="supervisor-dashboard">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border-subtle">
        <div className="min-w-0">
          <h1 className="font-display text-[36px] sm:text-[46px] font-extrabold tracking-[-0.03em] leading-[1.05]" data-testid="supervisor-greeting">
            <span className="bg-gradient-to-r from-brand-900 via-brand to-[#0284c7] bg-clip-text text-transparent">Your crew, {user?.name?.split(" ")[0] || "today"}</span>
          </h1>
          <p className="mt-2 text-[18px] text-ink-secondary">{caps?.business_name ? `${caps.business_name}. ` : ""}{d?.sites?.length ? d.sites.join(", ") : "All sites"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/dashboard/toolbox" className="h-11 px-5 rounded-md inline-flex items-center text-[15px] font-semibold bg-brand text-ink-inverse hover:bg-brand-hover" data-testid="supervisor-toolbox">Run a Toolbox Talk</Link>
          <Link to="/dashboard/incidents/new" className="h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold bg-surface border border-border-strong hover:bg-brand-50" data-testid="supervisor-report"><Warning size={18} aria-hidden="true" />Report an Incident</Link>
        </div>
      </header>
      <section className="rounded-lg border-2 border-brand-100 bg-brand-50 p-5 sm:p-6 flex gap-4" data-testid="supervisor-summary">
        <Sparkle size={26} weight="fill" className="text-brand-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div><p className="text-[15px] font-semibold text-brand-800">SafeBase summary</p><p className="text-[17px] leading-[27px] mt-1">{d === false ? "Your crew view is unavailable right now." : summary}</p></div>
      </section>
      <CredentialReview />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi icon={UsersThree} label="Crew" value={d ? d.crew_size : "—"} note={d ? `${d.with_login} with a login` : ""} to="/dashboard/workers" testid="supervisor-kpi-crew" shade={0} />
        <Kpi icon={CheckCircle} label="Ready today" value={d ? d.ready_today : "—"} note={d ? (notReady > 0 ? `${notReady} not yet` : "Everyone checked in") : ""} to="/dashboard/workers" testid="supervisor-kpi-ready" shade={1} />
        <Kpi icon={IdentificationBadge} label="Expired credentials" value={d ? d.credentials_expired : "—"} note={d ? `${d.credentials_soon} due in 30 days` : ""} alert={d?.credentials_expired > 0} to="/dashboard/licences" testid="supervisor-kpi-credentials" shade={2} />
        <Kpi icon={ListChecks} label="Open actions" value={d ? d.open_actions : "—"} note={d ? `${d.overdue_actions} overdue` : ""} alert={d?.overdue_actions > 0} to="/dashboard/capa" testid="supervisor-kpi-actions" shade={3} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`${card} lg:col-span-8`} data-testid="supervisor-crew">
          <div className="flex justify-between gap-3"><h2 className="font-display text-[20px] sm:text-[22px] font-semibold">Crew today</h2>
            <div className="flex items-center gap-3"><CrewNudge crew={d?.crew} /><Link to="/dashboard/workers" className="inline-flex items-center gap-1 text-[14px] font-semibold text-brand-700">View All<ArrowRight size={14} aria-hidden="true" /></Link></div></div>
          {!d ? <div className="mt-4 h-28 rounded-md bg-surface-sunken animate-pulse" /> : d.crew.length === 0
            ? <p className="mt-4 rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-[15px] text-ink-secondary">No crew on your sites yet.</p>
            : <ul className="mt-4 divide-y divide-border-subtle">{d.crew.slice(0, 10).map((w) => <CrewRow key={w.worker_id} w={w} />)}</ul>}
        </section>
        <div className="lg:col-span-12"><WeeklyReport /></div>
        <section className={`${card} lg:col-span-4`} data-testid="supervisor-incidents">
          <h2 className="font-display text-[20px] sm:text-[22px] font-semibold">Incidents this week</h2>
          {!d ? <div className="mt-4 h-28 rounded-md bg-surface-sunken animate-pulse" /> : d.recent_incidents.length === 0 ? <p className="mt-4 text-[15px] text-ink-secondary">None reported this week.</p> : (
            <ul className="mt-4 space-y-3">{d.recent_incidents.map((i) => (
              <li key={i.incident_id}><Link to={`/dashboard/incidents/${i.incident_id}`} className="block rounded-md border border-border-subtle px-3 py-2 hover:bg-brand-50" data-testid={`sup-incident-${i.incident_id}`}>
                <p className="font-semibold text-[15px]">{i.title || i.reference}</p><p className="text-[13px] text-ink-secondary">{i.reference} · {titleCase(i.stage || "")}</p></Link></li>))}</ul>)}
        </section>
      </div>
      <ReadyCheck />
    </div>
  );
}
