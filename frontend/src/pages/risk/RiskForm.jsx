import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Sparkle, Plus, Trash, FloppyDisk, ArrowRight, Warning, CheckCircle } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  HIERARCHY_LEVELS, HIERARCHY_MAP, HAZARD_CATEGORIES,
  LIKELIHOOD_SCALE, CONSEQUENCE_SCALE, SOURCE_OPTIONS, riskLevel, MatrixCellClass,
} from "./constants";
import { PeoplePicker, personLabel } from "@/components/PeoplePicker";
import { DateInput } from "@/components/DateInput";


const TOOCS_MECHANISM = ["Falls, trips and slips of a person", "Hitting objects with a part of the body", "Being hit by moving objects", "Sound and pressure", "Body stressing", "Heat, electricity and other environmental factors", "Chemicals and other substances", "Biological factors", "Mental stress", "Vehicle incidents and other", "Other (specify)"];
const TOOCS_AGENCY = ["Machinery and (mainly) fixed plant", "Mobile plant and transport", "Powered equipment, tools and appliances", "Non-powered handtools, appliances and equipment", "Chemicals and chemical products", "Materials and substances", "Environmental agencies", "Animal, human and biological agencies", "Other and unspecified agencies"];
function TocsHint() { return null; }

const SECTIONS = [
  { id: "sec1", label: "1. Task And Activity" },
  { id: "sec2", label: "2. Hazard" },
  { id: "sec3", label: "3. Risk details" },
  { id: "sec4", label: "4. Inherent risk" },
  { id: "sec5", label: "5. Controls" },
  { id: "sec6", label: "6. Residual risk" },
  { id: "sec7", label: "7. Review schedule" },
  { id: "sec8", label: "8. Summary & Sign-off" },
];

function ScaleRadio({ scale, value, onChange, name }) {
  return (
    <div className="space-y-2">
      {scale.map((s) => (
        <label key={s.v} className={`flex items-start gap-3 border-2 p-3 cursor-pointer ${value === s.v ? "border-border-strong bg-muted" : "border-border hover:border-border-strong/60"}`}>
          <input type="radio" name={name} checked={value === s.v} onChange={() => onChange(s.v)} className="mt-1" data-testid={`${name}-${s.v}`} />
          <div>
            <div className="font-bold text-sm">{s.v}, {s.label}</div>
            <div className="text-xs text-muted-foreground">{s.help}</div>
          </div>
        </label>
      ))}
    </div>
  );
}

function Matrix({ l, c }) {
  const cells = [];
  for (let row = 5; row >= 1; row--) for (let col = 1; col <= 5; col++) cells.push([row, col]);
  return (
    <div className="grid grid-cols-6 gap-1 text-[10px]" data-testid="risk-matrix">
      <div />
      {[1, 2, 3, 4, 5].map((col) => <div key={col} className="text-center font-bold">C{col}</div>)}
      {cells.map(([row, col], i) => {
        const show = i % 6 === 0;
        const rowLabel = show ? <div className="self-center font-bold pr-1">L{6 - Math.floor(i / 6) - 1 + 1 - 0 /* noop */}</div> : null;
        const score = row * col;
        const active = row === l && col === c;
        return [
          (col === 1) && <div key={`lbl-${row}`} className="text-right font-bold">L{row}</div>,
          <div key={`${row}-${col}`} className={`${MatrixCellClass(score)} h-8 text-center leading-8 font-bold ${active ? "ring-4 ring-ink" : ""}`}>{score}</div>,
        ];
      })}
    </div>
  );
}

function ControlsPyramid({ controls }) {
  const counts = HIERARCHY_LEVELS.map((h) => ({
    ...h, count: controls.filter((c) => c.hierarchy_level === h.key).length,
  }));
  let commentary = "Strong control profile.";
  const upper = counts.slice(0, 2).reduce((s, x) => s + x.count, 0); // elim + subst
  const ppe = counts.find((c) => c.key === "ppe")?.count || 0;
  const total = controls.length;
  if (total === 0) commentary = "No controls added yet, start by adding elimination or substitution controls.";
  else if (upper === 0) commentary = "Consider whether elimination or substitution controls are feasible.";
  else if (total > 0 && ppe / total > 0.6) commentary = "PPE-heavy, look for engineering or administrative controls.";
  return (
    <div className="bg-muted border border-border p-4" data-testid="controls-pyramid">
      <div className="label-eyebrow mb-3">Controls hierarchy</div>
      <div className="space-y-1">
        {counts.map((h) => (
          <div key={h.key} className="flex items-center gap-2">
            <span className={`${h.color} px-2 py-0.5 text-[10px] font-bold w-28 text-center`}>{h.label}</span>
            <div className="flex-1 bg-background border border-border h-5 relative">
              <div className="absolute inset-y-0 left-0 bg-surface border border-border-subtle rounded-lg" style={{ width: `${Math.min(100, h.count * 20)}%` }} />
            </div>
            <span className="font-display font-semibold w-6 text-right">{h.count}</span>
          </div>
        ))}
      </div>
      <div className="text-xs mt-3 border-t border-border pt-2">{commentary}</div>
    </div>
  );
}

export default function RiskForm() {
  const { risk_id } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const editing = !!risk_id;

  const [processes, setProcesses] = useState([]);
  const [hazardNames, setHazardNames] = useState([]);
  const [hazardLib, setHazardLib] = useState([]);
  const [mx, setMx] = useState(null);
  useEffect(() => { api.get("/risk-matrix").then((r) => setMx(r.data)).catch(() => {}); }, []);
  const LS = LIKELIHOOD_SCALE.map((x, i) => ({ ...x, label: mx?.likelihood?.[i] || x.label }));
  const CS = CONSEQUENCE_SCALE.map((x, i) => ({ ...x, label: mx?.consequence?.[i] || x.label }));
  useEffect(() => { api.get("/library/hazard").then((r) => { setHazardLib(r.data || []); setHazardNames([...new Set((r.data || []).map((h) => h.name))]); }).catch(() => {}); }, []);
  const [activities, setActivities] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [controlsLib, setControlsLib] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [swmsDocs, setSwmsDocs] = useState([]);

  const [form, setForm] = useState({
    title: "", status: "active",
    process_id: "", process_name: "",
    activity_id: "", activity_name: "",
    task_ids: [], task_names: [],
    primary_hazard: "", specific_hazard: "", secondary_hazard: "", toocs_mechanism: "", toocs_agency: "",
    hazard_description: "", at_risk: [],
    description: "", risk_owner: "", sites: [],
    date_identified: new Date().toISOString().slice(0, 10),
    source: "", linked_incident_ids: [], linked_swms_ids: [],
    inherent_likelihood: null, inherent_consequence: null,
    controls: [],
    residual_likelihood: null, residual_consequence: null,
    residual_acceptable: "yes", residual_conditions: "",
    additional_actions: [],
    review_frequency: "quarterly", notify_days_before: 14, notify_safety_manager: true,
    triggers: { on_new_incident: true, on_failed_inspection: true, on_swms_update: true, on_near_miss: true },
    acknowledged_by: "",
  });
  const [aiBusy, setAiBusy] = useState(false);
  const [aiRisks, setAiRisks] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get("/library/process"), api.get("/library/activity"), api.get("/library/task"),
      api.get("/workers"), api.get("/library/control"),
      api.get("/incidents"), api.get("/documents"),
    ]).then(([p, a, t, w, c, i, d]) => {
      setProcesses(p.data); setActivities(a.data); setTasks(t.data);
      setWorkers(w.data); setControlsLib(c.data);
      setIncidents(i.data); setSwmsDocs(d.data);
    });
    if (editing) {
      api.get(`/risks/${risk_id}`).then((r) => setForm((f) => ({ ...f, ...r.data })));
    }
    // eslint-disable-next-line
  }, [risk_id]);

  // Hazard → Risk one-click prefill: when navigated from Hazard Library with state.hazard
  useEffect(() => {
    if (editing) return;
    const h = location.state?.hazard;
    if (!h) return;
    // Map Hazard Library categories → Risk Register HAZARD_CATEGORIES
    const CAT_MAP = {
      Chemical: "Chemical / Hazardous Substance",
      Ergonomic: "Physical / Ergonomic",
      Physical: "Physical / Ergonomic",
      Operational: "Other",
      Biological: "Biological",
      Environmental: "Environmental",
      Psychosocial: "Psychosocial",
    };
    const mappedCat = CAT_MAP[h.category] || "Other";
    const prefilledControls = (h.typical_controls || []).map((c) => ({
      name: c,
      description: "",
      hierarchy_level: "administrative",
      implementation_guidance: "",
      status: "planned",
      responsible: "",
      implementation_date: "",
      effectiveness: "medium",
      evidence: "",
    }));
    setForm((f) => ({
      ...f,
      title: h.name || f.title,
      primary_hazard: mappedCat,
      hazard_description: [
        h.description,
        h.regulation ? `Regulation: ${h.regulation}` : null,
        h.typical_consequences?.length ? `Typical consequences: ${h.typical_consequences.join("; ")}` : null,
      ].filter(Boolean).join("\n\n"),
      source: "Hazard Report",
      controls: prefilledControls.length ? prefilledControls : f.controls,
      hazard_source: {
        code: h.code,
        name: h.name,
        category: h.category,
        regulation: h.regulation || null,
      },
    }));
    toast.success(`Prefilled from Hazard Library: ${h.name}`);
    // clear location.state so a refresh doesn't re-prefill
    nav(".", { replace: true, state: {} });
    setTimeout(() => document.getElementById("sec2")?.scrollIntoView({ behavior: "smooth" }), 200);
    // eslint-disable-next-line
  }, [editing]);

  const byFit = (key, id) => (a, b) => (b[key] === id) - (a[key] === id) || String(a.name).localeCompare(String(b.name));
  const filteredActivities = useMemo(() => [...activities].sort(byFit("parent_process_id", form.process_id)), [activities, form.process_id]);
  const filteredTasks = useMemo(() => [...tasks].sort(byFit("parent_activity_id", form.activity_id)), [tasks, form.activity_id]);

  const patch = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const setProcess = (id) => {
    const p = processes.find((x) => x.id === id);
    patch("process_id", id); patch("process_name", p?.name || "");
    patch("activity_id", ""); patch("activity_name", "");
    patch("task_ids", []); patch("task_names", []);
  };
  const setActivity = (id) => {
    const a = activities.find((x) => x.id === id);
    if (a?.parent_process_id && a.parent_process_id !== form.process_id) {
      const p = processes.find((x) => x.id === a.parent_process_id);
      patch("process_id", a.parent_process_id); patch("process_name", p?.name || a.parent_process_name || "");
    }
    patch("activity_id", id); patch("activity_name", a?.name || "");
    patch("task_ids", []); patch("task_names", []);
  };
  const toggleTask = (id) => {
    const already = form.task_ids.includes(id);
    const next = already ? form.task_ids.filter((x) => x !== id) : [...form.task_ids, id];
    const names = next.map((tid) => tasks.find((t) => t.id === tid)?.name).filter(Boolean);
    patch("task_ids", next); patch("task_names", names);
  };

  // C5, inline create-new activity
  const [newActivity, setNewActivity] = useState("");
  const [creatingActivity, setCreatingActivity] = useState(false);
  const createActivity = async () => {
    const name = newActivity.trim();
    if (!name || !form.process_id) return;
    setCreatingActivity(true);
    try {
      const r = await api.post("/library/activity", {
        name, parent_process_id: form.process_id,
      });
      setActivities((a) => [...a, r.data]);
      setActivity(r.data.id);
      setNewActivity("");
      toast.success(`Activity "${name}" created`);
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (d?.existing) { toast.message(d.message); if (!activities.some((x) => x.id === d.existing.id)) setActivities((a) => [...a, d.existing]); setActivity(d.existing.id); setNewActivity(""); return; }
      toast.error(d?.message || d || "Could not create activity");
    } finally {
      setCreatingActivity(false);
    }
  };

  // C5, inline create-new task
  const [newTask, setNewTask] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);
  const createTask = async () => {
    const name = newTask.trim();
    if (!name || !form.activity_id) return;
    setCreatingTask(true);
    try {
      const r = await api.post("/library/task", {
        name, parent_activity_id: form.activity_id, parent_activity_name: form.activity_name, parent_process_id: form.process_id, parent_process_name: form.process_name,
      });
      setTasks((t) => [...t, r.data]);
      // auto-select the new task
      const next = [...form.task_ids, r.data.id];
      patch("task_ids", next);
      patch("task_names", next.map((tid) => (tid === r.data.id ? name : tasks.find((t) => t.id === tid)?.name)).filter(Boolean));
      setNewTask("");
      toast.success(`Task "${name}" created`);
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (d?.existing) { toast.message(d.message); if (!tasks.some((x) => x.id === d.existing.id)) setTasks((t) => [...t, d.existing]); if (!form.task_ids.includes(d.existing.id)) toggleTask(d.existing.id); setNewTask(""); return; }
      toast.error(d?.message || d || "Could not create task");
    } finally {
      setCreatingTask(false);
    }
  };

  const runAiRisks = async () => {
    if (!form.process_name || !form.activity_name) return toast.error("Select a process and activity first");
    setAiBusy(true);
    try {
      const r = await api.post("/risks/ai/suggest", {
        process_name: form.process_name, activity_name: form.activity_name,
      });
      setAiRisks(r.data.risks || []);
      if (r.data.fallback) toast.info("AI unavailable, showing standard suggestions");
    } catch { toast.error("AI suggest failed"); }
    setAiBusy(false);
  };
  const applyAiRisk = (s) => {
    patch("title", s.title);
    patch("primary_hazard", s.hazard_category);
    patch("hazard_description", s.description);
    patch("inherent_likelihood", s.likelihood);
    patch("inherent_consequence", s.consequence);
    toast.success("Risk fields populated from AI");
    document.getElementById("sec2")?.scrollIntoView({ behavior: "smooth" });
  };

  const addControl = () => setForm((f) => ({
    ...f,
    controls: [...f.controls, {
      name: "", description: "", hierarchy_level: "administrative",
      implementation_guidance: "",
      status: "planned", responsible: "", implementation_date: "",
      effectiveness: "medium", evidence: "",
    }],
  }));
  const patchControl = (i, k, v) => setForm((f) => {
    const next = [...f.controls]; next[i] = { ...next[i], [k]: v }; return { ...f, controls: next };
  });
  const removeControl = (i) => setForm((f) => ({ ...f, controls: f.controls.filter((_, ix) => ix !== i) }));
  const pickHazard = (id) => {
    const h = hazardLib.find((x) => x.id === id);
    if (!h) return;
    setForm((f) => ({ ...f, hazard_library_id: h.id, specific_hazard: h.name, primary_hazard: HAZARD_CATEGORIES.includes(h.category) ? h.category : f.primary_hazard,
      hazard_description: h.description || f.hazard_description, toocs_mechanism: h.toocs_mechanism || f.toocs_mechanism, toocs_agency: h.toocs_agency || f.toocs_agency }));
    toast.success(`Filled from the hazard register: ${h.name}`);
  };
  const saveHazard = async () => {
    const name = (form.specific_hazard || "").trim();
    if (!name) { toast.error("Type the hazard name first"); return; }
    try {
      const r = await api.post("/library/hazard", { name, category: form.primary_hazard || "Other", description: form.hazard_description || "", toocs_mechanism: form.toocs_mechanism, toocs_agency: form.toocs_agency });
      setHazardLib((l) => [...l, r.data]); setHazardNames((n) => [...n, r.data.name]); patch("hazard_library_id", r.data.id);
      toast.success(`"${name}" added to the hazard register`);
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (d?.existing) { toast.message(d.message); pickHazard(d.existing.id); return; }
      toast.error(d?.message || "Could not add the hazard");
    }
  };
  const saveControl = async (i) => {
    const c = form.controls[i];
    if (!(c.name || "").trim()) { toast.error("Name the control first"); return; }
    try {
      const r = await api.post("/library/control", { name: c.name, description: c.description, hierarchy_level: c.hierarchy_level, effectiveness: c.effectiveness, implementation_guidance: c.implementation_guidance });
      setControlsLib((l) => [...l, r.data]); patchControl(i, "library_id", r.data.id);
      toast.success(`"${c.name}" added to the control library`);
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (d?.existing) { toast.message(d.message); setForm((f) => ({ ...f, controls: f.controls.map((x, j) => (j === i ? { ...x, library_id: d.existing.id, name: d.existing.name, description: x.description || d.existing.description, hierarchy_level: d.existing.hierarchy_level || x.hierarchy_level } : x)) })); return; }
      toast.error(d?.message || "Could not add the control");
    }
  };
  const addFromLibrary = (lib) => setForm((f) => ({
    ...f,
    controls: [...f.controls, {
      library_id: lib.id, name: lib.name, description: lib.description,
      hierarchy_level: lib.hierarchy_level,
      implementation_guidance: lib.implementation_guidance || "",
      status: "planned",
      responsible: "", implementation_date: "",
      effectiveness: lib.effectiveness, evidence: "",
    }],
  }));

  const runAiControls = async () => {
    if (!form.hazard_description) return toast.error("Describe the hazard first (Section 2)");
    setAiBusy(true);
    try {
      const r = await api.post("/risks/ai/suggest-controls", {
        hazard_description: form.hazard_description,
        activity_name: form.activity_name,
      });
      (r.data.controls || []).forEach((s) => {
        setForm((f) => ({
          ...f,
          controls: [...f.controls, {
            name: s.name, description: s.description,
            hierarchy_level: s.hierarchy_level, status: "planned",
            responsible: "", implementation_date: "",
            effectiveness: s.effectiveness || "medium", evidence: "",
          }],
        }));
      });
      toast.success(`Added ${(r.data.controls || []).length} AI-suggested controls`);
    } catch { toast.error("AI suggest failed"); }
    setAiBusy(false);
  };

  const addAction = () => setForm((f) => ({
    ...f,
    additional_actions: [...f.additional_actions, { description: "", assigned_to: "", due_date: "", priority: "medium", status: "open" }],
  }));
  const patchAction = (i, k, v) => setForm((f) => {
    const next = [...f.additional_actions]; next[i] = { ...next[i], [k]: v }; return { ...f, additional_actions: next };
  });
  const removeAction = (i) => setForm((f) => ({ ...f, additional_actions: f.additional_actions.filter((_, ix) => ix !== i) }));

  const save = async (status = "active") => {
    if (status !== "draft") {
      const missing = [["process_id", "Process"], ["activity_id", "Activity"], ["title", "Risk title"], ["primary_hazard", "Hazard category"], ["specific_hazard", "Specific hazard name"], ["toocs_mechanism", "TOOCS mechanism"], ["toocs_agency", "TOOCS agency"], ["hazard_description", "Hazard description"], ["description", "Risk description"], ["risk_owner", "Risk owner"], ["date_identified", "Date identified"], ["source", "Source"], ["inherent_likelihood", "Likelihood"], ["inherent_consequence", "Consequence"], ["residual_likelihood", "Residual likelihood"], ["residual_consequence", "Residual consequence"], ["residual_acceptable", "Residual risk acceptable"], ["review_frequency", "Review frequency"], ["notify_days_before", "Notify owner days before"]].filter(([k]) => !form[k] || (typeof form[k] === "string" && !form[k].trim())).map(([, l]) => l);
      if (!(form.task_ids || []).length) missing.push("At least one task");
      if (!(form.controls || []).some((c) => (c.name || "").trim())) missing.push("At least one control");
      if (missing.length) return toast.error(`Complete the required fields: ${missing.join(", ")}`);
    }
    setSaving(true);
    try {
      const payload = { ...form, status };
      if (editing) await api.patch(`/risks/${risk_id}`, payload);
      else await api.post("/risks", payload);
      toast.success("Risk saved");
      nav("/dashboard/risk-register");
    } catch (e) { toast.error(e?.response?.data?.detail || "Save failed"); }
    setSaving(false);
  };

  const il = form.inherent_likelihood && form.inherent_consequence ? form.inherent_likelihood * form.inherent_consequence : 0;
  const rl = form.residual_likelihood && form.residual_consequence ? form.residual_likelihood * form.residual_consequence : 0;
  const inherent = riskLevel(il);
  const residual = riskLevel(rl);
  const reduction = il && rl ? il - rl : 0;
  const reductionPct = il ? Math.round((reduction / il) * 100) : 0;

  const residualWarning = rl >= 12 ? "high_or_extreme" : (il && rl && rl > il) ? "increased" : "ok";
  const upper = form.controls.filter((c) => ["elimination", "substitution"].includes(c.hierarchy_level)).length;

  return (
    <div className="space-y-6" data-testid="risk-form" data-no-draft>
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-border pb-6 sticky top-0 bg-background z-10">
        <div>
<h1 className="font-display text-3xl font-semibold mt-1">{editing ? `Edit ${risk_id}` : "Add a new risk"}</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="btn-sharp border-border-strong h-11" onClick={() => save("draft")} disabled={saving} data-testid="save-draft-btn">Save as draft</Button>
          <Button className="btn-sharp bg-brand text-white hover:bg-brand-hover h-11" onClick={() => save("active")} disabled={saving} data-testid="save-publish-btn"><FloppyDisk className="mr-2" weight="fill" />Save & publish</Button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="flex items-center gap-2 overflow-x-auto py-3 sticky top-14 bg-surface/95 backdrop-blur z-10 border-b border-border-subtle" data-testid="risk-form-progress">
        {SECTIONS.map((s, i) => (
          <a key={s.id} href={`#${s.id}`} className="shrink-0 inline-flex items-center gap-2 h-11 pl-2 pr-4 rounded-full border-2 border-brand-200 bg-brand-50 text-brand-800 text-[15px] font-semibold hover:bg-brand-100 hover:border-brand-400 transition-colors duration-150" data-testid={`risk-stage-${s.id}`}>
            <span className="w-7 h-7 rounded-full bg-brand-700 text-white inline-flex items-center justify-center text-[14px] font-bold">{i + 1}</span>{s.label.replace(/^\d+\.\s*/, "")}
          </a>
        ))}
      </div>

      {/* Section 1 */}
      <section id="sec1" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">1. What Work Is This Risk Associated With?</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label className="label-eyebrow">Process<span className="req-tag">Required</span></Label>
            <Select value={form.process_id || "__none__"} onValueChange={(v) => setProcess(v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-process"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">—</SelectItem>{processes.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="label-eyebrow">Activity<span className="req-tag">Required</span></Label>
            <Select value={form.activity_id || "__none__"} onValueChange={(v) => setActivity(v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-activity"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">—</SelectItem>{filteredActivities.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.parent_process_name && a.parent_process_id !== form.process_id ? ` (${a.parent_process_name})` : ""}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex gap-1 mt-2" data-testid="activity-create-row">
              <Input
                value={newActivity}
                onChange={(e) => setNewActivity(e.target.value)}
                placeholder="Or type a new activity name…"
                disabled={!form.process_id}
                className="h-8 rounded-md border-border-strong text-xs"
                data-testid="activity-create-input"
              />
              <Button
                type="button"
                size="sm"
                onClick={createActivity}
                disabled={!form.process_id || !newActivity.trim() || creatingActivity}
                className="btn-sharp bg-brand text-white hover:opacity-90 h-8 text-[10px]"
                data-testid="activity-create-btn"
              >
                {creatingActivity ? "…" : `+ Create${newActivity.trim() ? ` "${newActivity.trim().slice(0, 18)}"` : ""}`}
              </Button>
            </div>
          </div>
          <div>
            <Label className="label-eyebrow">Tasks (multi-select)<span className="req-tag">Required</span></Label>
            <div className="mt-2 border border-border-strong p-2 max-h-40 overflow-y-auto">
              {filteredTasks.length === 0 && <div className="text-xs text-muted-foreground p-2">No tasks yet. Type one below.</div>}
              {filteredTasks.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm py-0.5" data-testid={`task-option-${t.id}`}>
                  <input type="checkbox" checked={form.task_ids.includes(t.id)} onChange={() => toggleTask(t.id)} />
                  <span>{t.name}{t.parent_activity_name && t.parent_activity_id !== form.activity_id ? <span className="text-muted-foreground"> ({t.parent_activity_name})</span> : null}</span>
                </label>
              ))}
            </div>
            <div className="flex gap-1 mt-2" data-testid="task-create-row">
              <Input
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                placeholder="Or type a new task…"
                disabled={!form.activity_id}
                className="h-8 rounded-md border-border-strong text-xs"
                data-testid="task-create-input"
              />
              <Button
                type="button"
                size="sm"
                onClick={createTask}
                disabled={!form.activity_id || !newTask.trim() || creatingTask}
                className="btn-sharp bg-brand text-white hover:opacity-90 h-8 text-[10px]"
                data-testid="task-create-btn"
              >
                {creatingTask ? "…" : "+ Create"}
              </Button>
            </div>
          </div>
        </div>
        <Button onClick={runAiRisks} disabled={aiBusy || !form.activity_id} variant="outline" className="btn-sharp border-border-strong" data-testid="ai-suggest-risks">
          <Sparkle className="mr-2" weight="fill" />{aiBusy ? "Thinking…" : "AI suggest risks for this activity"}
        </Button>
        {aiRisks.length > 0 && (
          <div className="space-y-2">
            {aiRisks.map((s, i) => (
              <div key={i} className="border border-border p-3 flex items-start justify-between gap-3">
                <div>
                  <div className="font-bold text-sm">{s.title}</div>
                  <div className="text-xs text-muted-foreground">{s.hazard_category} · L{s.likelihood} C{s.consequence}</div>
                </div>
                <Button size="sm" className="btn-sharp bg-brand text-white" onClick={() => applyAiRisk(s)} data-testid={`apply-ai-risk-${i}`}>Use this →</Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2 */}
      <TocsHint />
      <section id="sec2" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">2. What Is the Hazard?</h2>
        <div className="rounded-lg border border-brand-100 bg-brand-50/50 p-4 grid gap-2 md:grid-cols-[1fr_auto] items-end" data-testid="hazard-pick-block">
          <div><Label className="label-eyebrow">Choose From The Hazard Register</Label>
            <Select value={form.hazard_library_id || "__none__"} onValueChange={(v) => v !== "__none__" && pickHazard(v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-hazard-pick"><SelectValue placeholder="Pick an existing hazard to fill this section" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">Pick an existing hazard ({hazardLib.length})</SelectItem>{hazardLib.map((h) => <SelectItem key={h.id} value={h.id}>{h.name}{h.category ? ` · ${h.category}` : ""}</SelectItem>)}</SelectContent>
            </Select></div>
          <Button type="button" variant="outline" className="h-11 border-border-strong" onClick={saveHazard} disabled={!(form.specific_hazard || "").trim() || !!form.hazard_library_id} data-testid="hazard-save-new">{form.hazard_library_id ? "In The Hazard Register" : "Add As A New Hazard"}</Button>
          <p className="md:col-span-2 text-[13px] text-ink-secondary">Not in the list? Fill in the fields below and press Add As A New Hazard. It joins your hazard register.</p>
        </div>
        <div>
          <Label className="label-eyebrow">Risk title (max 100 chars) <span className="req-tag">Required</span></Label>
          <Input maxLength={100} value={form.title} onChange={(e) => patch("title", e.target.value)} className="mt-2 h-11 rounded-md border-border-strong" placeholder="e.g. Electrocution from contact with live conductors during cable termination" data-testid="f-title" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <Label className="label-eyebrow">Specific hazard name <span className="req-tag">Required</span></Label>
            <Input list="hazard-names" value={form.specific_hazard || ""} onChange={(e) => patch("specific_hazard", e.target.value)} placeholder="For example: Live switchboard work, unguarded roof edge, forklift near pedestrians" className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-specific-hazard" />
            <datalist id="hazard-names">{hazardNames.map((h) => <option key={h} value={h} />)}</datalist>
          </div>
          <div>
            <Label className="label-eyebrow">Hazard category <span className="req-tag">Required</span></Label>
            <Select value={form.primary_hazard || "__none__"} onValueChange={(v) => patch("primary_hazard", v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-hazard"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">—</SelectItem>{HAZARD_CATEGORIES.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="label-eyebrow">Secondary hazard (optional)</Label>
            <Select value={form.secondary_hazard || "__none__"} onValueChange={(v) => patch("secondary_hazard", v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong"><SelectValue placeholder="Optional" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">—</SelectItem>{HAZARD_CATEGORIES.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-lg border border-brand-100 bg-brand-50/50 p-4" data-testid="toocs-block">
          <p className="md:col-span-2 font-semibold text-[15px]">Type Of Occurrence Classification System (TOOCS)</p>
          <div><Label className="label-eyebrow">Mechanism of incident <span className="req-tag">Required</span></Label>
            <Select value={form.toocs_mechanism || "__none__"} onValueChange={(v) => patch("toocs_mechanism", v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-toocs-mechanism"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">Select</SelectItem>{TOOCS_MECHANISM.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
            </Select></div>
          <div><Label className="label-eyebrow">Agency of incident <span className="req-tag">Required</span></Label>
            <Select value={form.toocs_agency || "__none__"} onValueChange={(v) => patch("toocs_agency", v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="f-toocs-agency"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">Select</SelectItem>{TOOCS_AGENCY.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
            </Select></div>
        </div>
        <div>
          <Label className="label-eyebrow">Hazard description <span className="req-tag">Required</span></Label>
          <Textarea rows={4} value={form.hazard_description} onChange={(e) => patch("hazard_description", e.target.value)} className="mt-2 rounded-md border-border-strong" placeholder="Describe the source of potential harm…" />
        </div>
      </section>

      {/* Section 3 */}
      <section id="sec3" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">3. Tell Us More About This Risk</h2>
        <div>
          <Label className="label-eyebrow">Risk description (detailed)<span className="req-tag">Required</span></Label>
          <Textarea rows={4} value={form.description} onChange={(e) => patch("description", e.target.value)} className="mt-2 rounded-md border-border-strong" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label className="label-eyebrow">Risk owner<span className="req-tag">Required</span></Label>
            <div className="mt-2" data-testid="f-owner">
              <PeoplePicker
                value={form.risk_owner}
                onChange={(v) => patch("risk_owner", v)}
                placeholder="Search account users + workers…"
                testId="picker-risk-owner"
              />
            </div>
          </div>
          <div>
            <Label className="label-eyebrow">Date identified<span className="req-tag">Required</span></Label>
            <DateInput value={form.date_identified} onChange={(e) => patch("date_identified", e.target.value)} className="mt-2 h-11 rounded-md border-border-strong" />
          </div>
          <div>
            <Label className="label-eyebrow">Source<span className="req-tag">Required</span></Label>
            <Select value={form.source || "__none__"} onValueChange={(v) => patch("source", v === "__none__" ? "" : v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">—</SelectItem>{SOURCE_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <Label className="label-eyebrow">Linked incidents</Label>
            <div className="mt-2 border border-border-strong p-2 max-h-32 overflow-y-auto">
              {incidents.length === 0 && <div className="text-xs text-muted-foreground p-1">No incidents yet</div>}
              {incidents.map((i) => (
                <label key={i.incident_id} className="flex items-center gap-2 text-xs py-0.5">
                  <input type="checkbox" checked={form.linked_incident_ids.includes(i.incident_id)} onChange={() => patch("linked_incident_ids", form.linked_incident_ids.includes(i.incident_id) ? form.linked_incident_ids.filter((x) => x !== i.incident_id) : [...form.linked_incident_ids, i.incident_id])} />
                  <span>{i.title} <span className="text-muted-foreground">({i.severity})</span></span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <Label className="label-eyebrow">Linked SWMS</Label>
            <div className="mt-2 border border-border-strong p-2 max-h-32 overflow-y-auto">
              {swmsDocs.length === 0 && <div className="text-xs text-muted-foreground p-1">No SWMS yet</div>}
              {swmsDocs.map((d) => (
                <label key={d.document_id} className="flex items-center gap-2 text-xs py-0.5">
                  <input type="checkbox" checked={form.linked_swms_ids.includes(d.document_id)} onChange={() => patch("linked_swms_ids", form.linked_swms_ids.includes(d.document_id) ? form.linked_swms_ids.filter((x) => x !== d.document_id) : [...form.linked_swms_ids, d.document_id])} />
                  <span>{d.title}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 4 */}
      <section id="sec4" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">4. Inherent Risk, Without Controls</h2>
        <p className="text-sm text-muted-foreground">Be honest, this represents the worst-case scenario with zero controls in place.</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <Label className="label-eyebrow">Likelihood<span className="req-tag">Required</span></Label>
            <div className="mt-2"><ScaleRadio name="inherent_l" scale={LS} value={form.inherent_likelihood} onChange={(v) => patch("inherent_likelihood", v)} /></div>
          </div>
          <div>
            <Label className="label-eyebrow">Consequence<span className="req-tag">Required</span></Label>
            <div className="mt-2"><ScaleRadio name="inherent_c" scale={CS} value={form.inherent_consequence} onChange={(v) => patch("inherent_consequence", v)} /></div>
          </div>
          <div>
            <Label className="label-eyebrow">Inherent level</Label>
            <div className="mt-2 p-4 border-2 border-border-strong text-center">
              <div className={`inline-block ${inherent.color} px-3 py-1 text-xs font-bold`}>{inherent.label}</div>
              <div className="font-display text-5xl font-semibold mt-2" data-testid="inherent-score">{il || "—"}</div>
              <div className="text-xs text-muted-foreground">/ 25</div>
            </div>
            <div className="mt-3"><Matrix l={form.inherent_likelihood} c={form.inherent_consequence} /></div>
          </div>
        </div>
      </section>

      {/* Section 5 */}
      <section id="sec5" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">5. Controls in Place or Planned<span className="req-tag align-middle">Required</span></h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {form.controls.map((c, i) => (
              <div key={i} className="border border-border p-4 space-y-2" data-testid={`control-row-${i}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1"><Input list="control-names" value={c.name} onChange={(e) => { const hit = controlsLib.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase()); if (hit) { setForm((f) => ({ ...f, controls: f.controls.map((x, j) => (j === i ? { ...x, library_id: hit.id, name: hit.name, description: x.description || hit.description, hierarchy_level: hit.hierarchy_level || x.hierarchy_level, implementation_guidance: x.implementation_guidance || hit.implementation_guidance || "" } : x)) })); } else { patchControl(i, "name", e.target.value); if (c.library_id) patchControl(i, "library_id", null); } }} placeholder="Type or pick a control from the library" className="h-9 rounded-md border-border-strong" data-testid={`control-name-${i}`} /></div>
                  {c.library_id ? <span className="text-[12px] font-semibold text-brand-800 px-2" data-testid={`control-in-lib-${i}`}>From Library</span>
                    : <Button type="button" variant="outline" size="sm" className="h-9 border-border-strong text-[12px]" onClick={() => saveControl(i)} disabled={!(c.name || "").trim()} data-testid={`control-save-lib-${i}`}>Add To Library</Button>}
                  <Button variant="ghost" size="sm" onClick={() => removeControl(i)} className="text-destructive"><Trash /></Button>
                </div>
                <Textarea rows={2} value={c.description} onChange={(e) => patchControl(i, "description", e.target.value)} placeholder="Description" className="rounded-md border-border-strong" />
                <Textarea rows={2} value={c.implementation_guidance || ""} onChange={(e) => patchControl(i, "implementation_guidance", e.target.value)} placeholder="Implementation guidance (e.g. 'per AS 2675', 'two-person hoist transfers')" className="rounded-md border-amber-300 bg-amber-50/40 text-xs" data-testid={`control-guidance-${i}`} />
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                  <Select value={c.hierarchy_level} onValueChange={(v) => patchControl(i, "hierarchy_level", v)}>
                    <SelectTrigger className="h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                    <SelectContent>{HIERARCHY_LEVELS.map((h) => <SelectItem key={h.key} value={h.key}>{h.label}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={c.status || "planned"} onValueChange={(v) => patchControl(i, "status", v)}>
                    <SelectTrigger className="h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="planned">Planned</SelectItem>
                      <SelectItem value="implemented">Implemented</SelectItem>
                      <SelectItem value="partial">Partially</SelectItem>
                      <SelectItem value="not_effective">Not effective</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={c.effectiveness || "medium"} onValueChange={(v) => patchControl(i, "effectiveness", v)}>
                    <SelectTrigger className="h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="high">High</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="low">Low</SelectItem></SelectContent>
                  </Select>
                  <DateInput value={c.implementation_date || ""} onChange={(e) => patchControl(i, "implementation_date", e.target.value)} className="h-9 rounded-md border-border-strong" />
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="btn-sharp border-border-strong" onClick={addControl} data-testid="add-control-btn"><Plus className="mr-1" />Add control</Button>
              <Button onClick={runAiControls} disabled={aiBusy} className="btn-sharp bg-brand text-white hover:bg-brand-hover" data-testid="ai-suggest-controls-risk-btn"><Sparkle className="mr-2" weight="fill" />{aiBusy ? "Thinking…" : "AI suggest controls"}</Button>
            </div>
            <datalist id="control-names">{controlsLib.map((c) => <option key={c.id} value={c.name} />)}</datalist>
            <details className="border border-border">
              <summary className="px-4 py-2 cursor-pointer text-sm">Add from Control Library ({controlsLib.length} available)</summary>
              <div className="max-h-56 overflow-y-auto divide-y divide-border">
                {controlsLib.map((c) => (
                  <div key={c.id} className="flex items-center justify-between px-4 py-2">
                    <div className="text-sm">
                      <span className={`${HIERARCHY_MAP[c.hierarchy_level]?.color || "bg-muted"} px-2 py-0.5 text-[10px] font-bold mr-2`}>{HIERARCHY_MAP[c.hierarchy_level]?.label}</span>
                      {c.name}
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => addFromLibrary(c)}><Plus /></Button>
                  </div>
                ))}
              </div>
            </details>
          </div>
          <div><ControlsPyramid controls={form.controls} /></div>
        </div>
      </section>

      {/* Section 6 */}
      <section id="sec6" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">6. Residual Risk, with Controls Applied</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <Label className="label-eyebrow">Residual likelihood<span className="req-tag">Required</span></Label>
            <div className="mt-2"><ScaleRadio name="residual_l" scale={LS} value={form.residual_likelihood} onChange={(v) => patch("residual_likelihood", v)} /></div>
          </div>
          <div>
            <Label className="label-eyebrow">Residual consequence<span className="req-tag">Required</span></Label>
            <div className="mt-2"><ScaleRadio name="residual_c" scale={CS} value={form.residual_consequence} onChange={(v) => patch("residual_consequence", v)} /></div>
          </div>
          <div>
            <div className="p-4 border-2 border-border-strong text-center">
              <div className={`inline-block ${residual.color} px-3 py-1 text-xs font-bold`}>{residual.label}</div>
              <div className="font-display text-5xl font-semibold mt-2" data-testid="residual-score">{rl || "—"}</div>
              <div className="text-xs text-muted-foreground">/ 25</div>
            </div>
            {il && rl ? (
              <div className="mt-3 border border-border p-3 text-sm bg-muted" data-testid="reduction-summary">
                Inherent <strong>{il}</strong> → Residual <strong>{rl}</strong>
                <div className={reduction >= 0 ? "text-emerald-700" : "text-red-700"}>
                  {reduction >= 0 ? `Reduced by ${reduction} (${reductionPct}%)` : `INCREASED by ${-reduction}`}
                </div>
              </div>
            ) : null}
            {residualWarning === "high_or_extreme" && (
              <div className="mt-2 bg-red-100 border-2 border-red-700 p-3 text-xs"><Warning weight="fill" className="inline mr-1 text-red-700" />Warning: residual remains HIGH/EXTREME. Additional controls strongly recommended.</div>
            )}
            {residualWarning === "ok" && upper === 0 && form.controls.length > 0 && (
              <div className="mt-2 bg-yellow-50 border border-yellow-400 p-3 text-xs">No elimination or substitution controls, consider whether higher-level options are feasible.</div>
            )}
            {il && rl && rl < il && upper > 0 && (
              <div className="mt-2 bg-emerald-50 border border-emerald-400 p-3 text-xs"><CheckCircle weight="fill" className="inline mr-1 text-emerald-700" />Excellent risk reduction. Ensure controls are consistently implemented.</div>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label className="label-eyebrow">Is the residual risk acceptable?<span className="req-tag">Required</span></Label>
            <Select value={form.residual_acceptable} onValueChange={(v) => patch("residual_acceptable", v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="yes">Yes, acceptable to proceed</SelectItem>
                <SelectItem value="no">No, additional actions required</SelectItem>
                <SelectItem value="conditional">Conditional</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {(form.residual_acceptable === "no" || form.residual_acceptable === "conditional") && (
            <div className="md:col-span-2">
              <Label className="label-eyebrow">Conditions / additional actions required</Label>
              <Textarea rows={2} value={form.residual_conditions} onChange={(e) => patch("residual_conditions", e.target.value)} className="mt-2 rounded-md border-border-strong" />
            </div>
          )}
        </div>
        {(form.residual_acceptable === "no" || form.residual_acceptable === "conditional") && (
          <div className="space-y-2">
            <Label className="label-eyebrow">Additional actions</Label>
            {form.additional_actions.map((a, i) => (
              <div key={i} className="grid grid-cols-1 md:grid-cols-6 gap-2 items-start border border-border p-2">
                <Input placeholder="Action" value={a.description} onChange={(e) => patchAction(i, "description", e.target.value)} className="h-9 rounded-md border-border-strong md:col-span-2" />
                <div className="md:col-span-1">
                  <PeoplePicker
                    value={a.assigned_to}
                    onChange={(v) => patchAction(i, "assigned_to", v)}
                    placeholder="Assignee"
                    testId={`picker-action-${i}`}
                  />
                </div>
                <DateInput value={a.due_date || ""} onChange={(e) => patchAction(i, "due_date", e.target.value)} className="h-9 rounded-md border-border-strong" />
                <Select value={a.priority || "medium"} onValueChange={(v) => patchAction(i, "priority", v)}>
                  <SelectTrigger className="h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="critical">Critical</SelectItem><SelectItem value="high">High</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="low">Low</SelectItem></SelectContent>
                </Select>
                <Button variant="ghost" size="sm" onClick={() => removeAction(i)} className="text-destructive"><Trash /></Button>
              </div>
            ))}
            <Button variant="outline" className="btn-sharp border-border-strong" onClick={addAction}><Plus className="mr-1" />Add action</Button>
          </div>
        )}
      </section>

      {/* Section 7 */}
      <section id="sec7" className="bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">7. Review Schedule</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label className="label-eyebrow">Review frequency<span className="req-tag">Required</span></Label>
            <Select value={form.review_frequency} onValueChange={(v) => patch("review_frequency", v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="quarterly">Quarterly</SelectItem>
                <SelectItem value="6-monthly">6-monthly</SelectItem>
                <SelectItem value="annually">Annually</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="label-eyebrow">Notify owner X days before<span className="req-tag">Required</span></Label>
            <Select value={String(form.notify_days_before)} onValueChange={(v) => patch("notify_days_before", parseInt(v, 10))}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
              <SelectContent>{[7, 14, 30, 60].map((d) => <SelectItem key={d} value={String(d)}>{d} days</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-3 pt-7">
            <Switch checked={!!form.notify_safety_manager} onCheckedChange={(v) => patch("notify_safety_manager", v)} />
            <span className="text-sm">Also notify safety manager</span>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          {[
            ["on_new_incident", "Trigger review when a new incident is linked to this risk"],
            ["on_failed_inspection", "Trigger review when a linked inspection fails"],
            ["on_swms_update", "Trigger review when a linked SWMS is updated"],
            ["on_near_miss", "Trigger review when this risk's activity has had a near-miss"],
          ].map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 border border-border p-3">
              <Switch checked={!!form.triggers?.[k]} onCheckedChange={(v) => patch("triggers", { ...form.triggers, [k]: v })} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Section 8 */}
      <section id="sec8" className="bg-background border-2 border-border-strong p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">8. Summary & Sign-off</h2>
        <div className="bg-muted p-4 text-sm space-y-1">
          <div><strong>Title:</strong> {form.title || <em className="text-muted-foreground">—</em>}</div>
          <div><strong>Process / activity:</strong> {form.process_name || "—"} → {form.activity_name || "—"}</div>
          <div><strong>Hazard:</strong> {form.specific_hazard || "—"} ({form.primary_hazard || "—"})</div>
          <div><strong>Inherent:</strong> {inherent.label} ({il || "—"}) · <strong>Residual:</strong> {residual.label} ({rl || "—"})</div>
          <div><strong>Controls:</strong> {form.controls.length}</div>
          <div><strong>Owner:</strong> {personLabel(form.risk_owner) || "—"}</div>
        </div>
        <div>
          <Label className="label-eyebrow">Risk owner acknowledgement</Label>
          <div className="mt-2" data-testid="f-ack">
            <PeoplePicker
              value={form.acknowledged_by}
              onChange={(v) => patch("acknowledged_by", v)}
              placeholder="Risk owner who acknowledges this risk"
              testId="picker-acknowledged-by"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" className="btn-sharp border-border-strong h-11" onClick={() => save("draft")} disabled={saving}>Save as draft</Button>
          <Button className="btn-sharp bg-brand text-white hover:bg-brand-hover h-11" onClick={() => save("active")} disabled={saving}><FloppyDisk className="mr-2" weight="fill" />Save & publish <ArrowRight className="ml-2" /></Button>
        </div>
      </section>
    </div>
  );
}
