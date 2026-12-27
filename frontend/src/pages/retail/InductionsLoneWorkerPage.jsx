/**
 * RetailInductionsLoneWorker, main retail operations page.
 * Purple + magenta + tint.
 * Tabs: Lone Worker (active+history), Quick Induct, Customer incidents.
 */
import { SiteInput } from "@/components/SiteInput";
import { useEffect, useState } from "react";
import PersonField from "@/components/PersonField";
import api from "@/lib/api";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { IndustryListTab, StatChip, pill } from "../_shared/IndustryListTab";

const PURPLE = "var(--brand)";
const MAGENTA = "var(--brand)";
const TINT = "var(--surface-sunken)";
const GREEN = "var(--success)";
const RED = "var(--danger)";
const AMBER = "var(--accent-amber)";

function LoneWorkerActivePanel({ refreshKey }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      setLoading(true);
      const { data } = await api.get("/retail/lone-worker/active");
      setRows(data.rows || []);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { refresh(); const t = setInterval(refresh, 30000); return () => clearInterval(t); }, [refreshKey]);

  const escalate = async (checkin_id) => {
    try {
      await api.post("/retail/lone-worker/escalate", { checkin_id, reason: "manual_escalation" });
      toast.success("Escalated, manager alerted");
      refresh();
    } catch (err) {
      toast.error("Escalation failed");
    }
  };

  return (
    <div className="mb-6">
      <div className="grid grid-cols-3 gap-3 mb-4">
        <StatChip label="Active lone workers" value={rows.length} color={PURPLE} testid="retail-lw-active-count" />
        <StatChip label="Overdue" value={rows.filter(r => r._overdue).length} color={AMBER} testid="retail-lw-overdue" />
        <StatChip label="Escalated" value={rows.filter(r => r.escalated).length} color={RED} testid="retail-lw-escalated" />
      </div>
      <div className="border-2 border-black/10 bg-white" data-testid="retail-lw-active-panel">
        <div className="px-4 py-3 border-b-2 border-black/10 font-display font-semibold text-sm" style={{ background: TINT }}>
          Active check-ins (auto-refresh every 30s)
        </div>
        {loading && <div className="p-6 text-center text-black/40">Loading…</div>}
        {!loading && rows.length === 0 && <div className="p-6 text-center text-black/40">No active lone workers.</div>}
        {rows.map(r => (
          <div key={r.checkin_id} className="border-t border-black/5 p-4 flex items-center gap-4" data-testid={`retail-lw-row-${r.checkin_id}`}>
            <div className="w-3 h-3 rounded-full" style={{ background: r._should_escalate ? RED : (r._overdue ? AMBER : GREEN) }} />
            <div className="flex-1">
              <div className="font-bold">{r.worker_name}</div>
              <div className="text-xs text-black/60">{r.location} · next check-in {r.next_checkin_due ? new Date(r.next_checkin_due).toLocaleTimeString() : "—"}</div>
            </div>
            <div>
              {r._should_escalate && pill("ESCALATE NOW", RED)}
              {!r._should_escalate && r._overdue && pill(`Overdue ${r._overdue_min}m`, AMBER)}
              {!r._overdue && pill("OK", GREEN)}
            </div>
            {!r.escalated && (
              <Button size="sm" variant="outline" onClick={() => escalate(r.checkin_id)} data-testid={`retail-lw-escalate-${r.checkin_id}`}>Escalate</Button>
            )}
            {r.escalated && pill("ESCALATED", RED)}
          </div>
        ))}
      </div>
    </div>
  );
}

function QuickInductFlow() {
  const [questions, setQuestions] = useState([]);
  const [form, setForm] = useState(() => JSON.parse(localStorage.getItem("sb_draft_retail_qi") || "null") || { casual_name: "", casual_id: "", store_location: "", answers: {} });
  const [last, setLast] = useState(null);

  useEffect(() => {
    api.get("/retail/quick-induct/meta").then(({ data }) => setQuestions(data.questions || [])).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!String(form.casual_name || "").trim()) { toast.error("Complete the required fields: Casual name"); return; }
    try {
      const { data } = await api.post("/retail/quick-induct", form);
      setLast(data);
      if (data.passed) toast.success(`${data.casual_name} inducted, valid 90 days`);
      else toast.error(`Incomplete: ${data.missing_answers.join(", ")}`);
      setForm({ casual_name: "", casual_id: "", store_location: "", answers: {} });
      localStorage.removeItem("sb_draft_retail_qi");
    } catch (err) {
      toast.error("Failed");
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <form onSubmit={submit} className="border-2 p-6 bg-white space-y-4" style={{ borderColor: MAGENTA }} data-testid="retail-qi-form">
        <h3 className="font-display font-semibold text-sm" style={{ color: MAGENTA }}>Quick Induct (3-Min Shift-blocker)</h3>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-xs">Casual name <span className="req-tag">Required</span></Label><PersonField value={form.casual_name} onChange={(v) => setForm({ ...form, casual_name: v })} testId="retail-qi-name" /></div>
          <div><Label className="text-xs">Casual ID <span className="req-tag">Required</span></Label><Input required value={form.casual_id} onChange={e => setForm({ ...form, casual_id: e.target.value })} data-testid="retail-qi-id" /></div>
        </div>
        <div><Label className="text-xs">Store <span className="req-tag">Required</span></Label><Input required value={form.store_location} onChange={e => setForm({ ...form, store_location: e.target.value })} data-testid="retail-qi-store" /></div>
        <div className="space-y-3 pt-2 border-t border-black/10">
          {questions.map(q => (
            <div key={q.key}>
              <Label className="text-sm">{q.q} <span className="req-tag">Required</span></Label>
              <Textarea required rows={2} value={form.answers[q.key] || ""} onChange={e => setForm({ ...form, answers: { ...form.answers, [q.key]: e.target.value } })} data-testid={`retail-qi-answer-${q.key}`} />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={() => { localStorage.setItem("sb_draft_retail_qi", JSON.stringify(form)); toast.success("Draft saved on this device"); }} data-testid="retail-qi-save-draft">Save Draft</Button>
          <Button type="submit" className="text-ink-inverse" style={{ background: MAGENTA }} data-testid="retail-qi-submit">Submit Induction</Button>
        </div>
      </form>
      <div className="border-2 border-black/10 bg-white p-6" data-testid="retail-qi-last">
        <h3 className="font-display font-semibold text-sm mb-4" style={{ color: PURPLE }}>Last Induction</h3>
        {!last && <div className="text-sm text-black/40">Complete an induction, result shows here.</div>}
        {last && (
          <div className="space-y-3">
            <div className="text-lg font-bold">{last.casual_name}</div>
            <div>{last.passed ? pill("PASSED · valid 90d", GREEN) : pill("FAILED", RED)}</div>
            {!last.passed && <div className="text-xs text-red-700">Missing: {last.missing_answers.join(", ")}</div>}
            <div className="text-xs text-black/60 pt-2">Induct ID: <span className="font-mono">{last.induct_id}</span></div>
            {last.expires_at && <div className="text-xs text-black/60">Expires: {new Date(last.expires_at).toLocaleDateString()}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

function LoneWorkerCheckinForm({ onDone }) {
  const [form, setForm] = useState({ worker_name: "", location: "", next_checkin_min: 60 });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/retail/lone-worker/checkin", { ...form, next_checkin_min: Number(form.next_checkin_min) });
      toast.success("Check-in recorded");
      setForm({ worker_name: "", location: "", next_checkin_min: 60 });
      onDone?.();
    } catch (err) {
      toast.error("Failed");
    }
  };
  return (
    <form onSubmit={submit} className="border-2 p-5 bg-white space-y-3" style={{ borderColor: PURPLE }} data-testid="retail-lw-checkin-form">
      <h3 className="font-display font-semibold text-sm" style={{ color: PURPLE }}>Log a Lone-worker Check-in</h3>
      <div><Label className="text-xs">Worker <span className="req-tag">Required</span></Label><PersonField value={form.worker_name} onChange={(v) => setForm({ ...form, worker_name: v })} testId="retail-lw-worker" /></div>
      <div><Label className="text-xs">Location <span className="req-tag">Required</span></Label><SiteInput value={form.location} onChange={(v) => setForm((f) => ({ ...f, location: v }))} required testId="retail-lw-location" recentFrom={{ key: "lone_worker", field: "location" }} placeholder="Pick a store, a location used before, or type a new one" /></div>
      <div><Label className="text-xs">Next check-in (minutes) <span className="req-tag">Required</span></Label><Input required type="number" value={form.next_checkin_min} onChange={e => setForm({ ...form, next_checkin_min: e.target.value })} data-testid="retail-lw-next" /></div>
      <Button type="submit" className="w-full text-ink-inverse" style={{ background: PURPLE }} data-testid="retail-lw-submit">Start check-in window</Button>
    </form>
  );
}

export default function RetailInductionsLoneWorker() {
  const [key, setKey] = useState(0);
  return (
    <div className="min-h-screen p-6" style={{ background: TINT }} data-testid="retail-ops-page">
      <div className="mb-8">
        <div className="text-xs" style={{ color: MAGENTA }}>Retail · operations</div>
        <h1 className="font-display font-semibold text-4xl mt-1" style={{ color: PURPLE }}>Inductions, Lone Worker & Customer Safety</h1>
        <p className="text-sm text-black/60 mt-2 max-w-2xl">Casual Quick Induct (3-min shift-blocker), live lone-worker check-ins, and customer injury / aggression logs, built for high-turnover retail teams.</p>
      </div>

      <Tabs defaultValue="lone-worker" className="w-full">
        <TabsList className="bg-white border-2 border-black/10 p-1 h-auto flex-wrap">
          <TabsTrigger value="lone-worker" data-testid="retail-tab-lone-worker">Lone worker</TabsTrigger>
          <TabsTrigger value="quick-induct" data-testid="retail-tab-quick-induct">Quick induct</TabsTrigger>
          <TabsTrigger value="customer" data-testid="retail-tab-customer">Customer incidents</TabsTrigger>
        </TabsList>

        <div className="mt-6">
          <TabsContent value="lone-worker">
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <LoneWorkerActivePanel refreshKey={key} />
              </div>
              <div className="self-start">
                <LoneWorkerCheckinForm onDone={() => setKey(k => k + 1)} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="quick-induct">
            <QuickInductFlow />
          </TabsContent>

          <TabsContent value="customer">
            <IndustryListTab
              title="Customer incidents"
              endpoint="/retail/customer-incidents"
              testPrefix="retail-cust"
              accent={MAGENTA}
              headerBg={TINT}
              columns={[
                { key: "incident_type", label: "Type" },
                { key: "severity", label: "Severity" },
                { key: "summary", label: "Summary" },
                { key: "location", label: "Location" },
                { key: "occurred_at", label: "When", render: r => new Date(r.occurred_at).toLocaleString() },
                { key: "status", label: "Status" },
              ]}
              transformSubmit={(f) => ({
                ...f,
                police_called: f.police_called === "yes",
                ambulance_called: f.ambulance_called === "yes",
              })}
              formFields={[
                { key: "incident_type", label: "Type", type: "select", options: ["injury", "aggression", "slip", "theft", "medical_event"], required: true },
                { key: "severity", label: "Severity", type: "select", options: ["minor", "moderate", "serious"] },
                { key: "summary", label: "Summary", type: "textarea", required: true },
                { key: "occurred_at", label: "Occurred at", type: "datetime", required: true },
                { key: "location", label: "Location" },
                { key: "customer_initials", label: "Customer initials" },
                { key: "staff_involved", label: "Staff involved" },
                { key: "police_called", label: "Police called?", type: "select", options: [{ value: "no", label: "No" }, { value: "yes", label: "Yes" }] },
                { key: "ambulance_called", label: "Ambulance?", type: "select", options: [{ value: "no", label: "No" }, { value: "yes", label: "Yes" }] },
                { key: "follow_up_action", label: "Follow-up", type: "textarea" },
              ]}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
