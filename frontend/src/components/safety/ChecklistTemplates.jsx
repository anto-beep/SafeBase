import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { inputCls } from "@/lib/usePolicy";
import OtherSelect from "@/components/OtherSelect";

const err = (e, d) => (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : d);

function Run({ t, onDone }) {
  const { user } = useAuth();
  const [ans, setAns] = useState({});
  const [site, setSite] = useState("");
  const submit = async () => {
    if (t.questions.some((q) => !ans[q.qid]) || !site.trim()) return toast.error("Complete the required fields: Site, an answer for every question");
    const failed = t.questions.filter((q) => ans[q.qid] === "fail");
    const scored = t.questions.filter((q) => ans[q.qid] !== "na");
    try {
      await api.post("/safety/inspections", { template_name: t.name, site, conducted_by: user?.name || "", status: failed.length ? "failed" : "passed", conducted_at: new Date().toISOString().slice(0, 10),
        score: scored.length ? Math.round(((scored.length - failed.length) / scored.length) * 100) : 100, fail_count: failed.length,
        checklist: t.questions.map((q) => ({ ...q, answer: ans[q.qid] })), notes: failed.map((q) => `Failed: ${q.text} (${q.regulation})`).join("\n") || "All items passed" });
      toast.success(failed.length ? `Saved with ${failed.length} failed items` : "Saved, all items passed");
      onDone();
    } catch (e) { toast.error(err(e, "Not saved")); }
  };
  return (
    <div className="mt-3 space-y-2" data-testid={`tpl-run-${t.template_id}`} data-no-draft="1">
      <label className="text-[14px] font-semibold">Site<span className="req-tag">Required</span><input className={`${inputCls} mt-1`} value={site} onChange={(e) => setSite(e.target.value)} data-testid="tpl-run-site" /></label>
      {t.questions.map((q, i) => (
        <div key={q.qid} className="flex flex-wrap items-center gap-2 rounded-md border border-border-subtle p-2 text-[14px]"><span className="flex-1 min-w-[220px]">{i + 1}. {q.text} <span className="ml-1 inline-flex px-2 h-6 items-center rounded-full bg-brand-50 border border-brand-200 text-brand-800 text-[12px] font-semibold">{q.regulation}</span></span>
          {[["pass", "Pass"], ["fail", "Fail"], ["na", "N/A"]].map(([v, l]) => <button key={v} type="button" aria-pressed={ans[q.qid] === v} onClick={() => setAns({ ...ans, [q.qid]: v })} className={`h-8 px-3 rounded-md border font-semibold ${ans[q.qid] === v ? (v === "fail" ? "bg-red-700 text-white" : v === "pass" ? "bg-emerald-700 text-white" : "bg-ink text-white") : "border-border-strong"}`} data-testid={`tpl-ans-${i}-${v}`}>{l}</button>)}</div>))}
      <div className="flex justify-end"><button type="button" onClick={submit} className="h-10 px-5 rounded-md bg-brand text-white font-semibold" data-testid="tpl-run-save">Save Inspection</button></div>
    </div>
  );
}

export function ChecklistTemplates() {
  const [d, setD] = useState({ templates: [], regulation_tags: [] });
  const [f, setF] = useState(null);
  const [run, setRun] = useState(null);
  const load = () => api.get("/inspection-templates").then((r) => setD(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  const setQ = (i, k, v) => setF((x) => ({ ...x, questions: x.questions.map((q, j) => (j === i ? { ...q, [k]: v } : q)) }));
  const save = () => api.post("/inspection-templates", f).then(() => { toast.success("Checklist template saved"); setF(null); load(); }).catch((e) => toast.error(err(e, "Not saved")));
  return (
    <section className="surface-card p-5 space-y-3" data-testid="checklist-templates">
      <div className="flex items-center gap-3"><h2 className="font-display text-[22px] font-semibold flex-1">Checklist Templates</h2>
        <button type="button" onClick={() => setF({ name: "", questions: [{ text: "", regulation: "" }] })} className="h-10 px-4 rounded-md bg-brand text-white font-semibold inline-flex items-center gap-2" data-testid="tpl-new"><Plus size={16} />New Checklist</button></div>
      <p className="text-[14px] text-ink-secondary">Build your own checklist. Each question is tagged with the regulation it checks, so a failed item shows the obligation behind it.</p>
      {f && (
        <div className="rounded-lg border-2 border-brand-200 p-4 space-y-2" data-testid="tpl-form" data-no-draft="1">
          <label className="text-[14px] font-semibold">Checklist name<span className="req-tag">Required</span><input className={`${inputCls} mt-1`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="tpl-name" /></label>
          {f.questions.map((q, i) => (
            <div key={i} className="grid md:grid-cols-[1fr_320px_auto] gap-2 items-start">
              <input className={inputCls} placeholder={`Question ${i + 1}`} value={q.text} onChange={(e) => setQ(i, "text", e.target.value)} data-testid={`tpl-q-${i}`} />
              <OtherSelect value={q.regulation} onChange={(v) => setQ(i, "regulation", v)} options={d.regulation_tags} testId={`tpl-reg-${i}`} raw />
              <button type="button" aria-label="Remove question" onClick={() => setF({ ...f, questions: f.questions.filter((_, j) => j !== i) })} className="h-10 w-10 grid place-items-center rounded-md border border-border-strong"><Trash size={16} /></button>
            </div>))}
          <div className="flex justify-between"><button type="button" onClick={() => setF({ ...f, questions: [...f.questions, { text: "", regulation: "" }] })} className="h-9 px-3 rounded-md border border-border-strong font-semibold" data-testid="tpl-add-q">Add Question</button>
            <span className="flex gap-2"><button type="button" onClick={() => setF(null)} className="h-10 px-4 rounded-md border border-border-strong font-semibold">Cancel</button><button type="button" onClick={save} className="h-10 px-5 rounded-md bg-brand text-white font-semibold" data-testid="tpl-save">Save Checklist</button></span></div>
        </div>
      )}
      <ul className="divide-y divide-border-subtle">{d.templates.map((t) => (
        <li key={t.template_id} className="py-2" data-testid={`tpl-${t.template_id}`}>
          <div className="flex items-center gap-2"><span className="font-semibold flex-1">{t.name} <span className="text-ink-secondary font-normal text-[13px]">{t.questions.length} questions</span></span>
            <button type="button" onClick={() => setRun(run === t.template_id ? null : t.template_id)} className="h-8 px-3 rounded-md bg-ink text-white text-[13px] font-semibold" data-testid={`tpl-start-${t.template_id}`}>Start Inspection</button></div>
          {run === t.template_id && <Run t={t} onDone={() => { setRun(null); window.dispatchEvent(new Event("sb:records-changed")); }} />}
        </li>))}</ul>
    </section>
  );
}
