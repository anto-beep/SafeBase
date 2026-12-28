import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle, IdentificationBadge, ListChecks, PenNib, UsersThree, Warning } from "@phosphor-icons/react";

import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { CredentialReview, ReadyCheck } from "@/components/worker/WorkerTools";
import { CrewNudge, WeeklyReport } from "@/components/worker/CrewTools";
import { HandoverForm, LastShift } from "@/components/siteops/Handover";

const card = "bg-surface border border-border-subtle rounded-lg p-5 sm:p-6 shadow-xs";
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function CrewRow({ w }) {
  return (
    <li className="py-3 flex flex-wrap items-center gap-3" data-testid={`crew-row-${w.worker_id}`}>
      <span className="w-9 h-9 rounded-full bg-brand-50 text-brand-800 font-semibold flex items-center justify-center text-[14px]" aria-hidden="true">{w.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
      <div className="flex-1 min-w-[140px]"><p className="font-semibold text-[15px]">{w.name}</p><p className="text-[13px] text-ink-secondary">{[w.role, ...w.sites].filter(Boolean).join(" · ")}</p></div>
      {w.expired.length > 0 && <span className="text-[13px] font-semibold px-2.5 py-1 rounded-full bg-danger text-white">{w.expired.length} expired</span>}
      <span className={`text-[13px] font-semibold px-2.5 py-1 rounded-full ${w.ready_today ? "bg-brand-50 text-brand-800" : "bg-surface-sunken text-ink-secondary"}`}>{w.ready_today ? "Ready" : w.has_login ? "Not checked in" : "No login"}</span>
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
  const [signoff, setSignoff] = useState([]);
  useEffect(() => { api.get("/swms-signoff/list").then((r) => setSignoff(r.data || [])).catch(() => {}); }, []);
  const unsigned = signoff.reduce((n, x) => n + x.outstanding, 0);
  const pct = d && d.with_login ? Math.round((d.ready_today / d.with_login) * 100) : 0;
  const todo = !d ? [] : [
    d.pending_credentials && { k: "approve", Icon: IdentificationBadge, label: `${pl(d.pending_credentials, "credential upload", "credential uploads")} to approve`, to: "/dashboard/licences?review=1", fix: "Review" },
    unsigned && { k: "swms", Icon: PenNib, label: `${pl(unsigned, "signature", "signatures")} outstanding on changed SWMS`, to: "/dashboard/site-ops?tab=signoff", fix: "Track" },
    d.credentials_expired && { k: "expired", Icon: Warning, label: `${pl(d.credentials_expired, "crew credential has", "crew credentials have")} expired`, to: "/dashboard/licences", fix: "View" },
    d.overdue_actions && { k: "actions", Icon: ListChecks, label: `${pl(d.overdue_actions, "action is", "actions are")} overdue`, to: "/dashboard/capa", fix: "Open" },
    notReady > 0 && { k: "ready", Icon: UsersThree, label: `${pl(notReady, "person has", "people have")} not checked in ready today`, to: "/dashboard/workers", fix: "See Crew" },
  ].filter(Boolean);
  const chip = "rounded-xl bg-white/12 border border-white/25 px-4 py-3";
  return (
    <div className="space-y-6 text-ink max-w-[1240px]" data-testid="supervisor-dashboard">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-ink-secondary">{new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}{caps?.business_name ? ` · ${caps.business_name}` : ""}</p>
          <h1 className="font-display text-[32px] sm:text-[40px] font-extrabold tracking-[-0.02em] leading-[1.1] text-brand-900" data-testid="supervisor-greeting">G'day, {user?.name?.split(" ")[0] || "there"}</h1>
          <p className="text-[15px] text-ink-secondary mt-1">{d?.sites?.length ? d.sites.join(", ") : "All sites"}</p>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2">
          <Link to="/dashboard/toolbox-talks" className="h-11 px-5 rounded-md inline-flex items-center text-[15px] font-semibold bg-surface border border-border-strong hover:bg-brand-50" data-testid="supervisor-toolbox">Run A Toolbox Talk</Link>
          <Link to="/dashboard/incidents/new" className="h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold bg-surface border-2 border-danger text-danger hover:bg-[#fee2e2]" data-testid="supervisor-report"><Warning size={18} aria-hidden="true" />Report Incident</Link>
        </div>
      </header>

      <LastShift />

      <section className="rounded-2xl bg-brand text-white p-5 sm:p-7" data-testid="supervisor-hero">
        <div className="grid grid-cols-[auto_1fr] lg:grid-cols-[auto_1fr_auto] gap-4 sm:gap-6 items-center">
          <div className="relative w-20 h-20 sm:w-28 sm:h-28 shrink-0" aria-label={`${pct}% of crew ready`}>
            <svg viewBox="0 0 36 36" className="w-20 h-20 sm:w-28 sm:h-28 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="3.5" />
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${pct * 0.974} 100`} /></svg>
            <span className="absolute inset-0 grid place-items-center font-mono text-[18px] sm:text-[24px] font-bold" data-testid="supervisor-ready-pct">{d ? `${pct}%` : "…"}</span>
          </div>
          <div className="contents lg:block">
            <div><p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-white/80">Crew Today</p>
            <p className="font-display text-[26px] sm:text-[30px] font-bold leading-tight" data-testid="supervisor-ready-line">{!d ? "Checking your crew…" : d === false ? "Your crew could not load" : `${d.ready_today} of ${d.with_login} ready to start`}</p></div>
            <div className="col-span-2 lg:mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Link to="/dashboard/workers" className={chip} data-testid="supervisor-kpi-crew"><p className="font-mono text-[22px] font-bold">{d ? d.crew_size : "—"}</p><p className="text-[13px] text-white/85">In Crew</p></Link>
              <Link to="/dashboard/licences" className={chip} data-testid="supervisor-kpi-expired"><p className="font-mono text-[22px] font-bold">{d ? d.credentials_expired : "—"}</p><p className="text-[13px] text-white/85">Expired Credentials</p></Link>
              <Link to="/dashboard/licences" className={chip} data-testid="supervisor-kpi-soon"><p className="font-mono text-[22px] font-bold">{d ? d.credentials_soon : "—"}</p><p className="text-[13px] text-white/85">Due In 30 Days</p></Link>
              <Link to="/dashboard/capa" className={chip} data-testid="supervisor-kpi-actions"><p className="font-mono text-[22px] font-bold">{d ? d.open_actions : "—"}</p><p className="text-[13px] text-white/85">Open Actions</p></Link>
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1 lg:row-start-1 lg:col-start-3 flex lg:flex-col gap-2"><CrewNudge crew={d?.crew} /></div>
        </div>
      </section>

      <section className={card} data-testid="supervisor-attention">
        <div className="flex items-center gap-2"><h2 className="font-display text-[20px] font-semibold">Needs Your Attention</h2>{todo.length > 0 && <span className="min-w-[26px] h-[26px] px-2 rounded-full bg-[#fbbf24] text-[#1e1b4b] text-[13px] font-bold inline-flex items-center justify-center">{todo.length}</span>}</div>
        {todo.length ? <ul className="mt-3 divide-y divide-border-subtle">{todo.map((t) => (
          <li key={t.k} className="py-3 flex items-center gap-3" data-testid={`sup-attention-${t.k}`}><span className="w-10 h-10 rounded-lg grid place-items-center bg-[#fef7e0] text-warning shrink-0"><t.Icon size={20} weight="duotone" /></span>
            <p className="flex-1 font-semibold text-[15px]">{t.label}</p><Link to={t.to} className="h-10 px-4 inline-flex items-center rounded-md bg-brand text-ink-inverse text-[14px] font-semibold hover:bg-brand-hover">{t.fix}</Link></li>))}</ul>
          : <p className="mt-3 flex items-center gap-2 rounded-lg bg-brand-50 p-4 font-semibold" data-testid="supervisor-all-clear"><CheckCircle size={22} weight="fill" className="text-brand" />All clear. Nothing needs you right now.</p>}
      </section>

      <CredentialReview />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className={`${card} lg:col-span-8`} data-testid="supervisor-crew">
          <div className="flex justify-between items-center gap-3"><h2 className="font-display text-[20px] font-semibold">Crew Today</h2>
            <Link to="/dashboard/workers" className="inline-flex items-center gap-1 text-[14px] font-semibold text-brand-700">View All<ArrowRight size={14} aria-hidden="true" /></Link></div>
          {!d ? <div className="mt-4 h-28 rounded-md bg-surface-sunken animate-pulse" /> : d.crew.length === 0
            ? <p className="mt-4 rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-[15px] text-ink-secondary">No crew on your sites yet.</p>
            : <ul className="mt-2 divide-y divide-border-subtle">{d.crew.slice(0, 10).map((w) => <CrewRow key={w.worker_id} w={w} />)}</ul>}
        </section>
        <div className="lg:col-span-4 space-y-5">
          <section className={card} data-testid="supervisor-shortcuts">
            <h2 className="font-display text-[20px] font-semibold">Run The Site</h2>
            <ul className="mt-2 divide-y divide-border-subtle">{[["On Site And Roll-Call", "/dashboard/site-ops?tab=onsite"], ["Projects And Packs", "/dashboard/site-ops?tab=projects"], ["SWMS Sign-Off", "/dashboard/site-ops?tab=signoff"], ["Assignments", "/dashboard/site-ops?tab=assignments"], ["Shift Handovers", "/dashboard/site-ops?tab=handovers"]].map(([l, to]) => (
              <li key={to}><Link to={to} className="flex items-center gap-3 min-h-[48px] font-semibold text-[15px] hover:text-brand-700" data-testid={`sup-go-${l.split(" ")[0].toLowerCase()}`}><span className="flex-1">{l}</span><ArrowRight size={16} className="text-ink-secondary" /></Link></li>))}</ul>
          </section>
          <section className={card} data-testid="supervisor-incidents">
            <h2 className="font-display text-[20px] font-semibold">Incidents This Week</h2>
            {!d ? <div className="mt-4 h-20 rounded-md bg-surface-sunken animate-pulse" /> : d.recent_incidents.length === 0 ? <p className="mt-3 text-[15px] text-ink-secondary">None reported this week.</p> : (
              <ul className="mt-3 space-y-2">{d.recent_incidents.map((i) => (
                <li key={i.incident_id}><Link to={`/dashboard/incidents/${i.incident_id}`} className="block rounded-md border border-border-subtle px-3 py-2 hover:bg-brand-50" data-testid={`sup-incident-${i.incident_id}`}>
                  <p className="font-semibold text-[15px]">{i.title || i.reference}</p><p className="text-[13px] text-ink-secondary">{i.reference} · {titleCase(String(i.stage || "").replace(/_/g, " "))}</p></Link></li>))}</ul>)}
          </section>
        </div>
      </div>
      <HandoverForm />
      <WeeklyReport />
      <ReadyCheck />
    </div>
  );
}
