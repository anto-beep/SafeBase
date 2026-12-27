import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Warning, ClipboardText, FileText, UsersThree, MapPin, Phone, EnvelopeSimple } from "@phosphor-icons/react";
import api from "@/lib/api";
import { fmtDate } from "@/lib/notify";
import { titleCase } from "@/lib/titleCase";

const TABS = [
  ["incidents", "Incidents", Warning], ["inspections", "Inspections", ClipboardText],
  ["workers", "Workers", UsersThree], ["documents", "Documents", FileText],
];

const ROW = {
  incidents: (x) => ({ key: x.id, to: `/dashboard/incidents/${x.id}`, a: x.number || "No number", b: x.title, c: titleCase(x.status || "open"), d: fmtDate(x.date) }),
  inspections: (x) => ({ key: x.item_id, to: "/dashboard/inspections", a: x.template_name || "Inspection", b: x.title, c: titleCase(x.status || "recorded"), d: fmtDate(x.updated_at || x.created_at) }),
  workers: (x) => ({ key: x.worker_id, to: "/dashboard/workers", a: x.name, b: x.role || "", c: x.email || "", d: "" }),
  documents: (x) => ({ key: x.doc_id, to: `/dashboard/documents/${x.doc_id}`, a: x.reference || "Document", b: x.title, c: titleCase(x.status || "draft"), d: fmtDate(x.updated_at) }),
};

function Stat({ label, value, Icon, active, onClick, k }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`text-left rounded-xl bg-surface p-5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md ${active ? "border-[3px] border-brand-700" : "border border-border-subtle"}`} data-testid={`site-profile-tab-${k}`}>
      <Icon size={22} className="text-brand-700" aria-hidden="true" />
      <p className="mt-3 font-mono text-[32px] leading-none" data-testid={`site-profile-count-${k}`}>{value}</p>
      <p className="mt-1 text-[15px] font-semibold">{label}</p>
    </button>
  );
}

function Readiness({ r }) {
  if (!r) return null;
  const none = r.score == null;
  const band = none ? ["Not enough records yet", "#9ca3af"] : r.score >= 80 ? ["Ready", "#047857"] : r.score >= 50 ? ["Needs attention", "#b45309"] : ["Not ready", "#be123c"];
  const C = 2 * Math.PI * 44;
  return (
    <section className="rounded-xl bg-surface border border-border-subtle p-5 grid md:grid-cols-[180px_1fr] gap-6 items-center" data-testid="site-profile-readiness">
      <div className="relative w-[160px] h-[160px] mx-auto">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="#e5e7eb" strokeWidth="10" /><circle cx="50" cy="50" r="44" fill="none" stroke={band[1]} strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - (r.score || 0) / 100)} style={{ transition: "stroke-dashoffset 900ms ease" }} /></svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="font-mono text-[38px] leading-none" data-testid="site-profile-readiness-score">{none ? "—" : r.score}</span><span className="text-[13px] font-semibold mt-1">{band[0]}</span></div>
      </div>
      <div><h2 className="font-display font-semibold text-[20px]">Readiness score</h2>
        <ul className="mt-3 space-y-2.5">{r.parts.map((p) => (
          <li key={p.key} data-testid={`site-readiness-part-${p.key}`}>
            <div className="flex items-center gap-2 text-[14px]"><span className="font-semibold">{p.label}</span><span className="text-ink-secondary">({p.weight}%)</span><span className="ml-auto font-mono">{p.score}/100</span></div>
            <div className="mt-1 h-2 rounded-full bg-surface-sunken overflow-hidden"><div className="h-full rounded-full" style={{ width: `${p.score}%`, background: p.score >= 80 ? "#047857" : p.score >= 50 ? "#b45309" : "#be123c" }} /></div>
            <p className="text-[13px] text-ink-secondary mt-0.5">{p.detail}{p.score < 100 && <Link to={p.fix} className="ml-2 text-brand-700 font-semibold underline">Fix this</Link>}</p>
          </li>))}</ul></div>
    </section>
  );
}

function RecordList({ kind, rows }) {
  if (!rows.length) return <p className="py-10 text-center text-ink-secondary" data-testid="site-profile-empty">No {kind} linked to this location yet.</p>;
  return (
    <ul className="divide-y divide-border-subtle" data-testid={`site-profile-list-${kind}`}>
      {rows.map(ROW[kind]).map((r) => (
        <li key={r.key}>
          <Link to={r.to} className="grid md:grid-cols-[180px_1fr_160px_110px] gap-2 py-3 px-2 rounded-md hover:bg-brand-50" data-testid={`site-profile-row-${r.key}`}>
            <span className="font-mono text-[14px] font-semibold">{r.a}</span>
            <span className="truncate">{r.b}</span>
            <span className="text-[14px] text-ink-secondary">{r.c}</span>
            <span className="text-[14px] text-ink-secondary">{r.d}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function SiteProfile() {
  const { siteId } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("incidents");
  useEffect(() => {
    api.get(`/sites/${siteId}/overview`).then((r) => setData(r.data)).catch((e) => setErr(e.response?.data?.detail || "This location could not be loaded."));
  }, [siteId]);
  if (err) return <div className="p-8" data-testid="site-profile-error"><p className="text-danger font-semibold">{err}</p><Link to="/dashboard/sites" className="mt-4 inline-block text-brand underline">Back to the register</Link></div>;
  if (!data) return <div className="p-8 text-ink-secondary" data-testid="site-profile-loading">Loading location…</div>;
  const { site, counts } = data;
  return (
    <div className="p-6 lg:p-8 space-y-6 sb-rise" data-testid="site-profile">
      <Link to="/dashboard/sites" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-700 hover:underline" data-testid="site-profile-back"><ArrowLeft size={16} aria-hidden="true" />Back to the register</Link>
      <header className="rounded-[20px] bg-gradient-to-br from-brand-700 to-brand-900 text-ink-inverse p-6 md:p-8">
        <p className="text-[14px] font-semibold text-brand-100">{titleCase(site.site_type || "Location")}</p>
        <h1 className="mt-1 font-display font-bold text-[32px] md:text-[40px] leading-tight" data-testid="site-profile-name">{site.name}</h1>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-brand-50">
          {site.address && <span className="inline-flex items-center gap-1.5"><MapPin size={16} aria-hidden="true" />{site.address}{site.state ? `, ${site.state}` : ""}</span>}
          {site.site_contact_name && <span>{site.site_contact_name}</span>}
          {site.site_contact_phone && <span className="inline-flex items-center gap-1.5"><Phone size={16} aria-hidden="true" />{site.site_contact_phone}</span>}
          {site.site_contact_email && <span className="inline-flex items-center gap-1.5"><EnvelopeSimple size={16} aria-hidden="true" />{site.site_contact_email}</span>}
        </div>
        {counts.open_incidents > 0 && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-surface text-ink px-3 h-8 text-[14px] font-semibold" data-testid="site-profile-open-incidents"><Warning size={16} className="text-danger" aria-hidden="true" />{counts.open_incidents} open {counts.open_incidents === 1 ? "incident" : "incidents"}</p>}
      </header>
      <Readiness r={data.readiness} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {TABS.map(([k, l, Icon]) => <Stat key={k} k={k} label={l} Icon={Icon} value={counts[k]} active={tab === k} onClick={() => setTab(k)} />)}
      </div>
      <section className="rounded-xl bg-surface border border-border-subtle p-4 md:p-6">
        <h2 className="font-display font-semibold text-[20px] mb-3">{TABS.find((t) => t[0] === tab)[1]} at this location</h2>
        <RecordList kind={tab} rows={data[tab]} />
      </section>
    </div>
  );
}
