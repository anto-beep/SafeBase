import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck, FileText, IdentificationBadge, ListChecks, Sparkle, Tray, Warning } from "@phosphor-icons/react";

import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { NavIcon } from "@/components/shell/shellUtils";
import { CredentialUpload, ReadyCheck } from "@/components/worker/WorkerTools";

const card = "bg-surface border border-border-subtle rounded-lg p-5 sm:p-6 shadow-xs";
const PRIMARY = {
  trades: ["Sign a SWMS", "/dashboard/swms"],
  hospitality: ["Log a temperature", "/dashboard/food-safety"],
  transport: ["Record a pre-trip check", "/dashboard/cor"],
  healthcare: ["Log a clinical event", "/dashboard/incidents/new"],
  retail: ["Lone worker check-in", "/dashboard/inductions?tab=lone-worker"],
};
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const auDate = (d) => (d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "No date");

function Kpi({ icon: Icon, label, value, note, to, testid, shade, tone }) {
  return (
    <Link to={to} className={`sb-tile sb-tile-${shade} rounded-lg p-4 sm:p-5 flex flex-col hover:shadow-md transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5`} data-testid={testid}>
      <span className="flex items-center gap-2 text-[14px] font-semibold text-ink-secondary"><Icon size={18} className="text-brand-700" aria-hidden="true" />{titleCase(label)}</span>
      <span className={`font-mono font-semibold text-[32px] sm:text-[36px] leading-none mt-3 ${tone || "text-ink"}`}>{value}</span>
      {note && <span className="text-[14px] text-ink-secondary mt-2">{note}</span>}
    </Link>
  );
}

function Panel({ title, to, testid, children }) {
  return (
    <section className={card} data-testid={testid}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-[20px] sm:text-[22px] font-semibold">{titleCase(title)}</h2>
        {to && <Link to={to} className="inline-flex items-center gap-1 text-[14px] font-semibold text-brand-700 whitespace-nowrap">View All<ArrowRight size={14} aria-hidden="true" /></Link>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const Empty = ({ children }) => <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-[15px] text-ink-secondary">{children}</p>;

// Same visual language as the owner overview, scoped to the worker's own work.
export default function WorkerDashboard() {
  const { user } = useAuth();
  const { caps } = useCapabilities() || {};
  const ind = caps?.industry || user?.industry || "trades";
  const [creds, setCreds] = useState(null);
  const [actions, setActions] = useState(null);
  const [swms, setSwms] = useState(null);
  useEffect(() => {
    api.get("/licences").then((r) => setCreds(r.data || [])).catch(() => setCreds([]));
    api.get("/capa").then((r) => setActions((r.data?.items || r.data || []).filter((a) => !["closed", "verified", "cancelled"].includes(a.status)))).catch(() => setActions([]));
    if (ind === "trades") api.get("/swms").then((r) => setSwms(r.data?.items || r.data || [])).catch(() => setSwms([]));
  }, [ind]);
  const allowed = useMemo(() => new Set((caps?.modules || []).filter((m) => m.allowed).map((m) => m.path.split("?")[0])), [caps]);
  const nav = (caps?.nav || []).flatMap((g) => g.items).filter((i) => !["overview"].includes(i.key)).slice(0, 8);
  const inbox = (caps?.nav || []).flatMap((g) => g.items).find((i) => i.key === "inbox")?.badge || 0;
  const [pLabel, pTo] = PRIMARY[ind] || PRIMARY.trades;
  const primaryOk = allowed.has(pTo.split("?")[0]);
  const mine = (creds || []).slice().sort((a, b) => (a.days_until_expiry ?? 9999) - (b.days_until_expiry ?? 9999));
  const expired = mine.filter((l) => l.days_until_expiry < 0).length;
  const soon = mine.filter((l) => l.days_until_expiry >= 0 && l.days_until_expiry <= 30).length;
  const toSign = (swms || []).filter((s) => s.status !== "archived" && !(s.signatures || []).some((x) => x.user_id === user?.user_id)).length;
  const overdue = (actions || []).filter((a) => a.due_date && a.due_date < new Date().toISOString().slice(0, 10)).length;
  const summary = creds == null || actions == null ? "Checking your work…"
    : [expired && `${pl(expired, "credential has", "credentials have")} expired`, soon && `${pl(soon, "credential expires", "credentials expire")} within 30 days`,
      overdue && `${pl(overdue, "action is", "actions are")} overdue`, toSign && `${pl(toSign, "SWMS needs", "SWMS need")} your signature`].filter(Boolean).join(", ")
      || "You are all clear. Nothing is overdue and your credentials are current.";
  return (
    <div className="space-y-6 sm:space-y-8 text-ink" data-testid={`worker-dashboard-${ind}`}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border-subtle">
        <div className="min-w-0">
          <h1 className="font-display text-[36px] sm:text-[46px] font-extrabold tracking-[-0.03em] leading-[1.05] break-words" data-testid="worker-greeting">
            <span className="bg-gradient-to-r from-brand-900 via-brand to-[#0284c7] bg-clip-text text-transparent">G'day, {user?.name?.split(" ")[0] || "there"}</span>
          </h1>
          <p className="mt-2 text-[18px] text-ink-secondary">{caps?.business_name ? `${caps.business_name}. ` : ""}Here is your work at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {primaryOk && <Link to={pTo} className="h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold bg-brand text-ink-inverse hover:bg-brand-hover" data-testid={`worker-quick-${ind}`}>{pLabel}</Link>}
          <Link to="/dashboard/incidents/new" className="h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold bg-surface border border-border-strong hover:bg-brand-50" data-testid="worker-report-incident"><Warning size={18} aria-hidden="true" />Report an Incident</Link>
        </div>
      </header>

      <section className="rounded-lg border-2 border-brand-100 bg-brand-50 p-5 sm:p-6 flex gap-4" data-testid="worker-summary">
        <Sparkle size={26} weight="fill" className="text-brand-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div><p className="text-[15px] font-semibold text-brand-800">SafeBase summary</p><p className="text-[17px] leading-[27px] mt-1">{summary}{summary.endsWith(".") || summary.endsWith("…") ? "" : "."}</p></div>
      </section>

      <ReadyCheck />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi icon={IdentificationBadge} label="My credentials" value={creds ? mine.length : "—"} note={expired ? `${expired} expired` : soon ? `${soon} expiring soon` : "All current"} tone={expired ? "text-danger" : undefined} to="/dashboard/licences?mine=1" testid="worker-kpi-credentials" shade={0} />
        <Kpi icon={ListChecks} label="My actions" value={actions ? actions.length : "—"} note={overdue ? `${overdue} overdue` : "None overdue"} tone={overdue ? "text-danger" : undefined} to="/dashboard/capa" testid="worker-kpi-actions" shade={1} />
        {ind === "trades"
          ? <Kpi icon={FileText} label="SWMS to sign" value={swms ? toSign : "—"} note="Read and sign before work" to="/dashboard/swms" testid="worker-kpi-swms" shade={2} />
          : <Kpi icon={CalendarCheck} label="Training" value="Open" note="Modules assigned to you" to="/dashboard/academy" testid="worker-kpi-training" shade={2} />}
        <Kpi icon={Tray} label="Inbox" value={inbox} note={inbox ? "Unread" : "Nothing new"} to="/dashboard/inbox" testid="worker-kpi-inbox" shade={3} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7"><Panel title="My credentials" to="/dashboard/licences?mine=1" testid="worker-credentials">
          <div className="mb-3"><CredentialUpload onDone={() => api.get("/licences").then((r) => setCreds(r.data || []))} /></div>
          {creds == null ? <div className="h-24 rounded-md bg-surface-sunken animate-pulse" /> : mine.length === 0 ? <Empty>No credentials on file yet. Ask your supervisor to add yours.</Empty> : (
            <ul className="divide-y divide-border-subtle">{mine.slice(0, 5).map((l) => (
              <li key={l.licence_id} className="py-3 flex items-center gap-3" data-testid={`worker-cred-${l.licence_id}`}>
                <IdentificationBadge size={22} className="text-brand-700 shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0"><p className="font-semibold text-[15px] truncate">{titleCase((l.licence_type || "").replace(/_/g, " "))}</p><p className="text-[14px] text-ink-secondary">Expires {auDate(l.expiry_date)}</p></div>
                <span className={`text-[13px] font-semibold px-2.5 py-1 rounded-full ${l.days_until_expiry < 0 ? "bg-danger text-white" : l.days_until_expiry <= 30 ? "bg-warning-tint text-warning" : "bg-brand-50 text-brand-800"}`}>
                  {l.days_until_expiry < 0 ? `${-l.days_until_expiry} days overdue` : `${l.days_until_expiry} days left`}</span>
              </li>))}</ul>)}
        </Panel></div>
        <div className="lg:col-span-5"><Panel title="My actions" to="/dashboard/capa" testid="worker-actions">
          {actions == null ? <div className="h-24 rounded-md bg-surface-sunken animate-pulse" /> : actions.length === 0 ? <Empty>No actions assigned to you.</Empty> : (
            <ul className="divide-y divide-border-subtle">{actions.slice(0, 5).map((a) => (
              <li key={a.capa_id} className="py-3" data-testid={`worker-action-${a.capa_id}`}><p className="font-semibold text-[15px]">{a.title}</p><p className="text-[14px] text-ink-secondary">Due {auDate(a.due_date)}</p></li>))}</ul>)}
        </Panel></div>
      </div>

      <Panel title="Go to" testid="worker-shortcuts">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{nav.map((i, n) => (
          <Link key={i.key} to={i.path} className={`sb-tile sb-tile-${n % 6} rounded-lg p-4 flex items-center gap-3 font-semibold text-[15px] hover:shadow-md transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5`} data-testid={`worker-go-${i.key}`}>
            <NavIcon name={i.icon} size={22} weight="duotone" className="text-brand-700 shrink-0" />{titleCase(i.label)}</Link>))}</div>
      </Panel>
    </div>
  );
}
