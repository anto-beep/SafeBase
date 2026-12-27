import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { inputCls } from "@/lib/usePolicy";

export const PERIOD = { this_month: "This month", this_quarter: "This quarter", fytd: "Financial year to date", cytd: "Calendar year to date", last_30: "Last 30 days", last_90: "Last 90 days", last_365: "Last 12 months", all_time: "All time" };
export const COMPARE = { none: "No comparison", previous: "Previous period", last_year: "Same period last year", two_years: "Same period two years ago" };
export const DIM = { site: "Site", credential_type: "Credential type", role: "Role", employment_type: "Employment type", verification: "Verification", severity: "Severity", incident_type: "Incident type", status: "Status", month: "Month", day_of_week: "Day of week" };
export const show = (r) => (r?.value == null ? "—" : `${r.value}${r.unit === "%" ? "%" : ` ${r.unit}`}`);

export function Breakdown({ q, onDrill }) {
  if (!q?.breakdown) return null;
  return (
    <table className="w-full text-[13px] mt-2" data-testid="measure-breakdown"><tbody>
      {q.breakdown.rows.map((r) => (
        <tr key={r.label} className="border-t border-border-subtle">
          <td className="py-1.5">{r.label}</td>
          <td className="py-1.5 text-right font-mono">{r.suppressed ? <span className="text-ink-muted text-[12px]">Fewer than 5, hidden</span> : <button type="button" className="hover:underline text-brand-800" onClick={() => onDrill?.(r.label)} data-testid={`breakdown-${r.label}`}>{show(r)}</button>}</td>
        </tr>
      ))}
    </tbody></table>
  );
}

function Drill({ m, period, slice, value, onClose }) {
  const [d, setD] = useState(null);
  useEffect(() => { if (m) api.get(`/measures/${m.key}/records`, { params: { period, slice: value != null ? slice : undefined, value: value ?? undefined } }).then((r) => setD(r.data)); }, [m, period, slice, value]);
  return (
    <div className="mt-5" data-testid="measure-drill">
      <div className="flex items-center"><p className="font-semibold text-[14px]">Records Behind This Number {value != null && `· ${value}`}</p><button type="button" className="ml-auto text-[12.5px] text-ink-muted" onClick={onClose}>Hide</button></div>
      {d?.suppressed && <p className="text-[13px] text-ink-muted">Fewer than five records, hidden to protect individuals.</p>}
      <ul className="mt-2 max-h-72 overflow-y-auto text-[13px] divide-y divide-border-subtle">
        {d?.records.map((r) => <li key={r.id} className="py-1.5 flex gap-2"><Link to={r.link} className="text-brand-800 hover:underline">{r.title}</Link><span className="text-ink-muted">{r.who} {r.site}</span><span className="ml-auto">{r.status} {r.date}</span></li>)}
      </ul>
      {d && <p className="mt-1 text-[11.5px] text-ink-muted">{d.count ?? 0} records, computed {new Date(d.computed_at).toLocaleTimeString("en-AU")}</p>}
    </div>
  );
}

export default function MeasuresPage() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [ctl, setCtl] = useState({ period: "all_time", compare: "none", slice: "" });
  const [q, setQ] = useState(null);
  const [drill, setDrill] = useState(null);
  useEffect(() => { api.get("/measures").then((r) => setData(r.data.measures)).catch(() => setData([])); }, []);
  useEffect(() => {
    if (!open) return;
    setQ(null);
    api.get(`/measures/${open.key}/query`, { params: { period: ctl.period, compare: ctl.compare, slice: ctl.slice || undefined } }).then((r) => setQ(r.data)).catch(() => setQ(null));
  }, [open, ctl]);
  const pick = (m) => { setOpen(m); setDrill(null); setCtl({ period: "all_time", compare: "none", slice: "" }); };
  return (
    <div data-testid="measures-page">
      <PageHeader title="Measures" context="Every number in SafeBase is defined once, here. Slice it, compare it with an earlier period, and open the records behind it." action={<Link to="/dashboard/my-dashboards" className="inline-flex items-center h-10 px-4 rounded-md bg-brand text-ink-inverse text-[14px] font-semibold" data-testid="open-dashboards">Build A Dashboard</Link>} />
      {!data && <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />}
      <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {data?.map((m) => (
          <li key={m.key}>
            <button type="button" onClick={() => pick(m)} className="w-full text-left surface-card p-5 hover:border-brand-300 transition-colors duration-150" data-testid={`measure-${m.key}`}>
              <p className="text-[13px] font-semibold text-brand-700">{m.name}{m.industry && <span className="ml-2 text-[11px] text-ink-muted capitalize">{m.industry}</span>}</p>
              <p className="mt-2 font-mono text-[32px] leading-none">{show(m.result)}</p>
              <p className="mt-2 text-[12.5px] text-ink-muted">{m.result.too_small ? "Sample too small to read as a rate" : m.result.denominator != null && m.result.numerator != null && m.result.unit !== "days" && m.result.unit !== "hours" ? `${m.result.numerator} of ${m.result.denominator}` : m.result.value == null ? "No data yet" : m.description}</p>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} onOpenChange={() => setOpen(null)}>
        <SheetContent className="bg-surface w-[520px] sm:max-w-[520px] overflow-y-auto" data-testid="measure-definition">
          {open && <>
            <SheetHeader><SheetTitle className="font-display">{open.name}</SheetTitle></SheetHeader>
            <p className="mt-2 text-[14px] text-ink-secondary">{open.description}</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <select className={inputCls} value={ctl.period} onChange={(e) => setCtl({ ...ctl, period: e.target.value })} aria-label="Period" data-testid="measure-period">{Object.entries(PERIOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <select className={inputCls} value={ctl.compare} onChange={(e) => setCtl({ ...ctl, compare: e.target.value })} aria-label="Compare" data-testid="measure-compare">{Object.entries(COMPARE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <select className={inputCls} value={ctl.slice} onChange={(e) => setCtl({ ...ctl, slice: e.target.value })} aria-label="Break down by" data-testid="measure-slice"><option value="">No breakdown</option>{open.dimensions.map((k) => <option key={k} value={k}>{DIM[k]}</option>)}</select>
            </div>
            {q && <div className="mt-4 rounded-lg bg-surface-sunken p-4" data-testid="measure-result">
              <p className="font-mono text-[34px] leading-none">{show(q.current)}</p>
              <p className="mt-1 text-[12.5px] text-ink-muted">{q.period.start ? `${q.period.start} to ${q.period.end}` : `All records to ${q.period.end}`}{q.period.partial && " · partial period, still running"}</p>
              {q.current.too_small && <p className="mt-1 text-[12.5px] text-warning">Sample too small to read as a rate.</p>}
              {q.comparison && <p className="mt-2 text-[13px]" data-testid="measure-comparison">{COMPARE[ctl.compare]}: <span className="font-mono">{show(q.comparison)}</span>{q.change != null && <> · change <span className="font-mono">{q.change > 0 ? "+" : ""}{q.change}</span>{q.pct_change != null && ` (${q.pct_change}%)`}</>}{q.comparison.less_data && <span className="block text-warning text-[12px]">The earlier period holds much less data, so read the change with care.</span>}</p>}
              <Breakdown q={q} onDrill={(v) => setDrill({ value: v })} />
              <button type="button" className="mt-3 text-[13px] font-semibold text-brand-700" onClick={() => setDrill({ value: null })} data-testid="measure-open-records">Open The Records</button>
            </div>}
            {drill && <Drill m={open} period={ctl.period} slice={ctl.slice} value={drill.value} onClose={() => setDrill(null)} />}
            <dl className="mt-5 space-y-3 text-[13.5px]">
              {[["Formula", open.formula], ["Numerator", open.numerator], ["Denominator", open.denominator], ["Grain", open.grain], ["Date basis", open.date_basis], ["Excludes", open.excludes], ["Owner", open.owner], ["Version", open.version], ["Computed", new Date(q?.computed_at || open.computed_at).toLocaleString("en-AU")]].map(([k, v]) => (
                <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-ink-secondary">{String(v)}</dd></div>
              ))}
            </dl>
          </>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
