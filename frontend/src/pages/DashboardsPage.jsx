import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";
import { Plus, Trash, ArrowUp, ArrowDown, Printer, DownloadSimple } from "@phosphor-icons/react";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/notify";
import { errText, inputCls } from "@/lib/usePolicy";
import { PERIOD, COMPARE, DIM, show, Breakdown } from "@/pages/MeasuresPage";

const CHARTS = { kpi: "Number", gauge: "Gauge", bar: "Bar chart", table: "Table", text: "Text" };
const SHARE = [["all", "Everyone"], ["safety_manager", "Safety managers"], ["site_manager", "Site managers"], ["supervisor", "Supervisors"]];

function Widget({ w }) {
  const r = w.result;
  if (w.chart === "text") return <p className="text-[14px] whitespace-pre-wrap">{w.text}</p>;
  if (!r) return null;
  const rows = r.breakdown?.rows.filter((x) => !x.suppressed && x.value != null) || [];
  return (
    <div>
      <p className="text-[13px] font-semibold text-brand-700">{r.measure.name}</p>
      <p className="text-[11.5px] text-ink-muted">{PERIOD[w.period]}{w.slice && ` · by ${DIM[w.slice].toLowerCase()}`}</p>
      {r.current.too_small ? <p className="mt-3 text-[13px] text-warning">Sample too small to show.</p> : (w.chart === "kpi" || w.chart === "gauge" || !w.slice) ? <>
        <p className="mt-2 font-mono text-[30px] leading-none">{show(r.current)}</p>
        {w.chart === "gauge" && r.current.unit === "%" && r.current.value != null && <div className="mt-2 h-2 rounded-full bg-surface-sunken"><div className="h-2 rounded-full bg-brand" style={{ width: `${Math.min(100, r.current.value)}%` }} /></div>}
        {r.comparison && <p className="mt-1 text-[12px] text-ink-muted">{COMPARE[w.compare]} {show(r.comparison)}{r.change != null && ` · ${r.change > 0 ? "+" : ""}${r.change}`}</p>}
      </> : w.chart === "bar" ? <div className="h-48 mt-2"><ResponsiveContainer><BarChart data={rows}><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="value" fill="var(--brand)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        : <Breakdown q={r} />}
      <p className="mt-2 text-[10.5px] text-ink-muted">Computed {new Date(r.computed_at).toLocaleTimeString("en-AU")}</p>
    </div>
  );
}

function Editor({ dash, measures, onSaved }) {
  const [ws, setWs] = useState(dash.widgets);
  const [name, setName] = useState(dash.name);
  const [share, setShare] = useState(dash.shared_with || []);
  const [sched, setSched] = useState(dash.schedule?.frequency || "");
  const upd = (i, p) => setWs(ws.map((w, j) => (j === i ? { ...w, ...p } : w)));
  const move = (i, d) => { const n = [...ws]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); setWs(n); };
  const save = async () => {
    try { await api.put(`/dashboards/${dash.dashboard_id}`, { name, widgets: ws, shared_with: share, schedule: sched ? { frequency: sched } : null }); notify("saved", "Dashboard saved", "Every viewer sees it computed for their own access."); onSaved(); }
    catch (e) { notify("gap", "Not saved", errText(e)); }
  };
  const mdef = (k) => measures.find((m) => m.key === k);
  return (
    <div className="surface-card p-5 mb-6 space-y-3" data-testid="dashboard-editor">
      <input className={`${inputCls} font-semibold`} value={name} onChange={(e) => setName(e.target.value)} aria-label="Dashboard name" data-testid="dash-name" />
      {ws.map((w, i) => (
        <div key={w.id || i} className="grid md:grid-cols-[1fr,1fr,1fr,1fr,1fr,80px,auto] gap-2 items-center" data-testid={`dash-widget-edit-${i}`}>
          <select className={inputCls} value={w.chart} onChange={(e) => upd(i, { chart: e.target.value })} aria-label="Chart">{Object.entries(CHARTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {w.chart === "text" ? <input className={`${inputCls} md:col-span-4`} value={w.text || ""} onChange={(e) => upd(i, { text: e.target.value })} placeholder="Heading or note" /> : <>
            <select className={inputCls} value={w.measure} onChange={(e) => upd(i, { measure: e.target.value, slice: null })} aria-label="Measure" data-testid={`dash-measure-${i}`}>{measures.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}</select>
            <select className={inputCls} value={w.period} onChange={(e) => upd(i, { period: e.target.value })} aria-label="Period">{Object.entries(PERIOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select className={inputCls} value={w.compare} onChange={(e) => upd(i, { compare: e.target.value })} aria-label="Compare">{Object.entries(COMPARE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select className={inputCls} value={w.slice || ""} onChange={(e) => upd(i, { slice: e.target.value || null })} aria-label="Break down"><option value="">No breakdown</option>{(mdef(w.measure)?.dimensions || []).map((k) => <option key={k} value={k}>{DIM[k]}</option>)}</select>
          </>}
          <select className={inputCls} value={w.w} onChange={(e) => upd(i, { w: Number(e.target.value) })} aria-label="Width">{[3, 4, 6, 12].map((n) => <option key={n} value={n}>{n === 12 ? "Full" : `${n}/12`}</option>)}</select>
          <div className="flex"><button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" className="p-2"><ArrowUp size={14} /></button><button type="button" disabled={i === ws.length - 1} onClick={() => move(i, 1)} aria-label="Move down" className="p-2"><ArrowDown size={14} /></button><button type="button" onClick={() => setWs(ws.filter((_, j) => j !== i))} aria-label="Remove widget" className="p-2 text-danger"><Trash size={14} /></button></div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 items-center">
        <Button variant="outline" onClick={() => setWs([...ws, { measure: measures[0]?.key, chart: "kpi", period: "all_time", compare: "none", w: 4 }])} data-testid="dash-add-widget"><Plus size={14} className="mr-1" />Add Widget</Button>
        <span className="text-[13px] ml-4">Share with</span>{SHARE.map(([k, l]) => <label key={k} className="text-[13px] inline-flex items-center gap-1"><input type="checkbox" checked={share.includes(k)} onChange={() => setShare(share.includes(k) ? share.filter((x) => x !== k) : [...share, k])} data-testid={`dash-share-${k}`} />{l}</label>)}
        <select className={`${inputCls.replace("w-full ", "")} w-40`} value={sched} onChange={(e) => setSched(e.target.value)} aria-label="Schedule" data-testid="dash-schedule"><option value="">Not scheduled</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarter_end">Quarter end</option></select>
        <Button className="ml-auto" onClick={save} data-testid="dash-save">Save Dashboard</Button>
      </div>
    </div>
  );
}

export default function DashboardsPage() {
  const [list, setList] = useState([]);
  const [tpls, setTpls] = useState([]);
  const [measures, setMeasures] = useState([]);
  const [cur, setCur] = useState(null);
  const [view, setView] = useState(null);
  const [edit, setEdit] = useState(false);
  const loadList = () => api.get("/dashboards").then((r) => { setList(r.data.dashboards); if (!cur && r.data.dashboards[0]) setCur(r.data.dashboards[0].dashboard_id); });
  useEffect(() => { loadList(); api.get("/dashboards/templates").then((r) => setTpls(r.data.templates)); api.get("/measures").then((r) => setMeasures(r.data.measures)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const render = () => cur && api.get(`/dashboards/${cur}/render`).then((r) => setView(r.data));
  useEffect(() => { setView(null); render(); }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const create = async (template) => { const r = await api.post("/dashboards", template ? { template } : { name: "My dashboard", widgets: [] }); await loadList(); setCur(r.data.dashboard_id); setEdit(!template); };
  const archive = async () => { await api.delete(`/dashboards/${cur}`); setCur(null); setView(null); loadList(); };
  const csv = () => {
    const lines = [["Widget", "Period", "Value", "Comparison"], ...view.widgets.filter((w) => w.result).map((w) => [w.result.measure.name, PERIOD[w.period], show(w.result.current), w.result.comparison ? show(w.result.comparison) : ""])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.map((l) => l.map((c) => `"${c}"`).join(",")).join("\n")], { type: "text/csv" })); a.download = `${view.name}.csv`; a.click();
  };
  return (
    <div data-testid="dashboards-page">
      <PageHeader title="My Dashboards" context="Arrange measures from the library. A dashboard stores the layout only, so every viewer sees it computed for their own access." />
      <div className="flex flex-wrap gap-2 mb-4">
        {list.map((d) => <button key={d.dashboard_id} type="button" onClick={() => { setCur(d.dashboard_id); setEdit(false); }} className={`h-9 px-4 rounded-full text-[13.5px] font-semibold border ${cur === d.dashboard_id ? "bg-brand-700 text-ink-inverse border-brand-700" : "border-border-subtle"}`} data-testid={`dash-tab-${d.dashboard_id}`}>{d.name}</button>)}
        <select className={`${inputCls.replace("w-full ", "")} w-56`} value="" onChange={(e) => e.target.value && create(e.target.value === "blank" ? null : e.target.value)} aria-label="New dashboard" data-testid="dash-new"><option value="">New dashboard</option><option value="blank">Start blank</option>{tpls.map((t) => <option key={t.key} value={t.key}>From template: {t.name}</option>)}</select>
      </div>
      {view && <div className="flex flex-wrap items-center gap-2 mb-4">
        <p className="text-[13px] text-ink-muted">Showing {view.viewer_scope} · by {view.owner_name}</p>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={csv} data-testid="dash-csv"><DownloadSimple size={14} className="mr-1" />CSV</Button>
          <Button variant="outline" size="sm" onClick={() => window.print()} data-testid="dash-print"><Printer size={14} className="mr-1" />Print Or PDF</Button>
          <Button variant="outline" size="sm" onClick={() => setEdit(!edit)} data-testid="dash-edit">{edit ? "Close Editor" : "Edit"}</Button>
          <Button variant="ghost" size="sm" onClick={archive} data-testid="dash-archive">Archive</Button>
        </div>
      </div>}
      {view && edit && <Editor dash={view} measures={measures} onSaved={() => { setEdit(false); render(); loadList(); }} />}
      <div className="grid grid-cols-12 gap-4" data-testid="dash-grid">
        {view?.widgets.map((w, i) => <div key={w.id || i} className="surface-card p-5 col-span-12" style={{ gridColumn: `span ${w.w} / span ${w.w}` }} data-testid={`dash-widget-${i}`}><Widget w={w} /></div>)}
      </div>
      {list.length === 0 && <p className="text-ink-muted">No dashboards yet. Start from a template for your industry or role.</p>}
    </div>
  );
}
