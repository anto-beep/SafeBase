import { useEffect, useState } from "react";
import { titleCase } from "@/lib/titleCase";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, Buildings, FileText, IdentificationBadge, ListChecks, ShieldWarning, Sparkle, Users, Warning, WarningCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";

const S = { sky: "#0284c7", green: "#059669", amber: "#d97706", red: "#dc2626", violet: "#7c3aed", teal: "#0d9488" };
const EM = "—";
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const QUICK = {
  trades: [["Write a SWMS", "/dashboard/swms/new"], ["Report an incident", "/dashboard/incidents/new"], ["Create a Document", "/dashboard/document-library"]],
  hospitality: [["Log a temperature", "/dashboard/food-safety"], ["Report an incident", "/dashboard/incidents/new"], ["Generate the council pack", "/dashboard/governance/evidence-packs"]],
  transport: [["Record a pre-trip check", "/dashboard/cor"], ["Take the HVA gap view", "/dashboard/cor"], ["Generate the NHVR audit pack", "/dashboard/governance/evidence-packs"]],
  healthcare: [["Report an incident", "/dashboard/incidents/new"], ["Check the clock board", "/dashboard/care-quality"], ["Generate the standards pack", "/dashboard/governance/evidence-packs"]],
  retail: [["Set a lone worker check-in", "/dashboard/inductions?tab=lone-worker"], ["Record a customer incident", "/dashboard/incidents/new"], ["Induct a casual", "/dashboard/inductions"]],
};
const card = "bg-surface border border-border-subtle rounded-lg p-5 sm:p-6 shadow-xs";
const monthName = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-AU", { month: "short" });

function Kpi({ icon: Icon, label, value, note, to, testid, tone, shade = 0, suffix }) {
  const Tag = to.startsWith("#") ? "a" : Link;
  return (
    <Tag {...(to.startsWith("#") ? { href: to } : { to })} className={`sb-tile sb-tile-${shade % 6} rounded-lg p-4 sm:p-5 flex flex-col hover:shadow-md transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5`} data-testid={testid}>
      <span className="flex items-center gap-2 text-[14px] font-semibold text-ink-secondary"><Icon size={18} className="text-brand-700" aria-hidden="true" />{titleCase(label)}</span>
      <span className={`font-mono font-semibold text-[32px] sm:text-[36px] leading-none mt-3 ${tone || "text-ink"}`}>{value ?? EM}{suffix && value != null && <span className="text-[18px] text-ink-secondary font-medium" data-testid={`${testid}-suffix`}>{suffix}</span>}</span>
      {note && <span className="text-[14px] text-ink-secondary mt-2">{note}</span>}
    </Tag>
  );
}

function ChartCard({ title, sub, children, testid, className = "", to }) {
  const nav = useNavigate();
  return (
    <section className={`${card} ${className} ${to ? "cursor-pointer hover:shadow-md hover:border-brand-300 transition-[box-shadow,border-color] duration-150" : ""}`} data-testid={testid}
      {...(to ? { role: "link", tabIndex: 0, onClick: () => nav(to), onKeyDown: (e) => e.key === "Enter" && nav(to), "aria-label": `${titleCase(title)}, view the data` } : {})}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-[20px] sm:text-[22px] font-semibold text-ink">{titleCase(title)}</h2>
        {to && <span className="inline-flex items-center gap-1 text-[14px] font-semibold text-brand-700 whitespace-nowrap" data-testid={`${testid}-view`}>View Data<ArrowRight size={14} aria-hidden="true" /></span>}
      </div>
      {sub && <p className="text-[15px] text-ink-secondary mt-1">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const Empty = ({ children }) => <div className="h-[220px] grid place-items-center text-center text-[15px] text-ink-secondary rounded-md border border-dashed border-border-strong px-6">{children}</div>;

function summarise(d, score) {
  const parts = [];
  if (d.workers) parts.push(d.sites ? `${pl(d.workers, "worker", "workers")} across ${pl(d.sites, "site", "sites")}` : pl(d.workers, "worker", "workers"));
  if (d.credentials.expired) parts.push(`${d.credentials.expired} expired ${d.credentials.expired === 1 ? "credential" : "credentials"} to renew`);
  if (d.credentials.expiring) parts.push(`${pl(d.credentials.expiring, "credential", "credentials")} expiring in the next 30 days`);
  if (d.actions.overdue) parts.push(`${d.actions.overdue} overdue ${d.actions.overdue === 1 ? "action" : "actions"}`);
  if (d.incidents.open) parts.push(`${d.incidents.open} open ${d.incidents.open === 1 ? "incident" : "incidents"}`);
  if (!parts.length) return "Nothing is recorded yet. Add your people and their credentials, and this summary will tell you what needs attention first.";
  const lead = score != null ? `Your compliance score is ${score}/100. ` : "";
  return `${lead}You have ${parts.join(", ")}.${!d.credentials.expired && !d.actions.overdue ? " Nothing is overdue." : " Start with what is overdue."}`;
}

function ScoreReview({ info }) {
  const ds = info.deductions || [];
  return (
    <section id="score-review" className={`${card} scroll-mt-24`} data-testid="score-review">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] font-semibold">Score Review</h2>
          <p className="text-[15px] text-ink-secondary mt-1">Every account starts at 100. These are the points taken off, and how to win each one back.</p>
        </div>
        <p className="font-mono text-[15px]"><span className="text-ink-secondary">100 − {info.points_lost} = </span><span className="text-[28px] font-semibold">{info.score}</span><span className="text-ink-secondary">/100</span></p>
      </div>
      {ds.length ? (
        <ul className="mt-5 space-y-3">{ds.map((x) => (
          <li key={x.key} className="grid md:grid-cols-[1fr_220px_auto] items-center gap-4 rounded-md border border-border-subtle p-4" data-testid={`score-deduction-${x.key}`}>
            <div><p className="font-semibold text-[16px]">{x.label} <span className="font-mono text-ink-secondary">× {x.count}</span></p><p className="text-[15px] text-ink-secondary">{x.fix}. Worth {x.each} points each.</p></div>
            <div className="h-3 rounded-full bg-surface-sunken overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-danger" style={{ width: `${Math.min(100, x.points)}%` }} /></div>
            <Link to={x.path} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-md bg-brand text-ink-inverse text-[15px] font-semibold hover:bg-brand-hover whitespace-nowrap" data-testid={`score-fix-${x.key}`}>Fix this, −{x.points}<ArrowRight size={16} aria-hidden="true" /></Link>
          </li>))}</ul>
      ) : <p className="mt-4 text-[16px] text-ink-secondary">Nothing is taking points off your score.</p>}
    </section>
  );
}

export default function IndustryOverview() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [score, setScore] = useState(null);
  const [scoreInfo, setScoreInfo] = useState(null);
  const { caps } = useCapabilities();
  const can = (p) => !caps?.modules || caps.modules.some((m) => m.allowed && m.path.split("?")[0] === p);
  const link = (p, alt = "#") => (can(p) ? p : alt);
  const company = caps?.business_name || user?.company_name || "";
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const billing = params.get("billing");
    const sessionId = params.get("session_id");
    if (billing === "success" && sessionId) {
      let tries = 0;
      const poll = async () => {
        try {
          const r = await api.get(`/billing/status/${sessionId}`);
          if (r.data?.payment_status === "paid") { toast.success("Your subscription is active"); params.delete("billing"); params.delete("session_id"); setParams(params, { replace: true }); return; }
        } catch { /* keep polling */ }
        if (tries < 10) { tries += 1; setTimeout(poll, 2000); } else toast.info("Payment is processing. We will email you when it is confirmed.");
      };
      poll();
    } else if (billing === "cancelled") {
      toast.info("Checkout cancelled. You can upgrade any time from Settings, Billing.");
      params.delete("billing"); setParams(params, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api.get("/overview/account").then((r) => setD(r.data)).catch(() => setD(false));
    api.get("/compliance/score").then((r) => { setScore(r.data?.score ?? null); setScoreInfo(r.data); }).catch(() => {});
  }, []);
  if (d === null) return <div className="h-64 grid place-items-center text-ink-secondary" data-testid="overview-loading">Loading your overview</div>;
  if (d === false) return <div className="p-8 text-ink" data-testid="overview-error">The overview could not load. Refresh the page to try again.</div>;
  const ind = d.industry;
  const credData = [["Current", d.credentials.current, S.green], ["Expiring in 30 days", d.credentials.expiring, S.amber], ["Expired", d.credentials.expired, S.red]].filter(([, v]) => v > 0);
  const pri = [["Critical", d.actions.by_priority.critical, S.red], ["High", d.actions.by_priority.high, S.violet], ["Medium", d.actions.by_priority.medium, S.amber], ["Low", d.actions.by_priority.low, S.teal]];
  const lvlColour = { extreme: S.red, critical: S.red, high: S.violet, medium: S.amber, moderate: S.amber, low: S.green };
  const risks = Object.entries(d.risks.by_level).map(([k, v]) => ({ k: k.charAt(0).toUpperCase() + k.slice(1), v, c: lvlColour[k] || S.sky }));
  const trend = d.incidents.by_month.map((m) => ({ month: monthName(m.month), count: m.count }));
  const attention = [
    d.credentials.expired > 0 && [pl(d.credentials.expired, "expired credential", "expired credentials"), "Renew or remove them before the person is rostered.", "/dashboard/licences", "danger"],
    d.actions.overdue > 0 && [pl(d.actions.overdue, "overdue action", "overdue actions"), "Each has an owner. Chase the oldest first.", "/dashboard/capa", "danger"],
    d.credentials.expiring > 0 && [`${pl(d.credentials.expiring, "credential", "credentials")} expiring within 30 days`, "Alerts have gone to the person who can renew each one.", "/dashboard/licences", "warning"],
    d.incidents.open > 0 && [pl(d.incidents.open, "open incident", "open incidents"), "Move each to its next stage or close it out.", "/dashboard/incidents", "warning"],
  ].filter(Boolean);
  return (
    <div className="space-y-6 sm:space-y-8 text-ink" data-testid={`overview-${ind}`}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border-subtle">
        <div className="min-w-0">
          <h1 className="font-display text-[36px] sm:text-[46px] font-extrabold tracking-[-0.03em] leading-[1.05] break-words" data-testid="overview-company">
            <span className="bg-gradient-to-r from-brand-900 via-brand to-[#0284c7] bg-clip-text text-transparent">{company || "Your business"}</span>
          </h1>
          <p className="mt-2 text-[18px] text-ink-secondary" data-testid="overview-greeting">Good to see you, {user?.name?.split(" ")[0] || "there"}. Here is your whole account at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">{QUICK[ind].map(([l, to], i) => <Link key={l} to={to} data-tc="1" className={`h-11 px-5 rounded-md inline-flex items-center gap-2 text-[15px] font-semibold ${i === 0 ? "bg-brand text-ink-inverse hover:bg-brand-hover" : "bg-surface border border-border-strong hover:bg-brand-50"}`} data-testid={`overview-quick-${i}`}>{l}</Link>)}</div>
      </header>

      <section className="rounded-lg border-2 border-brand-100 bg-brand-50 p-5 sm:p-6 flex gap-4" data-testid="overview-summary">
        <Sparkle size={26} weight="fill" className="text-brand-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div><p className="text-[15px] font-semibold text-brand-800">SafeBase summary</p><p className="text-[17px] leading-[27px] mt-1 text-ink">{summarise(d, score)}</p></div>
      </section>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <Kpi icon={ShieldWarning} label="Compliance Score" value={score} note={score != null ? "See how it is worked out" : "Appears once three records exist"} to="#score-review" testid="kpi-score" shade={0} suffix="/100" />
        <Kpi icon={Users} label="Workers" value={d.workers || null} note={d.sites ? `${d.sites} sites` : null} to={link("/dashboard/workers")} testid="kpi-workers" shade={1} />
        <Kpi icon={IdentificationBadge} label="Credentials current" value={d.credential_rate == null ? null : `${d.credential_rate}%`} note={d.credentials.total ? `${d.credentials.total} tracked` : null} to={link("/dashboard/licences", "/dashboard/my-credentials")} testid="kpi-credentials" shade={2} />
        <Kpi icon={Warning} label="Open incidents" value={d.incidents.total ? d.incidents.open : null} to={link("/dashboard/incidents")} testid="kpi-incidents" shade={3} />
        <Kpi icon={ListChecks} label="Overdue actions" value={d.actions.open ? d.actions.overdue : null} tone={d.actions.overdue ? "text-danger" : undefined} note={d.actions.open ? `${d.actions.open} open` : null} to={link("/dashboard/capa")} testid="kpi-actions" shade={4} />
        <Kpi icon={FileText} label="Documents" value={d.documents || null} to={link("/dashboard/document-library")} testid="kpi-documents" shade={5} />
      </div>

      {scoreInfo?.has_records && <ScoreReview info={scoreInfo} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <ChartCard title="Incidents over six months" sub="Every incident and near miss reported, by month." className="lg:col-span-7" testid="chart-incidents" to="/dashboard/incidents">
          {d.incidents.total ? (
            <div className="h-[280px]"><ResponsiveContainer><AreaChart data={trend} margin={{ left: -16, right: 8 }}><defs><linearGradient id="incFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={S.sky} stopOpacity={0.3} /><stop offset="100%" stopColor={S.sky} stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#e8eef4" /><XAxis dataKey="month" tick={{ fontSize: 14, fill: "#2c3748" }} /><YAxis allowDecimals={false} tick={{ fontSize: 14, fill: "#2c3748" }} /><Tooltip /><Area type="monotone" dataKey="count" name="Incidents" stroke={S.sky} strokeWidth={3} fill="url(#incFill)" /></AreaChart></ResponsiveContainer></div>
          ) : <Empty>No incidents reported yet. When one is, the trend appears here.</Empty>}
        </ChartCard>
        <ChartCard title="Credential status" sub="Every licence, ticket and certificate tracked." className="lg:col-span-5" testid="chart-credentials" to="/dashboard/licences">
          {credData.length ? (
            <div className="flex items-center gap-4">
              <div className="h-[240px] flex-1"><ResponsiveContainer><PieChart><Pie data={credData.map(([n, v]) => ({ n, v }))} dataKey="v" nameKey="n" innerRadius="58%" outerRadius="90%" paddingAngle={2}>{credData.map(([n, , c]) => <Cell key={n} fill={c} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
              <ul className="space-y-3 min-w-[150px]">{credData.map(([n, v, c]) => <li key={n} className="flex items-center gap-2 text-[15px]"><span className="h-3 w-3 rounded-sm" style={{ background: c }} />{n}<span className="ml-auto font-mono font-semibold">{v}</span></li>)}</ul>
            </div>
          ) : <Empty>No credentials tracked yet.</Empty>}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <ChartCard title="Open actions by priority" className="lg:col-span-6" testid="chart-actions" to="/dashboard/capa">
          {d.actions.open ? <div className="h-[240px]"><ResponsiveContainer><BarChart data={pri.map(([k, v, c]) => ({ k, v, c }))} margin={{ left: -16 }}><CartesianGrid strokeDasharray="3 3" stroke="#e8eef4" vertical={false} /><XAxis dataKey="k" tick={{ fontSize: 14, fill: "#2c3748" }} /><YAxis allowDecimals={false} tick={{ fontSize: 14, fill: "#2c3748" }} /><Tooltip /><Bar dataKey="v" name="Actions" radius={[6, 6, 0, 0]}>{pri.map(([k, , c]) => <Cell key={k} fill={c} />)}</Bar></BarChart></ResponsiveContainer></div> : <Empty>No open actions.</Empty>}
        </ChartCard>
        <ChartCard title="Risks by level" sub="Residual level where assessed, otherwise inherent." className="lg:col-span-6" testid="chart-risks" to="/dashboard/risks">
          {risks.length ? <div className="h-[240px]"><ResponsiveContainer><BarChart data={risks} layout="vertical" margin={{ left: 8 }}><CartesianGrid strokeDasharray="3 3" stroke="#e8eef4" horizontal={false} /><XAxis type="number" allowDecimals={false} tick={{ fontSize: 14, fill: "#2c3748" }} /><YAxis type="category" dataKey="k" width={90} tick={{ fontSize: 14, fill: "#2c3748" }} /><Tooltip /><Bar dataKey="v" name="Risks" radius={[0, 6, 6, 0]}>{risks.map((r) => <Cell key={r.k} fill={r.c} />)}</Bar></BarChart></ResponsiveContainer></div> : <Empty>No risks assessed yet.</Empty>}
        </ChartCard>
      </div>

      <section data-testid="overview-industry-panels">
        <h2 className="font-display text-[22px] sm:text-[26px] font-semibold">At a Glance</h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {d.panels.map((p, i) => (
            <Link key={p.label} to={p.path} className={`group sb-tile sb-tile-${(i + 2) % 6} rounded-lg p-5 hover:shadow-md transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5`} data-testid={`overview-panel-${i}`}>
              <p className="text-[15px] font-semibold text-ink-secondary">{titleCase(p.label)}</p>
              <p className="mt-3 font-mono text-[30px] font-semibold leading-none">{p.value || EM}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-brand-700">Open <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`${card} lg:col-span-8`} data-testid="overview-attention">
          <h2 className="font-display text-[22px] font-semibold">Needs attention</h2>
          {attention.length ? <ul className="mt-4 divide-y divide-border-subtle">{attention.map(([t, s, to, tone], i) => (
            <li key={t}><Link to={to} className="flex items-center gap-4 py-4 hover:bg-brand-50 -mx-2 px-2 rounded-md" data-testid={`attention-${i}`}>
              <WarningCircle size={24} weight="fill" className={tone === "danger" ? "text-danger" : "text-warning"} aria-hidden="true" />
              <div><p className="font-semibold text-[16px]">{t}</p><p className="text-[15px] text-ink-secondary">{s}</p></div>
              <ArrowRight size={18} className="ml-auto text-brand-700" aria-hidden="true" /></Link></li>))}</ul>
            : <p className="mt-4 text-[16px] text-ink-secondary">Nothing is overdue or expiring. Keep it that way by checking back each morning.</p>}
        </section>
        <section className={`${card} lg:col-span-4 space-y-3`} data-testid="overview-shortcuts">
          <h2 className="font-display text-[22px] font-semibold">Across the account</h2>
          {[[Buildings, "Sites", d.sites, "/dashboard/sites"], [ShieldWarning, "Risks assessed", d.risks.total, "/dashboard/risk-register"], [ListChecks, "Inspections", d.inspections, "/dashboard/inspections"], [FileText, "What changed in the law", null, "/dashboard/governance/law-changes"]].map(([Icon, l, v, to]) => (
            <Link key={l} to={to} className="flex items-center gap-3 rounded-md border border-border-subtle p-3 hover:border-brand-300" data-testid={`shortcut-${l.split(" ")[0].toLowerCase()}`}><Icon size={20} className="text-brand-700" aria-hidden="true" /><span className="text-[15px] font-medium">{l}</span>{v !== null && <span className="ml-auto font-mono font-semibold">{v || EM}</span>}</Link>
          ))}
        </section>
      </div>
    </div>
  );
}
