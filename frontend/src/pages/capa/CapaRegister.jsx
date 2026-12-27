import { titleCase } from "@/lib/titleCase";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { ListChecks, Plus, Check, Warning, Clock, Archive, PencilSimple, Trash } from "@phosphor-icons/react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { PeoplePicker, personLabel } from "@/components/PeoplePicker";
import { DateInput } from "@/components/DateInput";
import { RecordHistoryButton } from "@/components/RecordHistory";

/**
 * CAPA Register, Corrective & Preventive Actions.
 *
 * Cross-cutting register that surfaces all remediation actions across the
 * platform (Risk reviews, Incidents, Inspections, audits). Auto-spawned
 * items appear here alongside manual ones. Closing an item is gated and
 * audit-logged on the backend.
 */
export default function CapaRegister() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ open: 0, in_progress: 0, closed: 0, overdue: 0, total: 0 });
  const [filter, setFilter] = useState({ status: "all", action_type: "all" });
  const [createOpen, setCreateOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(null); // capa item being closed
  const [editItem, setEditItem] = useState(null);
  const [delItem, setDelItem] = useState(null);
  const remove = () => api.post(`/explore/actions/${delItem.capa_id}/delete`).then(() => { toast.success("Action deleted. You can restore it from Deleted records."); setDelItem(null); load(); }).catch((e) => toast.error(e?.response?.data?.detail || "Could not delete"));
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const params = {};
      if (filter.status !== "all") params.status = filter.status;
      if (filter.action_type !== "all") params.action_type = filter.action_type;
      const [r, s] = await Promise.all([
        api.get("/capa", { params }),
        api.get("/capa/summary"),
      ]);
      setItems(Array.isArray(r.data) ? r.data : []);
      setSummary(s.data || {});
    } catch (e) {
      toast.error("Could not load CAPA register");
    }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [filter.status, filter.action_type]);

  const visible = useMemo(() => items, [items]);

  return (
    <div className="space-y-6" data-testid="capa-page">
      <div className="border-b border-border pb-4 flex items-end justify-between gap-3 flex-wrap">
        <div>
          <div className="label-eyebrow flex items-center gap-2">
            <ListChecks size={14} className="text-warning" />
            <span>CAPA register</span>
          </div>
          <h1 className="font-display text-4xl font-semibold mt-2">
            Corrective &amp; Preventive Actions.
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Every accepted remediation, audit finding, and risk-review action lands here. Close them with evidence, the audit log captures who, when, and what.
          </p>
        </div>
        <Button
          onClick={() => setCreateOpen(true)}
          className="btn-sharp bg-brand text-white hover:opacity-90"
          data-testid="capa-create-btn"
        >
          <Plus weight="bold" className="mr-2" /> New CAPA
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-testid="capa-stats">
        <Stat label="Open" value={summary.open} icon={<Warning className="text-amber-600" weight="bold" />} />
        <Stat label="In progress" value={summary.in_progress} icon={<Clock className="text-blue-600" weight="bold" />} />
        <Stat label="Overdue" value={summary.overdue} icon={<Warning className="text-red-600" weight="bold" />} red={summary.overdue > 0} />
        <Stat label="Closed" value={summary.closed} icon={<Check className="text-emerald-600" weight="bold" />} />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-end border-b border-border pb-3">
        <div>
          <Label className="label-eyebrow">Status</Label>
          <Select value={filter.status} onValueChange={(v) => setFilter((f) => ({ ...f, status: v }))}>
            <SelectTrigger className="mt-1 h-9 rounded-md border-border-strong w-44" data-testid="capa-filter-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="in_progress">In progress</SelectItem>
              <SelectItem value="closed">Closed</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="label-eyebrow">Action type</Label>
          <Select value={filter.action_type} onValueChange={(v) => setFilter((f) => ({ ...f, action_type: v }))}>
            <SelectTrigger className="mt-1 h-9 rounded-md border-border-strong w-44" data-testid="capa-filter-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="corrective">Corrective</SelectItem>
              <SelectItem value="preventive">Preventive</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="border border-border bg-background overflow-x-auto" data-testid="capa-table">
        <table className="w-full text-sm">
          <thead className="bg-muted border-b border-border">
            <tr className="text-left text-[10px]">
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 w-28">Type</th>
              <th className="px-3 py-2 w-32">Linked to</th>
              <th className="px-3 py-2 w-40">Assignee</th>
              <th className="px-3 py-2 w-28">Due</th>
              <th className="px-3 py-2 w-24">Priority</th>
              <th className="px-3 py-2 w-28">Status</th>
              <th className="px-3 py-2 w-24" />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr><td colSpan={8} className="text-center py-8 text-muted-foreground italic">No CAPA items match these filters.</td></tr>
            )}
            {visible.map((c) => {
              const overdue = c.due_date && c.status !== "closed" && c.status !== "archived" && new Date(c.due_date) < new Date();
              return (
                <tr key={c.capa_id} className="border-b border-border last:border-b-0 hover:bg-muted/50" data-testid={`capa-row-${c.capa_id}`}>
                  <td className="px-3 py-2">
                    <span className="float-right"><RecordHistoryButton type="any" id={c.capa_id} /></span>
                    {c.linked_entity_type === "risk" && c.linked_entity_id ? (
                      <Link to={`/dashboard/risk-register/${c.linked_entity_id}`} className="font-bold hover:underline" data-testid={`capa-link-title-${c.capa_id}`}>{c.description}</Link>
                    ) : c.linked_entity_type === "incident" && c.linked_entity_id ? (
                      <Link to={`/dashboard/incidents/${c.linked_entity_id}`} className="font-bold hover:underline" data-testid={`capa-link-title-${c.capa_id}`}>{c.description}</Link>
                    ) : (
                      <div className="font-bold">{c.description || c.title}</div>
                    )}
                    {c.linked_entity_label && (
                      <div className="text-[10px] text-muted-foreground mt-0.5">{c.linked_entity_label}</div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`text-[10px] px-1.5 py-0.5 border ${c.action_type === "preventive" ? "border-blue-400 text-blue-700" : "border-amber-400 text-amber-700"}`}>
                      {titleCase(c.action_type || "corrective")}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {c.linked_entity_type || "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {personLabel(c.assigned_to)}
                  </td>
                  <td className={`px-3 py-2 text-xs ${overdue ? "text-red-600 font-bold" : ""}`}>
                    {c.due_date ? new Date(c.due_date).toLocaleDateString("en-AU") : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">{c.priority || "—"}</td>
                  <td className="px-3 py-2">
                    <span className={`text-[10px] px-1.5 py-0.5 ${
                      c.status === "closed" ? "bg-emerald-100 text-emerald-800"
                      : c.status === "in_progress" ? "bg-blue-100 text-blue-800"
                      : c.status === "archived" ? "bg-muted text-muted-foreground"
                      : "bg-amber-100 text-amber-800"
                    }`}>{titleCase(String(c.status || "").replace(/_/g, " "))}</span>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <button type="button" onClick={() => setEditItem(c)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink hover:text-brand-700 px-1.5 align-middle" title="Edit action" data-testid={`capa-edit-${c.capa_id}`}><PencilSimple size={15} />Edit</button>
                    <button type="button" onClick={() => setDelItem(c)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-red-700 hover:text-red-800 px-1.5 mr-1 align-middle" title="Delete action" data-testid={`capa-delete-${c.capa_id}`}><Trash size={15} />Delete</button>
                    {c.status !== "closed" && c.status !== "archived" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setCloseOpen(c)}
                        className="btn-sharp border-border-strong h-7 text-[10px]"
                        data-testid={`capa-close-${c.capa_id}`}
                      >
                        Close
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <CreateCapaModal
        open={createOpen || !!editItem}
        item={editItem}
        onClose={() => { setCreateOpen(false); setEditItem(null); }}
        onCreated={() => { setCreateOpen(false); setEditItem(null); load(); }}
        busy={busy}
        setBusy={setBusy}
      />
      <CloseCapaModal
        item={closeOpen}
        onClose={() => setCloseOpen(null)}
        onClosed={() => { setCloseOpen(null); load(); }}
      />
      <AlertDialog open={!!delItem} onOpenChange={(o) => !o && setDelItem(null)}>
        <AlertDialogContent data-testid="capa-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this action?</AlertDialogTitle>
            <AlertDialogDescription>"{delItem?.description}" will be removed from the register and its counts. You can restore it later from Deleted records.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="capa-delete-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-red-700 text-white hover:bg-red-800" data-testid="capa-delete-confirm">Delete Action</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


function Stat({ label, value, icon, red }) {
  return (
    <div className={`border bg-background p-4 flex items-center gap-3 ${red ? "border-red-500" : "border-border"}`}>
      <div className="shrink-0">{icon}</div>
      <div>
        <div className="text-3xl font-display font-semibold">{value}</div>
        <div className="text-[10px] text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}


function CreateCapaModal({ open, item, onClose, onCreated, busy, setBusy }) {
  const [form, setForm] = useState({
    description: "", action_type: "corrective", priority: "medium",
    assigned_to: null, due_date: "", linked_entity_type: "other",
    linked_entity_id: "", linked_entity_label: "",
  });

  useEffect(() => {
    if (open) setForm(item ? {
      description: item.description || item.title || "", action_type: item.action_type || "corrective", priority: item.priority || "medium",
      assigned_to: item.assigned_to || null, due_date: (item.due_date || "").slice(0, 10), linked_entity_type: item.linked_entity_type || "other",
      linked_entity_id: item.linked_entity_id || "", linked_entity_label: item.linked_entity_label || "",
    } : {
      description: "", action_type: "corrective", priority: "medium",
      assigned_to: null, due_date: "", linked_entity_type: "other",
      linked_entity_id: "", linked_entity_label: "",
    });
  }, [open, item]);

  const submit = async () => {
    const missing = [!form.description.trim() && "Description", !form.due_date && "Due date", !form.linked_entity_label.trim() && "Linked entity label"].filter(Boolean);
    if (missing.length) { toast.error(`Complete the required fields: ${missing.join(", ")}`, { id: "required-fields" }); return; }
    setBusy(true);
    try {
      if (item) await api.patch(`/capa/${item.capa_id}`, form); else await api.post("/capa", form);
      toast.success(item ? "Action updated" : "CAPA created");
      onCreated();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not create CAPA");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="border-border-strong max-w-xl" data-testid="capa-create-modal">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-semibold">{item ? "Edit Action" : "New CAPA"}</DialogTitle>
          <DialogDescription>{item ? "Change the details of this action." : "Create a corrective or preventive action."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="label-eyebrow">Description <span className="req-tag">Required</span></Label>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="mt-1 rounded-md border-border-strong"
              data-testid="capa-create-desc"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-eyebrow">Action type</Label>
              <Select value={form.action_type} onValueChange={(v) => setForm((f) => ({ ...f, action_type: v }))}>
                <SelectTrigger className="mt-1 h-10 rounded-md border-border-strong" data-testid="capa-create-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="corrective">Corrective</SelectItem>
                  <SelectItem value="preventive">Preventive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="label-eyebrow">Priority</Label>
              <Select value={form.priority} onValueChange={(v) => setForm((f) => ({ ...f, priority: v }))}>
                <SelectTrigger className="mt-1 h-10 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-eyebrow">Assignee</Label>
              <div className="mt-1">
                <PeoplePicker
                  value={form.assigned_to}
                  onChange={(v) => setForm((f) => ({ ...f, assigned_to: v }))}
                  testId="capa-create-assignee"
                />
              </div>
            </div>
            <div>
              <Label className="label-eyebrow">Due date</Label>
              <DateInput
                value={form.due_date}
                onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                className="mt-1 h-10 rounded-md border-border-strong"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-eyebrow">Linked entity type</Label>
              <Select value={form.linked_entity_type} onValueChange={(v) => setForm((f) => ({ ...f, linked_entity_type: v }))}>
                <SelectTrigger className="mt-1 h-10 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="other">Other</SelectItem>
                  <SelectItem value="risk">Risk</SelectItem>
                  <SelectItem value="control">Control</SelectItem>
                  <SelectItem value="incident">Incident</SelectItem>
                  <SelectItem value="inspection">Inspection</SelectItem>
                  <SelectItem value="review">Risk review</SelectItem>
                  <SelectItem value="evidence_map">Evidence map gap</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="label-eyebrow">Linked entity label</Label>
              <Input
                value={form.linked_entity_label}
                onChange={(e) => setForm((f) => ({ ...f, linked_entity_label: e.target.value }))}
                placeholder="e.g. 'Risk #12, Working at heights'"
                className="mt-1 h-10 rounded-md border-border-strong"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="btn-sharp border-border-strong">Cancel</Button>
          <Button onClick={submit} disabled={busy} className="btn-sharp bg-brand text-white hover:opacity-90" data-testid="capa-create-submit">
            {busy ? "Saving…" : item ? "Save Changes" : "Create CAPA"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


function CloseCapaModal({ item, onClose, onClosed }) {
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (item) setNotes(""); }, [item]);

  const submit = async () => {
    if (!item) return;
    setBusy(true);
    try {
      await api.post(`/capa/${item.capa_id}/close`, { closure_notes: notes });
      toast.success("CAPA closed");
      onClosed();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not close CAPA");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="border-border-strong max-w-lg" data-testid="capa-close-modal">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-semibold">Close CAPA</DialogTitle>
          <DialogDescription>{item?.description}</DialogDescription>
        </DialogHeader>
        <div>
          <Label className="label-eyebrow">Closure notes</Label>
          <Textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Evidence / how it was resolved"
            className="mt-1 rounded-md border-border-strong"
            data-testid="capa-close-notes"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="btn-sharp border-border-strong">Cancel</Button>
          <Button onClick={submit} disabled={busy} className="btn-sharp bg-emerald-600 text-white hover:opacity-90" data-testid="capa-close-submit">
            {busy ? "Closing…" : "Confirm close"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
