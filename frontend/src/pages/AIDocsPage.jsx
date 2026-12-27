import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sparkle, Robot, FileText } from "@phosphor-icons/react";

/**
 * AI document generator UI (Part 2). Lists the available doc types for the
 * user's industry, lets them fill in inputs, hits POST /api/ai-docs/{ind}/{type}/generate,
 * and renders the Markdown result inline. Generated docs are saved to the
 * Document Library with a reference number (e.g. HACCP-2026-0001).
 */
export default function AIDocsPage() {
  const [types, setTypes] = useState([]);
  const [industry, setIndustry] = useState("trades");
  const [selected, setSelected] = useState(null);
  const [inputs, setInputs] = useState({});
  const [output, setOutput] = useState(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    api.get("/ai-docs/types").then((r) => {
      setTypes(r.data.types);
      setIndustry(r.data.industry);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const reset = () => { setSelected(null); setInputs({}); setOutput(null); };
  const select = (t) => { setSelected(t); setInputs({}); setOutput(null); };

  const poll = async (jobId) => {
    for (let i = 0; i < 270; i += 1) {
      await new Promise((res) => setTimeout(res, 2000));
      const r = await api.get(`/ai-docs/jobs/${jobId}`);
      if (r.data.generation_status !== "generating") return r.data;
    }
    return { job_id: jobId, generation_status: "failed", generation_error: "Generation is taking longer than nine minutes. Check the document library shortly." };
  };

  const run = async (start) => {
    setBusy(true);
    setElapsed(0);
    setOutput(null);
    try {
      const r = await start();
      setOutput(await poll(r.data.job_id));
    } catch (e) {
      setOutput({ generation_status: "failed", generation_error: e?.response?.data?.detail?.message || e?.response?.data?.detail || e.message });
    } finally {
      setBusy(false);
    }
  };

  const generate = () => selected && run(() => api.post(`/ai-docs/${industry}/${selected.doc_type}/generate`, { inputs }));
  const retry = () => output?.job_id && run(() => api.post(`/ai-docs/jobs/${output.job_id}/retry`));

  return (
    <div className="space-y-6" data-testid="ai-docs-page">
      <div className="border-b border-border pb-4">
        <div className="label-eyebrow flex items-center gap-2">
          <Robot size={14} className="text-warning" />
          <span>AI Documents · {industry}</span>
        </div>
        <h1 className="font-display text-4xl font-semibold mt-2">Generate Compliance Documents.</h1>
        <p className="text-muted-foreground mt-2">Industry-specific AI document generation powered by Claude Sonnet 4.5. Each generated doc is saved to your Document Library with a unique reference.</p>
      </div>

      {types.length === 0 && (
        <div className="border border-border bg-muted p-6 text-sm">
          No AI doc types available for your industry yet. Coming soon.
        </div>
      )}

      {!selected && types.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="ai-docs-types-grid">
          {types.map((t) => (
            <button
              key={t.doc_type}
              type="button"
              onClick={() => select(t)}
              className="text-left border border-border bg-background p-5 hover:border-border-strong transition-colors flex flex-col gap-3"
              data-testid={`ai-doc-card-${t.doc_type}`}
            >
              <div className="flex items-start justify-between">
                <FileText weight="bold" className="text-warning" size={20} />
                <span className="text-[10px] text-muted-foreground">{t.ref_prefix}-XXX</span>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold">{t.label}</h3>
                <div className="text-xs text-muted-foreground mt-1">{t.inputs.length} inputs · {t.category}</div>
              </div>
              <div className="text-xs text-muted-foreground mt-auto">Click to generate →</div>
            </button>
          ))}
        </div>
      )}

      {selected && !output && !busy && (
        <div className="border border-border bg-background p-6" data-testid="ai-docs-form">
          <div className="flex items-center justify-between border-b border-border pb-4 mb-6">
            <div>
              <div className="label-eyebrow">{industry} · {selected.ref_prefix}</div>
              <h2 className="font-display text-3xl font-semibold mt-1">{selected.label}</h2>
            </div>
            <Button variant="outline" className="btn-sharp border-border-strong" onClick={reset} data-testid="ai-docs-back">← Back</Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selected.inputs.map((f) => (
              <div key={f.key} className={f.type === "textarea" ? "md:col-span-2" : ""}>
                <Label className="label-eyebrow">{f.label}{f.required && <span className="text-red-600 ml-1">*</span>}</Label>
                {f.type === "select" ? (
                  <select
                    value={inputs[f.key] || ""}
                    onChange={(e) => setInputs({ ...inputs, [f.key]: e.target.value })}
                    className="mt-2 w-full h-11 rounded-md border border-border-strong bg-background px-3 text-sm"
                    data-testid={`ai-doc-input-${f.key}`}
                  >
                    <option value="">Select…</option>
                    {(f.options || []).map((o) => <option key={o}>{o}</option>)}
                  </select>
                ) : f.type === "textarea" ? (
                  <Textarea
                    value={inputs[f.key] || ""}
                    onChange={(e) => setInputs({ ...inputs, [f.key]: e.target.value })}
                    placeholder={f.placeholder}
                    className="mt-2 rounded-md border-border-strong min-h-24"
                    data-testid={`ai-doc-input-${f.key}`}
                  />
                ) : (
                  <Input
                    value={inputs[f.key] || ""}
                    onChange={(e) => setInputs({ ...inputs, [f.key]: e.target.value })}
                    placeholder={f.placeholder}
                    className="mt-2 h-11 rounded-md border-border-strong"
                    data-testid={`ai-doc-input-${f.key}`}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-6 border-t border-border pt-4">
            <Button onClick={generate} disabled={busy} className="btn-sharp h-12 bg-brand text-white hover:bg-brand-hover" data-testid="ai-docs-generate-btn">
              {busy ? "Generating…" : <>Generate with AI <Sparkle weight="fill" className="ml-2" /></>}
            </Button>
          </div>
        </div>
      )}

      {busy && <GenerationProgress elapsed={elapsed} label={selected?.label} />}

      {output && output.generation_status === "failed" && (
        <div className="border border-red-300 bg-red-50 p-6" role="alert" data-testid="ai-docs-failed">
          <h2 className="text-lg font-semibold">Generation Failed</h2>
          <p className="text-sm mt-2" data-testid="ai-docs-failed-reason">{output.generation_error || "The AI provider did not return a document."}</p>
          <p className="text-sm text-muted-foreground mt-1">Nothing was written into the document. Retry reuses the same record.</p>
          <div className="flex gap-2 mt-4">
            {output.job_id && <Button onClick={retry} data-testid="ai-docs-retry-btn">Retry generation</Button>}
            <Button variant="outline" onClick={reset} data-testid="ai-docs-failed-back">Back to document types</Button>
          </div>
        </div>
      )}

      {output && output.generation_status === "ready" && (
        <div className="border border-border bg-background p-6" data-testid="ai-docs-output">
          <div className="flex items-center justify-between border-b border-border pb-4 mb-4">
            <div>
              <div className="label-eyebrow text-emerald-700">Generated · {output.reference || "DRAFT"}</div>
              <h2 className="font-display text-2xl font-semibold mt-1">{output.label || selected?.label}</h2>
            </div>
            <Button variant="outline" className="btn-sharp border-border-strong" onClick={reset} data-testid="ai-docs-new">New document</Button>
          </div>
          {output.disclaimer && <div className="text-[10px] text-amber-700 italic mb-3">{output.disclaimer}</div>}
          <pre className="whitespace-pre-wrap text-sm font-sans bg-muted p-4 border border-border max-h-[600px] overflow-y-auto" data-testid="ai-docs-content">{output.content}</pre>
        </div>
      )}
    </div>
  );
}

const STAGES = [
  { at: 0, text: "Request queued" },
  { at: 3, text: "Drafting sections with AI" },
  { at: 25, text: "Writing controls and procedures" },
  { at: 120, text: "Finishing and saving to your library" },
];

function GenerationProgress({ elapsed, label }) {
  const stage = [...STAGES].reverse().find((s) => elapsed >= s.at);
  const pct = Math.min(95, Math.round((elapsed / 300) * 100));
  return (
    <div className="border border-border bg-background p-6" role="status" aria-live="polite" data-testid="ai-docs-progress">
      <h2 className="text-lg font-semibold">Generating {label}</h2>
      <p className="text-sm text-muted-foreground mt-1" data-testid="ai-docs-progress-stage">{stage.text} · {elapsed}s elapsed. Long documents can take two to six minutes.</p>
      <div className="h-2 bg-muted mt-4 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-primary transition-[width] duration-1000" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground mt-3">You can leave this page. The document keeps generating and appears in your library when ready.</p>
    </div>
  );
}
