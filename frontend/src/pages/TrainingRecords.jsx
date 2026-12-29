import { useEffect, useState } from "react";
import { Certificate, ChalkboardTeacher, MagnifyingGlass, UsersThree } from "@phosphor-icons/react";
import api from "@/lib/api";

const FILTERS = [["", "All Training"], ["induction", "Inductions"], ["toolbox", "Toolbox Talks"]];
const fmt = (v) => (v ? new Date(v).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "-");

function Stat({ icon: Icon, label, value, testid }) {
  return (
    <div className="bg-surface border border-border-subtle rounded-lg p-5 flex items-center gap-4" data-testid={testid}>
      <span className="w-11 h-11 rounded-lg bg-brand-100 text-brand-700 inline-flex items-center justify-center"><Icon size={22} aria-hidden="true" /></span>
      <div><p className="font-mono text-[28px] leading-none">{value}</p><p className="text-[14px] text-ink-secondary mt-1">{label}</p></div>
    </div>
  );
}

function Row({ r }) {
  const expired = r.expires_at && new Date(r.expires_at) < new Date();
  return (
    <tr className="border-t border-border-subtle" data-testid={`training-row-${r.id}`}>
      <td className="p-3 font-semibold">{r.person || "-"}</td>
      <td className="p-3">{r.title || "-"}</td>
      <td className="p-3"><span className={`inline-flex h-7 px-2.5 items-center rounded-full text-[13px] font-semibold ${r.kind === "induction" ? "bg-brand-100 text-brand-800" : "bg-highlight-tint text-warning"}`}>{r.source}</span></td>
      <td className="p-3 whitespace-nowrap">{fmt(r.at)}</td>
      <td className="p-3 font-mono text-[13px]">{r.certificate_id || "-"}</td>
      <td className="p-3 whitespace-nowrap">{r.expires_at ? <span className={expired ? "text-danger font-semibold" : ""}>{expired ? "Expired " : ""}{fmt(r.expires_at)}</span> : "-"}</td>
    </tr>
  );
}

export default function TrainingRecords() {
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [d, setD] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => api.get("/training-records", { params: { kind: kind || undefined, q: q || undefined } }).then((r) => setD(r.data)).catch(() => setD(false)), 250);
    return () => clearTimeout(t);
  }, [kind, q]);
  const team = d && d.scope === "team";
  return (
    <div className="space-y-6" data-testid="training-records-page">
      <div>
        <h1 className="font-display text-[32px] font-semibold">{team || d === null ? "Training Records" : "My Training"}</h1>
        <p className="text-ink-secondary mt-1">{team ? "Who completed which induction and toolbox talk, and when." : "The inductions and toolbox talks you have completed."}</p>
      </div>
      {d && (
        <div className="grid sm:grid-cols-3 gap-4">
          <Stat icon={Certificate} label="Induction Completions" value={d.counts.induction} testid="training-count-induction" />
          <Stat icon={ChalkboardTeacher} label="Toolbox Talk Attendances" value={d.counts.toolbox} testid="training-count-toolbox" />
          <Stat icon={UsersThree} label="People Trained" value={d.counts.people} testid="training-count-people" />
        </div>
      )}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex gap-2 overflow-x-auto">
          {FILTERS.map(([k, l]) => <button key={k || "all"} type="button" onClick={() => setKind(k)} className={`h-10 px-4 rounded-full border text-[14px] font-semibold shrink-0 ${kind === k ? "bg-brand text-ink-inverse border-brand" : "bg-surface border-border-subtle"}`} data-testid={`training-filter-${k || "all"}`}>{l}</button>)}
        </div>
        <label className="ml-auto relative w-full sm:w-72">
          <MagnifyingGlass size={18} className="absolute left-3 top-3 text-ink-muted" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Person, Training Or Certificate" aria-label="Search training records" className="h-11 w-full pl-10 pr-3 rounded-md border border-border-strong bg-surface" data-testid="training-search" />
        </label>
      </div>
      {d === null && <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" />}
      {d === false && <p className="text-danger" data-testid="training-error">Training records could not be loaded. Refresh to try again.</p>}
      {d && d.rows.length === 0 && <div className="bg-surface border border-border-subtle rounded-lg p-10 text-center" data-testid="training-empty"><p className="font-semibold">No Training Recorded Yet</p><p className="text-ink-secondary mt-1">Completed inductions and toolbox talk attendance will appear here.</p></div>}
      {d && d.rows.length > 0 && (
        <div className="bg-surface border border-border-subtle rounded-lg overflow-x-auto">
          <table className="w-full text-[15px] min-w-[760px]" data-testid="training-table">
            <thead className="bg-surface-sunken text-left text-[13px] uppercase tracking-wide text-ink-secondary">
              <tr><th className="p-3">Person</th><th className="p-3">Training</th><th className="p-3">Type</th><th className="p-3">Completed</th><th className="p-3">Certificate</th><th className="p-3">Valid Until</th></tr>
            </thead>
            <tbody>{d.rows.map((r) => <Row key={`${r.kind}-${r.id}`} r={r} />)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
