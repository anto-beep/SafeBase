import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, IdentificationBadge, ListChecks, Warning } from "@phosphor-icons/react";

import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { NavIcon } from "@/components/shell/shellUtils";
import { CredentialUpload, ReadyCheck } from "@/components/worker/WorkerTools";
import TodayCards from "@/components/siteops/TodayCards";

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
  return (
    <div className="space-y-6 text-ink max-w-[1240px]" data-testid={`worker-dashboard-${ind}`}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-ink-secondary">{new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}{caps?.business_name ? ` · ${caps.business_name}` : ""}</p>
          <h1 className="font-display text-[32px] sm:text-[40px] font-extrabold tracking-[-0.02em] leading-[1.1] text-brand-900" data-testid="worker-greeting">G'day, {user?.name?.split(" ")[0] || "there"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {primaryOk && <Link to={pTo} className="h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold bg-surface border border-border-strong hover:bg-brand-50" data-testid={`worker-quick-${ind}`}>{pLabel}</Link>}
          <Link to="/dashboard/incidents/new" className="h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold bg-surface border-2 border-danger text-danger hover:bg-[#fee2e2]" data-testid="worker-report-incident"><Warning size={18} aria-hidden="true" />Report Incident</Link>
        </div>
      </header>

      <TodayCards />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          <Panel title="My Credentials" to="/dashboard/my-credentials" testid="worker-credentials">
            <p className="text-[14px] text-ink-secondary -mt-2 mb-3" data-testid="worker-creds-note">{creds == null ? "Checking…" : `${mine.length} on file${expired ? ` · ${expired} expired` : ""}${soon ? ` · ${soon} expiring within 30 days` : ""}`}</p>
            {creds == null ? <div className="h-24 rounded-md bg-surface-sunken animate-pulse" /> : mine.length === 0 ? <Empty>No credentials on file yet. Add your White Card, licences and tickets.</Empty> : (
              <ul className="divide-y divide-border-subtle">{mine.slice(0, 4).map((l) => (
                <li key={l.licence_id} className="py-3 flex items-center gap-3" data-testid={`worker-cred-${l.licence_id}`}>
                  <IdentificationBadge size={22} className="text-brand-700 shrink-0" aria-hidden="true" />
                  <div className="flex-1 min-w-0"><p className="font-semibold text-[15px] truncate">{titleCase((l.licence_type || "").replace(/_/g, " "))}</p><p className="text-[13px] text-ink-secondary">Expires {auDate(l.expiry_date)}</p></div>
                  <span className={`text-[13px] font-semibold px-2.5 py-1 rounded-full ${l.days_until_expiry < 0 ? "bg-danger text-white" : l.days_until_expiry <= 30 ? "bg-warning-tint text-warning" : "bg-brand-50 text-brand-800"}`}>
                    {l.days_until_expiry < 0 ? `${-l.days_until_expiry} days overdue` : `${l.days_until_expiry} days left`}</span>
                </li>))}</ul>)}
            <div className="mt-3"><CredentialUpload onDone={() => api.get("/licences").then((r) => setCreds(r.data || []))} /></div>
          </Panel>
          <Panel title="My Actions" to="/dashboard/capa" testid="worker-actions">
            {actions == null ? <div className="h-20 rounded-md bg-surface-sunken animate-pulse" /> : actions.length === 0 ? <Empty>No actions assigned to you.</Empty> : (
              <ul className="divide-y divide-border-subtle">{actions.slice(0, 4).map((a) => (
                <li key={a.capa_id} className="py-3 flex items-center gap-3" data-testid={`worker-action-${a.capa_id}`}><ListChecks size={20} className="text-brand-700 shrink-0" /><div className="flex-1 min-w-0"><p className="font-semibold text-[15px] truncate">{a.title}</p><p className={`text-[13px] ${a.due_date && a.due_date < new Date().toISOString().slice(0, 10) ? "text-danger font-semibold" : "text-ink-secondary"}`}>Due {auDate(a.due_date)}</p></div></li>))}</ul>)}
          </Panel>
        </div>
        <div className="lg:col-span-5 space-y-5">
          <ReadyCheck />
          <Panel title="Go To" testid="worker-shortcuts">
            <ul className="divide-y divide-border-subtle -mt-1">{nav.map((i) => (
              <li key={i.key}><Link to={i.path} className="flex items-center gap-3 min-h-[48px] font-semibold text-[15px] hover:text-brand-700" data-testid={`worker-go-${i.key}`}>
                <NavIcon name={i.icon} size={20} weight="duotone" className="text-brand-700 shrink-0" /><span className="flex-1">{titleCase(i.label)}</span>{i.key === "inbox" && inbox > 0 && <span className="text-[12px] font-bold px-2 py-0.5 rounded-full bg-[#fbbf24] text-[#1e1b4b]">{inbox}</span>}<ArrowRight size={16} className="text-ink-secondary" /></Link></li>))}</ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
