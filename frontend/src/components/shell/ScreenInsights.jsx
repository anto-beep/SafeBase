import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, PieChart, Pie, Cell } from "recharts";
import { ChartBar, CaretDown, DownloadSimple, FunnelSimple, X } from "@phosphor-icons/react";
import api from "@/lib/api";
import { DateInput } from "@/components/DateInput";
import { fmtDate } from "@/lib/notify";
import { titleCase } from "@/lib/titleCase";
import { fmtDateTime } from "@/lib/tz";
import { toast } from "sonner";
import { RecordActions, RecordDialog } from "@/components/shell/RecordDialog";

export const ROUTE_REGISTER = {
  "/dashboard/incidents": "incidents", "/dashboard/risk-register": "risks", "/dashboard/assets": "assets", "/dashboard/consultation": "consultations", "/dashboard/risk-library/hazard": "risk_hazards", "/dashboard/risk-library/control": "risk_controls", "/dashboard/risk-library/task": "risk_tasks", "/dashboard/risk-library/activity": "risk_activities", "/dashboard/capa": "actions", "/dashboard/workers": "workers",
  "/dashboard/licences": "credentials", "/dashboard/sites": "sites", "/dashboard/document-library": "documents", "/dashboard/inspections": "inspections",
  "/dashboard/swms": "swms", "/dashboard/permits": "permits", "/dashboard/injury-cases": "injury_cases", "/dashboard/observations": "observations",
  "/dashboard/meetings-drills": "meetings", "/dashboard/events": "events", "/dashboard/contractors": "contractors", "/dashboard/governance/visitors": "visitors",
  "/dashboard/governance/quality": "quality_ncrs", "/dashboard/governance/environment": "env_aspects", "/dashboard/governance/enterprise-risk": "enterprise_risks",
  "/dashboard/governance/psychosocial": "psy_surveys", "/dashboard/toolbox-talks": "toolbox_talks", "/dashboard/plant": "plant", "/dashboard/substances": "substances",
  "/dashboard/food-safety": "temperature_logs", "/dashboard/cor": "fatigue", "/dashboard/care-quality": "sirs", "/dashboard/inductions": "lone_worker",
  "/dashboard/regulator-cases": "regulator_cases", "/dashboard/health-monitoring": "health_records", "/dashboard/first-aid-ppe": "inspections",
};
const PALETTE = ["#4338ca", "#047857", "#b45309", "#be123c", "#0369a1", "#7c3aed", "#475569", "#0f766e"];
const STATES = [["active", "Active"], ["archived", "Archived"], ["deleted", "Deleted"], ["all", "All"]];
const axis = { fontSize: 12, fill: "#2c3748" };

export async function downloadExport(registers, fmt = "csv", state = "all") {
  const r = await api.get("/exports/download", { params: { registers: registers.join(","), fmt, state }, responseType: "blob" });
  const name = (r.headers["content-disposition"] || "").match(/filename="([^"]+)"/)?.[1] || `safebase-export.${fmt}`;
  const url = URL.createObjectURL(r.data);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

function ChartCard({ title, children, testid }) {
  return (
    <figure className="sb-figure rounded-xl p-4" data-testid={testid}>
      <figcaption className="text-[16px] font-bold">{titleCase(title)}</figcaption>
      <p className="text-[12px] text-ink-secondary">Click a bar or slice to open those records</p>
      <div className="h-[170px] mt-2">{children}</div>
    </figure>
  );
}

function Charts({ data, onPick }) {
  const c = data.charts;
  return (
    <div className="grid md:grid-cols-3 gap-4">
      <ChartCard title="By status" testid="insights-chart-status">
        <ResponsiveContainer><PieChart><Pie data={c.by_status} dataKey="count" nameKey="key" innerRadius={38} outerRadius={70} onClick={(e) => onPick(data.status_field, e.key)} cursor="pointer">
          {c.by_status.map((s, i) => <Cell key={s.key} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip formatter={(v, n) => [v, titleCase(String(n))]} /></PieChart></ResponsiveContainer>
      </ChartCard>
      <ChartCard title="Added by month" testid="insights-chart-month">
        <ResponsiveContainer><LineChart data={c.by_month} onClick={(e) => e?.activeLabel && onPick("created_at", e.activeLabel)} style={{ cursor: "pointer" }}>
          <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" /><XAxis dataKey="key" tick={axis} /><YAxis allowDecimals={false} tick={axis} width={28} /><Tooltip />
          <Line dataKey="count" stroke="#4338ca" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} /></LineChart></ResponsiveContainer>
      </ChartCard>
      <ChartCard title="By location" testid="insights-chart-site">
        <ResponsiveContainer><BarChart data={c.by_site} layout="vertical"><XAxis type="number" allowDecimals={false} tick={axis} /><YAxis type="category" dataKey="key" tick={axis} width={96} />
          <Tooltip /><Bar dataKey="count" fill="#047857" radius={[0, 4, 4, 0]} cursor="pointer" onClick={(e) => onPick(data.site_field, e.key)} /></BarChart></ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

function Filters({ f, set, data }) {
  const statuses = data.charts.by_status.map((s) => s.key);
  const sites = data.charts.by_site.map((s) => s.key);
  const field = "h-10 px-3 rounded-md border border-border-strong bg-surface text-[14px]";
  return (
    <div className="flex flex-wrap items-end gap-2" data-testid="insights-filters">
      <div className="inline-flex rounded-md border border-border-strong overflow-hidden" role="group" aria-label="Record state">
        {STATES.map(([k, l]) => (
          <button key={k} type="button" onClick={() => set({ state: k })} aria-pressed={f.state === k} className={`h-10 px-3 text-[14px] ${f.state === k ? "bg-brand-800 text-white font-semibold" : "bg-surface hover:bg-brand-50"}`} data-testid={`insights-state-${k}`}>
            {l}{k !== "all" && <span className="ml-1 font-mono text-[12px]">({data.states[k]})</span>}
          </button>
        ))}
      </div>
      <input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search records" className={`${field} w-52`} aria-label="Search records" data-testid="insights-search" />
      <select value={f.status} onChange={(e) => set({ status: e.target.value })} className={field} aria-label="Status" data-testid="insights-status"><option value="">Any status</option>{statuses.map((s) => <option key={s} value={s === "Not set" ? "" : s}>{titleCase(String(s))}</option>)}</select>
      <select value={f.site} onChange={(e) => set({ site: e.target.value })} className={field} aria-label="Location" data-testid="insights-site"><option value="">Any location</option>{sites.filter((s) => s !== "Not set").map((s) => <option key={s} value={s}>{s}</option>)}</select>
      <label className="text-[12px] text-ink-secondary">From<DateInput value={f.date_from} onChange={(e) => set({ date_from: e.target.value })} className={`${field} block`} data-testid="insights-from" /></label>
      <label className="text-[12px] text-ink-secondary">To<DateInput value={f.date_to} onChange={(e) => set({ date_to: e.target.value })} className={`${field} block`} data-testid="insights-to" /></label>
    </div>
  );
}

function ColumnPicker({ fields, cols, setCols, regKey }) {
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState(null);
  const [name, setName] = useState("");
  const presets = JSON.parse(localStorage.getItem(`sb_cols_presets_${regKey}`) || "{}");
  const savePreset = () => { if (!name.trim()) return; localStorage.setItem(`sb_cols_presets_${regKey}`, JSON.stringify({ ...presets, [name.trim()]: cols })); toast.success(`Preset "${name.trim()}" saved`); setName(""); };
  const DEFAULTS = ["reference", "number", "title", "name", "status", "site", "site_name", "date", "created_at"];
  const toggle = () => {
    if (!open && !cols.length) setCols(DEFAULTS.filter((k) => fields.some((f) => f.key === k)).slice(0, 5));
    setOpen(!open);
  };
  const drop = (i) => { if (drag == null) return; const a = [...cols]; const [m] = a.splice(drag, 1); a.splice(i, 0, m); setCols(a); setDrag(null); };
  return (
    <div className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} className="h-9 px-3 rounded-md border border-border-strong text-[14px] font-semibold" data-testid="insights-columns">Columns</button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[340px] rounded-xl border border-border-subtle bg-white shadow-xl p-4 space-y-3" data-testid="insights-columns-panel">
          <p className="text-[13px] font-semibold">Shown columns. Drag to reorder.</p>
          <ul className="space-y-1">{cols.map((c, i) => (
            <li key={c} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(i)} className="flex items-center gap-2 h-8 px-2 rounded border border-border-subtle bg-surface-sunken cursor-move text-[13px]" data-testid={`insights-col-${c}`}>
              <span aria-hidden="true">⋮⋮</span><span className="flex-1 truncate">{fields.find((f) => f.key === c)?.label || c}</span><button type="button" aria-label={`Remove ${c}`} onClick={() => setCols(cols.filter((x) => x !== c))}>×</button></li>))}</ul>
          <select value="" onChange={(e) => e.target.value && setCols([...cols, e.target.value])} className="w-full h-9 rounded-md border border-border-strong px-2 text-[13px]" data-testid="insights-col-add"><option value="">Add a column…</option>{fields.filter((f) => !cols.includes(f.key)).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
          <div className="flex gap-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Preset name" className="flex-1 h-9 rounded-md border border-border-strong px-2 text-[13px]" data-testid="insights-preset-name" /><button type="button" onClick={savePreset} className="h-9 px-3 rounded-md bg-brand-800 text-white text-[13px] font-semibold" data-testid="insights-preset-save">Save preset</button></div>
          {Object.keys(presets).length > 0 && <div className="flex flex-wrap gap-1">{Object.entries(presets).map(([n, c]) => <button key={n} type="button" onClick={() => setCols(c)} className="h-7 px-2 rounded-full border border-border-strong text-[12px]" data-testid={`insights-preset-${n}`}>{n}</button>)}</div>}
          <button type="button" onClick={() => setCols(DEFAULTS.filter((k) => fields.some((f) => f.key === k)).slice(0, 5))} className="text-[13px] underline" data-testid="insights-cols-reset">Back to default columns</button>
        </div>
      )}
    </div>
  );
}

const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/;
function cell(v) {
  if (v == null || v === "") return "-";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string" && ISO.test(v)) return v.length > 10 ? fmtDateTime(v) : fmtDate(v);
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" ? x?.name || x?.title || "" : x)).filter(Boolean).join(", ") || "-";
  if (typeof v === "object") return v.name || v.title || "-";
  return String(v);
}

function Rows({ data, cols, regKey, onOpen, onDone }) {
  const rowProps = (r) => ({ onClick: () => onOpen(r), onKeyDown: (e) => e.key === "Enter" && onOpen(r), tabIndex: 0, role: "button", className: "border-b border-border-subtle last:border-0 cursor-pointer hover:bg-brand-50 focus:bg-brand-50 outline-none" });
  const act = (r) => <td className="py-2 text-right" onClick={(e) => e.stopPropagation()}><RecordActions regKey={regKey} row={r} onDone={onDone} /></td>;
  if (cols.length && data.rows.length) return (
    <div className="overflow-x-auto"><table className="w-full text-[14px]" data-testid="insights-rows"><thead><tr className="text-left text-ink-secondary border-b border-border-subtle">{cols.map((c) => <th key={c} className="py-2 pr-3 font-semibold">{data.fields?.find((f) => f.key === c)?.label || c}</th>)}<th className="py-2 text-right font-semibold">Actions</th></tr></thead>
      <tbody>{data.rows.map((r) => <tr key={r.id} {...rowProps(r)} data-testid={`insights-row-${r.id}`}>{cols.map((c) => <td key={c} className="py-2 pr-3">{cell(r.values?.[c])}</td>)}{act(r)}</tr>)}</tbody></table></div>
  );
  if (!data.rows.length) return <p className="py-6 text-center text-ink-secondary" data-testid="insights-empty">No records match these filters.</p>;
  return (
    <div className="overflow-x-auto"><table className="w-full text-[14px]" data-testid="insights-rows"><thead><tr className="text-left text-ink-secondary border-b border-border-subtle">
      <th className="py-2 pr-3 font-semibold">Record Number</th><th className="py-2 pr-3 font-semibold">Title</th><th className="py-2 pr-3 font-semibold">Status</th><th className="py-2 pr-3 font-semibold">Location</th><th className="py-2 pr-3 font-semibold">Date</th><th className="py-2 pr-3 font-semibold">State</th><th className="py-2 text-right font-semibold">Actions</th></tr></thead>
      <tbody>{data.rows.map((r) => (
        <tr key={r.id} {...rowProps(r)} data-testid={`insights-row-${r.id}`}>
          <td className="py-2 pr-3 font-mono">{r.number || "-"}</td><td className="py-2 pr-3">{r.title}</td><td className="py-2 pr-3">{r.status ? titleCase(String(r.status).replace(/_/g, " ")) : "-"}</td>
          <td className="py-2 pr-3">{r.site || "-"}</td><td className="py-2 pr-3">{fmtDate(r.date)}</td>
          <td className="py-2"><span className={`inline-flex px-2 h-6 items-center rounded-full text-[12px] font-semibold border ${r.state === "active" ? "border-success text-success" : r.state === "archived" ? "border-warning text-warning" : "border-danger text-danger"}`}>{titleCase(r.state)}</span></td>{act(r)}
        </tr>))}</tbody></table></div>
  );
}

const EMPTY = { state: "active", q: "", status: "", site: "", date_from: "", date_to: "", group: "", group_value: "" };

export default function ScreenInsights() {
  const { pathname } = useLocation();
  const key = ROUTE_REGISTER[pathname];
  const [open, setOpen] = useState(() => localStorage.getItem("sb_insights_open") !== "0");
  const [f, setF] = useState(EMPTY);
  const [data, setData] = useState(null);
  const [showRows, setShowRows] = useState(false);
  const [chartsHidden, setChartsHidden] = useState(false);
  const filtersRef = useRef(null);
  const [openRow, setOpenRow] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { const h = () => setTick((t) => t + 1); window.addEventListener("sb:records-changed", h); return () => window.removeEventListener("sb:records-changed", h); }, []);
  useEffect(() => { setF(EMPTY); setShowRows(false); setChartsHidden(false); }, [pathname]);
  const [cols, setColsState] = useState([]);
  useEffect(() => { setColsState(JSON.parse(localStorage.getItem(`sb_cols_${key}`) || "[]")); }, [key]);
  const setCols = (c) => { localStorage.setItem(`sb_cols_${key}`, JSON.stringify(c)); setColsState(c); };
  const params = useMemo(() => ({ ...f, cols: cols.join(",") }), [f, cols]);
  useEffect(() => {
    if (!key || !open) return undefined;
    const t = setTimeout(() => api.get(`/explore/${key}`, { params }).then((r) => setData(r.data)).catch(() => setData(null)), 200);
    return () => clearTimeout(t);
  }, [key, open, params, tick]);
  if (!key) return null;
  const toggle = () => {
    if (open && chartsHidden) { setChartsHidden(false); return; }
    localStorage.setItem("sb_insights_open", open ? "0" : "1"); setOpen(!open); setChartsHidden(false);
  };
  const openFilters = () => {
    if (showRows) { setShowRows(false); setChartsHidden(false); return; }
    setShowRows(true); setChartsHidden(true);
    setTimeout(() => { const el = filtersRef.current; if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 72, behavior: "smooth" }); }, 80);
  };
  const btn = "h-11 sm:h-9 px-3 rounded-md text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors";
  const set = (p) => { setF((x) => ({ ...x, ...p })); setShowRows(true); };
  const pick = (group, value) => set({ group, group_value: String(value) });
  const filtered = Object.entries(f).some(([k, v]) => v && !(k === "state" && v === "active"));
  return (
    <section className="mb-6 rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-surface p-4 md:p-5" data-testid="screen-insights">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-9 h-9 rounded-lg bg-brand-700 text-white inline-flex items-center justify-center"><ChartBar size={18} weight="fill" aria-hidden="true" /></span>
        <h2 className="sb-section-title font-display">{titleCase(`${data?.label || "Records"} at a Glance`)}</h2>
        {data && <span className="font-mono text-[14px] text-ink-secondary" data-testid="insights-total">{data.total} shown</span>}
        <div className="w-full sm:w-auto sm:ml-auto grid grid-cols-2 sm:flex gap-2" data-testid="insights-actions">
          {open && <button type="button" onClick={openFilters} className={`${btn} col-span-2 sm:col-span-1 border-2 ${showRows ? "border-brand-700 bg-brand-50 text-brand-800" : "border-border-strong bg-surface"}`} data-testid="insights-toggle-rows"><FunnelSimple size={16} aria-hidden="true" />{showRows ? "Hide Records" : "Filter and Find Records"}</button>}
          {open && <button type="button" onClick={() => downloadExport([key], "xlsx", f.state)} className={`${btn} border-2 border-border-strong bg-surface`} data-testid="insights-export"><DownloadSimple size={16} aria-hidden="true" />Excel</button>}
          <button type="button" onClick={toggle} aria-expanded={open && !chartsHidden} className={`${btn} bg-brand-800 text-white ${open ? "" : "col-span-2"}`} data-testid="insights-toggle">{open && !chartsHidden ? "Hide Charts" : open ? "Show Charts" : "Show Charts and Filters"}<CaretDown size={14} className={open && !chartsHidden ? "rotate-180" : ""} aria-hidden="true" /></button>
        </div>
      </div>
      {open && data && (
        <div className="mt-4 space-y-4">
          {!chartsHidden && <Charts data={data} onPick={pick} />}
          {showRows && (
            <div ref={filtersRef} className="rounded-xl border border-border-subtle bg-surface p-4 space-y-3" data-testid="insights-filters">
              <Filters f={f} set={set} data={data} />
              {f.group && <p className="text-[14px]" data-testid="insights-picked">Showing {titleCase(String(f.group_value))} from the chart <button type="button" onClick={() => set({ group: "", group_value: "" })} className="ml-1 inline-flex items-center gap-1 text-brand-700 underline" data-testid="insights-clear-pick"><X size={12} aria-hidden="true" />Clear</button></p>}
              {filtered && <button type="button" onClick={() => setF(EMPTY)} className="text-[14px] text-brand-700 underline" data-testid="insights-reset">Reset filters</button>}
              <div className="flex justify-end"><ColumnPicker fields={data.fields || []} cols={cols} setCols={setCols} regKey={key} /></div>
              <Rows data={data} cols={cols} regKey={key} onOpen={setOpenRow} onDone={() => setTick((t) => t + 1)} />
            </div>
          )}
        </div>
      )}
      {openRow && <RecordDialog regKey={key} row={openRow} onClose={() => setOpenRow(null)} />}
    </section>
  );
}
