import { useEffect, useState } from "react";
import { ClockCounterClockwise, PencilSimple } from "@phosphor-icons/react";
import api from "@/lib/api";
import Attachments from "@/components/Attachments";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const when = (iso) => new Date(iso).toLocaleString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const val = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : String(v));
const verb = (a) => ({ undo: "undid a change", status: "changed status", workflow: "updated the workflow", edit: "edited", edited: "edited", created: "created this record", deleted: "deleted this record" }[a] || a);

// Inline history log shown inside a record: who, what, when.
export function RecordHistoryLog({ id, type = "any", title = "Record History" }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { if (id) api.get(`/history/${type}/${id}`).then((r) => setRows(r.data.rows)).catch(() => setRows([])); }, [id, type]);
  return (
    <section className="surface-card p-6" data-testid={`record-history-${id}`}>
      <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><ClockCounterClockwise size={22} className="text-brand-700" aria-hidden="true" />{title}</h2>
      {rows === null ? <p className="mt-3 text-[15px] text-ink-secondary">Loading history</p> : rows.length === 0 ? <p className="mt-3 text-[15px] text-ink-secondary">No changes recorded yet. Every change from now on appears here with who made it and when.</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead><tr className="text-left text-ink-secondary border-b border-border-subtle"><th className="py-2 pr-4 font-semibold">When</th><th className="py-2 pr-4 font-semibold">Who</th><th className="py-2 font-semibold">What Changed</th></tr></thead>
            <tbody>{rows.map((h) => (
              <tr key={h.history_id} className="border-b border-border-subtle align-top" data-testid={`record-history-row-${h.history_id}`}>
                <td className="py-3 pr-4 whitespace-nowrap font-mono text-[14px]">{when(h.at)}</td>
                <td className="py-3 pr-4 font-semibold whitespace-nowrap">{h.actor_name}</td>
                <td className="py-3"><p className="capitalize">{verb(h.action)}</p>
                  {h.lines?.length > 0 && <ul className="mt-1 space-y-0.5">{h.lines.map((l) => <li key={l.field} className="text-[14px]"><span className="text-ink-secondary">{l.field}:</span> {l.before != null && l.before !== "" && <><span className="line-through text-ink-secondary">{val(l.before)}</span> → </>}<span className="font-medium">{l.after == null || l.after === "" ? "blank" : val(l.after)}</span></li>)}</ul>}
                </td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      <div className="mt-6"><Attachments recordType={type} recordId={id} label="Photos and files on this record" testid={`record-files-${id}`} /></div>
    </section>
  );
}

export function RecordHistoryButton({ type, id, onChanged, label = "History" }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const load = () => api.get(`/history/${type}/${id}`).then((r) => setRows(r.data.rows)).catch(() => setRows([]));
  useEffect(() => { if (open) load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = async (h) => {
    const r = await api.post(`/history/${h.history_id}/undo`);
    notify("edited", "Change undone", r.data.summary);
    load();
    onChanged?.();
  };
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={`${label} for this record`} title={label} data-testid={`history-btn-${id}`}><ClockCounterClockwise /></Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-[440px] sm:max-w-[440px] bg-surface overflow-y-auto" data-testid="history-panel">
          <SheetHeader><SheetTitle className="font-display text-[22px]">Record History and Files</SheetTitle></SheetHeader>
          <div className="mt-4"><Attachments recordType={type} recordId={id} label="Photos and files" testid={`history-files-${id}`} /></div>
          <ol className="mt-4 space-y-3">
            {rows?.length === 0 && <li className="text-[15px] text-ink-secondary">No changes recorded yet. Edits made from now on appear here, with who made them.</li>}
            {rows?.map((h) => (
              <li key={h.history_id} className="rounded-lg border border-border-subtle p-3" data-testid={`history-row-${h.history_id}`}>
                <p className="text-[15px]"><span className="font-semibold">{h.actor_name}</span> <span className="text-ink-secondary">{verb(h.action)} · {when(h.at)}</span></p>
                <ul className="mt-1.5 space-y-1">{h.lines.map((l) => (
                  <li key={l.field} className="text-[14px]"><span className="text-ink-secondary">{l.field}:</span> <span className="line-through text-ink-muted">{String(l.before ?? "blank")}</span> → <span className="font-medium">{String(l.after ?? "blank")}</span></li>
                ))}</ul>
                {(h.can_undo ?? ["edit", "status"].includes(h.action)) && !h.undone && <Button size="sm" variant="outline" className="mt-2" onClick={() => undo(h)} data-testid={`history-undo-${h.history_id}`}>Undo This Change</Button>}
                {h.undone && <p className="mt-1 text-[14px] text-ink-secondary">Undone</p>}
              </li>
            ))}
          </ol>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function EditRecordButton({ type, record, idKey, fields, onSaved }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({});
  const id = record[idKey];
  const path = type === "worker" ? `/workers/${id}` : `/licences/${id}`;
  useEffect(() => { if (open) setForm(Object.fromEntries(fields.map(([k]) => [k, record[k] ?? ""]))); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const changed = Object.fromEntries(Object.entries(form).filter(([k, v]) => (record[k] ?? "") !== (v ?? "")));
    if (!Object.keys(changed).length) { setOpen(false); return; }
    const r = await api.patch(path, changed);
    setOpen(false);
    onSaved?.();
    if (r.data.history) {
      notify("edited", type === "worker" ? `${record.name} updated` : `${String(record.licence_type || "Credential").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} updated`, r.data.summary, {
        label: "Undo", onClick: async () => { await api.post(`/history/${r.data.history.history_id}/undo`); onSaved?.(); },
      });
    }
  };
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label="Edit record" title="Edit" className="gap-1.5 font-semibold" data-testid={`edit-btn-${id}`}><PencilSimple />Edit</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto" data-testid="edit-record-dialog">
          <DialogHeader><DialogTitle>Edit {type === "worker" ? "Worker" : "Credential"}</DialogTitle></DialogHeader>
          <div className="space-y-3">{fields.map(([k, label, t]) => (
            <label key={k} className="block text-[13.5px] font-medium">{label}
              <input type={t || "text"} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong bg-surface" data-testid={`edit-field-${k}`} />
            </label>
          ))}</div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save} data-testid="edit-record-save">Save Changes</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
