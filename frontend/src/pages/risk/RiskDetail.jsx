import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PencilSimple, Archive, ArrowRight, FileText, Sparkle, ShieldWarning, ClockCounterClockwise, Link as LinkIcon, ListChecks, DownloadSimple, CaretLeft } from "@phosphor-icons/react";
import { toast } from "sonner";
import { riskLevel, HIERARCHY_MAP } from "./constants";
import { personLabel } from "@/components/PeoplePicker";
import { RecordHistoryLog } from "@/components/RecordHistory";

export default function RiskDetail() {
  const { risk_id } = useParams();
  const nav = useNavigate();
  const [risk, setRisk] = useState(null);
  const [linked, setLinked] = useState({ incidents: [], swms: [], inspections: [], toolbox: [] });
  const [reviews, setReviews] = useState([]);

  const load = async () => {
    try {
      const [r, l, revs] = await Promise.all([
        api.get(`/risks/${risk_id}`),
        api.get(`/risks/${risk_id}/linked`),
        api.get("/risk-reviews"),
      ]);
      setRisk(r.data); setLinked(l.data);
      setReviews((revs.data || []).filter((rv) => rv.risk_id === risk_id));
    } catch { toast.error("Failed to load risk"); }
  };
  useEffect(() => { load(); }, [risk_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const startReview = async () => {
    const r = await api.post("/risk-reviews", { risk_id });
    nav(`/dashboard/risk-register/reviews/${r.data.review_id}`);
  };
  const archive = async () => {
    if (!window.confirm("Archive this risk?")) return;
    await api.delete(`/risks/${risk_id}`);
    nav("/dashboard/risk-register");
  };

  const [generatingPdf, setGeneratingPdf] = useState(false);
  const downloadAuditPack = async () => {
    setGeneratingPdf(true);
    try {
      const res = await api.get(`/risks/${risk_id}/audit-pack`, { responseType: "blob" });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit-pack-${risk_id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Audit pack downloaded");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not generate audit pack");
    } finally {
      setGeneratingPdf(false);
    }
  };

  if (!risk) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;
  const il = riskLevel(risk.inherent_score);
  const rl = riskLevel(risk.residual_score);

  const genSwmsHref = `/dashboard/documents?prefill_process=${encodeURIComponent(risk.process_name || "")}&prefill_activity=${encodeURIComponent(risk.activity_name || "")}&prefill_title=${encodeURIComponent(risk.title || "")}`;
  const toolboxHref = `/dashboard/toolbox-talks?prefill_topic=${encodeURIComponent(risk.title || "")}`;
  const inspectionHref = `/dashboard/inspections?prefill_activity=${encodeURIComponent(risk.activity_name || "")}`;
  const academyHref = `/dashboard/academy?search=${encodeURIComponent(risk.primary_hazard || "")}`;

  return (
    <div className="space-y-6" data-testid="risk-detail-page">
      {/* Header: what the risk is, how serious it is now, who owns it, what to do next */}
      <div className="border-b-2 border-border-strong pb-6 space-y-5" data-testid="risk-header">
        <Link to="/dashboard/risk-register" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline" data-testid="risk-back-link"><CaretLeft weight="bold" />Back to Risk Register</Link>
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">{risk.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Risk ID <span className="font-mono">{risk.risk_id}</span></p>
        </div>
        <dl className="grid grid-cols-2 lg:grid-cols-5 gap-3" data-testid="risk-facts">
          <div className="rounded-lg border border-border p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Risk Level Now</dt>
            <dd className="mt-1"><span className={`${rl.color} inline-block px-2 py-0.5 text-xs font-bold`}>{rl.label}</span></dd>
            <dd className="mt-1 text-xs text-muted-foreground">After controls</dd>
          </div>
          <div className="rounded-lg border border-border p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Status</dt>
            <dd className="mt-1 font-semibold capitalize">{(risk.status || "—").replace(/_/g, " ")}</dd>
          </div>
          <div className="rounded-lg border border-border p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Owner</dt>
            <dd className="mt-1 font-semibold">{[undefined, null, "", "—"].includes(personLabel(risk.risk_owner)) ? "Not assigned" : personLabel(risk.risk_owner)}</dd>
          </div>
          <div className="rounded-lg border border-border p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Next Review</dt>
            <dd className="mt-1 font-semibold">{risk.next_review_date ? new Date(risk.next_review_date).toLocaleDateString("en-AU") : "Not set"}</dd>
          </div>
          <div className="rounded-lg border border-border p-3 col-span-2 lg:col-span-1">
            <dt className="text-xs font-semibold text-muted-foreground">Where It Happens</dt>
            <dd className="mt-1 font-semibold">{risk.process_name || "Process not recorded"}</dd>
            <dd className="text-sm text-muted-foreground">{risk.activity_name || "Activity not recorded"}</dd>
          </div>
          <div className="rounded-lg border border-border p-3" data-testid="risk-created-by">
            <dt className="text-xs font-semibold text-muted-foreground">Created By</dt>
            <dd className="mt-1 font-semibold">{risk.created_by_name || "Not recorded"}</dd>
            <dd className="text-sm text-muted-foreground">{risk.created_at ? new Date(risk.created_at).toLocaleDateString("en-AU") : ""}{(risk.audit_log || []).length ? ` · ${risk.audit_log.length} changes` : ""}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2" data-testid="risk-header-actions">
          <Button onClick={startReview} className="btn-sharp bg-brand text-white hover:bg-brand-hover h-11" data-testid="initiate-review-btn">Start a Review <ArrowRight className="ml-2" /></Button>
          <Link to={`/dashboard/risk-register/${risk_id}/edit`}><Button variant="outline" className="btn-sharp border-border-strong h-11" data-testid="edit-risk-btn"><PencilSimple className="mr-2" />Edit</Button></Link>
          <Button onClick={downloadAuditPack} disabled={generatingPdf} variant="outline" className="btn-sharp border-border-strong h-11" data-testid="download-audit-pack-btn">
            <DownloadSimple className="mr-2" weight="bold" />{generatingPdf ? "Generating…" : "Download Audit Pack"}
          </Button>
          <Button variant="outline" className="btn-sharp border-border-strong h-11 text-destructive" onClick={archive} data-testid="archive-risk-btn"><Archive className="mr-2" />Archive</Button>
        </div>
      </div>

      {/* Cross-module quick actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-testid="xmodule-actions">
        <Link to={genSwmsHref} className="border border-border p-3 hover:border-border-strong text-sm">Generate SWMS from this risk →</Link>
        <Link to={toolboxHref} className="border border-border p-3 hover:border-border-strong text-sm">Schedule toolbox talk →</Link>
        <Link to={inspectionHref} className="border border-border p-3 hover:border-border-strong text-sm">Create inspection →</Link>
        <Link to={academyHref} className="border border-border p-3 hover:border-border-strong text-sm">Assign training →</Link>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="bg-muted rounded-md border border-border p-1 h-auto flex flex-wrap gap-1">
          <TabsTrigger value="overview" className="rounded-md" data-testid="tab-overview"><ShieldWarning className="mr-2" />Overview</TabsTrigger>
          <TabsTrigger value="controls" className="rounded-md" data-testid="tab-controls"><ListChecks className="mr-2" />Controls ({(risk.controls || []).length})</TabsTrigger>
          <TabsTrigger value="linked" className="rounded-md" data-testid="tab-linked"><LinkIcon className="mr-2" />Linked records</TabsTrigger>
          <TabsTrigger value="history" className="rounded-md" data-testid="tab-history"><ClockCounterClockwise className="mr-2" />Review history</TabsTrigger>
          <TabsTrigger value="audit" className="rounded-md" data-testid="tab-audit"><FileText className="mr-2" />Audit log</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border-2 border-border-strong p-5 text-center">
              <div className="label-eyebrow">Inherent</div>
              <div className={`inline-block mt-2 ${il.color} px-3 py-1 text-[10px] font-bold`}>{il.label}</div>
              <div className="font-display text-5xl font-semibold mt-2">{risk.inherent_score || "—"}</div>
              <div className="text-xs text-muted-foreground">L{risk.inherent_likelihood || "—"} × C{risk.inherent_consequence || "—"}</div>
            </div>
            <div className="border-2 border-border-strong p-5 text-center">
              <div className="label-eyebrow">Residual</div>
              <div className={`inline-block mt-2 ${rl.color} px-3 py-1 text-[10px] font-bold`}>{rl.label}</div>
              <div className="font-display text-5xl font-semibold mt-2">{risk.residual_score || "—"}</div>
              <div className="text-xs text-muted-foreground">L{risk.residual_likelihood || "—"} × C{risk.residual_consequence || "—"}</div>
            </div>
            <div className="bg-muted border border-border p-5 space-y-1 text-sm">
              <div><strong>Hazard:</strong> {risk.primary_hazard || "—"}{risk.secondary_hazard ? ` + ${risk.secondary_hazard}` : ""}</div>
              <div><strong>Source:</strong> {risk.source || "—"}</div>
              <div><strong>Date identified:</strong> {risk.date_identified ? new Date(risk.date_identified).toLocaleDateString("en-AU") : "—"}</div>
              <div><strong>Review frequency:</strong> {risk.review_frequency || "—"}</div>
              <div><strong>Last reviewed:</strong> {risk.last_reviewed_at ? new Date(risk.last_reviewed_at).toLocaleDateString("en-AU") : "never"}</div>
            </div>
          </div>
          <div className="bg-background border border-border p-5">
            <div className="label-eyebrow mb-2">Hazard description</div>
            <p className="text-sm">{risk.hazard_description || "—"}</p>
          </div>
          <div className="bg-background border border-border p-5">
            <div className="label-eyebrow mb-2">Risk description</div>
            <p className="text-sm">{risk.description || "—"}</p>
          </div>
        </TabsContent>

        <TabsContent value="controls" className="space-y-2">
          {(risk.controls || []).length === 0 && <div className="border-2 border-dashed border-border p-8 text-center text-muted-foreground text-sm">No controls linked. <Link to={`/dashboard/risk-register/${risk_id}/edit`} className="underline">Edit risk →</Link></div>}
          {(risk.controls || []).map((c, i) => (
            <div key={i} className="border border-border p-4" data-testid={`ctrl-${i}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2"><span className={`${HIERARCHY_MAP[c.hierarchy_level]?.color || "bg-muted"} px-2 py-0.5 text-[10px] font-bold`}>{HIERARCHY_MAP[c.hierarchy_level]?.label || c.hierarchy_level}</span><span className="font-bold">{c.name}</span></div>
                <div className="flex gap-2 text-xs">
                  <span className="bg-muted px-2 py-0.5">{(c.status || "planned").toUpperCase()}</span>
                  <span className="bg-muted px-2 py-0.5">Eff: {(c.effectiveness || "medium").toUpperCase()}</span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-1">{c.description}</p>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="linked" className="space-y-4">
          <div className="bg-surface border border-border-subtle rounded-lg text-ink p-4 text-sm" data-testid="linked-ai-summary">
            <div className="label-eyebrow text-warning flex items-center gap-2"><Sparkle weight="fill" /> / Evidence summary</div>
            <p className="mt-1">This risk has <strong>{linked.incidents.length}</strong> linked incident(s) and <strong>{linked.swms.length}</strong> SWMS. Recent activity suggests controls should be re-verified at the next review.</p>
          </div>
          <div className="bg-background border border-border p-4">
            <div className="label-eyebrow mb-2">Linked incidents ({linked.incidents.length})</div>
            {linked.incidents.length === 0 ? <div className="text-xs text-muted-foreground">None</div> : (
              <ul className="text-sm divide-y divide-border">{linked.incidents.map((i) => <li key={i.incident_id} className="py-1 flex justify-between"><span>{i.title}</span><span className="text-xs text-muted-foreground">{i.severity}</span></li>)}</ul>
            )}
          </div>
          <div className="bg-background border border-border p-4">
            <div className="label-eyebrow mb-2">Linked SWMS ({linked.swms.length})</div>
            {linked.swms.length === 0 ? <div className="text-xs text-muted-foreground">None</div> : (
              <ul className="text-sm divide-y divide-border">{linked.swms.map((s) => <li key={s.document_id} className="py-1">{s.title}</li>)}</ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="history" className="space-y-2">
          {reviews.length === 0 && <div className="border-2 border-dashed border-border p-8 text-center text-muted-foreground text-sm">No reviews yet. <button onClick={startReview} className="underline">Initiate one →</button></div>}
          {reviews.map((r) => (
            <div key={r.review_id} className="border border-border p-4" data-testid={`rev-${r.review_id}`}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-xs font-bold">{r.review_id}</div>
                  <div className="font-bold">{r.title}</div>
                  <div className="text-xs text-muted-foreground">{(r.reasons || []).join(" · ")}</div>
                </div>
                <Link to={`/dashboard/risk-register/reviews/${r.review_id}`} className="label-eyebrow underline">Open →</Link>
              </div>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="audit">
          <div className="bg-background border border-border">
            <table className="w-full text-xs">
              <thead className="bg-surface border border-border-subtle rounded-lg text-warning"><tr><th className="text-left px-3 py-2 label-eyebrow">When</th><th className="text-left px-3 py-2 label-eyebrow">Who</th><th className="text-left px-3 py-2 label-eyebrow">Field</th><th className="text-left px-3 py-2 label-eyebrow">Change</th></tr></thead>
              <tbody>
                {(risk.audit_log || []).slice().reverse().map((e, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="px-3 py-2 whitespace-nowrap">{new Date(e.at).toLocaleString("en-AU")}</td>
                    <td className="px-3 py-2">{e.user_name || "—"}</td>
                    <td className="px-3 py-2 font-mono">{e.field}</td>
                    <td className="px-3 py-2 text-xs"><span className="text-muted-foreground">{e.old || "—"}</span> → <strong>{e.new || "—"}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
      <RecordHistoryLog id={risk.risk_id} type="risk" />
    </div>
  );
}
