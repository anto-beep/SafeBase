import { useEffect, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, PieChart, Pie, Cell } from "recharts";
import { Plus, Trash, ShareNetwork, PencilSimple, X } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";
import { downloadExport } from "@/components/shell/ScreenInsights";

const PALETTE = ["#4338ca", "#047857", "#b45309", "#be123c", "#0369a1", "#7c3aed", "#475569", "#0f766e"];
const CHARTS = [["bar", "Bar chart"], ["line", "Trend line"], ["pie", "Pie chart"], ["number", "Single number"], ["table", "Table"]];
const axis = { fontSize: 12, fill: "#2c3748" };
const lbl = (v) => titleCase(String(v).replace(/_/g, " "));

function Widget({ w, onOpen }) {
  const click = (d) => d && onOpen(w, d.key ?? d.activeLabel);
  return (
    <figure className="rounded-xl border border-border-subtle bg-surface p-4" data-testid={`cd-widget-${w.id}`}>
      <figcaption className="font-semibold">{w.title}</figcaption>
      <p className="text-[12px] text-ink-secondary">{w.source_label} · click to open the records</p>
      <div className="h-[220px] mt-2">
        {w.chart === "number" ? <button type="button" onClick={() => onOpen(w)} className="w-full h-full flex items-center justify-center font-mono text-[56px] text-brand-800 hover:bg-brand-50 rounded-lg">{w.data[0]?.count ?? 0}</button>
          : w.chart === "table" ? <ul className="h-full overflow-y-auto text-[14px] divide-y divide-border-subtle">{w.data.map((d) => <li key={d.key}><button type="button" onClick={() => onOpen(w, d.key)} className="w-full flex justify-between py-1.5 hover:bg-brand-50 px-1"><span>{lbl(d.key)}</span><span className="font-mono">{d.count}</span></button></li>)}</ul>
            : <ResponsiveContainer>
              {w.chart === "pie" ? <PieChart><Pie data={w.data} dataKey="count" nameKey="key" outerRadius={85} innerRadius={40} onClick={click} cursor="pointer">{w.data.map((d, i) => <Cell key={d.key} fill={PALETTE[i % 8]} />)}</Pie><Tooltip formatter={(v, n) => [v, lbl(n)]} /></PieChart>
                : w.chart === "line" ? <LineChart data={w.data} onClick={click} style={{ cursor: "pointer" }}><CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" /><XAxis dataKey="key" tick={axis} /><YAxis allowDecimals={false} tick={axis} width={30} /><Tooltip /><Line dataKey="count" stroke="#4338ca" strokeWidth={2.5} /></LineChart>
                  : <BarChart data={w.data}><CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" /><XAxis dataKey="key" tick={axis} tickFormatter={lbl} /><YAxis allowDecimals={false} tick={axis} width={30} /><Tooltip labelFormatter={lbl} /><Bar dataKey="count" fill="#4338ca" radius={[4, 4, 0, 0]} cursor="pointer" onClick={click} /></BarChart>}
            </ResponsiveContainer>}
      </div>
    </figure>
  );
}

function Builder({ sources, initial, roles, canShare, onSave, onCancel }) {
  const [name, setName] = useState(initial?.name || "");
  const [widgets, setWidgets] = useState(initial?.widgets || []);
  const [shared, setShared] = useState(initial?.shared_roles || []);
  const [draft, setDraft] = useState({ source: sources[0]?.key || "", chart: "bar", group_by: "" });
  const src = sources.find((s) => s.key === draft.source);
  const add = () => {
    if (!draft.source || (!draft.group_by && draft.chart !== "number")) { toast.error("Choose a register and a field to group by"); return; }
    const f = src.fields.find((x) => x.key === draft.group_by);
    setWidgets([...widgets, { ...draft, id: Math.random().toString(36).slice(2, 9), source_label: src.label, title: draft.chart === "number" ? `${src.label} total` : `${src.label} by ${f?.label.toLowerCase()}` }]);
  };
  const field = "h-10 px-3 rounded-md border border-border-strong bg-surface text-[14px]";
  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-6 space-y-4" data-testid="cd-builder">
      <label className="block"><span className="label-eyebrow">Dashboard name <span className="req-tag">Required</span></span><input value={name} onChange={(e) => setName(e.target.value)} className={`${field} w-full mt-1`} data-testid="cd-name" /></label>
      <div className="rounded-xl bg-brand-50 p-4 flex flex-wrap items-end gap-2">
        <label className="text-[12px]">Register<select value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value, group_by: "" })} className={`${field} block`} data-testid="cd-source">{sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <label className="text-[12px]">Chart<select value={draft.chart} onChange={(e) => setDraft({ ...draft, chart: e.target.value })} className={`${field} block`} data-testid="cd-chart">{CHARTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {draft.chart !== "number" && <label className="text-[12px]">Group by field<select value={draft.group_by} onChange={(e) => setDraft({ ...draft, group_by: e.target.value })} className={`${field} block max-w-[260px]`} data-testid="cd-field"><option value="">Choose a field…</option>{src?.fields.map((f) => <option key={f.key} value={f.key}>{f.label}{f.type === "date" ? " (by month)" : ""}</option>)}</select></label>}
        <button type="button" onClick={add} className="h-10 px-4 rounded-md bg-brand-800 text-white font-semibold inline-flex items-center gap-1.5" data-testid="cd-add-widget"><Plus size={16} aria-hidden="true" />Add chart</button>
      </div>
      <ul className="flex flex-wrap gap-2" data-testid="cd-widget-list">{widgets.map((w) => <li key={w.id} className="inline-flex items-center gap-2 h-9 px-3 rounded-full border border-border-strong text-[14px]">{w.title}<button type="button" aria-label={`Remove ${w.title}`} onClick={() => setWidgets(widgets.filter((x) => x.id !== w.id))}><X size={14} /></button></li>)}</ul>
      {canShare && (
        <fieldset><legend className="label-eyebrow">Share with roles</legend><div className="flex flex-wrap gap-2 mt-1">{roles.map((r) => (
          <label key={r} className={`inline-flex items-center gap-2 h-9 px-3 rounded-full border text-[14px] cursor-pointer ${shared.includes(r) ? "border-brand-700 bg-brand-50 font-semibold" : "border-border-strong"}`} data-testid={`cd-share-${r}`}>
            <input type="checkbox" checked={shared.includes(r)} onChange={() => setShared(shared.includes(r) ? shared.filter((x) => x !== r) : [...shared, r])} />{titleCase(r)}</label>))}</div>
          <p className="text-[13px] text-ink-secondary mt-1">People in these roles see every chart and all of its data, exactly as you do.</p></fieldset>
      )}
      <div className="flex gap-2"><button type="button" onClick={() => { if (!name.trim()) { toast.error("Name the dashboard"); return; } onSave({ name, widgets, shared_roles: shared }); }} className="h-11 px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid="cd-save">Save dashboard</button>
        <button type="button" onClick={onCancel} className="h-11 px-5 rounded-md border border-border-strong font-semibold" data-testid="cd-cancel">Cancel</button></div>
    </div>
  );
}

export default function CustomDashboards() {
  const [list, setList] = useState(null);
  const [sources, setSources] = useState([]);
  const [active, setActive] = useState(null);
  const [view, setView] = useState(null);
  const [editing, setEditing] = useState(null);
  const [drill, setDrill] = useState(null);
  const load = () => api.get("/custom-dash").then((r) => { setList(r.data); if (!active && r.data.dashboards[0]) setActive(r.data.dashboards[0].dash_id); })
    .catch((e) => setList({ error: e.response?.data?.detail?.message || "Custom dashboards could not be loaded.", dashboards: [], roles: [] }));
  useEffect(() => { load(); api.get("/custom-dash/sources").then((r) => setSources(r.data.sources)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (active) api.get(`/custom-dash/${active}/render`).then((r) => setView(r.data)); else setView(null); }, [active, list]);
  const save = async (body) => {
    const r = editing === "new" ? await api.post("/custom-dash", body) : await api.put(`/custom-dash/${editing}`, body);
    setEditing(null); setActive(r.data.dash_id); load();
  };
  const remove = async () => { await api.delete(`/custom-dash/${active}`); setActive(null); load(); };
  const open = async (w, value) => {
    const params = { group: value != null ? w.group_by : "", group_value: value != null ? String(value) : "" };
    const r = await api.get(`/explore/${w.source}`, { params });
    setDrill({ title: value != null ? `${w.source_label}: ${lbl(value)}` : w.source_label, rows: r.data.rows, source: w.source });
  };
  if (!list) return <p className="text-ink-secondary">Loading dashboards…</p>;
  if (list.error) return <p className="rounded-xl border-2 border-warning bg-warning-tint p-6 font-semibold" data-testid="cd-error">{list.error}</p>;
  const cur = list.dashboards.find((d) => d.dash_id === active);
  return (
    <div className="space-y-5" data-testid="custom-dashboards-page">
      <header className="flex flex-wrap items-center gap-3"><div><h1 className="font-display font-bold text-[30px]">Custom dashboards</h1><p className="text-ink-secondary">Build charts across any register and field, then share them with the roles that need them.</p></div>
        <button type="button" onClick={() => setEditing("new")} className="ml-auto h-11 px-5 rounded-md bg-brand-800 text-white font-semibold inline-flex items-center gap-2" data-testid="cd-new"><Plus size={16} aria-hidden="true" />New dashboard</button></header>
      {editing && <Builder sources={sources} roles={list.roles} canShare={list.can_share} initial={editing === "new" ? null : cur} onSave={save} onCancel={() => setEditing(null)} />}
      <div className="flex flex-wrap gap-2">{list.dashboards.map((d) => (
        <button key={d.dash_id} type="button" onClick={() => setActive(d.dash_id)} aria-pressed={active === d.dash_id} className={`h-10 px-4 rounded-full text-[14px] ${active === d.dash_id ? "bg-brand-800 text-white font-semibold" : "border border-border-strong"}`} data-testid={`cd-tab-${d.dash_id}`}>
          {d.name}{d.shared_roles?.length > 0 && <ShareNetwork size={14} className="inline ml-1.5" aria-label="Shared" />}</button>))}</div>
      {!list.dashboards.length && !editing && <p className="rounded-xl border border-dashed border-border-strong p-10 text-center text-ink-secondary" data-testid="cd-empty">No dashboards yet. Build one from any register in SafeBase.</p>}
      {view && cur && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[14px] text-ink-secondary"><span>Built by {cur.created_by_name}</span>{cur.shared_roles?.length > 0 && <span>· shared with {cur.shared_roles.map(titleCase).join(", ")}</span>}
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => downloadExport([...new Set(view.widgets.map((w) => w.source))], "xlsx")} className="h-9 px-3 rounded-md border border-border-strong font-semibold" data-testid="cd-export">Export data</button>
              <button type="button" onClick={() => setEditing(active)} className="h-9 px-3 rounded-md border border-border-strong font-semibold inline-flex items-center gap-1" data-testid="cd-edit"><PencilSimple size={14} aria-hidden="true" />Edit</button>
              <button type="button" onClick={remove} className="h-9 px-3 rounded-md border border-danger text-danger font-semibold inline-flex items-center gap-1" data-testid="cd-delete"><Trash size={14} aria-hidden="true" />Delete</button>
            </div></div>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{view.widgets.map((w) => <Widget key={w.id} w={w} onOpen={open} />)}</div>
        </section>
      )}
      {drill && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={drill.title} data-testid="cd-drill">
          <div className="bg-surface rounded-2xl max-w-3xl w-full max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center"><h2 className="font-display font-semibold text-[20px]">{drill.title}</h2><button type="button" onClick={() => setDrill(null)} className="ml-auto p-2" aria-label="Close" data-testid="cd-drill-close"><X size={18} /></button></div>
            <ul className="mt-3 divide-y divide-border-subtle text-[14px]">{drill.rows.map((r) => <li key={r.id} className="py-2 grid grid-cols-[130px_1fr_120px] gap-2"><span className="font-mono">{r.number || "-"}</span><span>{r.title}</span><span>{r.status ? lbl(r.status) : "-"}</span></li>)}</ul>
            {!drill.rows.length && <p className="py-6 text-center text-ink-secondary">No records.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
