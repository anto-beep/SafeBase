import { useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sparkle, FloppyDisk, Plus, Trash, CheckCircle, Warning, PaperPlaneTilt, ChatCircleText, FileText, X, ArrowRight } from "@phosphor-icons/react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Link as RLink } from "react-router-dom";
import { toast } from "sonner";
import {
  REVIEW_REASONS, ACTION_TYPES, LIKELIHOOD_SCALE, CONSEQUENCE_SCALE, riskLevel,
} from "./constants";
import { PeoplePicker } from "@/components/PeoplePicker";
import { DateInput } from "@/components/DateInput";
import { RecordHistoryLog } from "@/components/RecordHistory";

const SECTIONS = ["Identification", "Evidence", "Control Effectiveness", "Re-evaluation", "New Actions", "Summary and Sign-off"];
export const STATUS_LABEL = { in_progress: "Draft", pending_approval: "Waiting for Approval", approved: "Approved", rejected: "Rejected" };
const OPTIONAL_STAGES = new Set([1, 4]);
const Req = () => <span className="req-tag ml-1">Required</span>;

// Mirrors the server check so people see every missing field before submitting.
export function reviewMissing(f) {
  const m = [];
  const add = (stage, label, ok) => { if (!ok) m.push({ stage, label }); };
  add(0, "Risk to review", f.risk_id);
  add(0, "Reasons for review", (f.reasons || []).length);
  add(0, "Target completion date", f.target_completion_date);
  add(0, "Assigned to", f.assigned_to);
  add(0, "Approver", f.approver?.user_id);
  (f.control_reviews || []).forEach((c, i) => add(2, `Evidence for control ${i + 1}`, (c.evidence_text || "").trim()));
  add(3, "Nature of risk changed", f.risk_nature_changed);
  if (f.risk_nature_changed === "yes") add(3, "Describe what changed", (f.risk_change_description || "").trim());
  add(3, "Work changed", f.work_changed);
  add(3, "Updated likelihood", f.updated_likelihood);
  add(3, "Updated consequence", f.updated_consequence);
  add(5, "Summary of findings", (f.summary || "").trim());
  add(5, "Conclusion", f.conclusion);
  return m;
}

function Stages({ missing, active, go }) {
  return (
    <nav aria-label="Review stages" className="sticky top-16 z-10 bg-background/95 backdrop-blur border-2 border-border-strong rounded-xl p-2 shadow-sm" data-testid="review-stages">
      <ol className="flex gap-2 overflow-x-auto">
        {SECTIONS.map((label, i) => {
          const todo = missing.filter((x) => x.stage === i).length;
          const done = !todo;
          const on = active === i;
          return (
            <li key={label} className="shrink-0">
              <button type="button" onClick={() => go(i)} aria-current={on ? "step" : undefined}
                className={`min-h-[52px] px-3 rounded-lg border-2 flex items-center gap-2 text-left transition-colors ${on ? "border-brand-800 bg-brand-50" : "border-border hover:border-border-strong"}`} data-testid={`review-stage-${i + 1}`}>
                <span className={`w-8 h-8 shrink-0 rounded-full grid place-items-center text-[14px] font-bold ${done ? "bg-emerald-600 text-white" : on ? "bg-brand-800 text-white" : "bg-surface-sunken text-ink"}`}>{done ? <CheckCircle size={18} weight="fill" /> : i + 1}</span>
                <span>
                  <span className="block text-[14px] font-semibold leading-tight">{label}</span>
                  <span className={`block text-[12px] ${done ? "text-emerald-700" : "text-warning"}`}>{done ? (OPTIONAL_STAGES.has(i) ? "Optional" : "Complete") : `${todo} to complete`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ---- Reverse loop: Risk → Workers remediation prompt ----
const _FAIL_EFF = new Set(["not", "partial"]);
const _FAIL_CHANGE = new Set(["improve", "replace", "remove", "supplement"]);
const _FAIL_PLACE = new Set(["no", "partial"]);

function detectFailing(controlReviews = []) {
  return controlReviews.filter((c) =>
    _FAIL_EFF.has(c.effectiveness) ||
    _FAIL_CHANGE.has(c.recommended_change) ||
    _FAIL_PLACE.has(c.still_in_place)
  );
}

function RemediationPrompt({ review, reviewId, failing, onAccepted }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState("toolbox");
  const dismissKey = `remediation_prompt_dismissed_${reviewId}`;
  const [dismissed, setDismissed] = useState(
    typeof window !== "undefined" && localStorage.getItem(dismissKey) === "1"
  );

  const remediation = review.remediation || {};
  const alreadyCreated = !!(remediation.toolbox_talk_id || remediation.swms_revision_id);

  if (alreadyCreated) {
    return (
      <div className="bg-emerald-50 border-2 border-emerald-600 p-4 space-y-2" data-testid="remediation-linked-card">
        <div className="flex items-center gap-2">
          <CheckCircle weight="fill" className="text-emerald-700" size={22} />
          <div className="font-display font-semibold text-emerald-900">Remediation created from this review</div>
        </div>
        <div className="text-xs text-emerald-800 space-y-1">
          {remediation.toolbox_talk_id && (
            <div><ChatCircleText className="inline mr-1" weight="fill" /> Toolbox talk: <strong>{remediation.toolbox_talk_topic || remediation.toolbox_talk_id}</strong>, scheduled in <RLink to="/dashboard/toolbox-talks" className="underline" data-testid="linked-tbt">Toolbox talks</RLink>.</div>
          )}
          {remediation.swms_revision_id && (
            <div><FileText className="inline mr-1" /> SWMS revision: <strong>{remediation.swms_revision_title || remediation.swms_revision_id}</strong>, track in <RLink to="/dashboard/swms-revisions" className="underline" data-testid="linked-swr">SWMS revisions</RLink>.</div>
          )}
        </div>
      </div>
    );
  }

  if (dismissed) return null;
  if (!failing || failing.length === 0) return null;

  const generate = async () => {
    setLoading(true);
    try {
      const r = await api.post(`/risk-reviews/${reviewId}/ai/draft-remediation`);
      const d = r.data || {};
      setDraft({
        toolbox_talk: {
          topic: d.toolbox_talk?.topic || "",
          duration_mins: d.toolbox_talk?.duration_mins || 10,
          objective: d.toolbox_talk?.objective || "",
          key_points: d.toolbox_talk?.key_points || [],
          worker_questions: d.toolbox_talk?.worker_questions || [],
          sign_off_prompt: d.toolbox_talk?.sign_off_prompt || "",
        },
        swms_revision: {
          title: d.swms_revision?.title || "",
          summary: d.swms_revision?.summary || "",
          changes: d.swms_revision?.changes || [],
          priority: d.swms_revision?.priority || "medium",
          target_swms: d.swms_revision?.target_swms || "",
        },
        fallback: !!d.fallback,
      });
      setOpen(true);
    } catch { toast.error("AI draft failed, please try again"); }
    setLoading(false);
  };

  const dismiss = () => {
    try { localStorage.setItem(dismissKey, "1"); } catch { /* noop */ }
    setDismissed(true);
    toast.info("Prompt dismissed for this review");
  };

  const patchTbt = (k, v) => setDraft((d) => ({ ...d, toolbox_talk: { ...d.toolbox_talk, [k]: v } }));
  const patchSwms = (k, v) => setDraft((d) => ({ ...d, swms_revision: { ...d.swms_revision, [k]: v } }));
  const patchKP = (i, v) => setDraft((d) => {
    const arr = [...d.toolbox_talk.key_points]; arr[i] = v;
    return { ...d, toolbox_talk: { ...d.toolbox_talk, key_points: arr } };
  });
  const addKP = () => setDraft((d) => ({ ...d, toolbox_talk: { ...d.toolbox_talk, key_points: [...d.toolbox_talk.key_points, ""] } }));
  const removeKP = (i) => setDraft((d) => ({ ...d, toolbox_talk: { ...d.toolbox_talk, key_points: d.toolbox_talk.key_points.filter((_, x) => x !== i) } }));
  const patchQ = (i, v) => setDraft((d) => {
    const arr = [...d.toolbox_talk.worker_questions]; arr[i] = v;
    return { ...d, toolbox_talk: { ...d.toolbox_talk, worker_questions: arr } };
  });
  const removeQ = (i) => setDraft((d) => ({ ...d, toolbox_talk: { ...d.toolbox_talk, worker_questions: d.toolbox_talk.worker_questions.filter((_, x) => x !== i) } }));
  const addQ = () => setDraft((d) => ({ ...d, toolbox_talk: { ...d.toolbox_talk, worker_questions: [...d.toolbox_talk.worker_questions, ""] } }));
  const patchChange = (i, v) => setDraft((d) => {
    const arr = [...d.swms_revision.changes]; arr[i] = v;
    return { ...d, swms_revision: { ...d.swms_revision, changes: arr } };
  });
  const addChange = () => setDraft((d) => ({ ...d, swms_revision: { ...d.swms_revision, changes: [...d.swms_revision.changes, ""] } }));
  const removeChange = (i) => setDraft((d) => ({ ...d, swms_revision: { ...d.swms_revision, changes: d.swms_revision.changes.filter((_, x) => x !== i) } }));

  const save = async ({ tbt, swms }) => {
    if (!draft) return;
    setSaving(true);
    try {
      const body = {};
      if (tbt) body.toolbox_talk = {
        topic: draft.toolbox_talk.topic,
        objective: draft.toolbox_talk.objective,
        key_points: draft.toolbox_talk.key_points.filter(Boolean),
        worker_questions: draft.toolbox_talk.worker_questions.filter(Boolean),
        sign_off_prompt: draft.toolbox_talk.sign_off_prompt,
        duration_mins: Number(draft.toolbox_talk.duration_mins) || 10,
      };
      if (swms) body.swms_revision = {
        title: draft.swms_revision.title,
        summary: draft.swms_revision.summary,
        changes: draft.swms_revision.changes.filter(Boolean),
        priority: draft.swms_revision.priority,
        target_swms: draft.swms_revision.target_swms,
      };
      const r = await api.post(`/risk-reviews/${reviewId}/accept-remediation`, body);
      toast.success("Remediation created, workers will see this on the ground");
      setOpen(false);
      onAccepted?.(r.data);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to create remediation");
    }
    setSaving(false);
  };

  return (
    <>
      <div className="bg-red-700 text-white border-2 border-red-700 p-5 space-y-3 relative" data-testid="remediation-prompt">
        <button type="button" onClick={dismiss} className="absolute top-2 right-2 text-ink-secondary hover:text-ink" aria-label="Dismiss" data-testid="remediation-dismiss-x">
          <X size={18} />
        </button>
        <div className="flex items-start gap-3">
          <Warning weight="fill" className="text-warning shrink-0 mt-1" size={28} />
          <div className="flex-1">
            <div className="label-eyebrow text-warning">Reverse loop · risk → workers</div>
            <h3 className="font-display text-xl md:text-2xl font-semibold mt-1">
              {failing.length} control{failing.length === 1 ? "" : "s"} flagged, close the loop with a Toolbox Talk &amp; SWMS revision?
            </h3>
            <p className="text-sm text-ink-secondary mt-1">
              Auto-draft a worker toolbox talk and a SWMS revision task from the failing
              controls, so the findings reach the tools on-site, not just the risk register.
            </p>
            <ul className="mt-2 text-xs text-ink-secondary list-disc pl-5 space-y-0.5" data-testid="failing-list">
              {failing.slice(0, 4).map((c, i) => (
                <li key={i}><strong>{c.name}</strong>, {c.effectiveness}{c.recommended_change && c.recommended_change !== "no_change" ? ` · ${c.recommended_change.replace("_", " ")}` : ""}</li>
              ))}
              {failing.length > 4 && <li>+ {failing.length - 4} more</li>}
            </ul>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            className="btn-sharp bg-highlight-tint text-ink hover:bg-yellow-400 h-11"
            onClick={generate}
            disabled={loading}
            data-testid="generate-remediation-btn"
          >
            <Sparkle weight="fill" className="mr-2" />
            {loading ? "Drafting with AI…" : "Generate toolbox talk & SWMS revision"}
          </Button>
          <Button
            variant="outline"
            className="btn-sharp border-border-subtle text-ink bg-transparent hover:bg-surface-hover h-11"
            onClick={dismiss}
            data-testid="remediation-skip-btn"
          >
            Not now
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-md border-border-strong" data-testid="remediation-modal">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">Review AI-drafted remediation</DialogTitle>
            <DialogDescription>
              Derived from {failing.length} failing control{failing.length === 1 ? "" : "s"} on this review. Edit either tab before creating.
              {draft?.fallback && <span className="block mt-1 text-amber-600 font-bold">AI unavailable, showing safe defaults. Review carefully.</span>}
            </DialogDescription>
          </DialogHeader>

          {draft && (
            <Tabs value={tab} onValueChange={setTab} className="space-y-4">
              <TabsList className="bg-muted rounded-md border border-border p-1 h-auto flex flex-wrap gap-1">
                <TabsTrigger value="toolbox" className="rounded-md" data-testid="rem-tab-toolbox">
                  <ChatCircleText className="mr-2" weight="fill" />Toolbox talk
                </TabsTrigger>
                <TabsTrigger value="swms" className="rounded-md" data-testid="rem-tab-swms">
                  <FileText className="mr-2" />SWMS revision
                </TabsTrigger>
              </TabsList>

              <TabsContent value="toolbox" className="space-y-3">
                <div>
                  <Label className="label-eyebrow">Topic</Label>
                  <Input value={draft.toolbox_talk.topic} onChange={(e) => patchTbt("topic", e.target.value)} className="mt-1 h-11 rounded-md border-border-strong" data-testid="rem-tbt-topic" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Label className="label-eyebrow">Objective</Label>
                    <Input value={draft.toolbox_talk.objective} onChange={(e) => patchTbt("objective", e.target.value)} className="mt-1 h-11 rounded-md border-border-strong" data-testid="rem-tbt-objective" />
                  </div>
                  <div>
                    <Label className="label-eyebrow">Duration (mins)</Label>
                    <Input type="number" min="5" max="30" value={draft.toolbox_talk.duration_mins} onChange={(e) => patchTbt("duration_mins", e.target.value)} className="mt-1 h-11 rounded-md border-border-strong" data-testid="rem-tbt-duration" />
                  </div>
                </div>
                <div>
                  <div className="label-eyebrow mb-1">Key points</div>
                  <div className="space-y-2" data-testid="rem-tbt-points">
                    {draft.toolbox_talk.key_points.map((p, i) => (
                      <div key={i} className="flex gap-2">
                        <Input value={p} onChange={(e) => patchKP(i, e.target.value)} className="h-9 rounded-md border-border-strong flex-1" />
                        <Button variant="ghost" size="sm" onClick={() => removeKP(i)} className="text-destructive"><Trash /></Button>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" onClick={addKP} className="btn-sharp border-border-strong mt-2"><Plus className="mr-1" />Add point</Button>
                </div>
                <div>
                  <div className="label-eyebrow mb-1">Worker questions</div>
                  <div className="space-y-2" data-testid="rem-tbt-questions">
                    {draft.toolbox_talk.worker_questions.map((q, i) => (
                      <div key={i} className="flex gap-2">
                        <Input value={q} onChange={(e) => patchQ(i, e.target.value)} className="h-9 rounded-md border-border-strong flex-1" />
                        <Button variant="ghost" size="sm" onClick={() => removeQ(i)} className="text-destructive"><Trash /></Button>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" onClick={addQ} className="btn-sharp border-border-strong mt-2"><Plus className="mr-1" />Add question</Button>
                </div>
                <div>
                  <Label className="label-eyebrow">Sign-off prompt</Label>
                  <Textarea rows={2} value={draft.toolbox_talk.sign_off_prompt} onChange={(e) => patchTbt("sign_off_prompt", e.target.value)} className="mt-1 rounded-md border-border-strong" />
                </div>
              </TabsContent>

              <TabsContent value="swms" className="space-y-3">
                <div>
                  <Label className="label-eyebrow">Title</Label>
                  <Input value={draft.swms_revision.title} onChange={(e) => patchSwms("title", e.target.value)} className="mt-1 h-11 rounded-md border-border-strong" data-testid="rem-swr-title" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <Label className="label-eyebrow">Priority</Label>
                    <Select value={draft.swms_revision.priority} onValueChange={(v) => patchSwms("priority", v)}>
                      <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong" data-testid="rem-swr-priority"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Label className="label-eyebrow">Target SWMS (activity)</Label>
                    <Input value={draft.swms_revision.target_swms} onChange={(e) => patchSwms("target_swms", e.target.value)} placeholder="e.g. Electrical rough-in" className="mt-1 h-11 rounded-md border-border-strong" />
                  </div>
                </div>
                <div>
                  <Label className="label-eyebrow">Summary</Label>
                  <Textarea rows={2} value={draft.swms_revision.summary} onChange={(e) => patchSwms("summary", e.target.value)} className="mt-1 rounded-md border-border-strong" data-testid="rem-swr-summary" />
                </div>
                <div>
                  <div className="label-eyebrow mb-1">Specific changes to make</div>
                  <div className="space-y-2" data-testid="rem-swr-changes">
                    {draft.swms_revision.changes.map((c, i) => (
                      <div key={i} className="flex gap-2">
                        <Input value={c} onChange={(e) => patchChange(i, e.target.value)} className="h-9 rounded-md border-border-strong flex-1" />
                        <Button variant="ghost" size="sm" onClick={() => removeChange(i)} className="text-destructive"><Trash /></Button>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" onClick={addChange} className="btn-sharp border-border-strong mt-2"><Plus className="mr-1" />Add change</Button>
                </div>
              </TabsContent>
            </Tabs>
          )}

          <DialogFooter className="gap-2 flex-wrap">
            <Button variant="outline" className="btn-sharp border-border-strong h-11" onClick={() => setOpen(false)} disabled={saving} data-testid="rem-cancel-btn">
              Cancel
            </Button>
            <Button variant="outline" className="btn-sharp border-border-strong h-11" onClick={() => save({ tbt: true, swms: false })} disabled={saving || !draft?.toolbox_talk?.topic} data-testid="rem-save-tbt-btn">
              <ChatCircleText className="mr-2" weight="fill" />Create toolbox talk only
            </Button>
            <Button variant="outline" className="btn-sharp border-border-strong h-11" onClick={() => save({ tbt: false, swms: true })} disabled={saving || !draft?.swms_revision?.title} data-testid="rem-save-swms-btn">
              <FileText className="mr-2" />Create SWMS revision only
            </Button>
            <Button className="btn-sharp bg-red-700 text-white hover:bg-red-800 h-11" onClick={() => save({ tbt: true, swms: true })} disabled={saving || !(draft?.toolbox_talk?.topic && draft?.swms_revision?.title)} data-testid="rem-save-both-btn">
              {saving ? "Creating…" : "Create both"} <ArrowRight className="ml-2" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function ReviewForm() {
  const { review_id } = useParams();
  const [params] = useSearchParams();
  const newRiskId = params.get("risk_id");
  const nav = useNavigate();
  const editing = review_id && review_id !== "new";

  const [risks, setRisks] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [risk, setRisk] = useState(null);
  const [form, setForm] = useState({
    review_id: "", risk_id: newRiskId || "", title: "", reasons: [], reason_detail: "",
    start_date: new Date().toISOString(), target_completion_date: "",
    assigned_to: "", approver: null, review_team: [],
    evidence_attachments: [], control_reviews: [], observations: "",
    risk_nature_changed: "", risk_change_description: "",
    work_changed: "",
    updated_likelihood: null, updated_consequence: null,
    immediate_action: "",
    new_actions: [], conclusion: "", summary: "",
    status: "in_progress", submitted_at: null, approved_at: null, approved_by: null,
  });
  const [aiBusy, setAiBusy] = useState(false);
  const [aiEvidence, setAiEvidence] = useState(null);
  const [active, setActive] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [cmp, setCmp] = useState(null);
  useEffect(() => { if (review_id) api.get(`/risk-reviews/${review_id}/comparison`).then((r) => setCmp(r.data)).catch(() => {}); }, [review_id, form.status]);

  const load = async () => {
    const [rs, ws] = await Promise.all([api.get("/risks"), api.get("/workers")]);
    setRisks(rs.data); setWorkers(ws.data);
    if (editing) {
      const r = await api.get(`/risk-reviews/${review_id}`);
      setForm((f) => ({ ...f, ...r.data }));
      const rr = rs.data.find((x) => x.risk_id === r.data.risk_id);
      setRisk(rr || null);
      // seed control reviews if empty
      if (!r.data.control_reviews?.length && rr?.controls?.length) {
        setForm((f) => ({
          ...f,
          control_reviews: rr.controls.map((c) => ({
            name: c.name, hierarchy_level: c.hierarchy_level, description: c.description,
            still_in_place: "yes", effectiveness: "effective", evidence_text: "",
            recommended_change: "no_change", explain: "",
          })),
        }));
      }
    } else if (newRiskId) {
      const rr = rs.data.find((x) => x.risk_id === newRiskId);
      if (rr) {
        setRisk(rr);
        setForm((f) => ({
          ...f,
          risk_id: newRiskId, title: `Review of ${rr.title}, ${new Date().toLocaleDateString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric" })}`,
          assigned_to: rr.risk_owner || "",
          updated_likelihood: rr.residual_likelihood,
          updated_consequence: rr.residual_consequence,
          control_reviews: (rr.controls || []).map((c) => ({
            name: c.name, hierarchy_level: c.hierarchy_level, description: c.description,
            still_in_place: "yes", effectiveness: "effective", evidence_text: "",
            recommended_change: "no_change", explain: "",
          })),
        }));
      }
    }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [review_id, newRiskId]);

  const patch = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const pickRisk = async (rid) => {
    const r = risks.find((x) => x.risk_id === rid);
    if (!r) return;
    setRisk(r);
    patch("risk_id", rid);
    patch("title", `Review of ${r.title}, ${new Date().toLocaleDateString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric" })}`);
    patch("assigned_to", r.risk_owner || "");
    patch("updated_likelihood", r.residual_likelihood);
    patch("updated_consequence", r.residual_consequence);
    patch("control_reviews", (r.controls || []).map((c) => ({
      name: c.name, hierarchy_level: c.hierarchy_level, description: c.description,
      still_in_place: "yes", effectiveness: "effective", evidence_text: "",
      recommended_change: "no_change", explain: "",
    })));
  };

  const toggleReason = (r) =>
    patch("reasons", form.reasons.includes(r) ? form.reasons.filter((x) => x !== r) : [...form.reasons, r]);

  const runEvidence = async () => {
    if (!form.risk_id) return toast.error("Select a risk first");
    setAiBusy(true);
    try {
      const r = await api.post("/risk-reviews/ai/evidence", { risk_id: form.risk_id });
      setAiEvidence(r.data);
    } catch { toast.error("AI failed"); }
    setAiBusy(false);
  };

  const runSummary = async () => {
    setAiBusy(true);
    try {
      const r = await api.post("/risk-reviews/ai/review-summary", form);
      patch("summary", r.data.summary || "");
      toast.success("Summary generated, edit as needed");
    } catch { toast.error("AI failed"); }
    setAiBusy(false);
  };

  const addAction = () => patch("new_actions", [...form.new_actions, { description: "", type: "Improve existing control", assigned_to: "", due_date: "", priority: "medium", status: "open" }]);
  const patchAction = (i, k, v) => { const next = [...form.new_actions]; next[i] = { ...next[i], [k]: v }; patch("new_actions", next); };
  const removeAction = (i) => patch("new_actions", form.new_actions.filter((_, ix) => ix !== i));

  const patchCr = (i, k, v) => { const next = [...form.control_reviews]; next[i] = { ...next[i], [k]: v }; patch("control_reviews", next); };

  const go = (i) => { setActive(i); document.getElementById(`rsec${i + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const persist = async () => {
    if (editing) return (await api.patch(`/risk-reviews/${review_id}`, form)).data;
    const r = await api.post("/risk-reviews", form);
    return r.data;
  };

  const save = async () => {
    if (!form.risk_id) { toast.error("Choose the risk to review before saving a draft"); go(0); return; }
    setBusy(true);
    try {
      const r = await persist();
      toast.success("Draft saved. It stays a draft until you press Submit for Approval.");
      if (!editing) nav(`/dashboard/risk-register/reviews/${r.review_id}`, { replace: true });
    } catch (e) { toast.error(e?.response?.data?.detail || "Draft not saved"); } finally { setBusy(false); }
  };

  const submit = async () => {
    const miss = reviewMissing(form);
    if (miss.length) {
      toast.error(`Complete the required fields: ${miss.map((x) => x.label).join(", ")}`);
      go(miss[0].stage);
      return;
    }
    setBusy(true);
    try {
      const r = await persist();
      await api.post(`/risk-reviews/${r.review_id}/submit`);
      toast.success(`Submitted to ${form.approver.display_name} for approval`);
      if (!editing) nav(`/dashboard/risk-register/reviews/${r.review_id}`, { replace: true }); else load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Not submitted"); } finally { setBusy(false); }
  };

  const decide = async (decision) => {
    if (decision !== "approve" && !comment.trim()) { toast.error("Add a comment explaining your decision"); return; }
    try {
      await api.post(`/risk-reviews/${review_id}/approve`, { decision, comment });
      toast.success(decision === "approve" ? "Review approved" : decision === "reject" ? "Review rejected" : "Changes requested");
      nav("/dashboard/risk-register?tab=reviews");
    } catch (e) { toast.error(e?.response?.data?.detail || "Decision not saved"); }
  };

  const ul = form.updated_likelihood;
  const uc = form.updated_consequence;
  const updatedScore = ul && uc ? ul * uc : 0;
  const previousScore = cmp?.before?.score || risk?.residual_score || 0;
  const updatedLevel = riskLevel(updatedScore);
  const changed = previousScore && updatedScore ? updatedScore - previousScore : 0;
  const isFinal = form.status === "approved" || form.status === "rejected";
  const pending = form.status === "pending_approval";
  const locked = isFinal || pending;
  const missing = reviewMissing(form);

  return (
    <div className="space-y-6" data-testid="review-form" data-no-draft="1">
      <div className="flex items-end justify-between flex-wrap gap-3 border-b-2 border-border-strong pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold mt-1">{form.title || "New Risk Review"}</h1>
          <div className="text-[14px] text-ink-secondary mt-1" data-testid="review-status">Status: <strong>{STATUS_LABEL[form.status] || "Draft"}</strong>{form.approver?.display_name ? <> · Approver: <strong>{form.approver.display_name}</strong></> : null}</div>
        </div>
      </div>

      <Stages missing={missing} active={active} go={go} />

      {pending && (
        <section className="border-2 border-amber-400 bg-amber-50 rounded-xl p-5 space-y-3" data-testid="review-decision">
          <h2 className="font-display text-xl font-semibold">Waiting for approval</h2>
          {form.can_approve ? (
            <>
              <Label htmlFor="review-comment">Approver comment <span className="text-ink-secondary font-normal">(required to reject or request changes)</span></Label>
              <Textarea id="review-comment" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="review-comment" />
              <div className="flex flex-wrap gap-2">
                <Button className="h-11 bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => decide("approve")} data-testid="review-approve-btn"><CheckCircle className="mr-2" weight="fill" />Approve</Button>
                <Button variant="outline" className="h-11 border-border-strong" onClick={() => decide("request_changes")} data-testid="review-changes-btn">Request Changes</Button>
                <Button variant="outline" className="h-11 border-destructive text-destructive" onClick={() => decide("reject")} data-testid="review-reject-btn">Reject</Button>
              </div>
            </>
          ) : <p className="text-[15px]">Only {form.approver?.display_name || "the nominated approver"} or an Owner can approve this review.</p>}
        </section>
      )}

      <fieldset disabled={locked} className="space-y-6 min-w-0">
      {/* 1 */}
      <section onFocusCapture={(e) => setActive(Number(e.currentTarget.id.slice(4)) - 1)} id="rsec1" className="scroll-mt-40 bg-background border border-border p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">1. Review Identification</h2>
        {!risk && (
          <div>
            <Label className="text-[14.5px] font-semibold">Risk to review<Req /></Label>
            <Select value={form.risk_id || "__none__"} onValueChange={(v) => v !== "__none__" && pickRisk(v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="pick-risk"><SelectValue placeholder="Search by ID or title" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">—</SelectItem>{risks.map((r) => <SelectItem key={r.risk_id} value={r.risk_id}>{r.risk_id}, {r.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        {risk && (
          <div className="bg-muted p-4 border border-border text-sm space-y-1">
            <div><strong>{risk.risk_id}</strong> · {risk.title}</div>
            <div>Residual: <strong>{riskLevel(risk.residual_score).label}</strong> ({risk.residual_score || "—"}) · Controls {(risk.controls || []).length} · Last reviewed {risk.last_reviewed_at ? new Date(risk.last_reviewed_at).toLocaleDateString("en-AU") : "never"}</div>
          </div>
        )}
        <div>
          <Label className="text-[14.5px] font-semibold">Reasons for review, select all that apply<Req /></Label>
          <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-1 max-h-48 overflow-y-auto border border-border p-2">
            {REVIEW_REASONS.map((r) => (
              <label key={r} className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={form.reasons.includes(r)} onChange={() => toggleReason(r)} />{r}
              </label>
            ))}
          </div>
        </div>
        <Textarea rows={2} value={form.reason_detail} onChange={(e) => patch("reason_detail", e.target.value)} placeholder="Additional context…" className="rounded-md border-border-strong" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label className="text-[14.5px] font-semibold">Target completion date<Req /></Label>
            <DateInput value={(form.target_completion_date || "").slice(0, 10)} onChange={(e) => patch("target_completion_date", e.target.value)} className="mt-2 h-11 rounded-md border-border-strong" />
          </div>
          <div>
            <Label className="text-[14.5px] font-semibold">Assigned to<Req /></Label>
            <div className="mt-2">
              <PeoplePicker
                value={form.assigned_to}
                onChange={(v) => patch("assigned_to", v)}
                placeholder="Select assignee…"
                testId="picker-review-assigned"
              />
            </div>
          </div>
          <div>
            <Label className="text-[14.5px] font-semibold">Approver<Req /></Label>
            <p className="text-[13px] text-ink-secondary">An Owner, Admin or Manager who will approve this review.</p>
            <div className="mt-2">
              <PeoplePicker value={form.approver} onChange={(v) => patch("approver", v)} placeholder="Choose the approver…" testId="picker-review-approver" approvers />
            </div>
          </div>
        </div>
      </section>

      {/* 2 */}
      <section onFocusCapture={(e) => setActive(Number(e.currentTarget.id.slice(4)) - 1)} id="rsec2" className="scroll-mt-40 bg-background border border-border p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold">2. Evidence Gathering</h2>
        <p className="text-sm text-muted-foreground">Consider all linked SafeBase records before you assess.</p>
        <Button onClick={runEvidence} disabled={aiBusy || !form.risk_id} variant="outline" className="btn-sharp border-border-strong" data-testid="ai-evidence-btn"><Sparkle className="mr-2" weight="fill" />{aiBusy ? "Thinking…" : "AI evidence summary"}</Button>
        {aiEvidence && (
          <div className="bg-surface border border-border-subtle rounded-lg text-ink p-4 text-sm">
            <p>{aiEvidence.summary}</p>
            {aiEvidence.points?.length ? <ul className="mt-2 space-y-1 list-disc pl-5">{aiEvidence.points.map((p, i) => <li key={i}>{p}</li>)}</ul> : null}
          </div>
        )}
      </section>

      {/* 3 */}
      <section onFocusCapture={(e) => setActive(Number(e.currentTarget.id.slice(4)) - 1)} id="rsec3" className="scroll-mt-40 bg-background border border-border p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold">3. Control Effectiveness</h2>
        {form.control_reviews.length === 0 && <div className="text-sm text-muted-foreground">No controls on the risk yet.</div>}
        {form.control_reviews.map((c, i) => (
          <div key={i} className="border border-border p-4 space-y-2" data-testid={`cr-${i}`}>
            <div className="font-bold text-sm">{c.name}</div>
            <p className="text-xs text-muted-foreground">{c.description}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
              <div>
                <Label className="label-eyebrow">Still in place?</Label>
                <Select value={c.still_in_place} onValueChange={(v) => patchCr(i, "still_in_place", v)}>
                  <SelectTrigger className="mt-1 h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="yes">Yes</SelectItem><SelectItem value="no">No</SelectItem><SelectItem value="partial">Partially</SelectItem></SelectContent>
                </Select>
              </div>
              <div>
                <Label className="label-eyebrow">Effectiveness</Label>
                <Select value={c.effectiveness} onValueChange={(v) => patchCr(i, "effectiveness", v)}>
                  <SelectTrigger className="mt-1 h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="highly">Highly effective</SelectItem><SelectItem value="effective">Effective</SelectItem>
                    <SelectItem value="partial">Partially</SelectItem><SelectItem value="not">Not effective</SelectItem>
                    <SelectItem value="unknown">Unable to assess</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="label-eyebrow">Recommended change</Label>
                <Select value={c.recommended_change} onValueChange={(v) => patchCr(i, "recommended_change", v)}>
                  <SelectTrigger className="mt-1 h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no_change">No change</SelectItem>
                    <SelectItem value="improve">Improve implementation</SelectItem>
                    <SelectItem value="replace">Replace with better</SelectItem>
                    <SelectItem value="remove">Remove (not relevant)</SelectItem>
                    <SelectItem value="supplement">Add supplementary</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Label className="text-[14px] font-semibold">Evidence of effectiveness<Req /></Label>
            <Textarea rows={2} value={c.evidence_text} onChange={(e) => patchCr(i, "evidence_text", e.target.value)} placeholder="What you saw or checked" className="rounded-md border-border-strong" data-testid={`cr-evidence-${i}`} />
          </div>
        ))}
        <Textarea rows={3} value={form.observations} onChange={(e) => patch("observations", e.target.value)} placeholder="Observations about the overall control set…" className="rounded-md border-border-strong" />
      </section>

      {/* Reverse loop, Risk → Workers (only shown when failing controls detected) */}
      {editing && (
        <RemediationPrompt
          review={form}
          reviewId={form.review_id || review_id}
          failing={detectFailing(form.control_reviews)}
          onAccepted={(data) => {
            // Merge remediation onto the local form so the linked card renders
            patch("remediation", data?.remediation || form.remediation);
          }}
        />
      )}

      {/* 4 */}
      <section onFocusCapture={(e) => setActive(Number(e.currentTarget.id.slice(4)) - 1)} id="rsec4" className="scroll-mt-40 bg-background border border-border p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold">4. Risk Re-evaluation</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label className="text-[14.5px] font-semibold">Nature of risk changed?<Req /></Label>
            <Select value={form.risk_nature_changed || undefined} onValueChange={(v) => patch("risk_nature_changed", v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="review-nature"><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent><SelectItem value="no">No, same</SelectItem><SelectItem value="yes">Yes, changed</SelectItem><SelectItem value="new_hazard">New hazard identified</SelectItem></SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-[14.5px] font-semibold">Work changed?<Req /></Label>
            <Select value={form.work_changed || undefined} onValueChange={(v) => patch("work_changed", v)}>
              <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="review-work"><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent><SelectItem value="none">No change</SelectItem><SelectItem value="minor">Minor</SelectItem><SelectItem value="significant">Significant</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        {form.risk_nature_changed === "yes" && (
          <Textarea rows={2} value={form.risk_change_description} onChange={(e) => patch("risk_change_description", e.target.value)} placeholder="Describe what changed" className="rounded-md border-border-strong" />
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <Label className="text-[14.5px] font-semibold">Updated likelihood<Req /></Label>
            <div className="mt-2 space-y-1">{LIKELIHOOD_SCALE.map((s) => <label key={s.v} className={`flex items-center gap-2 border p-2 text-xs ${form.updated_likelihood === s.v ? "border-border-strong bg-muted" : "border-border"}`}><input type="radio" checked={form.updated_likelihood === s.v} onChange={() => patch("updated_likelihood", s.v)} />{s.v} {s.label}</label>)}</div>
          </div>
          <div>
            <Label className="text-[14.5px] font-semibold">Updated consequence<Req /></Label>
            <div className="mt-2 space-y-1">{CONSEQUENCE_SCALE.map((s) => <label key={s.v} className={`flex items-center gap-2 border p-2 text-xs ${form.updated_consequence === s.v ? "border-border-strong bg-muted" : "border-border"}`}><input type="radio" checked={form.updated_consequence === s.v} onChange={() => patch("updated_consequence", s.v)} />{s.v} {s.label}</label>)}</div>
          </div>
          <div>
            <div className="border-2 border-border-strong p-4 text-center">
              <div className="label-eyebrow">Updated residual</div>
              <div className={`inline-block mt-2 ${updatedLevel.color} px-3 py-1 text-[10px] font-bold`}>{updatedLevel.label}</div>
              <div className="font-display text-4xl font-semibold mt-2" data-testid="updated-score">{updatedScore || "—"}</div>
              <div className="text-xs text-muted-foreground">Previous {previousScore || "—"}</div>
            </div>
            <div className="mt-3 rounded-lg border-2 border-border-strong p-3 text-left" data-testid="review-comparison">
              <p className="text-[13px] font-semibold text-ink-secondary">Score change since {cmp?.before?.source === "review" ? "the last approved review" : "before this review"}</p>
              <div className="mt-2 flex items-center gap-2 text-[15px]">
                <span data-testid="cmp-before"><strong>{previousScore || "—"}</strong>{cmp?.before?.likelihood ? <span className="text-ink-secondary text-[13px]"> (L{cmp.before.likelihood} × C{cmp.before.consequence})</span> : null}</span>
                <span aria-hidden="true">→</span>
                <span data-testid="cmp-after"><strong>{updatedScore || "—"}</strong>{ul && uc ? <span className="text-ink-secondary text-[13px]"> (L{ul} × C{uc})</span> : null}</span>
              </div>
              <p className={`mt-1 text-[14px] font-semibold ${changed > 0 ? "text-red-700" : changed < 0 ? "text-emerald-700" : "text-ink-secondary"}`} data-testid="cmp-change">
                {!updatedScore || !previousScore ? "Choose the updated likelihood and consequence to compare" : changed > 0 ? `Up ${changed} points` : changed < 0 ? `Down ${-changed} points` : "No change"}
              </p>
              {cmp?.before?.label && <p className="mt-1 text-[12px] text-ink-secondary">Compared with: {cmp.before.label}{cmp.before.date ? `, ${new Date(cmp.before.date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : ""}</p>}
            </div>
            {changed > 0 && (
              <div className="mt-2 bg-red-100 border-2 border-red-700 p-3 text-xs" data-testid="risk-increased-banner">
                <Warning weight="fill" className="inline mr-1 text-red-700" />Risk has INCREASED by {changed}. Immediate review of controls required.
                <Textarea rows={2} required value={form.immediate_action} onChange={(e) => patch("immediate_action", e.target.value)} placeholder="What immediate action will be taken?" className="mt-2 rounded-md border-border-strong" />
              </div>
            )}
            {changed < 0 && <div className="mt-2 bg-emerald-100 border-2 border-emerald-700 p-3 text-xs">Risk has DECREASED by {-changed}. Controls are proving effective.</div>}
            {changed === 0 && previousScore > 0 && <div className="mt-2 bg-sky-100 border border-sky-400 p-3 text-xs">Risk level unchanged. Confirm controls remain adequate.</div>}
          </div>
        </div>
      </section>

      {/* 5 */}
      <section onFocusCapture={(e) => setActive(Number(e.currentTarget.id.slice(4)) - 1)} id="rsec5" className="scroll-mt-40 bg-background border border-border p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold">5. New Actions from This Review</h2>
        {form.new_actions.map((a, i) => (
          <div key={i} className="grid grid-cols-1 md:grid-cols-6 gap-2 border border-border p-2 items-start" data-testid={`action-${i}`}>
            <Input placeholder="Action" value={a.description} onChange={(e) => patchAction(i, "description", e.target.value)} className="h-9 rounded-md border-border-strong md:col-span-2" />
            <Select value={a.type || "Other"} onValueChange={(v) => patchAction(i, "type", v)}>
              <SelectTrigger className="h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
              <SelectContent>{ACTION_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
            <div className="md:col-span-1">
              <PeoplePicker
                value={a.assigned_to}
                onChange={(v) => patchAction(i, "assigned_to", v)}
                placeholder="Assignee"
                testId={`picker-newaction-${i}`}
              />
            </div>
            <DateInput value={a.due_date || ""} onChange={(e) => patchAction(i, "due_date", e.target.value)} className="h-9 rounded-md border-border-strong" />
            <Button variant="ghost" size="sm" onClick={() => removeAction(i)} className="text-destructive"><Trash /></Button>
          </div>
        ))}
        <Button variant="outline" className="btn-sharp border-border-strong" onClick={addAction} data-testid="add-action-btn"><Plus className="mr-1" />Add action</Button>
      </section>

      {/* 6 */}
      <section onFocusCapture={(e) => setActive(Number(e.currentTarget.id.slice(4)) - 1)} id="rsec6" className="scroll-mt-40 bg-background border-2 border-border-strong p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold">6. Summary & Sign-off</h2>
        <Button onClick={runSummary} disabled={aiBusy} variant="outline" className="btn-sharp border-border-strong" data-testid="ai-summary-btn"><Sparkle className="mr-2" weight="fill" />Generate summary with AI</Button>
        <Label className="text-[14.5px] font-semibold">Summary of findings<Req /></Label>
        <Textarea rows={5} value={form.summary} onChange={(e) => patch("summary", e.target.value)} placeholder="Summary of review findings, outcomes, and actions…" className="rounded-md border-border-strong" data-testid="review-summary" />
        <div>
          <Label className="text-[14.5px] font-semibold">Conclusion<Req /></Label>
          <Select value={form.conclusion || "__none__"} onValueChange={(v) => patch("conclusion", v === "__none__" ? "" : v)}>
            <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="review-conclusion"><SelectValue placeholder="Select conclusion" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">—</SelectItem>
              <SelectItem value="adequate">Adequately controlled, no change</SelectItem>
              <SelectItem value="minor_improvements">Adequately controlled, minor improvements</SelectItem>
              <SelectItem value="moderate">Requires improved controls, moderate priority</SelectItem>
              <SelectItem value="immediate">Requires immediate action, high priority</SelectItem>
              <SelectItem value="reassess">Has changed significantly, full re-assessment needed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>
      </fieldset>

      {editing && <section className="bg-background border border-border p-6" data-testid="review-history"><RecordHistoryLog type="risk_review" id={review_id} title="Review History" /></section>}

      {!locked && (
        <div className="sticky bottom-0 z-10 bg-background/95 backdrop-blur border-t-2 border-border-strong py-3 flex flex-wrap items-center justify-end gap-2" data-testid="review-actions">
          {missing.length > 0 && <p className="mr-auto text-[14px] text-warning font-semibold" data-testid="review-missing-count">{missing.length} required {missing.length === 1 ? "field" : "fields"} left</p>}
          <Button variant="outline" className="h-11 border-border-strong" onClick={save} disabled={busy} data-testid="review-save-btn"><FloppyDisk className="mr-2" />Save Draft</Button>
          <Button className="h-11 bg-brand text-white hover:bg-brand-hover" onClick={submit} disabled={busy} data-testid="review-submit-btn"><PaperPlaneTilt className="mr-2" weight="fill" />Submit for Approval</Button>
        </div>
      )}
    </div>
  );
}
