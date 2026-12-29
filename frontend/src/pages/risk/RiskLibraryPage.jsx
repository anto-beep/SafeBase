import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PencilSimple, Plus, Trash, X } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Field, inputCls, errText } from "@/lib/usePolicy";
import OtherSelect from "@/components/OtherSelect";
import { titleCase } from "@/lib/titleCase";
import { fmtDate } from "@/lib/notify";

const HIER = [["elimination", "Elimination"], ["substitution", "Substitution"], ["isolation", "Isolation"], ["engineering", "Engineering"], ["administrative", "Administrative"], ["ppe", "PPE"]];
const HAZ_CATS = ["Body stressing", "Falls, trips and slips", "Hitting objects", "Being hit by moving objects", "Sound and pressure", "Heat, electricity and environmental", "Chemicals and substances", "Biological", "Mental stress", "Vehicle incidents"];
const KINDS = {
  hazard: { title: "Hazards", one: "Hazard", desc: "Every hazard identified across your risks, plus any you add here.", group: (r) => r.category_other || r.category || "Not set", groupLabel: "Hazards by Category" },
  control: { title: "Controls", one: "Control", desc: "Controls in place or planned, ranked by the hierarchy of control.", group: (r) => titleCase(String(r.hierarchy_level || "Not set")), groupLabel: "Controls by Hierarchy Level" },
  task: { title: "Tasks", one: "Task", desc: "Tasks assessed in your risk register, grouped by activity.", group: (r) => r.parent_activity_name || "No activity", groupLabel: "Tasks by Activity" },
  activity: { title: "Activities", one: "Activity", desc: "Work activities and the processes they belong to.", group: (r) => r.parent_process_name || "No process", groupLabel: "Activities by Process" },
};
const blank = { name: "", description: "", category: "", hierarchy_level: "", effectiveness: "", parent_activity_id: "", parent_process_id: "" };

function Stat({ label, value, tone, testid }) {
  return (
    <div className={`rounded-xl border p-4 ${tone}`} data-testid={testid}>
      <div className="text-[13px] font-semibold text-ink-secondary">{label}</div>
      <div className="font-display text-3xl font-semibold mt-1">{value}</div>
    </div>
  );
}

function ItemForm({ kind, cfg, item, parents, onDone, onCancel }) {
  const [f, setF] = useState({ ...blank, ...item });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const req = [["name", "Name"], ["description", "Description"], ...(kind === "hazard" ? [["category", "Category"]] : []), ...(kind === "control" ? [["hierarchy_level", "Hierarchy level"], ["effectiveness", "Effectiveness"]] : []), ...(kind === "task" ? [["parent_activity_id", "Activity"]] : []), ...(kind === "activity" ? [["parent_process_id", "Process"]] : [])];
  const save = async () => {
    const miss = req.filter(([k]) => !String(f[k] || "").trim()).map(([, l]) => l);
    if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`); return; }
    const p = parents.find((x) => x.id === (kind === "task" ? f.parent_activity_id : f.parent_process_id));
    const body = { ...f, ...(kind === "task" && p ? { parent_activity_name: p.name, parent_process_id: p.parent_process_id, parent_process_name: p.parent_process_name } : {}), ...(kind === "activity" && p ? { parent_process_name: p.name } : {}) };
    setBusy(true);
    try {
      if (item?.id) await api.patch(`/library/${kind}/${item.id}`, body); else await api.post(`/library/${kind}`, body);
      toast.success(`${cfg.one} saved`);
      onDone();
    } catch (e) { toast.error(errText(e, "Not saved")); } finally { setBusy(false); }
  };
  return (
    <section ref={(el) => el && !el.dataset.sc && (el.dataset.sc = "1", el.scrollIntoView({ behavior: "smooth", block: "start" }))} className="surface-card p-6 space-y-4 border-2 border-brand-200 scroll-mt-24" data-testid="risk-lib-form">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[22px] font-semibold">{item?.id ? `Edit ${cfg.one}` : `Add a ${cfg.one}`}</h2>
        <button type="button" onClick={onCancel} aria-label="Close" className="h-9 w-9 grid place-items-center rounded-md hover:bg-surface-sunken" data-testid="risk-lib-cancel-x"><X size={18} /></button>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="Name" required><input className={inputCls} value={f.name} onChange={set("name")} data-testid="risk-lib-name" /></Field>
        {kind === "hazard" && <Field label="Category" required><OtherSelect value={f.category} onChange={set("category")} options={HAZ_CATS} testId="risk-lib-category" /></Field>}
        {kind === "control" && <Field label="Hierarchy Level" required><OtherSelect value={f.hierarchy_level} onChange={set("hierarchy_level")} options={HIER.map(([value, label]) => ({ value, label }))} testId="risk-lib-hierarchy" /></Field>}
        {kind === "control" && <Field label="Effectiveness" required><OtherSelect value={f.effectiveness} onChange={set("effectiveness")} options={[{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }]} testId="risk-lib-effectiveness" /></Field>}
        {kind === "task" && <Field label="Activity" required><select className={inputCls} value={f.parent_activity_id} onChange={set("parent_activity_id")} data-testid="risk-lib-parent"><option value="">Choose an activity</option>{parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        {kind === "activity" && <Field label="Process" required><select className={inputCls} value={f.parent_process_id} onChange={set("parent_process_id")} data-testid="risk-lib-parent"><option value="">Choose a process</option>{parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <Field label="Description" required className="md:col-span-2"><textarea className={`${inputCls} h-24 py-2`} value={f.description} onChange={set("description")} data-testid="risk-lib-description" /></Field>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="risk-lib-cancel">Cancel</button>
        <button type="button" onClick={save} disabled={busy} className="h-10 px-5 rounded-md bg-brand text-white font-semibold disabled:opacity-60" data-testid="risk-lib-save">{busy ? "Saving…" : `Save ${cfg.one}`}</button>
      </div>
    </section>
  );
}

function ControlReview({ review }) {
  const Group = ({ title, why, rows, testid, render }) => (
    <div className="rounded-lg border border-border-subtle bg-white p-4" data-testid={testid}>
      <div className="flex items-baseline justify-between gap-2"><h3 className="font-semibold text-[16px]">{title}</h3><span className="font-display text-2xl font-semibold">{rows.length}</span></div>
      <p className="text-[13px] text-ink-secondary mt-0.5">{why}</p>
      <ul className="mt-2 space-y-1 max-h-48 overflow-y-auto">{rows.map((x, i) => <li key={`${x.risk_id}-${i}`}><Link to={`/dashboard/risk-register/${x.risk_id}`} className="block rounded px-1.5 py-1 hover:bg-brand-50 text-[14px]"><span className="font-mono text-[12px] font-bold text-brand-800 mr-1.5">{x.reference}</span>{render(x)}</Link></li>)}
        {!rows.length && <li className="text-[14px] text-ink-secondary">Nothing to strengthen here.</li>}</ul>
    </div>
  );
  return (
    <section className="surface-card p-6 border-2 border-amber-300 bg-amber-50/40" data-testid="control-review">
      <h2 className="font-display text-[22px] font-semibold">Control Effectiveness Review</h2>
      <p className="text-ink-secondary text-[14px] mt-1">Work through these first. Controls higher in the hierarchy (elimination, substitution, isolation, engineering) are more reliable than rules and PPE.</p>
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 mt-4">
        <Group title="Rated Low Effectiveness" why="The control is in place but not doing its job." rows={review.low_effectiveness} testid="review-low" render={(x) => `${x.control} on ${x.title}`} />
        <Group title="Relying on PPE Only" why="PPE is the last line of defence. Add a higher control." rows={review.ppe_only} testid="review-ppe" render={(x) => x.title} />
        <Group title="Failed in Incidents" why="Investigators marked these controls as failed." rows={(review.failed_in_incidents || []).map((x) => ({ ...x, risk_id: "", reference: `${x.count}x` }))} testid="review-failed" render={(x) => `${x.control}: ${[...new Set(x.modes)].join(", ").replace(/_/g, " ")}`} />
        <Group title="Only Rules and PPE" why="No physical control. Consider engineering or isolation." rows={review.admin_and_ppe_only} testid="review-admin" render={(x) => x.title} />
      </div>
    </section>
  );
}

export default function RiskLibraryPage() {
  const { kind } = useParams();
  const cfg = KINDS[kind] || KINDS.hazard;
  const [rows, setRows] = useState([]);
  const [usage, setUsage] = useState({});
  const [links, setLinks] = useState({});
  const [review, setReview] = useState(null);
  const [openLinks, setOpenLinks] = useState(null);
  const [parents, setParents] = useState([]);
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState("");
  const load = useCallback(() => {
    api.get(`/library/${kind}`).then((r) => setRows(r.data || [])).catch(() => setRows([]));
    api.get(`/library/${kind}/usage`).then((r) => setUsage(r.data || {})).catch(() => {});
    api.get(`/library/${kind}/links`).then((r) => setLinks(r.data || {})).catch(() => {});
    if (kind === "control") api.get("/risk-controls/review").then((r) => setReview(r.data)).catch(() => {}); else setReview(null);
    if (kind === "task" || kind === "activity") api.get(`/library/${kind === "task" ? "activity" : "process"}`).then((r) => setParents(r.data || [])).catch(() => {});
  }, [kind]);
  useEffect(() => { load(); setEditing(null); }, [load]);
  useEffect(() => { window.addEventListener("sb:records-changed", load); return () => window.removeEventListener("sb:records-changed", load); }, [load]);

  const riskLinks = (r) => { const m = new Map(); [r.id, r.name].forEach((k) => (links[String(k || "").toLowerCase()] || []).forEach((x) => m.set(x.risk_id, x))); return [...m.values()]; };
  const used = (r) => riskLinks(r).length;
  const weak = (r) => kind === "control" && (String(r.effectiveness).toLowerCase() === "low" || String(r.hierarchy_level).toLowerCase() === "ppe");
  const shown = useMemo(() => rows.filter((r) => !q || `${r.name} ${r.description}`.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  const chart = useMemo(() => {
    const m = {};
    rows.forEach((r) => { const k = cfg.group(r); m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 10);
  }, [rows, cfg]);
  const inUse = rows.filter((r) => used(r) > 0).length;
  const del = async (r) => {
    if (!window.confirm(`Delete "${r.name}"? You can restore it from the Deleted view in Filter and Find Records.`)) return;
    try { await api.delete(`/library/${kind}/${r.id}`); toast.success(`${cfg.one} deleted`); load(); } catch (e) { toast.error(errText(e, "Not deleted")); }
  };

  return (
    <div className="space-y-6" data-testid={`risk-lib-${kind}`}>
      <div className="flex items-end justify-between flex-wrap md:flex-nowrap gap-4 border-b-2 border-border-strong pb-5">
        <div className="min-w-0 flex-1">
<h1 className="font-display text-4xl font-semibold mt-1">{cfg.title}</h1>
          <p className="text-ink-secondary mt-1">{cfg.desc}</p>
        </div>
        <button type="button" onClick={() => setEditing({})} className="ml-auto shrink-0 h-11 px-5 rounded-md bg-brand text-white font-semibold inline-flex items-center gap-2" data-testid="risk-lib-add"><Plus size={18} weight="bold" />Add {cfg.one}</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label={`Total ${cfg.title}`} value={rows.length} tone="bg-brand-50 border-brand-200" testid="risk-lib-stat-total" />
        <Stat label="Used in Risks" value={inUse} tone="bg-emerald-50 border-emerald-200" testid="risk-lib-stat-used" />
        <Stat label="Not Yet Used" value={rows.length - inUse} tone="bg-amber-50 border-amber-200" testid="risk-lib-stat-unused" />
        <Stat label="Added From Risks" value={rows.filter((r) => r.source === "risk").length} tone="bg-sky-50 border-sky-200" testid="risk-lib-stat-from-risks" />
      </div>

      {review && <ControlReview review={review} />}

      {editing && <ItemForm key={editing.id || "new"} kind={kind} cfg={cfg} item={editing} parents={parents} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}

      {chart.length > 0 && (
        <section className="surface-card p-6 bg-surface-sunken/40" data-testid="risk-lib-chart">
          <h2 className="font-display text-[22px] font-semibold mb-3">{cfg.groupLabel}</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ left: 0, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} interval={0} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name={cfg.title} fill="#3730a3" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <section className="surface-card overflow-x-auto" data-testid="risk-lib-table">
        <div className="p-4 border-b border-border-subtle">
          <input className={`${inputCls} max-w-sm`} placeholder={`Search ${cfg.title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} data-testid="risk-lib-search" data-no-draft="1" />
        </div>
        <table className="w-full text-[15px]">
          <thead><tr className="text-left text-ink-secondary border-b border-border-strong bg-surface-sunken">
            {["Name", kind === "hazard" ? "Category" : kind === "control" ? "Hierarchy Level" : kind === "task" ? "Activity" : "Process", "Description", "Used in Risks", "Source", "Added", "Actions"].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}
          </tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-border-subtle last:border-0 hover:bg-muted" data-testid={`risk-lib-row-${r.id}`}>
                <td className="px-4 py-3 font-semibold">{r.name}{weak(r) && <span className="ml-2 inline-flex px-2 h-6 items-center rounded-full text-[12px] font-semibold border border-danger text-danger" data-testid={`risk-lib-weak-${r.id}`}>Strengthen</span>}</td>
                <td className="px-4 py-3">{cfg.group(r)}</td>
                <td className="px-4 py-3 max-w-md text-ink-secondary line-clamp-2">{r.description || "-"}</td>
                <td className="px-4 py-3 relative">
                  <button type="button" disabled={!used(r)} onClick={() => setOpenLinks(openLinks === r.id ? null : r.id)} aria-expanded={openLinks === r.id} className={`inline-flex px-2.5 h-7 items-center gap-1 rounded-full text-[13px] font-semibold border ${used(r) ? "border-success text-success hover:bg-emerald-50" : "border-border-strong text-ink-secondary"}`} data-testid={`risk-lib-used-${r.id}`}>{used(r)} {used(r) === 1 ? "risk" : "risks"}</button>
                  {openLinks === r.id && (
                    <div className="absolute z-20 left-4 top-11 w-80 rounded-lg border border-border-strong bg-white shadow-lg p-2" data-testid={`risk-lib-links-${r.id}`}>
                      {riskLinks(r).map((x) => <Link key={x.risk_id} to={`/dashboard/risk-register/${x.risk_id}`} className="block rounded-md px-2 py-1.5 hover:bg-brand-50 text-[14px]" data-testid={`risk-lib-link-${r.id}-${x.risk_id}`}><span className="font-mono text-[12px] font-bold text-brand-800 mr-2">{x.reference}</span>{x.title}</Link>)}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">{r.source === "risk" ? "From a risk" : r.user_id === "system" || r.seeded ? "Library" : "Added here"}</td>
                <td className="px-4 py-3 whitespace-nowrap">{fmtDate(r.created_at)}{r.created_by_name && <span className="block text-[12px] text-ink-secondary">By {r.created_by_name}</span>}{(r.history || []).length > 0 && <span className="block text-[12px] text-ink-secondary" title={r.history.slice(-5).map((h) => `${h.user_name}: ${h.field}`).join("\n")} data-testid={`risk-lib-history-${r.id}`}>{r.history.length} {r.history.length === 1 ? "change" : "changes"}, last by {r.history[r.history.length - 1].user_name}</span>}</td>
                <td className="px-4 py-3 whitespace-nowrap text-right">
                  <button type="button" onClick={() => setEditing(r)} className="h-8 px-2.5 mr-1 rounded-md border border-border-strong text-[13px] font-semibold inline-flex items-center gap-1" data-testid={`risk-lib-edit-${r.id}`}><PencilSimple size={14} />Edit</button>
                  <button type="button" onClick={() => del(r)} className="h-8 px-2.5 rounded-md border border-danger text-danger text-[13px] font-semibold inline-flex items-center gap-1" data-testid={`risk-lib-delete-${r.id}`}><Trash size={14} />Delete</button>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-secondary" data-testid="risk-lib-empty">No {cfg.title.toLowerCase()} yet. Add one, or save a risk and its {cfg.title.toLowerCase()} appear here.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
