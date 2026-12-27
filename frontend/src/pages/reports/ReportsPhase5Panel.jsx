/**
 * ReportsPhase5Panel, collapsible panel under the toolbar that exposes
 * Saved Views, Scheduled Reports, and Report History (the three Phase 5
 * deliverables). Each is its own small tab.
 */
import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookmarkSimple, ClockClockwise, ListChecks, Plus, Trash, PaperPlaneTilt, X } from "@phosphor-icons/react";
import { toast } from "sonner";

export default function ReportsPhase5Panel({ period, siteId, compareTo, onApplyView }) {
  const [tab, setTab] = useState("views");
  return (
    <div className="bg-background border border-border p-4" data-testid="reports-phase5-panel">
      <div className="flex gap-2 mb-3 border-b border-border">
        {[
          { k: "views", icon: BookmarkSimple, label: "Saved views" },
          { k: "scheduled", icon: ClockClockwise, label: "Scheduled reports" },
          { k: "history", icon: ListChecks, label: "Report history" },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.k}
              onClick={() => setTab(t.k)}
              className={`flex items-center gap-2 px-3 h-9 -mb-px border-b-2 text-xs font-bold ${tab === t.k ? "border-border-strong text-ink" : "border-transparent text-muted-foreground hover:text-ink"}`}
              data-testid={`phase5-tab-${t.k}`}
            >
              <Icon size={12} weight="bold" />
              {t.label}
            </button>
          );
        })}
      </div>
      {tab === "views" && <SavedViewsTab period={period} siteId={siteId} compareTo={compareTo} onApplyView={onApplyView} />}
      {tab === "scheduled" && <ScheduledTab />}
      {tab === "history" && <HistoryTab />}
    </div>
  );
}

function SavedViewsTab({ period, siteId, compareTo, onApplyView }) {
  const [rows, setRows] = useState([]);
  const [name, setName] = useState("");
  const load = () => api.get("/analytics/saved-views").then((r) => setRows(r.data || []));
  useEffect(() => { load(); }, []);
  const save = async () => {
    if (!name.trim()) return toast.error("Name required");
    try {
      await api.post("/analytics/saved-views", { name, config: { period, site_id: siteId, compare_to: compareTo } });
      toast.success("View saved");
      setName(""); load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Save failed"); }
  };
  const del = async (id) => {
    if (!window.confirm("Delete view?")) return;
    await api.delete(`/analytics/saved-views/${id}`);
    load();
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-end">
        <div className="flex-1">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="E.g. Board report Q3" className="h-9 rounded-md border-border-strong" data-testid="save-view-name" />
        </div>
        <Button onClick={save} className="btn-sharp bg-brand text-white h-9" data-testid="save-view-btn"><Plus className="mr-1" weight="bold" size={12} />Save current</Button>
      </div>
      <div className="space-y-1">
        {rows.length === 0 && <div className="text-xs text-muted-foreground italic">No saved views yet, save the current period/site combo above.</div>}
        {rows.map((v) => (
          <div key={v.view_id} className="flex items-center justify-between border border-border px-3 py-2 text-xs">
            <div>
              <button onClick={() => onApplyView(v.config)} className="font-bold hover:underline" data-testid={`apply-view-${v.view_id}`}>{v.name}</button>
              <div className="text-[10px] text-muted-foreground">{v.config?.period} · {v.config?.site_id || "all"} · {v.config?.compare_to || "off"} · saved by {v.created_by_name}</div>
            </div>
            <button onClick={() => del(v.view_id)} className="text-destructive hover:underline" aria-label="Delete"><Trash size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScheduledTab() {
  const [rows, setRows] = useState([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", frequency: "weekly", recipients: "" });
  const load = () => api.get("/analytics/scheduled-reports").then((r) => setRows(r.data || []));
  useEffect(() => { load(); }, []);
  const create = async () => {
    const recips = draft.recipients.split(",").map((s) => s.trim()).filter(Boolean);
    if (!recips.length) return toast.error("At least one recipient email required");
    try {
      await api.post("/analytics/scheduled-reports", { name: draft.name, frequency: draft.frequency, recipients: recips });
      toast.success("Schedule created");
      setAdding(false); setDraft({ name: "", frequency: "weekly", recipients: "" });
      load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const runNow = async (id) => {
    try {
      const r = await api.post(`/analytics/scheduled-reports/${id}/run-now`);
      const status = r.data.email_status || "queued";
      if (typeof status === "string" && status.startsWith("failed")) {
        toast.warning("Report generated · email failed (check provider)");
      } else if (status === "skipped:no_resend_key") {
        toast.success("Report generated · email skipped (no provider key)");
      } else {
        toast.success(`Report sent · ${status}`);
      }
      load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Run failed"); }
  };
  const del = async (id) => {
    if (!window.confirm("Delete schedule?")) return;
    await api.delete(`/analytics/scheduled-reports/${id}`);
    load();
  };
  return (
    <div className="space-y-3">
      {!adding && <Button onClick={() => setAdding(true)} variant="outline" className="btn-sharp border-border-strong h-9" data-testid="add-schedule-btn"><Plus className="mr-1" weight="bold" size={12} />New schedule</Button>}
      {adding && (
        <div className="border-2 border-border-strong p-3 space-y-2">
          <div className="flex items-center justify-between"><div className="label-eyebrow text-[10px]">New scheduled report</div><button onClick={() => setAdding(false)}><X size={14} /></button></div>
          <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Name (e.g. Weekly board pack)" className="h-9 rounded-md border-border-strong" />
          <Select value={draft.frequency} onValueChange={(v) => setDraft({ ...draft, frequency: v })}>
            <SelectTrigger className="h-9 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="weekly">Weekly (mon 7am)</SelectItem>
              <SelectItem value="monthly">Monthly (1st 7am)</SelectItem>
              <SelectItem value="quarterly">Quarterly (end of quarter)</SelectItem>
              <SelectItem value="annually">Annually (30 jun EOFY)</SelectItem>
            </SelectContent>
          </Select>
          <Input value={draft.recipients} onChange={(e) => setDraft({ ...draft, recipients: e.target.value })} placeholder="Recipients (comma-separated emails)" className="h-9 rounded-md border-border-strong" />
          <Button onClick={create} className="btn-sharp bg-brand text-white h-9 w-full" data-testid="create-schedule-btn">Create schedule</Button>
        </div>
      )}
      <div className="space-y-1">
        {rows.length === 0 && <div className="text-xs text-muted-foreground italic">No scheduled reports.</div>}
        {rows.map((s) => (
          <div key={s.schedule_id} className="flex items-center justify-between border border-border px-3 py-2 text-xs" data-testid={`schedule-row-${s.schedule_id}`}>
            <div>
              <div className="font-bold">{s.name}</div>
              <div className="text-[10px] text-muted-foreground">{s.frequency} · {(s.recipients || []).join(", ") || "no recipients"} · next: {s.next_run_at?.slice(0, 16).replace("T", " ")}</div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => runNow(s.schedule_id)} className="text-ink hover:underline inline-flex items-center gap-1" data-testid={`run-now-${s.schedule_id}`}><PaperPlaneTilt size={12} />Run now</button>
              <button onClick={() => del(s.schedule_id)} className="text-destructive hover:underline" aria-label="Delete"><Trash size={14} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function HistoryTab() {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get("/analytics/report-history").then((r) => setRows(r.data || [])); }, []);
  return (
    <div className="space-y-1">
      {rows.length === 0 && <div className="text-xs text-muted-foreground italic">No reports generated yet. 7-year retention applies once schedules start running.</div>}
      {rows.map((h) => (
        <div key={h.history_id} className="grid grid-cols-12 gap-2 border border-border px-3 py-2 text-xs">
          <div className="col-span-5 font-bold">{h.name}</div>
          <div className="col-span-3 text-muted-foreground">{h.frequency}</div>
          <div className="col-span-2 text-muted-foreground">{h.generated_at?.slice(0, 16).replace("T", " ")}</div>
          <div className="col-span-2 text-right text-muted-foreground">{(h.size_bytes / 1024).toFixed(1)} KB · {h.email_status || ""}</div>
        </div>
      ))}
    </div>
  );
}
